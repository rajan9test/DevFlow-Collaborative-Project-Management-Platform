import {
  EMAIL_ERROR_CATEGORIES,
  EmailConfigurationError,
  EmailProviderError,
  classifyProviderError,
} from '../errors.js';
import {
  assertNoHeaderInjection,
  sanitizeEmailHeaders,
  validateEmailAddress,
} from '../escape.js';

/**
 * In-memory fake email provider for unit and integration tests.
 * Records delivered messages and supports simulated transient, permanent, and configuration failures.
 */
export function createFakeEmailProvider({ clock = () => new Date() } = {}) {
  const sentMessages = [];
  const queuedFailures = [];

  function queueFailure(failure) {
    queuedFailures.push(failure);
  }

  function buildSimulatedError(spec) {
    if (spec instanceof Error) {
      return classifyProviderError(spec, { provider: 'fake' });
    }

    if (typeof spec === 'function') {
      return spec();
    }

    const category = spec?.category ?? EMAIL_ERROR_CATEGORIES.TRANSIENT;
    if (category === EMAIL_ERROR_CATEGORIES.CONFIGURATION) {
      return new EmailConfigurationError(
        spec?.message || 'Simulated email configuration error',
        {
          code: spec?.code || 'EMAIL_SIMULATED_CONFIG_ERROR',
          provider: 'fake',
        },
      );
    }

    return new EmailProviderError(
      spec?.message || `Simulated ${category} email provider failure`,
      {
        code:
          spec?.code ||
          (category === EMAIL_ERROR_CATEGORIES.PERMANENT
            ? 'EMAIL_PROVIDER_REJECTED'
            : 'EMAIL_PROVIDER_TRANSIENT'),
        category,
        retryable: category === EMAIL_ERROR_CATEGORIES.TRANSIENT,
        provider: 'fake',
        providerCode: spec?.providerCode ?? null,
        responseCode: spec?.responseCode ?? null,
      },
    );
  }

  async function send({ to, from, subject, html, text, headers }) {
    const safeTo = validateEmailAddress(to, 'to');
    const safeFrom = validateEmailAddress(from, 'from');
    const safeSubject = assertNoHeaderInjection(subject, 'subject');
    const safeHeaders = sanitizeEmailHeaders(headers);

    if (queuedFailures.length > 0) {
      const nextFailure = queuedFailures.shift();
      throw buildSimulatedError(nextFailure);
    }

    const messageId = `fake-${sentMessages.length + 1}@devflow.test`;
    const record = {
      provider: 'fake',
      messageId,
      to: safeTo,
      from: safeFrom,
      subject: safeSubject,
      html: html ?? null,
      text: text ?? null,
      headers: safeHeaders ? { ...safeHeaders } : null,
      sentAt: clock().toISOString(),
    };

    sentMessages.push(record);

    return {
      provider: 'fake',
      messageId,
      accepted: [safeTo],
      rejected: [],
    };
  }

  function getSentMessages() {
    return sentMessages.map((msg) => ({ ...msg }));
  }

  function clear() {
    sentMessages.length = 0;
    queuedFailures.length = 0;
  }

  async function close() {}

  return {
    name: 'fake',
    send,
    close,
    queueFailure,
    getSentMessages,
    clear,
  };
}
