// Reads an uploaded MP4's own index (the "boxes" in its header) without
// decoding any video. It answers: is this really an MP4, how big and long is
// it, which codec does it use, and does it carry a location?
//
// Why no ffmpeg: it is a large native package, and the site runs on a small
// server (Megan, 1 Dec 2026). The server cannot strip a location from a video,
// so a video that has one is refused and staff export it again without it.
const fs = require('node:fs/promises');

const MAX_MOOV = 64 * 1024 * 1024; // the index of a 100 MB clip is far smaller
// Boxes whose children are more boxes. `meta` is handled separately.
const CONTAINERS = new Set(['moov', 'trak', 'mdia', 'minf', 'stbl', 'udta', 'edts', 'dinf', 'ilst']);
// Phone brands seen in MP4 files. QuickTime ('qt  ') is a .mov file, which some browsers cannot play.
const MP4_BRANDS = /^(isom|iso[2-9]|mp41|mp42|avc1|M4V |M4VP|MSNV|3gp[4-9]|3g2a|dash|mmp4|f4v )$/;
// Signs of a location in the index: Apple's and Android's ©xyz, the 3GPP
// 'loci' box, Apple's ISO6709 key and XMP GPS tags.
const LOCATION_TEXT = ['ISO6709', 'GPSLatitude', 'GPSLongitude'];

class Mp4Error extends Error {}

async function readAt(fh, position, length) {
  const buf = Buffer.alloc(length);
  const { bytesRead } = await fh.read(buf, 0, length, position);
  return buf.subarray(0, bytesRead);
}

// The top-level boxes of the file: [{ type, start, size, headerSize }].
async function topBoxes(fh, fileSize) {
  const boxes = [];
  let pos = 0;
  while (pos + 8 <= fileSize && boxes.length < 1000) {
    const head = await readAt(fh, pos, 16);
    let size = head.readUInt32BE(0);
    const type = head.toString('latin1', 4, 8);
    let headerSize = 8;
    if (size === 1) { size = Number(head.readBigUInt64BE(8)); headerSize = 16; }
    else if (size === 0) size = fileSize - pos;
    if (size < headerSize || pos + size > fileSize) throw new Mp4Error('damaged');
    boxes.push({ type, start: pos, size, headerSize });
    pos += size;
  }
  return boxes;
}

// Walks the boxes inside buf[from, to), calling visit(type, body) on each.
function walk(buf, from, to, visit, depth = 0) {
  let pos = from;
  while (pos + 8 <= to) {
    let size = buf.readUInt32BE(pos);
    const type = buf.toString('latin1', pos + 4, pos + 8);
    let header = 8;
    if (size === 1) { if (pos + 16 > to) return; size = Number(buf.readBigUInt64BE(pos + 8)); header = 16; }
    else if (size === 0) size = to - pos;
    if (size < header || pos + size > to) return;
    const body = buf.subarray(pos + header, pos + size);
    visit(type, body);
    if (depth < 12) {
      if (CONTAINERS.has(type)) walk(buf, pos + header, pos + size, visit, depth + 1);
      else if (type === 'meta') {
        // ISO 'meta' starts with 4 bytes of version and flags; QuickTime's does not.
        const qt = body.length >= 8 && body.toString('latin1', 4, 8) === 'hdlr';
        walk(buf, pos + header + (qt ? 0 : 4), pos + size, visit, depth + 1);
      } else if (type === 'stsd') walk(buf, pos + header + 8, pos + size, visit, depth + 1);
    }
    pos += size;
  }
}

// Fixed-point 16.16 width and height at the end of a 'tkhd' box.
function trackSize(body) {
  const version = body[0];
  const at = version === 1 ? 88 : 76;
  if (body.length < at + 8) return null;
  return { width: Math.round(body.readUInt32BE(at) / 65536), height: Math.round(body.readUInt32BE(at + 4) / 65536) };
}

function movieDuration(body) {
  const version = body[0];
  if (version === 1 && body.length >= 32) return Number(body.readBigUInt64BE(24)) / body.readUInt32BE(20);
  if (body.length >= 20) return body.readUInt32BE(16) / body.readUInt32BE(12);
  return null;
}

// Returns { width, height, duration, codec, hasLocation }. Throws Mp4Error
// with a staff-readable reason for anything we will not store.
async function inspect(filePath) {
  const fh = await fs.open(filePath, 'r');
  try {
    const { size: fileSize } = await fh.stat();
    const boxes = await topBoxes(fh, fileSize).catch(() => { throw new Mp4Error('That video looks damaged and could not be read. Try exporting it again.'); });
    const ftyp = boxes[0] && boxes[0].type === 'ftyp' ? boxes[0] : null;
    if (!ftyp) throw new Mp4Error('That file is not an MP4 video. Choose an MP4, JPEG, PNG or WebP file.');
    const brand = (await readAt(fh, ftyp.start + ftyp.headerSize, 4)).toString('latin1');
    if (brand === 'qt  ') throw new Mp4Error('That is a QuickTime (.mov) video, which some browsers cannot play. Export or share it as MP4 and try again.');
    if (!MP4_BRANDS.test(brand)) throw new Mp4Error('That file is not an MP4 video we can use. Export it as MP4 (H.264) and try again.');
    const moovBox = boxes.find((b) => b.type === 'moov');
    if (!moovBox) throw new Mp4Error('That video is missing its index and could not be read. Try exporting it again.');
    if (moovBox.size > MAX_MOOV) throw new Mp4Error('That video is too long or complex to check. Shorten it and try again.');
    const moov = await readAt(fh, moovBox.start, moovBox.size);

    let hasLocation = false;
    let width = 0;
    let height = 0;
    let duration = null;
    const codecs = new Set();
    walk(moov, moovBox.headerSize, moov.length, (type, body) => {
      if (type === '©xyz' || type === 'loci') hasLocation = true;
      else if (type === 'tkhd') { const s = trackSize(body); if (s && s.width && !width) ({ width, height } = s); }
      else if (type === 'mvhd') duration = movieDuration(body);
      else if (/^(avc1|avc3|hvc1|hev1|av01|vp09|mp4v)$/.test(type)) codecs.add(type);
    });
    const text = moov.toString('latin1');
    if (LOCATION_TEXT.some((t) => text.includes(t))) hasLocation = true;
    // XMP metadata can also sit in a top-level 'uuid' box.
    for (const b of boxes.filter((x) => x.type === 'uuid' && x.size < 4 * 1024 * 1024)) {
      const xmp = (await readAt(fh, b.start, b.size)).toString('latin1');
      if (LOCATION_TEXT.some((t) => xmp.includes(t))) hasLocation = true;
    }

    if (!codecs.size) throw new Mp4Error('That MP4 has no video track we can read.');
    if (!codecs.has('avc1') && !codecs.has('avc3')) {
      throw new Mp4Error('That video uses a format (such as HEVC) that some browsers cannot play. On an iPhone, set Camera > Formats to "Most Compatible", or export it as H.264, and try again.');
    }
    return { width, height, duration: Number.isFinite(duration) ? duration : null, codec: 'h264', hasLocation };
  } finally {
    await fh.close();
  }
}

module.exports = { inspect, Mp4Error };
