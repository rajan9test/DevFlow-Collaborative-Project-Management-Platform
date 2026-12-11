import nodemailer from 'nodemailer';
import {
  EmailConfigurationError,
  classifyProviderError,
} from '../errors.js';
import {
  assertNoHeaderInjection,
  sanitizeEmailHeaders,
  validateEmailAddress,
} from '../escape.js';

/**
 * Creates a Nodemailer-backed SMTP email provider adapter.
 */
export function createSmtpEmailProvider({
  host,
  port = 587,
  secure = false,
  user,
  password,
  createTransport = nodemailer.createTransport,
  connectionTimeout = 10000,
  greetingTimeout = 10000,
  socketTimeout = 15000,
} = {}) {
  const normalizedHost = typeof host === 'string' ? host.trim() : '';
  if (!normalizedHost) {
    throw new EmailConfigurationError('SMTP_HOST is not configured', {
      code: 'EMAIL_SMTP_HOST_MISSING',
      provider: 'smtp',
    });
  }

  const hasUser = typeof user === 'string' && user.length > 0;
  const hasPassword = typeof password === 'string' && password.length > 0;
  if (hasUser !== hasPassword) {
    throw new EmailConfigurationError(
      'SMTP_USER and SMTP_PASSWORD must be configured together',
      {
        code: 'EMAIL_SMTP_AUTH_INCOMPLETE',
        provider: 'smtp',
      },
    );
  }

  const parsedPort = Number(port);
  if (!Number.isInteger(parsedPort) || parsedPort < 1 || parsedPort > 65535) {
    throw new EmailConfigurationError('SMTP_PORT must be an integer between 1 and 65535', {
      code: 'EMAIL_SMTP_PORT_INVALID',
      provider: 'smtp',
    });
  }

  const transport = createTransport({
    host: normalizedHost,
    port: parsedPort,
    secure: Boolean(secure),
    connectionTimeout,
    greetingTimeout,
    socketTimeout,
    ...(hasUser ? { auth: { user, pass: password } } : {}),
  });

  async function send({ to, from, subject, html, text, headers }) {
    const safeTo = validateEmailAddress(to, 'to');
    const safeFrom = validateEmailAddress(from, 'from');
    const safeSubject = assertNoHeaderInjection(subject, 'subject');
    const safeHeaders = sanitizeEmailHeaders(headers);

    try {
      const info = await transport.sendMail({
        from: safeFrom,
        to: safeTo,
        subject: safeSubject,
        ...(html !== undefined ? { html } : {}),
        ...(text !== undefined ? { text } : {}),
        ...(safeHeaders ? { headers: safeHeaders } : {}),
      });

      return {
        provider: 'smtp',
        messageId: info?.messageId ?? null,
        accepted: Array.isArray(info?.accepted) ? info.accepted : [],
        rejected: Array.isArray(info?.rejected) ? info.rejected : [],
      };
    } catch (error) {
      throw classifyProviderError(error, { provider: 'smtp' });
    }
  }

  async function close() {
    if (typeof transport?.close === 'function') {
      await transport.close();
    }
  }

  return {
    name: 'smtp',
    send,
    close,
  };
}
