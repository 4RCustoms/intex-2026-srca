// Checks what the field app sends before it reaches the database. The phone
// checks the same rules so staff see problems before they lose signal, but
// the server never trusts that.

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

// Each report type and the figures it carries. services/results.js reads
// these columns from approved entries, so the names must match it.
const ENTRY_TYPES = {
  visit: { label: 'Project visit', fields: [], required: [], noteRequired: true },
  people_served: { label: 'People served', fields: ['people_served'], required: ['people_served'] },
  business_metrics: { label: 'Business report', fields: ['employees', 'hours_worked', 'monthly_revenue', 'monthly_costs'], required: ['employees', 'monthly_revenue', 'monthly_costs'] },
  school_report: { label: 'School report', fields: ['students_enrolled', 'tuition_paid'], required: ['students_enrolled'] },
  story: { label: 'Story', fields: ['story_title'], required: ['story_title'], noteRequired: true },
};

const NUMBERS = {
  people_served: { label: 'People served', max: 100000 },
  employees: { label: 'Employees', max: 10000 },
  hours_worked: { label: 'Hours worked', max: 1000000 },
  students_enrolled: { label: 'Students enrolled', max: 100000 },
  monthly_revenue: { label: 'Monthly revenue', max: 100000000, money: true },
  monthly_costs: { label: 'Monthly costs', max: 100000000, money: true },
  tuition_paid: { label: 'Tuition paid', max: 100000000, money: true },
};

const text = (value, max) => (typeof value === 'string' ? value.trim().slice(0, max) : '');

function number(key, value, errors) {
  if (value === undefined || value === null || value === '') return null;
  const def = NUMBERS[key];
  const n = Number(value);
  if (!Number.isFinite(n) || n < 0 || n > def.max || (!def.money && !Number.isInteger(n))) {
    errors.push(`${def.label} must be a ${def.money ? 'number' : 'whole number'} from 0 to ${def.max.toLocaleString('en-US')}.`);
    return null;
  }
  return def.money ? Math.round(n * 100) / 100 : n;
}

function isoDate(value) {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return null;
  const d = new Date(`${value}T00:00:00Z`);
  return Number.isNaN(d.getTime()) ? null : d;
}

// Returns { row, consent, errors }. `row` is ready for field_entries;
// `consent` is a story consent event to record, or null.
function checkEntry(body, projectIds) {
  const errors = [];
  const b = body && typeof body === 'object' ? body : {};
  if (!UUID.test(b.entry_id || '')) return { errors: ['The report has no valid ID. Delete it and record it again.'] };
  const type = ENTRY_TYPES[b.entry_type];
  if (!type) errors.push('Choose a report type.');
  const projectId = Number(b.project_id);
  if (!projectIds.has(projectId)) errors.push('Choose a project.');

  // A report can be from the past (synced late), but not from the future.
  // One day of slack covers phones in a time zone ahead of the server.
  const date = isoDate(b.entry_date);
  const latest = Date.now() + 36 * 60 * 60 * 1000;
  if (!date || date.getTime() > latest || date.getUTCFullYear() < 2020) errors.push('Enter the date of the visit or report.');

  const row = {
    entry_id: b.entry_id.toLowerCase(),
    project_id: projectId,
    entry_type: b.entry_type,
    entry_date: b.entry_date,
    note: text(b.note, 2000) || null,
  };
  const recordedAt = new Date(b.recorded_at);
  row.recorded_at = Number.isNaN(recordedAt.getTime()) ? new Date() : recordedAt;

  // Location is optional. Only accept a real coordinate pair.
  const lat = Number(b.latitude);
  const lng = Number(b.longitude);
  if (b.latitude != null && b.longitude != null && Math.abs(lat) <= 90 && Math.abs(lng) <= 180 && !(lat === 0 && lng === 0)) {
    row.latitude = Math.round(lat * 1e6) / 1e6;
    row.longitude = Math.round(lng * 1e6) / 1e6;
  }

  if (type) {
    // Only the figures this type carries are saved, so a field left over
    // from switching types on the phone cannot leak into the results.
    for (const key of type.fields) {
      row[key] = key === 'story_title' ? text(b.story_title, 120) || null : number(key, b[key], errors);
    }
    for (const key of type.required) {
      if (row[key] === null || row[key] === undefined) errors.push(`${key === 'story_title' ? 'Story title' : NUMBERS[key].label} is required.`);
    }
    if (type.noteRequired && !row.note) errors.push(b.entry_type === 'story' ? 'Write the story.' : 'Write a short note about the visit.');
  }

  let consent = null;
  const givenBy = text(b.story_consent_by, 120);
  if (b.entry_type === 'story' && givenBy) consent = { consent_given_by: givenBy, consent_recorded_at: b.entry_date };

  return { row, consent, errors: [...new Set(errors)] };
}

// Photo consent sent alongside the upload. Children need a named guardian,
// the same rule as the admin consent screen.
function checkPhotoConsent(q, entryDate) {
  const showsPeople = q.shows_people === '1';
  const givenBy = text(q.consent_by, 120);
  const children = q.children === '1';
  const guardian = text(q.guardian, 120);
  if (!showsPeople || !givenBy || (children && !guardian)) return { showsPeople, event: null };
  return {
    showsPeople,
    event: {
      consent_given_by: givenBy,
      consent_recorded_at: entryDate,
      includes_children: children,
      guardian_name: children ? guardian : null,
      guardian_consent_recorded_at: children ? entryDate : null,
    },
  };
}

// The phone sends a JPEG it drew on a canvas, which carries no location or
// camera data. The server still removes metadata blocks (EXIF, XMP, IPTC,
// comments) in case a photo arrives some other way, and reads the size.
function cleanJpeg(buf) {
  if (!Buffer.isBuffer(buf) || buf.length < 4 || buf[0] !== 0xff || buf[1] !== 0xd8) return null;
  const parts = [buf.subarray(0, 2)];
  let i = 2;
  let width = 0;
  let height = 0;
  while (i + 4 <= buf.length) {
    if (buf[i] !== 0xff) return null;
    const marker = buf[i + 1];
    if (marker === 0xda) { parts.push(buf.subarray(i)); break; } // image data: copy the rest
    const len = buf.readUInt16BE(i + 2);
    if (len < 2 || i + 2 + len > buf.length) return null;
    // Start-of-frame markers hold the size (C4, C8 and CC are not frames).
    if (marker >= 0xc0 && marker <= 0xcf && ![0xc4, 0xc8, 0xcc].includes(marker)) {
      height = buf.readUInt16BE(i + 5);
      width = buf.readUInt16BE(i + 7);
    }
    const metadata = marker === 0xe1 || marker === 0xed || marker === 0xfe;
    if (!metadata) parts.push(buf.subarray(i, i + 2 + len));
    i += 2 + len;
  }
  if (!width || !height || parts.length < 2) return null;
  return { bytes: Buffer.concat(parts), width, height };
}

// Why: cleanJpeg only checks the file's outline. Decoding it and saving a
// fresh JPEG proves it is a real picture and drops anything hidden in the
// image data, as the page-editor uploads already do (services/cms/media.js).
// Sharp writes no metadata unless asked, so nothing new is added.
// Security card "Validate uploaded images", 2 Dec 2026.
const MAX_PIXELS = 50e6;
async function reencodeJpeg(jpeg) {
  const sharp = require('sharp');
  try {
    const { data, info } = await sharp(jpeg.bytes, { limitInputPixels: MAX_PIXELS })
      .jpeg({ quality: 82 })
      .toBuffer({ resolveWithObject: true });
    return { bytes: data, width: info.width, height: info.height };
  } catch {
    return null; // broken image data: refused like any unreadable photo
  }
}

module.exports = { ENTRY_TYPES, UUID, checkEntry, checkPhotoConsent, cleanJpeg, reencodeJpeg };
