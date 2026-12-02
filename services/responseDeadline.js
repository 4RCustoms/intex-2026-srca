// The five-business-day reply rule. The thank-you page promises "a reply
// within five working days", so an inquiry that nobody has answered by then
// is flagged for staff.
//
// Working days are Monday to Friday by UTC date. There is no holiday calendar:
// staff are in different countries, so there is no single calendar to use.
const db = require('../db/knex');

const WORKING_DAYS = 5;
const DAY_MS = 24 * 60 * 60 * 1000;
const isWeekday = (d) => d.getUTCDay() % 6 !== 0; // 0 is Sunday and 6 is Saturday

// The last day a reply is due: the fifth working day after the day the
// inquiry arrived. Returned as midnight UTC at the start of that day.
function dueDate(createdAt) {
  const d = new Date(createdAt);
  d.setUTCHours(0, 0, 0, 0);
  for (let counted = 0; counted < WORKING_DAYS;) {
    d.setUTCDate(d.getUTCDate() + 1);
    if (isWeekday(d)) counted += 1;
  }
  return d;
}

// Overdue means the due day has ended and the inquiry is still "New". Moving
// an inquiry past New is how staff record a first response, so it is the
// rule's only input; archived inquiries are never flagged.
function isOverdue(inquiry, now = new Date()) {
  return inquiry.status === 'new' && !inquiry.archived_at && now.getTime() >= dueDate(inquiry.created_at).getTime() + DAY_MS;
}

// Keys of the overdue inquiries. Only unanswered ones are read, which is a
// short list, so the rule above is applied here in one place rather than
// repeated as date arithmetic in SQL.
async function overdueIds(now = new Date()) {
  const waiting = await db('inquiries').where({ status: 'new' }).whereNull('archived_at').select('inquiry_id', 'status', 'created_at');
  return waiting.filter((row) => isOverdue(row, now)).map((row) => row.inquiry_id);
}

module.exports = { WORKING_DAYS, dueDate, isOverdue, overdueIds };
