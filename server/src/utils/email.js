import nodemailer from 'nodemailer';

let transporter;

function getTransporter() {
  if (transporter) return transporter;
  if (!process.env.SMTP_HOST) return null;

  transporter = nodemailer.createTransport({
    host: process.env.SMTP_HOST,
    port: Number(process.env.SMTP_PORT) || 587,
    secure: Number(process.env.SMTP_PORT) === 465,
    auth: process.env.SMTP_USER ? { user: process.env.SMTP_USER, pass: process.env.SMTP_PASS } : undefined,
  });
  return transporter;
}

async function sendMail({ to, subject, html, text }) {
  const t = getTransporter();

  if (!t) {
    // Dev fallback so the whole flow is testable without configuring SMTP.
    console.log('\n--- Email (SMTP not configured, logging instead) ---');
    console.log(`To: ${to}\nSubject: ${subject}\n\n${text}`);
    console.log('-----------------------------------------------------\n');
    return;
  }

  await t.sendMail({
    from: process.env.SMTP_FROM || 'no-reply@example.com',
    to,
    subject,
    html,
    text,
  });
}

export async function sendVerificationEmail(to, rawToken) {
  const url = `${process.env.CLIENT_URL}/verify-email/${rawToken}`;
  await sendMail({
    to,
    subject: 'Verify your email address',
    text: `Welcome! Verify your email by visiting: ${url}\n\nThis link expires in ${process.env.EMAIL_VERIFICATION_EXPIRES_MIN || 1440} minutes.`,
    html: `<p>Welcome! Please verify your email address by clicking the link below:</p>
           <p><a href="${url}">${url}</a></p>
           <p>This link expires in ${process.env.EMAIL_VERIFICATION_EXPIRES_MIN || 1440} minutes.</p>`,
  });
}

export async function sendPasswordResetEmail(to, rawToken) {
  const url = `${process.env.CLIENT_URL}/reset-password/${rawToken}`;
  await sendMail({
    to,
    subject: 'Reset your password',
    text: `You requested a password reset. Visit this link to choose a new password: ${url}\n\nThis link expires in ${process.env.PASSWORD_RESET_EXPIRES_MIN || 30} minutes. If you did not request this, you can ignore this email.`,
    html: `<p>You requested a password reset. Click the link below to choose a new password:</p>
           <p><a href="${url}">${url}</a></p>
           <p>This link expires in ${process.env.PASSWORD_RESET_EXPIRES_MIN || 30} minutes. If you did not request this, you can safely ignore this email.</p>`,
  });
}
