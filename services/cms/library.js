// The Media page's one list: the photos SRCA sent (services/photos.js, with
// their on/off and people flags in site_photos) and every uploaded photo and
// video (cms_media). Each item gets the same fields, so the page, the search
// and the filters treat them alike.
const fs = require('node:fs/promises');
const path = require('node:path');
const db = require('../../db/knex');
const media = require('./media');
const { photos } = require('../photos');
const { latestEvents } = require('../mediaConsent');

const SITE_DIR = path.join(__dirname, '..', '..', 'public', 'img', 'photos');

// Can this item be switched on? Anything that shows people needs consent.
// SRCA's own photos count as consented unless staff withdrew one (Jordan, 1 Dec 2026).
function consentOk(item) {
  if (!item.shows_people) return true;
  return item.source === 'site' ? item.consentStatus !== 'withdrawn' : item.consentStatus === 'recorded';
}

// Size of one of SR&C's photo files on disk, or null if it's missing.
async function fileSize(file) {
  try {
    return (await fs.stat(file)).size;
  } catch {
    return null;
  }
}

// SR&C's own 20 photos as list items, with their on/off and people flags from site_photos.
async function siteItems() {
  const [rows, events] = await Promise.all([db('site_photos'), latestEvents('photo')]);
  const flags = new Map(rows.map((r) => [r.photo_key, r]));
  const state = new Map(events.map((e) => [e.target_key, e.event_type]));
  return Promise.all(Object.entries(photos).map(async ([key, p]) => {
    const flag = flags.get(key) || { in_use: true, shows_people: true };
    const largest = p.widths[p.widths.length - 1];
    const withdrawn = state.get(key) === 'withdrawal';
    return {
      id: `site-${key}`,
      key,
      source: 'site',
      kind: 'image',
      name: key,
      alt: p.alt,
      thumb: withdrawn ? null : `/img/photos/${key}-${p.widths[0]}.webp`,
      url: withdrawn ? null : `/img/photos/${key}-${largest}.webp`,
      width: p.w,
      height: p.h,
      bytes: await fileSize(path.join(SITE_DIR, `${key}-${largest}.webp`)),
      duration: null,
      created_at: null,
      uploaded_by: null,
      shows_people: flag.shows_people,
      in_use: flag.in_use,
      keep_where_used: true,
      consentStatus: withdrawn ? 'withdrawn' : 'supplied',
      usage: [{ title: 'Built into the public site (home, pillar and business pages)' }],
    };
  }));
}

// Every upload as a list item, with who added it and which pages use it.
async function uploadItems() {
  const [rows, usage, staff] = await Promise.all([media.listAll(), media.usageMap(), db('staff_users').select('staff_user_id', 'full_name')]);
  const names = new Map(staff.map((s) => [s.staff_user_id, s.full_name]));
  return rows.map((m) => ({
    id: `m${m.media_id}`,
    media_id: m.media_id,
    source: 'upload',
    kind: m.kind,
    name: m.original_name || `${m.kind === 'video' ? 'Video' : 'Photo'} ${m.media_id}`,
    alt: m.alt_text,
    thumb: m.thumb,
    url: m.url,
    width: m.width,
    height: m.height,
    bytes: m.bytes === null ? null : Number(m.bytes),
    duration: m.duration_seconds === null ? null : Number(m.duration_seconds),
    created_at: m.created_at,
    uploaded_by: names.get(m.uploaded_by) || null,
    shows_people: m.shows_people,
    in_use: m.in_use,
    keep_where_used: m.keep_where_used,
    consentStatus: m.consentStatus,
    usage: usage.get(m.media_id) || [],
  }));
}

// What the search and filters accept. Anything else is ignored.
const FILTERS = {
  kind: { image: 'Photos', video: 'Videos' },
  people: { yes: 'Shows people', no: 'No people' },
  use: { on: 'Switched on', off: 'Switched off' },
  source: { site: 'Sent by SR&C', upload: 'Uploaded' },
};
const SORTS = { date: 'Date added', name: 'Name', kind: 'Kind', size: 'Size' };

// Reads the search, filters and sort from the address, keeping only known values.
function readQuery(query) {
  const pick = (key) => (typeof query[key] === 'string' && FILTERS[key][query[key]] ? query[key] : '');
  return {
    q: typeof query.q === 'string' ? query.q.trim().slice(0, 100) : '',
    kind: pick('kind'),
    people: pick('people'),
    use: pick('use'),
    source: pick('source'),
    sort: typeof query.sort === 'string' && SORTS[query.sort] ? query.sort : 'date',
    dir: query.dir === 'asc' ? 'asc' : query.dir === 'desc' ? 'desc' : '',
  };
}

// Does an item pass the filters and contain every word of the search?
function matches(item, f) {
  if (f.kind && item.kind !== f.kind) return false;
  if (f.people && item.shows_people !== (f.people === 'yes')) return false;
  if (f.use && item.in_use !== (f.use === 'on')) return false;
  if (f.source && item.source !== f.source) return false;
  if (!f.q) return true;
  const text = [item.name, item.alt, item.kind === 'video' ? 'video mp4' : 'photo image', item.shows_people ? 'people' : '', item.uploaded_by].filter(Boolean).join(' ').toLowerCase();
  return f.q.toLowerCase().split(/\s+/).every((word) => text.includes(word));
}

// Sort order for a column; clicking the same heading again reverses it, like Finder.
function sorter(sort, dir) {
  // Finder's defaults: newest first by date, A to Z otherwise.
  const flip = (dir || (sort === 'date' || sort === 'size' ? 'desc' : 'asc')) === 'desc' ? -1 : 1;
  const value = {
    date: (i) => (i.created_at ? new Date(i.created_at).getTime() : 0),
    name: (i) => i.name.toLowerCase(),
    kind: (i) => i.kind,
    size: (i) => i.bytes || 0,
  }[sort];
  return (a, b) => {
    const x = value(a);
    const y = value(b);
    if (x < y) return -flip;
    if (x > y) return flip;
    return a.name.localeCompare(b.name);
  };
}

// The whole list, filtered and sorted, plus totals for the page.
async function list(filters) {
  const all = [...(await uploadItems()), ...(await siteItems())].map((item) => ({ ...item, canSwitchOn: consentOk(item) }));
  const shown = all.filter((item) => matches(item, filters)).sort(sorter(filters.sort, filters.dir));
  return { all, shown };
}

module.exports = { list, readQuery, consentOk, FILTERS, SORTS };
