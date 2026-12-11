import { z } from 'zod';
import {
  assertNoHeaderInjection,
  escapeHtml,
  sanitizeEmailUrl,
  sanitizePlainText,
} from '../escape.js';

const passwordResetVariablesSchema = z
  .object({
    resetUrl: z.string().trim().min(1, 'resetUrl is required'),
    expiresInMinutes: z.number().int().positive().max(1440).default(30),
    recipientName: z.string().trim().min(1).max(120).optional(),
  })
  .strict();

function renderHtmlLayout({ title, bodyHtml, footerText }) {
  return [
    '<!DOCTYPE html>',
    '<html lang="en">',
    '<head>',
    '  <meta charset="utf-8">',
    '  <meta name="viewport" content="width=device-width, initial-scale=1.0">',
    `  <title>${escapeHtml(title)}</title>`,
    '</head>',
    '<body style="margin:0;padding:24px;background-color:#f8fafc;font-family:-apple-system,BlinkMacSystemFont,\'Segoe UI\',Roboto,sans-serif;color:#0f172a;">',
    '  <div style="max-width:560px;margin:0 auto;background-color:#ffffff;border:1px solid #e2e8f0;border-radius:8px;padding:32px;">',
    `    ${bodyHtml}`,
    '    <hr style="border:none;border-top:1px solid #e2e8f0;margin:24px 0;">',
    `    <p style="margin:0;font-size:12px;line-height:1.5;color:#64748b;">${escapeHtml(footerText)}</p>`,
    '  </div>',
    '</body>',
    '</html>',
  ].join('\n');
}

export const passwordResetTemplateV1 = Object.freeze({
  id: 'password-reset',
  version: 'v1',
  validate(variables) {
    return passwordResetVariablesSchema.parse(variables);
  },
  render(rawVariables) {
    const vars = passwordResetVariablesSchema.parse(rawVariables);
    const safeUrl = sanitizeEmailUrl(vars.resetUrl, {
      allowHttp: true,
      fieldName: 'resetUrl',
    });
    const expiresLabel = `${vars.expiresInMinutes} ${vars.expiresInMinutes === 1 ? 'minute' : 'minutes'}`;
    const subject = assertNoHeaderInjection('Reset your DevFlow password', 'subject');

    const greetingHtml = vars.recipientName
      ? `<p style="margin:0 0 16px;font-size:15px;line-height:1.6;">Hi ${escapeHtml(vars.recipientName)},</p>`
      : '';
    const greetingText = vars.recipientName
      ? `Hi ${sanitizePlainText(vars.recipientName)},\n\n`
      : '';

    const html = renderHtmlLayout({
      title: subject,
      bodyHtml: [
        '<h1 style="margin:0 0 16px;font-size:20px;line-height:1.3;color:#0f172a;">Reset your password</h1>',
        greetingHtml,
        '<p style="margin:0 0 16px;font-size:15px;line-height:1.6;">Use the link below to reset your DevFlow password.</p>',
        `<p style="margin:0 0 20px;"><a href="${escapeHtml(safeUrl)}" style="display:inline-block;padding:12px 20px;background-color:#2563eb;color:#ffffff;text-decoration:none;border-radius:6px;font-weight:600;">Reset password</a></p>`,
        `<p style="margin:0 0 12px;font-size:14px;line-height:1.6;color:#334155;">This link expires in ${escapeHtml(expiresLabel)}. If you did not request a password reset, you can safely ignore this email.</p>`,
        `<p style="margin:0;font-size:12px;line-height:1.5;color:#64748b;word-break:break-all;">Or copy and paste this URL into your browser:<br>${escapeHtml(safeUrl)}</p>`,
      ]
        .filter(Boolean)
        .join('\n    '),
      footerText: 'Sent by DevFlow. Do not share this link with anyone.',
    });

    const text = [
      `${greetingText}Use this link to reset your password.`,
      `It expires in ${expiresLabel}. If you did not request a reset, ignore this email.`,
      '',
      safeUrl,
    ].join('\n');

    return {
      templateId: 'password-reset',
      version: 'v1',
      subject,
      html,
      text,
    };
  },
});
