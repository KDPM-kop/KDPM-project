const nodemailer = require('nodemailer');

/**
 * Reusable email service over SMTP (Brevo).
 * Port 2525 is the default because Render's free plan blocks outgoing
 * traffic on 25, 465 and 587; Brevo accepts 2525 as well.
 */
const smtpHost = () => (process.env.BREVO_SMTP_HOST || 'smtp-relay.brevo.com').trim();
const smtpPort = () => parseInt(process.env.BREVO_SMTP_PORT, 10) || 2525;

// Create transporter (reusable)
let transporter = null;

const getTransporter = () => {
  if (!transporter) {
    transporter = nodemailer.createTransport({
      host: smtpHost(),
      port: smtpPort(),
      secure: smtpPort() === 465,
      auth: {
        user: (process.env.BREVO_SMTP_USER || '').trim(),
        pass: (process.env.BREVO_SMTP_PASS || '').trim(),
      },
      // Fail quickly instead of leaving the admin waiting (default: 2 minutes)
      connectionTimeout: 10000,
      greetingTimeout: 10000,
      socketTimeout: 20000,
    });
  }
  return transporter;
};

/** The mail server can't be used at all (so trying the next email is pointless). */
const isMailServerDown = (err) =>
  ['ETIMEDOUT', 'ESOCKET', 'ECONNECTION', 'ECONNREFUSED', 'EDNS', 'EAUTH'].includes(err && err.code);

/** Plain-words reason for the admin. Never includes the login or password. */
function describeEmailError(err) {
  const code = err && err.code;
  if (code === 'EAUTH' && /unauthorized ip/i.test(err.message)) {
    return 'Brevo blocked this server’s IP address. Add Render’s outbound IP ranges in Brevo under Security > Authorized IPs.';
  }
  if (code === 'EAUTH') {
    return 'The mail server rejected the login. Check BREVO_SMTP_USER and BREVO_SMTP_PASS.';
  }
  if (isMailServerDown(err)) {
    return [25, 465, 587].includes(smtpPort())
      ? `Could not reach the mail server. Port ${smtpPort()} is blocked on Render's free plan; set BREVO_SMTP_PORT to 2525.`
      : 'Could not reach the mail server. Check BREVO_SMTP_HOST and BREVO_SMTP_PORT.';
  }
  if (code === 'EENVELOPE') {
    return 'The mail server refused the sender or recipient address. Check EMAIL_FROM and the member’s email.';
  }
  return 'The mail server did not accept the email. See the server log for details.';
}

/** Startup check: connects and logs in without sending anything. */
async function checkEmailSetup() {
  try {
    await getTransporter().verify();
    console.log(`📧 Email ready (${smtpHost()}:${smtpPort()}).`);
    return true;
  } catch (err) {
    console.error(`❌ Email is not working: ${describeEmailError(err)} [${err.code || ''} ${err.message}]`);
    return false;
  }
}

/**
 * Send a generic email
 */
const sendEmail = async ({ to, subject, html }) => {
  const transport = getTransporter();

  const mailOptions = {
    from: `"APMKD" <${process.env.EMAIL_FROM || 'noreply@kdpm.org'}>`,
    to,
    subject,
    html,
  };

  const info = await transport.sendMail(mailOptions);
  console.log(`📧 Email sent to ${to}: ${info.messageId}`);
  return info;
};

// ---------- Shared APMKD email layout ----------

const NAVY = '#281e5d';
const MAGENTA = '#d11275';
const ORG = 'Association of Pathologists &amp; Microbiologists Kolhapur District';

const escapeHtml = (v) =>
  String(v ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');

const longDate = (d) =>
  new Date(d).toLocaleDateString('en-IN', { year: 'numeric', month: 'long', day: 'numeric' });

// Names are stored with "Dr." already, so use them as they are
const greeting = (member) =>
  `<p style="color: #333; font-size: 16px; margin: 0 0 16px;">Dear <strong>${escapeHtml(member.fullName)}</strong>,</p>`;

/**
 * Wrap content in the APMKD email frame.
 * `tone` colours the heading: navy (default), magenta, green or red.
 */
function layout({ heading, tone = NAVY, body }) {
  return `
    <div style="font-family: 'Segoe UI', Arial, sans-serif; max-width: 600px; margin: 0 auto; background: #f7f8fc; border-radius: 14px; overflow: hidden; border: 1px solid #e5e7ef;">
      <div style="background: linear-gradient(135deg, ${NAVY} 0%, #4a2a7a 65%, ${MAGENTA} 140%); padding: 28px 30px; text-align: center;">
        <div style="color: #ffffff; font-size: 26px; font-weight: 800; letter-spacing: 1px;">APMKD</div>
        <div style="color: rgba(255,255,255,0.8); font-size: 12px; margin-top: 4px;">${ORG}</div>
      </div>
      <div style="padding: 30px; background: #ffffff;">
        <h2 style="color: ${tone}; margin: 0 0 18px; font-size: 21px;">${heading}</h2>
        ${body}
        <p style="color: #94a3b8; font-size: 13px; margin: 26px 0 0;">For any questions, please contact the association office.</p>
      </div>
      <div style="background: ${NAVY}; padding: 16px; text-align: center;">
        <p style="color: rgba(255,255,255,0.75); margin: 0; font-size: 12px;">APMKD · C. S. No. 511 / K / 2 A, G - 3 Arihant Towers, Station Road, Kolhapur</p>
      </div>
    </div>`;
}

const para = (html) =>
  `<p style="color: #475569; font-size: 15px; line-height: 1.65; margin: 0 0 14px;">${html}</p>`;

const memberNo = (member) =>
  member.membershipNumber ? ` (Membership No. <strong>${member.membershipNumber}</strong>)` : '';

/**
 * Membership expiry reminder (sent from 30 days before the end date)
 */
const sendExpiryReminder = async (member) => {
  const html = layout({
    heading: 'Membership Renewal Reminder',
    tone: MAGENTA,
    body:
      greeting(member) +
      para(`This is a friendly reminder that your APMKD membership${memberNo(member)} will expire on <strong style="color: ${MAGENTA};">${longDate(member.membershipEndDate)}</strong>.`) +
      para('Please renew your membership to continue enjoying the benefits of the association.'),
  });

  return sendEmail({
    to: member.email,
    subject: 'Membership Renewal Reminder - APMKD',
    html,
  });
};

/**
 * Membership expired notification
 */
const sendExpiredNotification = async (member) => {
  const html = layout({
    heading: 'Membership Expired',
    tone: '#c0392b',
    body:
      greeting(member) +
      para(`Your APMKD membership${memberNo(member)} expired on <strong style="color: #c0392b;">${longDate(member.membershipEndDate)}</strong>.`) +
      para('Please renew at the earliest to restore your membership and benefits.'),
  });

  return sendEmail({
    to: member.email,
    subject: 'Membership Expired - APMKD',
    html,
  });
};

/**
 * Membership renewal confirmation
 */
const sendRenewalConfirmation = async (member) => {
  const row = (label, value) =>
    `<tr><td style="padding: 8px 0; color: #94a3b8;">${label}</td><td style="padding: 8px 0; color: #0f172a; font-weight: 600; text-align: right;">${value}</td></tr>`;
  const html = layout({
    heading: 'Membership Renewed',
    tone: '#16a34a',
    body:
      greeting(member) +
      para('Your APMKD membership has been renewed. Thank you for continuing to be a valued member!') +
      `<table style="width: 100%; border-collapse: collapse; margin: 8px 0 0; border-top: 1px solid #eee;">
        ${member.membershipNumber ? row('Membership No', member.membershipNumber) : ''}
        ${row('Start Date', longDate(member.membershipStartDate))}
        ${row('End Date', longDate(member.membershipEndDate))}
      </table>`,
  });

  return sendEmail({
    to: member.email,
    subject: 'Membership Renewed - APMKD',
    html,
  });
};

// Big call-to-action button (works in most email clients)
const button = (href, label) => `
  <div style="text-align: center; margin: 26px 0 18px;">
    <a href="${escapeHtml(href)}" style="display: inline-block; background: ${MAGENTA}; color: #ffffff; text-decoration: none; padding: 14px 30px; border-radius: 999px; font-weight: 700; font-size: 15px;">${label}</a>
  </div>
  <p style="color: #94a3b8; font-size: 12px; line-height: 1.6; margin: 0 0 6px;">If the button doesn't work, copy this link into your browser:<br>
    <a href="${escapeHtml(href)}" style="color: ${NAVY}; word-break: break-all;">${escapeHtml(href)}</a></p>`;

/**
 * "You are now a member — create your account" (sent on approval, and when
 * the admin resends it). `welcome: false` drops the welcome wording.
 */
const sendAccountInvite = async (member, link, { welcome = true, days = 7 } = {}) => {
  const validity =
    member.membershipType === 'Lifetime Membership'
      ? 'Your membership type is <strong>Lifetime Membership</strong>.'
      : member.membershipEndDate
        ? `Your membership is valid until <strong>${longDate(member.membershipEndDate)}</strong>.`
        : '';
  const body =
    greeting(member) +
    (welcome
      ? para(`You are now a member of <strong>APMKD</strong>${member.membershipNumber ? ` — your membership number is <strong>${member.membershipNumber}</strong>` : ''}. ${validity}`)
      : '') +
    para('Create your member account to log in, keep your profile up to date and view other members’ profiles in the member directory.') +
    button(link, 'Create your account') +
    para(`<span style="font-size: 13px; color: #94a3b8;">This link works once and expires in ${days} days. Your login email will be <strong>${escapeHtml(member.email)}</strong>.</span>`);

  return sendEmail({
    to: member.email,
    subject: welcome ? 'Welcome to APMKD — create your account' : 'Create your APMKD member account',
    html: layout({ heading: welcome ? 'Welcome to APMKD!' : 'Create your member account', body }),
  });
};

/**
 * Password reset link
 */
const sendPasswordReset = async (member, link, { hours = 2 } = {}) => {
  const body =
    greeting(member) +
    para('We received a request to reset the password of your APMKD member account.') +
    button(link, 'Choose a new password') +
    para(`<span style="font-size: 13px; color: #94a3b8;">This link works once and expires in ${hours} hours. If you didn’t ask for this, you can ignore this email — your password stays the same.</span>`);

  return sendEmail({
    to: member.email,
    subject: 'Reset your APMKD password',
    html: layout({ heading: 'Reset your password', body }),
  });
};

/**
 * Manual reminder from the admin panel: picks the right email for the
 * member's current status
 */
const sendManualReminder = async (member) => {
  const status = member.membershipStatus;
  if (status === 'expired') return sendExpiredNotification(member);
  if (status === 'pending_renewal') return sendExpiryReminder(member);

  const html = layout({
    heading: 'Membership Status',
    body:
      greeting(member) +
      para(`Your APMKD membership${memberNo(member)} is <strong style="color: #16a34a;">active</strong>${
        member.membershipType === 'Lifetime Membership'
          ? ' and is a <strong>Lifetime Membership</strong>, so it never expires'
          : member.membershipEndDate
            ? ` and valid until <strong>${longDate(member.membershipEndDate)}</strong>`
            : ''
      }.`) +
      para('Thank you for being a valued member!'),
  });

  return sendEmail({
    to: member.email,
    subject: 'Membership Status - APMKD',
    html,
  });
};

module.exports = {
  sendEmail,
  checkEmailSetup,
  describeEmailError,
  isMailServerDown,
  sendExpiryReminder,
  sendExpiredNotification,
  sendRenewalConfirmation,
  sendManualReminder,
  sendAccountInvite,
  sendPasswordReset,
};
