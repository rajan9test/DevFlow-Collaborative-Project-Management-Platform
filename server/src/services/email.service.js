import { logger as defaultLogger, redactSensitive } from '../utils/logger.js';
import {
  EmailConfigurationError,
  classifyProviderError,
  formatSafeEmailError,
} from '../email/errors.js';
import {
  assertNoHeaderInjection,
  sanitizeEmailHeaders,
  validateEmailAddress,
} from '../email/escape.js';
import { defaultTemplateRegistry } from '../email/templates/registry.js';
import { createSmtpEmailProvider } from '../email/providers/smtp.provider.js';
import { createFakeEmailProvider } from '../email/providers/fake.provider.js';

/**
 * Resolves an email provider instance from validated or raw environment configuration.
 * Returns null when SMTP is not configured so non-email environments can start cleanly.
 */
export function resolveEmailConfig(rawEnv = process.env) {
  const providerType = typeof rawEnv.EMAIL_PROVIDER === 'string' && rawEnv.EMAIL_PROVIDER.trim()
    ? rawEnv.EMAIL_PROVIDER.trim().toLowerCase()
    : 'smtp';

  const from = typeof rawEnv.MAIL_FROM === 'string' && rawEnv.MAIL_FROM.trim()
    ? rawEnv.MAIL_FROM.trim()
    : undefined;

  const host = typeof rawEnv.SMTP_HOST === 'string' && rawEnv.SMTP_HOST.trim()
    ? rawEnv.SMTP_HOST.trim()
    : undefined;

  const port = rawEnv.SMTP_PORT !== undefined && String(rawEnv.SMTP_PORT).trim() !== ''
    ? Number(rawEnv.SMTP_PORT)
    : 587;

  const secure = rawEnv.SMTP_SECURE === true || rawEnv.SMTP_SECURE === 'true';
  const user = typeof rawEnv.SMTP_USER === 'string' && rawEnv.SMTP_USER.length > 0
    ? rawEnv.SMTP_USER
    : undefined;
  const password = typeof rawEnv.SMTP_PASSWORD === 'string' && rawEnv.SMTP_PASSWORD.length > 0
    ? rawEnv.SMTP_PASSWORD
    : undefined;

  return {
    providerType,
    from,
    smtp: {
      host,
      port,
      secure,
      user,
      password,
    },
  };
}

/**
 * Creates a centralized, provider-independent transactional email service.
 */
export function createEmailService({
  provider,
  from,
  templateRegistry = defaultTemplateRegistry,
  logger = defaultLogger,
} = {}) {
  function requireProvider() {
    if (!provider || typeof provider.send !== 'function') {
      throw new EmailConfigurationError('Email provider is not configured', {
        code: 'EMAIL_PROVIDER_NOT_CONFIGURED',
      });
    }
    return provider;
  }

  function resolveSender(overrideFrom) {
    const candidate = overrideFrom ?? from;
    if (typeof candidate !== 'string' || candidate.trim().length === 0) {
      throw new EmailConfigurationError('MAIL_FROM is not configured', {
        code: 'EMAIL_FROM_MISSING',
        provider: provider?.name ?? null,
      });
    }
    return validateEmailAddress(candidate, 'from');
  }

  async function sendRaw({ to, from: overrideFrom, subject, html, text, headers }) {
    const activeProvider = requireProvider();
    const safeFrom = resolveSender(overrideFrom);
    const safeTo = validateEmailAddress(to, 'to');
    const safeSubject = assertNoHeaderInjection(subject, 'subject');
    const safeHeaders = sanitizeEmailHeaders(headers);

    try {
      const result = await activeProvider.send({
        to: safeTo,
        from: safeFrom,
        subject: safeSubject,
        html,
        text,
        headers: safeHeaders,
      });

      logger.info(
        'Transactional email delivered',
        redactSensitive({
          provider: result?.provider || activeProvider.name || 'unknown',
          messageId: result?.messageId ?? null,
        }),
      );

      return result;
    } catch (error) {
      const classified = classifyProviderError(error, {
        provider: activeProvider.name || 'unknown',
      });

      logger.error('Transactional email delivery failed', formatSafeEmailError(classified));
      throw classified;
    }
  }

  async function sendTemplate({
    to,
    templateId,
    version,
    variables = {},
    from: overrideFrom,
    headers,
  }) {
    const rendered = templateRegistry.render(templateId, variables, { version });

    const result = await sendRaw({
      to,
      from: overrideFrom,
      subject: rendered.subject,
      html: rendered.html,
      text: rendered.text,
      headers,
    });

    return {
      ...result,
      templateId: rendered.templateId,
      version: rendered.version,
    };
  }

  async function close() {
    if (typeof provider?.close === 'function') {
      await provider.close();
    }
  }

  return {
    sendRaw,
    sendTemplate,
    renderTemplate: (templateId, variables, options) =>
      templateRegistry.render(templateId, variables, options),
    close,
  };
}

/**
 * Builds an email service from environment variables, throwing EmailConfigurationError
 * only when delivery is attempted without required configuration.
 */
export function createEmailServiceFromEnv({
  rawEnv = process.env,
  templateRegistry = defaultTemplateRegistry,
  logger = defaultLogger,
} = {}) {
  const config = resolveEmailConfig(rawEnv);

  if (config.providerType === 'fake') {
    return createEmailService({
      provider: createFakeEmailProvider(),
      from: config.from || 'no-reply@devflow.test',
      templateRegistry,
      logger,
    });
  }

  if (config.providerType !== 'smtp') {
    const invalidProvider = {
      name: config.providerType,
      async send() {
        throw new EmailConfigurationError(
          `Unsupported EMAIL_PROVIDER: ${config.providerType}`,
          { code: 'EMAIL_PROVIDER_UNSUPPORTED', provider: config.providerType },
        );
      },
    };
    return createEmailService({
      provider: invalidProvider,
      from: config.from,
      templateRegistry,
      logger,
    });
  }

  if (!config.smtp.host) {
    return createEmailService({
      provider: null,
      from: config.from,
      templateRegistry,
      logger,
    });
  }

  const provider = createSmtpEmailProvider(config.smtp);
  return createEmailService({
    provider,
    from: config.from,
    templateRegistry,
    logger,
  });
}
