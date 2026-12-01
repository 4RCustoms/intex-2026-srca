// Email for the inquiry form: an auto-reply to the person who wrote, and a
// notice to SR&C staff. Messages are plain text, so nothing a visitor types
// can inject markup, and fixed subjects keep visitor text out of headers.

const FROM = process.env.EMAIL_FROM || 'SR&C <no-reply@localhost>';
// Until the CRM has owners (staff accounts), every new inquiry goes to one
// shared inbox. Left empty, no staff notice is sent.
const STAFF_INBOX = process.env.STAFF_NOTIFY_EMAIL || '';

// The one place that talks to an email service. The service is not chosen
// yet (see README "Still open"), so for now a message is written to the
// server log, which is enough to check the wording. Replace the body of this
// function with the real send; the callers do not change.
async function deliver({ to, subject, text }) {
  console.log(`[email] from ${FROM} to ${to}\nSubject: ${subject}\n\n${text}\n`);
}

function autoReply(inquiry) {
  return {
    to: inquiry.email,
    subject: 'We received your message to SR&C',
    text:
      `Hello ${inquiry.full_name},\n\n` +
      'Thank you for writing to Solomon Rise & Care Association (SR&C). ' +
      'A member of our staff will reply within five working days.\n\n' +
      'This is an automatic message. You do not need to answer it.\n\n' +
      'SR&C',
  };
}

function staffNotice(inquiry, typeLabel) {
  return {
    to: STAFF_INBOX,
    subject: 'New inquiry on the SR&C website',
    text:
      `New inquiry #${inquiry.inquiry_id}\n\n` +
      `From: ${inquiry.full_name} <${inquiry.email}>\n` +
      `Type: ${typeLabel}\n\n` +
      `${inquiry.message}\n`,
  };
}

// A failed email must never lose the inquiry, which is already saved by the
// time this runs. Each message is sent on its own so one failure does not
// stop the other. Errors are logged for staff and swallowed.
async function sendInquiryEmails(inquiry, typeLabel) {
  const messages = [autoReply(inquiry)];
  if (STAFF_INBOX) messages.push(staffNotice(inquiry, typeLabel));
  for (const message of messages) {
    try {
      await deliver(message);
    } catch (err) {
      console.error(`Email to ${message.to} failed for inquiry ${inquiry.inquiry_id}:`, err);
    }
  }
}

module.exports = { sendInquiryEmails };
