import { z } from 'zod';
import { EmailTemplateError } from './errors.js';

const HTML_ESCAPE_MAP = Object.freeze({
  '&': '&amp;',
  '<': '&lt;',
  '>': '&gt;',
  '"': '&quot;',
  "'": '&#39;',
  '`': '&#96;',
});

const HTML_ESCAPE_RE = /[&<>"'`]/g;
const HEADER_INJECTION_RE = /[\r\n\0]/;
const HEADER_NAME_RE = /^[A-Za-z0-9!#$%&'*+\-.^_`|~]+$/;
const DISPLAY_MAILBOX_RE = /^(?:"([^"<>\\]+)"|([^"<>,;]+))\s*<([^<>\s]+)>$/;
const EMAIL_ADDRESS_SCHEMA = z.string().email().max(254);

function stripUnsafeControlChars(text) {
  let result = '';
  for (let i = 0; i < text.length; i += 1) {
    const code = text.charCodeAt(i);
    if ((code <= 0x1f && code !== 0x09 && code !== 0x0a) || code === 0x7f) {
      continue;
    }
    result += text[i];
  }
  return result;
}

/**
 * Escapes untrusted values for safe interpolation into HTML email bodies.
 */
export function escapeHtml(value) {
  if (value === null || value === undefined) return '';
  return String(value).replace(HTML_ESCAPE_RE, (char) => HTML_ESCAPE_MAP[char]);
}

/**
 * Strips unsafe control characters while preserving tabs and newlines for plain-text emails.
 */
export function sanitizePlainText(value) {
  if (value === null || value === undefined) return '';
  return stripUnsafeControlChars(String(value).replace(/\r\n/g, '\n'));
}

/**
 * Guards email header values (recipient, sender, subject) against CRLF and null-byte injection.
 */
export function assertNoHeaderInjection(value, fieldName = 'header') {
  if (typeof value !== 'string') {
    throw new EmailTemplateError(`${fieldName} must be a string`, {
      code: 'EMAIL_HEADER_INVALID',
      field: fieldName,
    });
  }

  const trimmed = value.trim();
  if (trimmed.length === 0) {
    throw new EmailTemplateError(`${fieldName} must not be empty`, {
      code: 'EMAIL_HEADER_EMPTY',
      field: fieldName,
    });
  }

  if (HEADER_INJECTION_RE.test(trimmed)) {
    throw new EmailTemplateError(`${fieldName} contains invalid line break or control characters`, {
      code: 'EMAIL_HEADER_INJECTION',
      field: fieldName,
    });
  }

  return trimmed;
}

/**
 * Validates a single sender or recipient mailbox address (e.g. "user@example.com" or "Name <user@example.com>").
 * Rejects empty values, malformed addresses, multiple comma/semicolon-separated recipients, and header injection.
 */
export function validateEmailAddress(value, fieldName = 'email') {
  const trimmed = assertNoHeaderInjection(value, fieldName);

  let address = trimmed;
  if (trimmed.includes('<') || trimmed.includes('>')) {
    const match = DISPLAY_MAILBOX_RE.exec(trimmed);
    if (!match) {
      throw new EmailTemplateError(`${fieldName} must be a single valid email address`, {
        code: 'EMAIL_ADDRESS_INVALID',
        field: fieldName,
      });
    }
    const displayName = (match[1] ?? match[2] ?? '').trim();
    if (!displayName) {
      throw new EmailTemplateError(`${fieldName} display name must not be empty`, {
        code: 'EMAIL_ADDRESS_INVALID',
        field: fieldName,
      });
    }
    address = match[3];
  } else if (trimmed.includes(',') || trimmed.includes(';')) {
    throw new EmailTemplateError(`${fieldName} must contain a single email address`, {
      code: 'EMAIL_ADDRESS_MULTIPLE_NOT_ALLOWED',
      field: fieldName,
    });
  }

  if (!EMAIL_ADDRESS_SCHEMA.safeParse(address).success) {
    throw new EmailTemplateError(`${fieldName} must be a valid email address`, {
      code: 'EMAIL_ADDRESS_INVALID',
      field: fieldName,
    });
  }

  return trimmed;
}

/**
 * Validates custom email headers (plain object, RFC 5322 field-name syntax, string values, no CR/LF/NUL).
 */
export function sanitizeEmailHeaders(headers) {
  if (headers === undefined) return undefined;

  if (
    headers === null ||
    typeof headers !== 'object' ||
    Array.isArray(headers) ||
    Object.getPrototypeOf(headers) !== Object.prototype
  ) {
    throw new EmailTemplateError('headers must be a plain object', {
      code: 'EMAIL_HEADERS_INVALID',
      field: 'headers',
    });
  }

  const sanitized = {};
  for (const [name, value] of Object.entries(headers)) {
    if (typeof name !== 'string' || name.length === 0 || HEADER_INJECTION_RE.test(name)) {
      throw new EmailTemplateError('Header name contains invalid characters', {
        code: 'EMAIL_HEADER_NAME_INVALID',
        field: 'headers',
      });
    }
    if (!HEADER_NAME_RE.test(name)) {
      throw new EmailTemplateError(`Invalid email header name: "${name}"`, {
        code: 'EMAIL_HEADER_NAME_INVALID',
        field: 'headers',
      });
    }
    if (typeof value !== 'string') {
      throw new EmailTemplateError(`Header "${name}" value must be a string`, {
        code: 'EMAIL_HEADER_VALUE_INVALID',
        field: 'headers',
      });
    }
    if (HEADER_INJECTION_RE.test(value)) {
      throw new EmailTemplateError(`Header "${name}" value contains invalid line break or control characters`, {
        code: 'EMAIL_HEADER_INJECTION',
        field: 'headers',
      });
    }
    sanitized[name] = value;
  }

  return sanitized;
}

/**
 * Validates and normalizes a URL for safe inclusion in email HTML and text bodies.
 */
export function sanitizeEmailUrl(value, { allowHttp = true, fieldName = 'url' } = {}) {
  if (typeof value !== 'string' || value.trim().length === 0) {
    throw new EmailTemplateError(`${fieldName} must be a non-empty URL`, {
      code: 'EMAIL_URL_INVALID',
      field: fieldName,
    });
  }

  const candidate = value.trim();
  if (HEADER_INJECTION_RE.test(candidate)) {
    throw new EmailTemplateError(`${fieldName} contains invalid control characters`, {
      code: 'EMAIL_URL_INVALID',
      field: fieldName,
    });
  }

  let parsed;
  try {
    parsed = new URL(candidate);
  } catch {
    throw new EmailTemplateError(`${fieldName} must be a valid absolute URL`, {
      code: 'EMAIL_URL_INVALID',
      field: fieldName,
    });
  }

  const allowedProtocols = allowHttp ? ['https:', 'http:'] : ['https:'];
  if (!allowedProtocols.includes(parsed.protocol)) {
    throw new EmailTemplateError(
      `${fieldName} must use ${allowedProtocols.join(' or ')} protocol`,
      {
        code: 'EMAIL_URL_UNSAFE_PROTOCOL',
        field: fieldName,
      },
    );
  }

  if (parsed.username || parsed.password) {
    throw new EmailTemplateError(`${fieldName} must not contain embedded credentials`, {
      code: 'EMAIL_URL_CREDENTIALS_NOT_ALLOWED',
      field: fieldName,
    });
  }

  return parsed.toString();
}
