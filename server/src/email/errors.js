import { redactSensitive, redactString } from '../utils/logger.js';

export const EMAIL_ERROR_CATEGORIES = Object.freeze({
  TRANSIENT: 'transient',
  PERMANENT: 'permanent',
  CONFIGURATION: 'configuration',
});

const TRANSIENT_ERROR_CODES = new Set([
  'ETIMEDOUT',
  'ECONNRESET',
  'ECONNREFUSED',
  'ECONNABORTED',
  'EPIPE',
  'EAI_AGAIN',
  'ENOTFOUND',
  'ENETUNREACH',
  'EHOSTUNREACH',
  'ESOCKET',
  'EMFILE',
]);

const CONFIGURATION_ERROR_CODES = new Set(['EAUTH']);

const PERMANENT_ERROR_CODES = new Set(['EENVELOPE', 'EMESSAGE']);

/**
 * Base error for all transactional email failures.
 */
export class EmailError extends Error {
  constructor(
    message,
    {
      code = 'EMAIL_ERROR',
      category = EMAIL_ERROR_CATEGORIES.PERMANENT,
      retryable = false,
      provider = null,
    } = {},
  ) {
    super(redactString(String(message || 'Email operation failed')));
    this.name = this.constructor.name;
    this.code = code;
    this.category = category;
    this.retryable = Boolean(retryable);
    this.provider = provider;
  }
}

/**
 * Raised when template lookup, variable validation, or URL/header sanitization fails.
 */
export class EmailTemplateError extends EmailError {
  constructor(message, { code = 'EMAIL_TEMPLATE_ERROR', field = null } = {}) {
    super(message, {
      code,
      category: EMAIL_ERROR_CATEGORIES.PERMANENT,
      retryable: false,
    });
    this.field = field;
  }
}

/**
 * Raised when required email provider or sender configuration is missing or invalid.
 */
export class EmailConfigurationError extends EmailError {
  constructor(message, { code = 'EMAIL_NOT_CONFIGURED', provider = null } = {}) {
    super(message, {
      code,
      category: EMAIL_ERROR_CATEGORIES.CONFIGURATION,
      retryable: false,
      provider,
    });
  }
}

/**
 * Raised when an email provider fails to accept or deliver a message.
 */
export class EmailProviderError extends EmailError {
  constructor(
    message,
    {
      code = 'EMAIL_PROVIDER_ERROR',
      category = EMAIL_ERROR_CATEGORIES.TRANSIENT,
      retryable = category === EMAIL_ERROR_CATEGORIES.TRANSIENT,
      provider = 'unknown',
      providerCode = null,
      responseCode = null,
    } = {},
  ) {
    super(message, {
      code,
      category,
      retryable,
      provider,
    });
    this.providerCode = providerCode;
    this.responseCode = responseCode;
  }
}

function extractResponseCode(error) {
  const raw = error?.responseCode ?? error?.statusCode ?? error?.status;
  const parsed = Number(raw);
  return Number.isInteger(parsed) && parsed >= 100 && parsed <= 599 ? parsed : null;
}

/**
 * Classifies an arbitrary provider/transport error into transient, permanent, or configuration
 * without exposing credentials or raw transport secrets.
 */
export function classifyProviderError(error, { provider = 'unknown' } = {}) {
  if (error instanceof EmailError) {
    return error;
  }

  const rawCode = typeof error?.code === 'string' ? error.code.toUpperCase() : null;
  const responseCode = extractResponseCode(error);
  const command = typeof error?.command === 'string' ? error.command.toUpperCase() : null;

  let category = EMAIL_ERROR_CATEGORIES.TRANSIENT;
  let code = 'EMAIL_PROVIDER_TRANSIENT';

  if (
    CONFIGURATION_ERROR_CODES.has(rawCode) ||
    command === 'AUTH' ||
    responseCode === 535 ||
    responseCode === 534
  ) {
    category = EMAIL_ERROR_CATEGORIES.CONFIGURATION;
    code = 'EMAIL_PROVIDER_AUTH_FAILED';
  } else if (PERMANENT_ERROR_CODES.has(rawCode) || (responseCode !== null && responseCode >= 500 && responseCode < 600)) {
    category = EMAIL_ERROR_CATEGORIES.PERMANENT;
    code = 'EMAIL_PROVIDER_REJECTED';
  } else if (TRANSIENT_ERROR_CODES.has(rawCode) || (responseCode !== null && responseCode >= 400 && responseCode < 500)) {
    category = EMAIL_ERROR_CATEGORIES.TRANSIENT;
    code = 'EMAIL_PROVIDER_TRANSIENT';
  } else if (error?.name === 'TypeError' || error?.name === 'RangeError') {
    category = EMAIL_ERROR_CATEGORIES.PERMANENT;
    code = 'EMAIL_PROVIDER_INVALID_INPUT';
  }

  const safeDetail = redactString(
    typeof error?.message === 'string' && error.message.length > 0
      ? error.message
      : 'Email provider request failed',
  );

  return new EmailProviderError(
    `Email delivery failed (${category}): ${safeDetail}`,
    {
      code,
      category,
      retryable: category === EMAIL_ERROR_CATEGORIES.TRANSIENT,
      provider,
      providerCode: rawCode,
      responseCode,
    },
  );
}

/**
 * Produces a secret-safe error summary suitable for structured logging.
 */
export function formatSafeEmailError(error) {
  if (!error) return { message: 'Unknown email error' };

  return redactSensitive({
    name: error.name || 'Error',
    code: error.code || 'EMAIL_ERROR',
    category: error.category || EMAIL_ERROR_CATEGORIES.TRANSIENT,
    retryable: Boolean(error.retryable),
    provider: error.provider || null,
    responseCode: error.responseCode ?? null,
    message: redactString(error.message || 'Email operation failed'),
  });
}
