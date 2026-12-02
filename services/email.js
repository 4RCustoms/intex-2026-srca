// Email for the inquiry form: an auto-reply to the person who wrote, and a
// notice to SRCA staff. Messages are plain text, so nothing a visitor types
// can inject markup, and fixed subjects keep visitor text out of headers.

const FROM = process.env.EMAIL_FROM || '"SR&C" <no-reply@localhost>';
// Until the CRM has owners (staff accounts), every new inquiry goes to one
// shared inbox. Left empty, no staff notice is sent.
const STAFF_INBOX = process.env.STAFF_NOTIFY_EMAIL || '';
const PRODUCTION = process.env.NODE_ENV === 'production';

// Real sending is switched on with EMAIL_PROVIDER=ses. It also needs an AWS
// region and a sender address that SES has verified. If any of that is
// missing the site keeps working and falls back to logging, and says why once
// at start-up, so a mistake in the settings cannot take the site down or stop
// an inquiry being saved.
const WANTS_SES = process.env.EMAIL_PROVIDER === 'ses';
const SES_READY = WANTS_SES && Boolean(process.env.AWS_REGION) && !FROM.includes('localhost');
if (WANTS_SES && !SES_READY) console.warn('EMAIL_PROVIDER is ses but AWS_REGION or a real EMAIL_FROM is missing: emails will only be logged.');

let ses; // the SES client, created on the first send so the app starts without the AWS SDK loading

// The one place that talks to an email service. SES uses the credentials of
// the server's AWS role, so no key or password is kept here.
async function deliver({ to, subject, text }) {
  if (SES_READY) {
    const { SESv2Client, SendEmailCommand } = require('@aws-sdk/client-sesv2');
    ses = ses || new SESv2Client({ region: process.env.AWS_REGION });
    await ses.send(new SendEmailCommand({
      FromEmailAddress: FROM,
      Destination: { ToAddresses: [to] },
      Content: { Simple: { Subject: { Data: subject, Charset: 'UTF-8' }, Body: { Text: { Data: text, Charset: 'UTF-8' } } } },
    }));
    return;
  }
  // No email service set up: write the message to the server log, enough to
  // check the wording. Server logs are kept by AWS and read by more people
  // than the CRM, so in production only the fact that a message would have
  // been sent is logged, never the visitor's address or words.
  if (PRODUCTION) {
    console.log(`[email] not sent (no email service set up): "${subject}"`);
    return;
  }
  console.log(`[email] from ${FROM} to ${to}
Subject: ${subject}

${text}
`);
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
      'Solomon Rise & Care Association',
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
  const base = (process.env.PUBLIC_BASE_URL || '').replace(/\/$/, '');
  const link = `${base}/admin/inquiries/${inquiry.inquiry_id}`;
  try {
    await deliver({
      to: owner.email,
      subject: 'An SR&C inquiry was assigned to you',
      text:
        `Hello ${owner.full_name},

` +
        `${assignedBy} assigned inquiry #${inquiry.inquiry_id} to you. Please reply to the person within five working days of when it arrived.

` +
        `Open it in the staff site: ${link}

` +
        'Solomon Rise & Care Association',
    });
  } catch (err) {
    console.error(`Owner notice failed for inquiry ${inquiry.inquiry_id}${PRODUCTION ? `: ${err.name}` : ':'}`, PRODUCTION ? '' : err);
  }
}

module.exports = { sendInquiryEmails, sendOwnerNotice, deliver };
