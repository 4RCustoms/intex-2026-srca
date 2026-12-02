// The media library: turns an uploaded photo into small WebP files, stores
// them (on disk, or in S3 when MEDIA_BUCKET is set), keeps MP4 videos as
// uploaded, and tells the public site which photos and videos it may show.
const fs = require('node:fs/promises');
const path = require('node:path');
const sharp = require('sharp');
const db = require('../../db/knex');
const { activeKeys, latestEvents } = require('../mediaConsent');
const crypto = require('node:crypto');
const { mediaIds } = require('./blocks');
const mp4 = require('./mp4');

const MAX_BYTES = 10 * 1024 * 1024;
// Why: A few minutes of phone video at 720p. Larger files are slow on Solomon
// Islands mobile data and use up the small server's disk while uploading.
const MAX_VIDEO_BYTES = 100 * 1024 * 1024;
const WIDTHS = [480, 960, 1600];
const ALLOWED_FORMATS = ['jpeg', 'png', 'webp'];
// Phone photos are 12 to 50 megapixels. Refuse anything far bigger so a tiny
// file that unpacks into a huge picture cannot use up the server's memory.
const MAX_PIXELS = 50e6;
// One photo is processed at a time and nothing is cached, so a few uploads at
// once cannot use up a small server's memory.
sharp.concurrency(1);
sharp.cache(false);
const LOCAL_DIR = path.join(__dirname, '..', '..', 'public', 'uploads');

// An error whose message is safe and kind enough to show to staff as it is.
class UploadError extends Error {}

// ---- Storage ----
// Local disk or S3, chosen once from the environment. Each stored photo
// remembers which one holds it (cms_media.storage).

const bucket = () => process.env.MEDIA_BUCKET || '';
const region = () => process.env.AWS_REGION || 'us-east-2';
const currentStorage = () => (bucket() ? 's3' : 'local');

// Loaded on first use so local development never needs AWS packages or keys.
let s3Client;
function s3() {
  const { S3Client } = require('@aws-sdk/client-s3');
  s3Client = s3Client || new S3Client({ region: region() });
  return s3Client;
}

// body is a Buffer, or { path, size } for a video kept in a temporary file.
async function putFile(storage, key, body, contentType = 'image/webp') {
  if (storage === 's3') {
    const { PutObjectCommand } = require('@aws-sdk/client-s3');
    const Body = Buffer.isBuffer(body) ? body : require('node:fs').createReadStream(body.path);
    // The path contains a random folder name that is never reused, so browsers may keep the file for good.
    await s3().send(new PutObjectCommand({ Bucket: bucket(), Key: key, Body, ContentLength: Buffer.isBuffer(body) ? undefined : body.size, ContentType: contentType, CacheControl: 'public, max-age=31536000, immutable' }));
    return;
  }
  const file = path.join(LOCAL_DIR, key.replace(/^uploads\//, ''));
  await fs.mkdir(path.dirname(file), { recursive: true });
  if (Buffer.isBuffer(body)) await fs.writeFile(file, body);
  else await fs.copyFile(body.path, file);
}

// The stored file names of one item.
function fileNames(media) {
  return media.kind === 'video' ? ['video.mp4'] : media.widths.map((w) => `${w}.webp`);
}

async function deleteFiles(storage, baseKey, names) {
  const keys = names.map((n) => `${baseKey}/${n}`);
  if (storage === 's3') {
    const { DeleteObjectsCommand } = require('@aws-sdk/client-s3');
    await s3().send(new DeleteObjectsCommand({ Bucket: bucket(), Delete: { Objects: keys.map((Key) => ({ Key })) } }));
    return;
  }
  await fs.rm(path.join(LOCAL_DIR, baseKey.replace(/^uploads\//, '')), { recursive: true, force: true });
}

// Public address of one variant.
function urlFor(media, width) {
  const key = media.kind === 'video' ? `${media.base_key}/video.mp4` : `${media.base_key}/${width}.webp`;
  if (media.storage === 's3') return `https://${bucket()}.s3.${region()}.amazonaws.com/${key}`;
  return `/${key}`;
}

// ---- The image pipeline ----

// Reads the upload with sharp (the only proof it is really a picture), turns
// it the right way up, and makes one WebP per width. Never calls
// withMetadata(): without it sharp drops EXIF, so the GPS position the phone
// recorded is not published.
async function makeVariants(buffer) {
  let info;
  try {
    info = await sharp(buffer, { limitInputPixels: MAX_PIXELS }).metadata();
  } catch {
    throw new UploadError('That file is not a photo we can read. Choose a JPEG, PNG or WebP photo.');
  }
  if (!ALLOWED_FORMATS.includes(info.format)) {
    throw new UploadError('That photo type is not supported. Choose a JPEG, PNG or WebP photo.');
  }
  // EXIF orientation 5 to 8 means the phone was held sideways; rotate() will swap the sides.
  const sideways = info.orientation >= 5;
  const sourceWidth = sideways ? info.height : info.width;
  // Never make a photo bigger than it is: use the standard widths below the
  // original, and the original's own width as the largest.
  const widths = [...new Set([...WIDTHS.filter((w) => w < sourceWidth), Math.min(sourceWidth, WIDTHS[WIDTHS.length - 1])])];
  try {
    const variants = [];
    for (const width of widths) {
      const { data, info: out } = await sharp(buffer, { limitInputPixels: MAX_PIXELS })
        .rotate()
        .resize({ width, withoutEnlargement: true })
        .webp({ quality: 70 })
        .toBuffer({ resolveWithObject: true });
      variants.push({ width: out.width, height: out.height, data });
    }
    return variants;
  } catch {
    // A file that has an image header but a broken body fails here.
    throw new UploadError('That photo looks damaged and could not be read. Try saving it again from your phone or computer.');
  }
}

// Adds a photo to the library. Returns the new row.
async function addPhoto({ buffer, originalName, altText, showsPeople, staffId }) {
  // Behind the load balancer each server has its own disk, so a photo saved
  // on one would be missing on the others. Online, photos need the shared bucket.
  if (process.env.NODE_ENV === 'production' && !bucket()) {
    throw new UploadError('Photo storage is not set up on this server yet, so photos cannot be added. Ask the person who runs the site to set MEDIA_BUCKET.');
  }
  const variants = await makeVariants(buffer);
  const largest = variants[variants.length - 1];
  const storage = currentStorage();
  // The folder is named after the id, so the row is saved first; it is removed again if the files cannot be stored.
  const [row] = await db('cms_media').insert({
    storage,
    base_key: 'uploads/pending',
    original_name: cleanName(originalName),
    width: largest.width,
    height: largest.height,
    widths: JSON.stringify(variants.map((v) => v.width)),
    bytes: largest.data.length,
    alt_text: altText,
    shows_people: showsPeople,
    uploaded_by: staffId,
  }).returning('*');
  // The folder name is random, not the photo's number, so nobody can find a
  // photo that has not been cleared for the public by counting upward.
  const baseKey = `uploads/${crypto.randomBytes(16).toString('hex')}`;
  try {
    for (const v of variants) await putFile(storage, `${baseKey}/${v.width}.webp`, v.data);
    const [saved] = await db('cms_media').where({ media_id: row.media_id }).update({ base_key: baseKey }).returning('*');
    return saved;
  } catch (error) {
    await db('cms_media').where({ media_id: row.media_id }).del();
    await deleteFiles(storage, baseKey, variants.map((v) => `${v.width}.webp`)).catch(() => {});
    throw error;
  }
}

// Adds an MP4 video, kept exactly as uploaded. file is { path, size } of the
// temporary upload. Refuses anything that is not a browser-playable MP4 or
// that carries a location, because the server cannot remove it.
async function addVideo({ file, originalName, altText, showsPeople, staffId }) {
  if (process.env.NODE_ENV === 'production' && !bucket()) {
    throw new UploadError('Video storage is not set up on this server yet, so videos cannot be added. Ask the person who runs the site to set MEDIA_BUCKET.');
  }
  if (file.size > MAX_VIDEO_BYTES) throw new UploadError(`That video is bigger than ${MAX_VIDEO_BYTES / (1024 * 1024)} MB. Export a shorter or smaller version (720p is plenty) and try again.`);
  let info;
  try {
    info = await mp4.inspect(file.path);
  } catch (error) {
    if (error instanceof mp4.Mp4Error) throw new UploadError(error.message);
    throw error;
  }
  if (info.hasLocation) {
    throw new UploadError('That video has the place it was filmed saved inside it, and the site cannot remove it. Turn off location for the camera (or use "Options > Location: off" when sharing on an iPhone), export it again and upload that copy.');
  }
  const storage = currentStorage();
  const baseKey = `uploads/${crypto.randomBytes(16).toString('hex')}`;
  await putFile(storage, `${baseKey}/video.mp4`, file, 'video/mp4');
  try {
    const [row] = await db('cms_media').insert({
      storage,
      base_key: baseKey,
      original_name: cleanName(originalName),
      kind: 'video',
      width: info.width || 0,
      height: info.height || 0,
      widths: JSON.stringify([]),
      bytes: file.size,
      duration_seconds: info.duration,
      alt_text: altText,
      shows_people: showsPeople,
      uploaded_by: staffId,
    }).returning('*');
    return row;
  } catch (error) {
    await deleteFiles(storage, baseKey, ['video.mp4']).catch(() => {});
    throw error;
  }
}

// The name is only a label for staff. Keep the file name, not any folders in it.
function cleanName(name = '') {
  return path.basename(String(name)).replace(/[\u0000-\u001f]/g, '').slice(0, 200) || null;
}

// ---- Where a photo is used ----

// Pages and posts that use a photo, as [{ entry_id, type, title }]. Deleting
// a photo that is in use would leave a hole in a live page, so the library
// checks this first. Blocks are read in code with blocks.mediaIds() so there
// is one definition of which fields hold photos; a small site has few enough
// entries that this is quick. Before the editor's table exists nothing uses a photo.
async function usage(mediaId) {
  return (await usageMap()).get(mediaId) || [];
}

// Every item in use, in one pass: Map(media_id -> [{ entry_id, type, title }]).
async function usageMap() {
  const map = new Map();
  if (!(await db.schema.hasTable('cms_entries'))) return map;
  const rows = await db('cms_entries').select('entry_id', 'type', 'title', 'draft_blocks', 'published_blocks', 'featured_media_id', 'social_media_id');
  for (const e of rows) {
    const ids = new Set([e.featured_media_id, e.social_media_id, ...mediaIds(e.draft_blocks), ...mediaIds(e.published_blocks)].filter(Boolean));
    for (const id of ids) {
      if (!map.has(id)) map.set(id, []);
      map.get(id).push({ entry_id: e.entry_id, type: e.type, title: e.title });
    }
  }
  return map;
}

// Removes the files, then the row. Returns the pages that block it, or [].
async function remove(mediaId) {
  const media = await db('cms_media').where({ media_id: mediaId }).first();
  if (!media) return [];
  const inUse = await usage(mediaId);
  if (inUse.length) return inUse;
  await deleteFiles(media.storage, media.base_key, fileNames(media));
  await db('cms_media').where({ media_id: mediaId }).del();
  return [];
}

// ---- For the public site and the picker ----

// What the public site needs to draw photos and videos:
// { [id]: { kind, src, srcset, width, height, alt } }. Left out, so callers
// simply skip a missing id: anything uploaded since the on/off switch was
// added and then switched off on the Media page, and
// anything that shows people until consent for it is recorded.
async function getMediaMap(ids) {
  const wanted = [...new Set((ids || []).map(Number).filter(Number.isInteger))];
  if (!wanted.length) return {};
  const rows = await db('cms_media').whereIn('media_id', wanted);
  const consented = rows.some((r) => r.shows_people) ? await activeKeys('photo') : new Set();
  const map = {};
  for (const m of rows) {
    // Why: Switched off means hidden, except items that were already in the
    // library before the switch existed: they stay where they are used.
    if (!m.in_use && !m.keep_where_used) continue;
    if (m.shows_people && !consented.has(`media:${m.media_id}`)) continue;
    if (m.kind === 'video') {
      map[m.media_id] = { kind: 'video', src: urlFor(m), width: m.width, height: m.height, alt: m.alt_text };
      continue;
    }
    // src is only the fallback for browsers without srcset; keep it light.
    const src = Math.max(...m.widths.filter((w) => w <= 960), m.widths[0]);
    map[m.media_id] = {
      kind: 'image',
      src: urlFor(m, src),
      srcset: m.widths.map((w) => `${urlFor(m, w)} ${w}w`).join(', '),
      width: m.width,
      height: m.height,
      alt: m.alt_text,
    };
  }
  return map;
}

// Consent state of every photo that shows people: { 'media:<id>': 'consent' | 'withdrawal' }.
async function consentStates() {
  const events = await latestEvents('photo');
  return new Map(events.filter((e) => e.target_key.startsWith('media:')).map((e) => [e.target_key, e.event_type]));
}

// All photos, newest first, with what the library and picker show about each.
async function listAll() {
  const [rows, states] = await Promise.all([db('cms_media').orderBy('media_id', 'desc'), consentStates()]);
  return rows.map((m) => {
    const state = states.get(`media:${m.media_id}`);
    // consentStatus: 'not-needed' | 'recorded' | 'withdrawn' | 'missing'
    const consentStatus = !m.shows_people ? 'not-needed' : state === 'consent' ? 'recorded' : state === 'withdrawal' ? 'withdrawn' : 'missing';
    return { ...m, thumb: m.kind === 'video' ? null : urlFor(m, m.widths[0]), url: urlFor(m, m.widths[m.widths.length - 1]), consentStatus };
  });
}

module.exports = { MAX_BYTES, MAX_VIDEO_BYTES, UploadError, addPhoto, addVideo, getMediaMap, listAll, remove, usage, usageMap };
