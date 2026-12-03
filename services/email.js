// Email for the inquiry form: an auto-reply to the person who wrote, and a
// notice to SRCA staff. Messages are plain text, so nothing a visitor types
// can inject markup, and fixed subjects keep visitor text out of headers.

const db = require('../db/knex');

// Why this default: an address at localhost can never pass SES_READY below, so a missing setting means emails are only logged.
const FROM = process.env.EMAIL_FROM || '"SR&C" <no-reply@localhost>';
// Until the CRM has owners (staff accounts), every new inquiry goes to one
// shared inbox. Left empty, no staff notice is sent.
const STAFF_INBOX = process.env.STAFF_NOTIFY_EMAIL || '';
const PRODUCTION = process.env.NODE_ENV === 'production';

// Real sending is switched on with EMAIL_PROVIDER=ses. It also needs a sender
// address that SES has verified. If that is missing the site keeps working and
// falls back to logging, and says why once at start-up, so a mistake in the
// settings cannot take the site down or stop an inquiry being saved.
const WANTS_SES = process.env.EMAIL_PROVIDER === 'ses';
// Beanstalk does not set AWS_REGION by itself. Everything SR&C runs is in
// us-east-2, so that is the region when the setting is left out.
const REGION = process.env.AWS_REGION || 'us-east-2';
const SES_READY = WANTS_SES && FROM.includes('@') && !FROM.includes('localhost');
if (WANTS_SES && !SES_READY) console.warn('EMAIL_PROVIDER is ses but EMAIL_FROM is not a real address: emails will only be logged.');
// Answers go to a mailbox a person reads. Left empty, they go to the sender.
const REPLY_TO = (process.env.EMAIL_REPLY_TO || '').trim();
// Staff emails carry links. PUBLIC_BASE_URL wins; SITE_URL is always set in production.
const siteBase = () => (process.env.PUBLIC_BASE_URL || process.env.SITE_URL || '').trim().replace(/\/+$/, '');

// True when a message handed to deliver() really goes to SES. Callers that
// write "sent" anywhere (a note, a screen) check this or deliver()'s answer.
const ready = () => SES_READY;

let ses; // the SES client, created on the first send so the app starts without the AWS SDK loading
// Lets a test script swap in a stand-in for SES so nothing reaches AWS. The app never calls this.
function useClientForTest(client) { ses = client; }

// Why: A short pause before the one retry. Long enough for a brief slow-down to pass, short enough that a staff page does not hang.
const RETRY_WAIT_MS = 400;
const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

// SES asks us to slow down, or had a passing fault. Worth one more try.
function worthRetrying(err) {
  const status = err && err.$metadata && err.$metadata.httpStatusCode;
  return Boolean(err) && (
    ['ThrottlingException', 'Throttling', 'TooManyRequestsException', 'TimeoutError'].includes(err.name) ||
    Boolean(err.$retryable && err.$retryable.throttling) ||
    status === 429 || status >= 500 ||
    ['ECONNRESET', 'ETIMEDOUT', 'EAI_AGAIN'].includes(err.code)
  );
}

// A plain reason for the log. It is built from the error's name only: the
// AWS message text can contain the recipient's address.
function whyItFailed(err) {
  const name = (err && err.name) || 'Error';
  if (name === 'MessageRejected') return 'SES refused the message. In the SES sandbox this means the recipient is not a verified address';
  if (name === 'MailFromDomainNotVerifiedException') return 'the sender domain is not verified in SES';
  if (name === 'AccountSuspendedException' || name === 'SendingPausedException') return 'sending is paused on the SES account';
  if (name === 'AccessDeniedException') return 'the server role is not allowed to call ses:SendEmail';
  if (name === 'CredentialsProviderError') return 'no AWS role or credentials were found';
  if (worthRetrying(err)) return 'SES was busy or out of reach, and a second try failed too';
  return 'SES returned an error';
}

// Every kind of email the site sends, in the words the Emails screen shows.
const KINDS = {
  auto_reply: 'Automatic reply to an inquiry',
  staff_notice: 'New inquiry notice to staff',
  owner_notice: 'Inquiry assigned to a staff member',
  staff_reply: 'Reply to an inquiry',
  account_setup: 'Account setup link',
  field_ready: 'Field account ready',
  lockout: 'Account locked notice',
  security_alert: 'Security alert',
  other: 'Other',
};

// One row in email_log for each attempt, read by the Emails screen
// (/admin/emails). Only the address, kind, subject and result are kept: the
// message text can hold a setup link or a private reply, so it is never
// stored. A failed write is logged and swallowed, because the email itself
// matters more than the record of it.
async function record({ to, subject, kind, inquiryId }, sent, reason) {
  // Why: Values are cut to a fixed length and an unknown kind becomes 'other', so an odd value cannot make the log write fail.
  const row = {
    to_address: String(to || '').slice(0, 254),
    kind: KINDS[kind] ? kind : 'other',
    subject: String(subject || '').replace(/\s+/g, ' ').slice(0, 200),
    inquiry_id: Number.isInteger(Number(inquiryId)) && Number(inquiryId) > 0 ? Number(inquiryId) : null,
    status: sent ? 'sent' : 'not_sent',
    reason: sent ? null : String(reason || '').slice(0, 200) || null,
  };
  try {
    await db('email_log').insert(row);
  } catch (err) {
    // 23503: the inquiry was deleted in the meantime. Keep the row without the link.
    if (err.code === '23503') return db('email_log').insert({ ...row, inquiry_id: null }).catch(() => console.error('[email] could not write to the email log'));
    console.error(`[email] could not write to the email log (${err.code || err.name})`);
  }
}

// The same reasons in words for the Emails screen, which charity staff read.
// Built from the error's name only, like whyItFailed().
function plainReason(err) {
  const name = (err && err.name) || 'Error';
  if (name === 'MessageRejected') return 'The mail service refused it. The address may not be approved yet.';
  if (name === 'MailFromDomainNotVerifiedException') return 'The sending address is not approved by the mail service.';
  if (name === 'AccountSuspendedException' || name === 'SendingPausedException') return 'Sending is paused on the mail account.';
  if (name === 'AccessDeniedException' || name === 'CredentialsProviderError') return 'The server is not allowed to send email.';
  if (worthRetrying(err)) return 'The mail service was busy. A second try also failed.';
  return 'The mail service returned an error.';
}

// The one place that talks to an email service. SES uses the credentials of
// the server's AWS role, so no key or password is kept here.
// Resolves to { sent: true } only when SES accepted the message, and to
// { sent: false } when email is off and the message was only logged. Throws
// when SES refused it, after logging why.
// `kind` (a key of KINDS) and `inquiryId` are for the email log only.
async function deliver({ to, subject, text, kind, inquiryId }) {
  const logged = { to, subject, kind, inquiryId };
  if (SES_READY) {
    const { SESv2Client, SendEmailCommand } = require('@aws-sdk/client-sesv2');
    // maxAttempts 1: the one retry below is the only retry, so a busy SES holds a staff page for under a second.
    ses = ses || new SESv2Client({ region: REGION, maxAttempts: 1 });
    const message = {
      FromEmailAddress: FROM,
      Destination: { ToAddresses: [to] },
      Content: { Simple: { Subject: { Data: subject, Charset: 'UTF-8' }, Body: { Text: { Data: text, Charset: 'UTF-8' } } } },
    };
    if (REPLY_TO) message.ReplyToAddresses = [REPLY_TO];
    try {
      try {
        await ses.send(new SendEmailCommand(message));
      } catch (err) {
        if (!worthRetrying(err)) throw err;
        console.warn(`[email] ${err.name}: trying once more`);
        await wait(RETRY_WAIT_MS);
        await ses.send(new SendEmailCommand(message));
      }
    } catch (err) {
      console.error(`[email] not sent: ${whyItFailed(err)} (${(err && err.name) || 'Error'})`);
      await record(logged, false, plainReason(err));
      throw err;
    }
    await record(logged, true);
    return { sent: true };
  }
  // No email service set up: write the message to the server log, enough to
  // check the wording. Server logs are kept by AWS and read by more people
  // than the CRM, so in production only the fact that a message would have
  // been sent is logged, never the visitor's address or words.
  await record(logged, false, 'Email is not switched on.');
  if (PRODUCTION) {
    console.log(`[email] not sent (no email service set up): "${subject}"`);
    return { sent: false };
  }
  console.log(`[email] from ${FROM} to ${to}
Subject: ${subject}

${text}
`);
  return { sent: false };
}

// The two automatic messages whose wording an admin can change on the Emails
// screen (/admin/emails/wording). The changed text is kept in site_settings
// under `key`; with nothing saved, `standard` is sent. Words in {braces} are
// filled in when the email is sent. `required` must stay in the text.
const WORDING = {
  auto_reply: {
    key: 'email_wording_auto_reply',
    label: 'Automatic reply to the person who wrote',
    fields: ['{name}'],
    required: [],
    standard:
      'Hello {name},\n\n' +
      'Thank you for writing to Solomon Rise & Care Association (SR&C). ' +
      'A member of our staff will reply within five working days.\n\n' +
      'This is an automatic message. You do not need to answer it.\n\n' +
      'Solomon Rise & Care Association',
  },
  owner_notice: {
    key: 'email_wording_owner_notice',
    label: 'Notice to the assigned staff member',
    fields: ['{staff name}', '{assigned by}', '{number}', '{link}'],
    required: ['{link}'],
    standard:
      'Hello {staff name},\n\n' +
      '{assigned by} assigned inquiry #{number} to you. Please reply to the person within five working days of when it arrived.\n\n' +
      'Open it in the staff site: {link}\n\n' +
      'Solomon Rise & Care Association',
  },
};

// The wording in use for each message above. Any problem reading the saved
// text (for example before the settings table exists) falls back to the
// standard wording, so an email is never held up by it.
async function wording() {
  const out = Object.fromEntries(Object.entries(WORDING).map(([name, w]) => [name, w.standard]));
  try {
    const rows = await db('site_settings').whereIn('key', Object.values(WORDING).map((w) => w.key)).select('key', 'value');
    for (const [name, w] of Object.entries(WORDING)) {
      const row = rows.find((r) => r.key === w.key);
      if (row && row.value.trim()) out[name] = row.value;
    }
  } catch (err) {
    console.error(`[email] saved wording could not be read (${err.code || err.name}); using the standard wording`);
  }
  return out;
}

// Puts the values into the {braces}. One pass over the text, so a value that
// itself contains braces (a visitor can type any name) is never filled in again.
const fill = (text, values) => text.replace(/\{([a-z ]+)\}/g, (whole, name) => (name in values ? String(values[name]) : whole));

// Builds the automatic reply to the person who wrote. Their name is the only thing of theirs in it.
function autoReply(inquiry, text = WORDING.auto_reply.standard) {
  return {
    to: inquiry.email,
    subject: 'We received your message to SR&C',
    text: fill(text, { name: inquiry.full_name }),
    kind: 'auto_reply',
    inquiryId: inquiry.inquiry_id,
  };
}

// Builds the notice to the shared staff inbox, with the inquiry number so staff can find it in the CRM.
function staffNotice(inquiry, typeLabel) {
  return {
    to: STAFF_INBOX,
    subject: 'New inquiry on the SR&C website',
    text:
      `New inquiry #${inquiry.inquiry_id}\n\n` +
      `From: ${inquiry.full_name} <${inquiry.email}>\n` +
      `Type: ${typeLabel}\n\n` +
      `${inquiry.message}\n`,
    kind: 'staff_notice',
    inquiryId: inquiry.inquiry_id,
  };
}

// A failed email must never lose the inquiry, which is already saved by the
// time this runs. Each message is sent on its own so one failure does not
// stop the other. Errors are logged for staff and swallowed.
async function sendInquiryEmails(inquiry, typeLabel) {
  const messages = [autoReply(inquiry, (await wording()).auto_reply)];
  if (STAFF_INBOX) messages.push(staffNotice(inquiry, typeLabel));
  for (const message of messages) {
    try {
      await deliver(message);
    } catch (err) {
      // An AWS error message can contain the address, so production logs only its name.
      console.error(`Email failed for inquiry ${inquiry.inquiry_id}${PRODUCTION ? `: ${err.name}` : ` to ${message.to}:`}`, PRODUCTION ? '' : err);
    }
  }
}

// Tell a staff member an inquiry has been given to them. The message names the
// inquiry and links to it but leaves out the visitor's words and address, so
// nothing private sits in a staff inbox. Never throws: a failed notice must
// not undo the assignment that was just saved.
async function sendOwnerNotice(owner, inquiry, assignedBy) {
  const link = `${siteBase()}/admin/inquiries/${inquiry.inquiry_id}`;
  try {
    await deliver({
      to: owner.email,
      subject: 'An SR&C inquiry was assigned to you',
      text: fill((await wording()).owner_notice, { 'staff name': owner.full_name, 'assigned by': assignedBy, number: inquiry.inquiry_id, link }),
      kind: 'owner_notice',
      inquiryId: inquiry.inquiry_id,
    });
  } catch (err) {
    console.error(`Owner notice failed for inquiry ${inquiry.inquiry_id}${PRODUCTION ? `: ${err.name}` : ':'}`, PRODUCTION ? '' : err);
  }
}

// Tell a staff member about their account. Two kinds:
//   setup_link:  the one-time address where they choose a password.
//   field_ready: their field app account exists. An admin gives them the
//                password in person or by phone; it is never put in an email.
// Never throws, so a failed email cannot undo the account that was just saved.
// Resolves to { sent: true } only when SES accepted the message.
async function sendAccountEmail({ to, fullName, kind, link } = {}) {
  // Why: Line breaks are taken out of the name, so it cannot add lines of its own to the message.
  const name = String(fullName || '').replace(/\s+/g, ' ').trim() || 'there';
  let message;
  // Why: A setup email without a real link is no use to anyone, so it is not sent.
  if (kind === 'setup_link' && /^https?:\/\//.test(String(link || ''))) {
    // Read here, not at the top: the accounts service is not needed to start email.
    const hours = require('./staffAccounts').SETUP_LINK_HOURS || 24;
    message = {
      subject: 'Set up your SR&C staff account',
      text:
        `Hello ${name},\n\n` +
        'An SR&C admin made a staff account for you. Open this link to choose your password:\n\n' +
        `${link}\n\n` +
        `The link works once and stops working after ${hours} hours. If it has stopped, ask an SR&C admin for a new one.\n\n` +
        'If you did not expect this, reply to this email and tell us.\n\n' +
        'Solomon Rise & Care Association',
    };
  } else if (kind === 'field_ready' && siteBase()) {
    message = {
      subject: 'Your SR&C field account is ready',
      text:
        `Hello ${name},\n\n` +
        'Your SR&C field app account is ready. Open the field app here:\n\n' +
        `${siteBase()}/field/\n\n` +
        `Sign in with this email address (${to}). An SR&C admin will give you the password.\n\n` +
        'Solomon Rise & Care Association',
    };
  }
  if (!to || !message) {
    console.error(`[email] account email not sent: nothing to send for kind "${kind}"`);
    return { sent: false };
  }
  try {
    const result = await deliver({ to, ...message, kind: kind === 'setup_link' ? 'account_setup' : 'field_ready' });
    return { sent: Boolean(result && result.sent) };
  } catch {
    return { sent: false }; // deliver() has already logged why.
  }
}

module.exports = { sendInquiryEmails, sendOwnerNotice, sendAccountEmail, deliver, ready, useClientForTest, KINDS, WORDING, wording };
