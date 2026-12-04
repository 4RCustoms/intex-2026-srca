// Checks what the field app sends before it reaches the database. The phone
// checks the same rules so staff see problems before they lose signal, but
// the server never trusts that.

// Report IDs are made on the phone (a version 4 UUID), so a report can be saved with no signal,
// and a repeat send is recognised as the same report.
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

// The allowed range for each figure. Money may have cents; a count of people or hours must be a whole number.
const NUMBERS = {
  people_served: { label: 'People served', max: 100000 },
  employees: { label: 'Employees', max: 10000 },
  hours_worked: { label: 'Hours worked', max: 1000000 },
  students_enrolled: { label: 'Students enrolled', max: 100000 },
  monthly_revenue: { label: 'Monthly revenue', max: 100000000, money: true },
  monthly_costs: { label: 'Monthly costs', max: 100000000, money: true },
  tuition_paid: { label: 'Tuition paid', max: 100000000, money: true },
};

// Why strip the NUL character: PostgreSQL refuses it in text, which would be a
// server error the phone retries for ever.
const text = (value, max) => (typeof value === 'string' ? value.replace(/\u0000/g, '').trim().slice(0, max) : '');

// One figure, checked against NUMBERS. Empty is allowed here (null); the type's `required` list
// decides afterwards whether it is missing.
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

// A date in YYYY-MM-DD form only, so the phone and the database always mean the same day.
function isoDate(value) {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return null;
  const d = new Date(`${value}T00:00:00Z`);
  // Why compare back: JavaScript turns 31 February into March, and the
  // database then refuses the date as written.
  return Number.isNaN(d.getTime()) || d.toISOString().slice(0, 10) !== value ? null : d;
}

// When the phone says the report was saved. A time before 2000 or more than
// a day and a half ahead is a broken clock, so the server's time is used.
function recordedTime(value) {
  const d = typeof value === 'string' ? new Date(value) : new Date(NaN);
  const t = d.getTime();
  return Number.isNaN(t) || t < Date.UTC(2000, 0, 1) || t > Date.now() + 36 * 60 * 60 * 1000 ? new Date() : d;
}

// Returns { row, consent, errors }. `row` is ready for field_entries;
// `consent` is a story consent event to record, or null.
function checkEntry(body, projectIds) {
  const errors = [];
  const b = body && typeof body === 'object' ? body : {};
  // Why stop here: with no ID the report cannot be matched to anything, so no other message would help.
  if (!UUID.test(b.entry_id || '')) return { errors: ['The report has no valid ID. Delete it and record it again.'] };
  const type = ENTRY_TYPES[b.entry_type];
  if (!type) errors.push('Choose a report type.');
  const projectId = Number(b.project_id);
  if (!projectIds.has(projectId)) errors.push('Choose a project.');

  // A report can be from the past (synced late), but not from the future.
  // One day of slack covers phones in a time zone ahead of the server.
  const date = isoDate(b.entry_date);
  const latest = Date.now() + 36 * 60 * 60 * 1000;
  // | date.getTime() > latest|A year before 2020 is refused too, as a mistyped date.
  if (!date || date.getTime() > latest || date.getUTCFullYear() < 2020) errors.push('Enter the date of the visit or report.');

  const row = {
    entry_id: b.entry_id.toLowerCase(),
    project_id: projectId,
    entry_type: b.entry_type,
    entry_date: b.entry_date,
    note: text(b.note, 2000) || null,
  };
  row.recorded_at = recordedTime(b.recorded_at);
  // Where they were, in words, when GPS could not be read. Office only.
  const placeText = text(b.place_text, 200);
  if (placeText) row.place_text = placeText;

  // Location is optional. Only accept a real coordinate pair.
  // 0, 0 is a point in the ocean that a broken GPS reading gives, so it is refused.
  // Six decimal places is about 10 cm on the ground.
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

  // A story only gets a consent record when the phone names who agreed. Without it the story stays
  // private until the office records permission.
  let consent = null;
  const givenBy = text(b.story_consent_by, 120);
  if (b.entry_type === 'story' && givenBy) consent = { consent_given_by: givenBy, consent_recorded_at: b.entry_date };

  // The same message is listed once, even when several rows have the same problem.
  return { row, consent, errors: [...new Set(errors)] };
}

// Photo consent sent alongside the upload. Children need a named guardian,
// the same rule as the admin consent screen.
function checkPhotoConsent(q, entryDate) {
  const showsPeople = q.shows_people === '1';
  const givenBy = text(q.consent_by, 120);
  const children = q.children === '1';
  const guardian = text(q.guardian, 120);
  // Incomplete consent makes no consent record at all, so a half-filled form never counts as permission.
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
    // E1 holds EXIF and XMP (where a GPS location would be), ED holds IPTC, FE is a comment.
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
// 50 million pixels is far above any phone photo. The cap stops a small file that unpacks into a
// huge image from using up the server's memory.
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

// ---------------------------------------------------------------------------
// The field app's records: Project Visit, People Served and Business
// (docs/FIELD_APP_V2.md, sections C and I). A body with a record_type is
// checked here; a body without one is from the old app and still goes
// through checkEntry above.

// Headings for the Review Queue, by which form made the row.
const RECORD_LABELS = { visit: 'Project visit', visit_monthly: 'Project visit with monthly numbers', served: 'People served', business: 'Business' };
const VISIT_STATUSES = { on_track: 'On track', needs_attention: 'Needs attention', complete: 'Complete' };
const SPENDING_TYPES = { school_fees: 'School fees', school_supplies: 'School supplies' };
// No single amount is stored above this, so numeric(12,2) can never overflow.
const MAX_MONEY = 100000000;
// Caps on the lists in one report, so one request cannot carry an endless list. The message tells
// staff to save the rest on another report.
const MAX_PEOPLE = 200;
const MAX_ROWS = 30;
const NOT_ON_LIST = {
  person: 'A person on this report is not on the saved list. Open the report and choose them again.',
  worker: 'A worker on this report is not on the saved list. Open the report and choose them again.',
};

// Money is rounded to cents, the two decimal places the numeric(12,2) columns hold.
const cents = (n) => Math.round(n * 100) / 100;
const list = (value) => (Array.isArray(value) ? value : []);
// IDs are kept in lower case so the same ID always compares equal.
const uuid = (value) => (typeof value === 'string' && UUID.test(value) ? value.toLowerCase() : null);
const SLACK_MS = 36 * 60 * 60 * 1000; // covers phones in a time zone ahead of the server

// A number from min to max, or null. `above` means it must be more than min
// once rounded to cents: 0.004 is stored as 0.00, so it is not "more than 0".
function between(value, min, max, { whole = false, above = false } = {}) {
  // | value === undefined|Why booleans and objects are refused: Number(true) is 1 and Number([]) is 0, so they would pass as numbers.
  if (value === null || value === undefined || value === '' || typeof value === 'boolean' || typeof value === 'object') return null;
  const n = Number(value);
  if (!Number.isFinite(n) || n < min || n > max || (above && cents(n) <= min) || (whole && !Number.isInteger(n))) return null;
  return n;
}

// People the phone added since it last reached the server. Returns the rows
// that are fit to save and the problems with the rest. A repeat send saves
// the good rows and ignores the problems (check 2a), so both are returned.
function checkNewPeople(value, fallbackDate) {
  const errors = [];
  const rows = new Map();
  if (list(value).length > MAX_PEOPLE) errors.push(`A report can add up to ${MAX_PEOPLE} new people. Save the rest on another report.`);
  for (const raw of list(value).slice(0, MAX_PEOPLE)) {
    const p = raw && typeof raw === 'object' ? raw : {};
    const personId = uuid(p.person_id);
    const firstName = text(p.first_name, 60);
    const familyName = text(p.family_name, 80);
    const consentBy = text(p.consent_by, 120);
    const ageOk = p.age_group === 'adult' || p.age_group === 'child';
    if (!personId) errors.push('A new person has no valid ID. Remove them from the report and add them again.');
    if (!firstName || !familyName) errors.push('Write the first name and the family or village name of each new person.');
    if (!ageOk) errors.push('Choose adult or child for each new person.');
    if (!consentBy) errors.push('Write who agreed to their name being recorded.');
    if (!personId || !firstName || !familyName || !ageOk || !consentBy || rows.has(personId)) continue;
    // Consent cannot be dated in the future; fall back to the day of the record.
    const consentAt = isoDate(p.consent_at);
    const consentDay = consentAt && consentAt.getTime() <= Date.now() + SLACK_MS ? p.consent_at : fallbackDate;
    rows.set(personId, { person_id: personId, first_name: firstName, family_name: familyName, age_group: p.age_group, consent_given_by: consentBy, consent_given_at: consentDay });
  }
  return { rows: [...rows.values()], errors };
}

// Paid workers the phone added. Same shape as checkNewPeople.
function checkNewWorkers(value) {
  const errors = [];
  const rows = new Map();
  if (list(value).length > MAX_ROWS) errors.push(`A report can add up to ${MAX_ROWS} new workers.`);
  for (const raw of list(value).slice(0, MAX_ROWS)) {
    const w = raw && typeof raw === 'object' ? raw : {};
    const workerId = uuid(w.worker_id);
    const fullName = text(w.full_name, 120);
    if (!workerId) errors.push('A new worker has no valid ID. Remove them from the report and add them again.');
    if (!fullName) errors.push('Write the name of each new worker.');
    if (workerId && fullName && !rows.has(workerId)) rows.set(workerId, { worker_id: workerId, full_name: fullName });
  }
  return { rows: [...rows.values()], errors };
}

// The people and workers a body names, so the caller can look them up before
// checkRecord runs. Only well-formed IDs are returned.
function referencedIds(body) {
  const b = body && typeof body === 'object' ? body : {};
  return {
    people: [...new Set(list(b.people).map(uuid).filter(Boolean))],
    workers: [...new Set(list(b.wages).map((w) => uuid(w && w.worker_id)).filter(Boolean))],
  };
}

// A business's numbers for one month. Fills `row` with the columns the
// business pages and the map already read (services/results.js) and pushes
// any problems onto `errors`. Used by a Business record, and by a Project
// Visit sent from a phone that still has the app from before Business
// records, so those reports keep sending.
function checkMonthly(value, row, errors) {
  const m = value && typeof value === 'object' ? value : {};
  const now = new Date();
  const match = typeof m.month === 'string' ? /^(\d{4})-(0[1-9]|1[0-2])$/.exec(m.month) : null;
  // Months are compared as year * 12 + month. The latest month allowed is next month.
  const monthOk = match && Number(match[1]) >= 2020 && Number(match[1]) * 12 + Number(match[2]) <= now.getUTCFullYear() * 12 + now.getUTCMonth() + 2;
  if (!monthOk) errors.push('Choose the month the numbers are for. It cannot be later than next month.');
  const workers = between(m.workers, 0, 10000, { whole: true });
  const hours = between(m.hours, 0, 1000000, { whole: true });
  const moneyIn = between(m.money_in, 0, MAX_MONEY);
  const moneyOut = between(m.money_out, 0, MAX_MONEY);
  if (workers === null) errors.push('Workers must be a whole number from 0 to 10,000.');
  if (hours === null) errors.push('Hours worked must be a whole number from 0 to 1,000,000.');
  if (moneyIn === null) errors.push('Money in must be a number from 0 to 100,000,000.');
  if (moneyOut === null) errors.push('Money out must be a number from 0 to 100,000,000.');
  row.entry_type = 'business_metrics';
  row.business_month = monthOk ? `${m.month}-01` : null;
  row.employees = workers;
  row.hours_worked = hours;
  row.monthly_revenue = moneyIn === null ? null : cents(moneyIn);
  row.monthly_costs = moneyOut === null ? null : cents(moneyOut);
}

// The cost rows of a Business record: materials and other costs (item,
// quantity, price each) and wages paid to workers. Returns the rows fit to
// save and their total, added up here; an amount sent by the phone is never
// used. Problems are pushed onto `errors`.
function checkCosts(b, entryId, workersOk, errors) {
  const materials = [];
  const wages = [];
  const seenMaterials = new Set();
  for (const raw of list(b.materials).slice(0, MAX_ROWS)) {
    const m = raw && typeof raw === 'object' ? raw : {};
    const materialId = uuid(m.material_id);
    const item = text(m.item, 120);
    const quantity = between(m.quantity, 0, 1000000, { above: true });
    const unitPrice = between(m.unit_price, 0, MAX_MONEY);
    if (!materialId) errors.push('A cost row has no valid ID. Remove the row and add it again.');
    if (!item) errors.push('Write what was bought or paid for on each cost row.');
    if (quantity === null) errors.push('Quantity must be more than 0 and at most 1,000,000.');
    if (unitPrice === null) errors.push('Price each must be a number from 0 to 100,000,000.');
    if (!materialId || !item || quantity === null || unitPrice === null || seenMaterials.has(materialId)) continue;
    seenMaterials.add(materialId);
    materials.push({ material_id: materialId, entry_id: entryId, item, quantity: cents(quantity), unit_price: cents(unitPrice) });
  }
  const seenWages = new Set();
  for (const raw of list(b.wages).slice(0, MAX_ROWS)) {
    const w = raw && typeof raw === 'object' ? raw : {};
    const wageId = uuid(w.wage_id);
    const workerId = uuid(w.worker_id);
    const hours = between(w.hours, 0, 10000, { above: true });
    const amount = between(w.amount, 0, MAX_MONEY);
    if (!wageId) errors.push('A wages row has no valid ID. Remove the row and add it again.');
    if (!workerId || !workersOk.has(workerId)) errors.push(NOT_ON_LIST.worker);
    if (hours === null) errors.push('Hours must be more than 0 and at most 10,000.');
    if (amount === null) errors.push('Wages paid must be a number from 0 to 100,000,000.');
    if (!wageId || !workerId || !workersOk.has(workerId) || hours === null || amount === null || seenWages.has(wageId)) continue;
    seenWages.add(wageId);
    wages.push({ wage_id: wageId, entry_id: entryId, worker_id: workerId, hours: cents(hours), amount: cents(amount) });
  }
  if (list(b.materials).length > MAX_ROWS || list(b.wages).length > MAX_ROWS) errors.push(`A report can have up to ${MAX_ROWS} cost rows and ${MAX_ROWS} wages rows.`);
  // Each line is rounded to cents, then added: the same sum the phone and
  // the Review Queue show.
  const total = cents(materials.reduce((sum, m) => sum + cents(m.quantity * m.unit_price), 0) + wages.reduce((sum, w) => sum + w.amount, 0));
  return { materials, wages, total };
}

// Checks one Project Visit, People Served or Business record.
//   project: { project_id, kind, pillar_slug } or null when the ID is unknown
//   knownPeople, knownWorkers: Sets of IDs already on the server
// Returns { errors, row, people, materials, wages, peopleNew, workersNew, story }.
// `row` is ready for field_entries (without recorded_by, sent_by and status).
// Fields that belong to the other record type are never copied into it.
function checkRecord(body, { project, knownPeople, knownWorkers }) {
  const errors = [];
  const b = body && typeof body === 'object' ? body : {};
  const entryId = uuid(b.entry_id);
  if (!entryId) return { errors: ['The report has no valid ID. Delete it and record it again.'] };
  const isVisit = b.record_type === 'visit';
  const isServed = b.record_type === 'served';
  const isBusiness = b.record_type === 'business';
  if (!isVisit && !isServed && !isBusiness) errors.push('Choose what to record: a project visit, people served or a business record.');
  if (!project) errors.push('Choose a project.');

  // A report can be from the past (sent late), but not from the future.
  const date = isoDate(b.entry_date);
  const dateOk = Boolean(date) && date.getTime() <= Date.now() + SLACK_MS && date.getUTCFullYear() >= 2020;
  if (!dateOk) errors.push('Enter the date of the visit or report.');
  // A bad date is already an error. Today's date only lets the remaining checks run, so staff see every
  // problem in one go.
  const entryDate = dateOk ? b.entry_date : new Date().toISOString().slice(0, 10);

  const row = {
    entry_id: entryId,
    project_id: project ? project.project_id : null,
    record_type: isVisit ? 'visit' : isBusiness ? 'business' : 'served',
    entry_date: entryDate,
    recorded_at: recordedTime(b.recorded_at),
    note: text(b.note, 2000) || null,
    extra_note: text(b.extra_note, 2000) || null,
    // Where they were, in words, when GPS could not be read. Office only:
    // it is not copied to a story row and no public page reads it.
    place_text: text(b.place_text, 200) || null,
  };

  // Location is optional. Only a real coordinate pair is kept.
  const lat = Number(b.latitude);
  const lng = Number(b.longitude);
  if (b.latitude != null && b.longitude != null && Math.abs(lat) <= 90 && Math.abs(lng) <= 180 && !(lat === 0 && lng === 0)) {
    row.latitude = Math.round(lat * 1e6) / 1e6;
    row.longitude = Math.round(lng * 1e6) / 1e6;
  }

  const newPeople = checkNewPeople(b.people_new, entryDate);
  const newWorkers = checkNewWorkers(b.workers_new);
  errors.push(...newPeople.errors, ...newWorkers.errors);
  // A person or worker may be named if the server already has them or this same report adds them.
  const peopleOk = new Set([...knownPeople, ...newPeople.rows.map((p) => p.person_id)]);
  const workersOk = new Set([...knownWorkers, ...newWorkers.rows.map((w) => w.worker_id)]);

  let people = [];
  let materials = [];
  let wages = [];

  if (isVisit) {
    row.entry_type = 'visit';
    if (VISIT_STATUSES[b.visit_status]) row.visit_status = b.visit_status;
    else errors.push('Choose how the project is doing: on track, needs attention or complete.');
    if (!row.note) errors.push('Write a short update about the visit.');

    // Monthly numbers turn the row into a business report, so the business
    // pages and the map read it with no change (services/results.js). The
    // app now asks for them on a Business record; a visit with them still
    // comes from phones on the earlier app and is accepted as before.
    if (b.monthly !== undefined && b.monthly !== null) {
      if (project && project.kind !== 'business') errors.push('Monthly numbers are only for a business.');
      checkMonthly(b.monthly, row, errors);
    }
  }

  if (isServed) {
    row.entry_type = 'people_served';
    if (b.served_mode === 'named') {
      row.served_mode = 'named';
      const given = list(b.people);
      const ids = [...new Set(given.map(uuid).filter(Boolean))];
      if (!ids.length) errors.push('Choose at least one person, or record a headcount.');
      if (ids.length > MAX_PEOPLE) errors.push(`A report can name up to ${MAX_PEOPLE} people. Save the rest on another report.`);
      if (given.some((p) => !uuid(p)) || ids.some((p) => !peopleOk.has(p))) errors.push(NOT_ON_LIST.person);
      people = ids;
      // The count on the row is how many names are on this record.
      row.people_served = ids.length;
    } else if (b.served_mode === 'headcount') {
      row.served_mode = 'headcount';
      row.people_served = between(b.headcount, 1, 100000, { whole: true });
      if (row.people_served === null) errors.push('Headcount must be a whole number from 1 to 100,000.');
    } else {
      errors.push('Choose named people or a headcount.');
    }

    if (b.activity_kind === 'service') {
      row.activity_kind = 'service';
      if (!row.note) errors.push('Describe the activity.');
    } else if (b.activity_kind === 'funded') {
      row.activity_kind = 'funded';
      if (project && project.pillar_slug === 'education') {
        // Education money is school fees or school supplies, one amount.
        if (SPENDING_TYPES[b.spending_type]) row.spending_type = b.spending_type;
        else errors.push('Choose school fees or school supplies.');
        const amount = between(b.amount, 0, MAX_MONEY, { above: true });
        if (amount === null) errors.push('Amount must be more than 0 and at most 100,000,000.');
        else row.amount = cents(amount);
        // School fees also feed "Tuition paid" on the public pages.
        if (row.spending_type === 'school_fees' && amount !== null) row.tuition_paid = row.amount;
      } else if (project) {
        // Wages, materials and other costs of running a business are not
        // help given to people. They go on a Business record, so they are
        // never stored on (or counted with) People Served.
        // Only a business has a Business record to point to.
        errors.push(project.kind === 'business'
          ? 'On this project, People Served can only record a service. Record wages, materials and other costs on a Business record.'
          : 'On this project, People Served can only record a service.');
      }
    } else {
      errors.push('Choose a service or funded support.');
    }
  }

  if (isBusiness) {
    // Anything about running a business: its monthly numbers, and wages,
    // materials and other costs. Only for a business project.
    if (project && project.kind !== 'business') errors.push('A business record is only for a business project.');
    // Why no public note: the map shows the newest approved note of a place,
    // and cost lines can name workers. Words on a Business record go in
    // extra_note, which only the office reads.
    row.note = null;
    // Without monthly numbers the row feeds no public figure, like a visit.
    row.entry_type = 'visit';
    const hasMonthly = b.monthly !== undefined && b.monthly !== null;
    if (hasMonthly) checkMonthly(b.monthly, row, errors);
    const costs = checkCosts(b, entryId, workersOk, errors);
    materials = costs.materials;
    wages = costs.wages;
    const hasCosts = list(b.materials).length > 0 || list(b.wages).length > 0;
    if (!hasMonthly && !hasCosts) errors.push('Add the monthly numbers or at least one cost.');
    if (hasCosts) {
      // Thirty rows at the row limits would not fit in the amount column.
      if (costs.total > MAX_MONEY) errors.push('The total is too large. Check the amounts.');
      else row.amount = costs.total;
    }
  }

  // "Share as a story" makes a second row with its own ID, reviewed on its
  // own, so approving a visit never publishes a story.
  let story = null;
  if (b.story !== undefined && b.story !== null) {
    const s = typeof b.story === 'object' ? b.story : {};
    const storyId = uuid(s.story_id);
    const title = text(s.title, 120);
    const storyText = text(s.text, 2000);
    const consentBy = text(s.consent_by, 120);
    if (!storyId || storyId === entryId) errors.push('The story has no valid ID. Remove the story and add it again.');
    if (!title) errors.push('Story title is required.');
    if (!storyText) errors.push('Write the story.');
    story = {
      row: { entry_id: storyId, project_id: row.project_id, entry_type: 'story', entry_date: entryDate, recorded_at: row.recorded_at, story_title: title, note: storyText, parent_entry_id: entryId, latitude: row.latitude, longitude: row.longitude },
      consent: consentBy ? { consent_given_by: consentBy, consent_recorded_at: entryDate } : null,
    };
  }

  return { errors: [...new Set(errors)], row, people, materials, wages, peopleNew: newPeople.rows, workersNew: newWorkers.rows, story };
}

// ---------------------------------------------------------------------------
// Corrections. When the phone holds a changed copy of a report the office
// already has, staff choose on the phone which version to keep, item by item.
// What they keep from the phone arrives here as a correction: a short list of
// changed items. It never overwrites the report. It waits in the Review Queue
// until an editor accepts or dismisses it.
//
// Only these items can be corrected. Each is one plain value on the report,
// so applying it cannot leave the report half-changed. The project, the people
// named and the spending rows are not on the list: the office changes those.
const CORRECTION_FIELDS = {
  entry_date: 'Date',
  visit_status: 'Status',
  note: 'Update',
  extra_note: 'Other notes',
  headcount: 'Headcount',
  amount: 'Amount (SBD)',
  monthly: 'Monthly numbers',
  location: 'Location',
  place_text: 'Place',
};

// Checks a correction against the report it is for. A Business record has
// no public note, no status and no headcount, so only its date, other notes,
// place, location and (where it has them) monthly numbers can be corrected.
//   entry: the field_entries row as it is now (any date columns are not read)
//   fields: what the phone sent, for example { note: '...', headcount: 20 }
// Returns { errors, fields, columns }: `fields` is the cleaned copy to store,
// `columns` is what accepting it would write to field_entries.
// The rules are the same as checkRecord's for the same items. It is run when
// the correction arrives and again when it is accepted, because the report
// may have been changed in between.
function checkCorrection(entry, fields) {
  const errors = [];
  const given = fields && typeof fields === 'object' && !Array.isArray(fields) ? fields : {};
  const keys = Object.keys(given);
  const clean = {};
  const columns = {};
  if (!entry || !entry.record_type) return { errors: ['This report cannot be changed from the phone. Tell the office what to change.'], fields: clean, columns };
  if (!keys.length) return { errors: ['The change is empty. Open the report and choose again.'], fields: clean, columns };
  const misfit = () => errors.push('This change does not fit the report the office has. Tell the office what to change.');

  for (const key of keys) {
    const value = given[key];
    // Why hasOwnProperty: a key such as "constructor" exists on every object and must not pass as a field.
    if (!Object.prototype.hasOwnProperty.call(CORRECTION_FIELDS, key)) { misfit(); continue; }

    if (key === 'entry_date') {
      const date = isoDate(value);
      if (!date || date.getTime() > Date.now() + SLACK_MS || date.getUTCFullYear() < 2020) errors.push('Enter the date of the visit or report.');
      else { clean.entry_date = value; columns.entry_date = value; }
    } else if (key === 'note') {
      const note = text(value, 2000);
      // A Business record keeps its words in extra_note only, never in the
      // note that can reach the public map.
      if (entry.record_type === 'business') { misfit(); continue; }
      // The same reports that need a note when they are first sent.
      const needed = entry.record_type === 'visit' || entry.activity_kind === 'service' || (entry.activity_kind === 'funded' && !entry.spending_type);
      if (!note && needed) errors.push(entry.record_type === 'visit' ? 'Write a short update about the visit.' : 'Describe the activity.');
      else { clean.note = note; columns.note = note || null; }
    } else if (key === 'extra_note' || key === 'place_text') {
      const words = text(value, key === 'place_text' ? 200 : 2000);
      clean[key] = words;
      columns[key] = words || null;
    } else if (key === 'visit_status') {
      if (entry.record_type !== 'visit') misfit();
      else if (!VISIT_STATUSES[value]) errors.push('Choose how the project is doing: on track, needs attention or complete.');
      else { clean.visit_status = value; columns.visit_status = value; }
    } else if (key === 'headcount') {
      const n = between(value, 1, 100000, { whole: true });
      if (entry.served_mode !== 'headcount') misfit();
      else if (n === null) errors.push('Headcount must be a whole number from 1 to 100,000.');
      else { clean.headcount = n; columns.people_served = n; }
    } else if (key === 'amount') {
      const amount = between(value, 0, MAX_MONEY, { above: true });
      // Only the single amount on an Education record. Any other total is
      // added up from its rows.
      if (!entry.spending_type) misfit();
      else if (amount === null) errors.push('Amount must be more than 0 and at most 100,000,000.');
      else {
        clean.amount = cents(amount);
        columns.amount = clean.amount;
        if (entry.spending_type === 'school_fees') columns.tuition_paid = clean.amount;
      }
    } else if (key === 'monthly') {
      const m = value && typeof value === 'object' ? value : {};
      const now = new Date();
      const match = typeof m.month === 'string' ? /^(\d{4})-(0[1-9]|1[0-2])$/.exec(m.month) : null;
      const monthOk = match && Number(match[1]) >= 2020 && Number(match[1]) * 12 + Number(match[2]) <= now.getUTCFullYear() * 12 + now.getUTCMonth() + 2;
      const workers = between(m.workers, 0, 10000, { whole: true });
      const hours = between(m.hours, 0, 1000000, { whole: true });
      const moneyIn = between(m.money_in, 0, MAX_MONEY);
      const moneyOut = between(m.money_out, 0, MAX_MONEY);
      // Only where the office's copy already has monthly numbers: adding or
      // removing them would change which public figure the report feeds.
      if (!['visit', 'business'].includes(entry.record_type) || entry.entry_type !== 'business_metrics') misfit();
      else if (!monthOk || workers === null || hours === null || moneyIn === null || moneyOut === null) errors.push('One of the monthly numbers looks wrong. Workers and hours are whole numbers.');
      else {
        clean.monthly = { month: m.month, workers, hours, money_in: cents(moneyIn), money_out: cents(moneyOut) };
        Object.assign(columns, { business_month: `${m.month}-01`, employees: workers, hours_worked: hours, monthly_revenue: cents(moneyIn), monthly_costs: cents(moneyOut) });
      }
    } else if (key === 'location') {
      // null takes the location off the report.
      if (value === null) { clean.location = null; columns.latitude = null; columns.longitude = null; continue; }
      const place = value && typeof value === 'object' ? value : {};
      const lat = Number(place.latitude);
      const lng = Number(place.longitude);
      if (place.latitude == null || place.longitude == null || !Number.isFinite(lat) || !Number.isFinite(lng) || Math.abs(lat) > 90 || Math.abs(lng) > 180 || (lat === 0 && lng === 0)) errors.push('The location could not be read. Add it again.');
      else {
        clean.location = { latitude: Math.round(lat * 1e6) / 1e6, longitude: Math.round(lng * 1e6) / 1e6 };
        columns.latitude = clean.location.latitude;
        columns.longitude = clean.location.longitude;
      }
    }
  }
  return { errors: [...new Set(errors)], fields: clean, columns };
}

module.exports = {
  ENTRY_TYPES, UUID, checkEntry, checkPhotoConsent, cleanJpeg, reencodeJpeg,
  RECORD_LABELS, VISIT_STATUSES, SPENDING_TYPES, checkRecord, checkNewPeople, checkNewWorkers, referencedIds,
  CORRECTION_FIELDS, checkCorrection,
};
