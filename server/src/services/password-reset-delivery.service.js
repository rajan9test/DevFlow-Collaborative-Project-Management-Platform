import { createEmailServiceFromEnv } from './email.service.js';

/**
 * Delivers a password-reset email via the centralized email service.
 * Preserves the legacy deliverPasswordResetEmail({ to, resetUrl }) contract.
 */
export async function deliverPasswordResetEmail(
  { to, resetUrl, expiresInMinutes, recipientName },
  { emailService } = {},
) {
  const activeEmailService = emailService ?? createEmailServiceFromEnv();

  await activeEmailService.sendTemplate({
    to,
    templateId: 'password-reset',
    variables: {
      resetUrl,
      ...(expiresInMinutes !== undefined ? { expiresInMinutes } : {}),
      ...(recipientName !== undefined ? { recipientName } : {}),
    },
  });

  return true;
}
