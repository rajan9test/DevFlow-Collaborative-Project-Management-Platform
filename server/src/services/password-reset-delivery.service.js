import nodemailer from 'nodemailer';

export async function deliverPasswordResetEmail({ to, resetUrl }) {
  const host = process.env.SMTP_HOST;
  if (!host) {
    if (process.env.NODE_ENV === 'development') return false;
    throw new Error('Password reset email delivery is not configured');
  }

  const from = process.env.MAIL_FROM;
  if (!from) throw new Error('MAIL_FROM is not configured');

  const transport = nodemailer.createTransport({
    host,
    port: Number(process.env.SMTP_PORT || 587),
    secure: process.env.SMTP_SECURE === 'true',
    ...(process.env.SMTP_USER ? {
      auth: { user: process.env.SMTP_USER, pass: process.env.SMTP_PASSWORD || '' }
    } : {})
  });

  await transport.sendMail({
    from,
    to,
    subject: 'Reset your DevFlow password',
    text: `Use this link to reset your password. It expires in 30 minutes. If you did not request a reset, ignore this email.\n\n${resetUrl}`
  });
  return true;
}
