import nodemailer from 'nodemailer';

export async function deliverPasswordResetEmail({ to, resetUrl }) {
  const host = process.env.SMTP_HOST;
  if (!host) {
    throw new Error('Password reset email delivery is not configured');
  }

  const from = process.env.MAIL_FROM;
  if (!from) {
    throw new Error('MAIL_FROM is not configured');
  }

  const username = process.env.SMTP_USER;
  const password = process.env.SMTP_PASSWORD;
  if (Boolean(username) !== Boolean(password)) {
    throw new Error('SMTP_USER and SMTP_PASSWORD must be configured together');
  }

  const transport = nodemailer.createTransport({
    host,
    port: Number(process.env.SMTP_PORT || 587),
    secure: process.env.SMTP_SECURE === 'true',
    connectionTimeout: 10000,
    greetingTimeout: 10000,
    socketTimeout: 15000,
    ...(username ? { auth: { user: username, pass: password } } : {}),
  });

  await transport.sendMail({
    from,
    to,
    subject: 'Reset your DevFlow password',
    text: [
      'Use this link to reset your password.',
      'It expires in 30 minutes. If you did not request a reset, ignore this email.',
      '',
      resetUrl,
    ].join('\n'),
  });

  return true;
}
