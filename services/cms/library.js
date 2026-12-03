// The Media page's one list: the photos SR&C sent (services/photos.js, with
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

// What a photo with no site_photos row counts as: on, and showing people.
const SITE_DEFAULT = { in_use: true, shows_people: true };

// May this item be shown on the website? The same rule the public site uses:
// one of SR&C's own photos shows unless its consent was withdrawn (Jordan,
// 1 Dec 2026); an upload that shows people needs recorded consent.
function consentOk(item) {
  if (item.source === 'site') return item.consentStatus !== 'withdrawn';
  return !item.shows_people || item.consentStatus === 'recorded';
}

// The consent record staff typed, for the details panel. Names of children's
// guardians are in it, so the page only shows it to admins.
function recordOf(event) {
  if (!event || event.event_type !== 'consent') return null;
  return { given_by: event.consent_given_by, date: event.consent_recorded_at, includes_children: event.includes_children, guardian_name: event.guardian_name, guardian_date: event.guardian_consent_recorded_at };
}

// Size of one of SR&C's photo files on disk, or null if it's missing.
async function fileSize(file) {
  try {
    return (await fs.stat(file)).size;
  } catch {
    return null;
  }
}

// SR&C's own photos as list items, with their on/off and people flags from site_photos.
async function siteItems(events) {
  const rows = await db('site_photos');
  const flags = new Map(rows.map((r) => [r.photo_key, r]));
  return Promise.all(Object.entries(photos).map(async ([key, p]) => {
    const flag = flags.get(key) || SITE_DEFAULT;
    const largest = p.widths[p.widths.length - 1];
    const event = events.get(key);
    const withdrawn = Boolean(event) && event.event_type === 'withdrawal';
    // Why: A switched-off photo is no longer served at its public address, so
    // staff see it through the signed-in address in routes/admin/media.js.
    const file = (width) => (flag.in_use ? `/img/photos/${key}-${width}.webp` : `/admin/media/site/${encodeURIComponent(key)}/file/${width}`);
    return {
      id: `site-${key}`,
      key,
      source: 'site',
      kind: 'image',
      name: key,
      alt: p.alt,
      thumb: withdrawn ? null : file(p.widths[0]),
      url: withdrawn ? null : file(largest),
      width: p.w,
      height: p.h,
      bytes: await fileSize(path.join(SITE_DIR, `${key}-${largest}.webp`)),
      duration: null,
      created_at: null,
      uploaded_by: null,
      shows_people: flag.shows_people,
      in_use: flag.in_use,
      // 'supplied': SR&C sent the photo itself and no consent record has been typed in for it.
      consentStatus: withdrawn ? 'withdrawn' : event ? 'recorded' : 'supplied',
      consent: recordOf(event),
      usage: [{ title: 'Built into the website' }],
    };
  }));
}

// Every upload as a list item, with who added it and which pages use it.
async function uploadItems(events) {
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
    consentStatus: m.consentStatus,
    consent: m.shows_people ? recordOf(events.get(`media:${m.media_id}`)) : null,
    usage: usage.get(m.media_id) || [],
  }));
}

// What the search and filters accept. Anything else is ignored.
const FILTERS = {
  kind: { image: 'Photos', video: 'Videos' },
  people: { yes: 'Shows people', no: 'No people' },
  use: { on: 'Shown on the website', off: 'Not shown' },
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
  if (f.use && item.shown !== (f.use === 'on')) return false;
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
// `shown` is what the one switch on the page says: on, and allowed by consent.
// Consent records are left out unless the caller asks (admins only).
async function list(filters, { withRecords = false } = {}) {
  const events = new Map((await latestEvents('photo')).map((e) => [e.target_key, e]));
  const all = [...(await uploadItems(events)), ...(await siteItems(events))].map((item) => {
    const canSwitchOn = consentOk(item);
    return { ...item, consent: withRecords ? item.consent : null, canSwitchOn, shown: item.in_use && canSwitchOn };
  });
  const shown = all.filter((item) => matches(item, filters)).sort(sorter(filters.sort, filters.dir));
  return { all, shown };
}

// The Media page's address with the same search, filters and sort as `back`
// (a query string the form carried), plus a notice and the item to open.
// Built from known values only, so a form cannot send staff to another site.
function address(back, notice, openId) {
  const params = new URLSearchParams();
  const raw = typeof back === 'string' ? back : '';
  const kept = readQuery(Object.fromEntries(new URLSearchParams(raw.replace(/^\?/, ''))));
  for (const [key, value] of Object.entries(kept)) if (value && !(key === 'sort' && value === 'date')) params.set(key, value);
  if (notice) params.set('notice', notice);
  if (openId) params.set('info', openId);
  return `/admin/media?${params}`;
}

module.exports = { list, readQuery, address, consentOk, SITE_DEFAULT, FILTERS, SORTS };
