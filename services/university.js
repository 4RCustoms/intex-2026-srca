// University project board: the choices, labels and checks shared by the
// public application form (routes/public/university.js) and the staff area
// (routes/admin/university.js), so the two can never disagree.

// The four things each reviewer scores from 1 to 5 (Kyle's admin-v2 design).
// `column` is the column in university_scores.
const CRITERIA = [
  { key: 'fit', column: 'fit_score', label: 'Fit with the need' },
  { key: 'feasibility', column: 'feasibility_score', label: 'Feasibility' },
  { key: 'skills', column: 'skills_score', label: 'Team skills' },
  { key: 'cost', column: 'cost_score', label: 'Cost and timeline' },
];
// Why worked out: adding a fifth criterion changes the maximum everywhere it is shown.
const MAX_TOTAL = CRITERIA.length * 5;

// Stored value -> the word staff see, and the pill colour class it borrows.
const APPLICATION_STATUS = {
  to_score: { label: 'To score', pill: 'new' },
  approved: { label: 'Approved', pill: 'partner_donor' },
  declined: { label: 'Not selected', pill: 'closed' },
  withdrawn: { label: 'Withdrawn', pill: 'closed' },
};
const PROBLEM_STATUS = {
  open: { label: 'Open', pill: 'partner_donor' },
  team_selected: { label: 'Team selected', pill: 'new' },
  closed: { label: 'Closed', pill: 'closed' },
};
const MILESTONE_STATUS = {
  planned: { label: 'Pending', pill: 'closed' },
  report_received: { label: 'Due', pill: 'new' },
  released: { label: 'Released', pill: 'partner_donor' },
};

// Why: every typed value is trimmed and cut to a set length before it is
// checked or saved, so an overlong value is never sent to the database.
const clean = (value, max) => String(value || '').trim().slice(0, max);

// US dollars, as the Giving screen shows gifts. Cents only when there are some.
const money = (cents) => '$' + (Number(cents || 0) / 100).toLocaleString('en-US', { minimumFractionDigits: Number(cents) % 100 ? 2 : 0, maximumFractionDigits: 2 });

// "1,500" or "1500.50" typed by staff -> whole cents, or null when it is not an amount.
// Why cents: money is kept as whole numbers so sums never pick up rounding
// errors. The cap catches a slipped decimal point or an extra zero.
const MAX_CENTS = 100000000; // $1,000,000
function parseAmount(text) {
  const value = String(text || '').replace(/[$,\s]/g, '');
  if (!/^\d{1,7}(\.\d{1,2})?$/.test(value)) return null;
  const cents = Math.round(Number(value) * 100);
  return cents > 0 && cents <= MAX_CENTS ? cents : null;
}

// YYYY-MM-DD that is a real day, or null.
// Why the round trip: JavaScript turns 2026-02-31 into 3 March without an
// error, so the date is written back out and compared with what was typed.
function parseDate(text) {
  const value = String(text || '').trim();
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return null;
  const date = new Date(`${value}T00:00:00Z`);
  return !Number.isNaN(date.getTime()) && date.toISOString().slice(0, 10) === value ? value : null;
}

// A web address part made from a title: "Low-cost filter" -> "low-cost-filter".
const slugify = (title) => String(title || '').toLowerCase().normalize('NFKD').replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 70);

// The public application form. Returns { values, errors }, errors keyed by
// field name in the order the questions appear.
function validateApplication(body) {
  const values = {
    team_name: clean(body.team_name, 160),
    university: clean(body.university, 160),
    contact_name: clean(body.contact_name, 120),
    // Why lower case: the contact is matched by email, so Name@x.org and name@x.org must be one person.
    contact_email: clean(body.contact_email, 254).toLowerCase(),
    members: clean(body.members, 2000),
    proposal: clean(body.proposal, 6000),
    consent_to_contact: body.consent_to_contact === 'on',
  };
  const errors = {};
  if (!values.team_name) errors.team_name = 'Enter a name for your team.';
  if (!values.university) errors.university = 'Enter your university.';
  if (!values.contact_name) errors.contact_name = 'Enter the name of the person we should write to.';
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(values.contact_email)) errors.contact_email = 'Enter an email address like name@example.com.';
  if (!values.members) errors.members = 'List who is on the team.';
  if (!values.proposal) errors.proposal = 'Tell us how your team would work on this problem.';
  // Why: the ticked box is the team's permission for SRCA to write back.
  // It must be exactly the checkbox value, so a missing field never counts as a yes.
  if (!values.consent_to_contact) errors.consent_to_contact = 'We need your consent before we can reply.';
  return { values, errors };
}

// One reviewer's four scores from a posted form. Null when any is missing or not 1 to 5.
// Why all or nothing: a half-filled row would make that reviewer's total
// look lower than the others and pull the average down.
function readScores(body) {
  const scores = {};
  for (const c of CRITERIA) {
    const n = Number(body[c.column]);
    if (!Number.isInteger(n) || n < 1 || n > 5) return null;
    scores[c.column] = n;
  }
  return scores;
}

// One reviewer's total. Added up here, never stored, so it cannot drift from the four scores.
const totalOf = (score) => CRITERIA.reduce((sum, c) => sum + Number(score[c.column] || 0), 0);

// Average of the reviewers' totals, to one decimal place. Null with no scores.
function averageTotal(scores) {
  if (!scores.length) return null;
  return Math.round((scores.reduce((sum, s) => sum + totalOf(s), 0) / scores.length) * 10) / 10;
}

// Average of one criterion across every reviewer, to one decimal place. Null with no scores.
// Why: A row that cannot be scored (decided, or a viewer looking) shows the team's averages,
// so the Scoring tab is not blank for anyone who has not scored it themselves.
function criterionAverage(scores, column) {
  if (!scores.length) return null;
  return Math.round((scores.reduce((sum, s) => sum + Number(s[column] || 0), 0) / scores.length) * 10) / 10;
}

module.exports = {
  CRITERIA, MAX_TOTAL, APPLICATION_STATUS, PROBLEM_STATUS, MILESTONE_STATUS,
  clean, money, parseAmount, parseDate, slugify, validateApplication, readScores, totalOf, averageTotal, criterionAverage,
};
