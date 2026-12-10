const LOG_LEVELS = {
  debug: 10,
  info: 20,
  warn: 30,
  error: 40,
  silent: 50
};

const SENSITIVE_KEY_SUBSTRINGS = [
  'password',
  'passwd',
  'passphrase',
  'secret',
  'token',
  'apikey',
  'authorization',
  'cookie',
  'credential',
  'privatekey',
  'sshkey'
];

const SENSITIVE_EXACT_KEYS = new Set([
  'auth',
  'body',
  'reqbody',
  'requestbody',
  'rawbody',
  'payload',
  'query',
  'querystring',
  'searchparams',
  'pwd',
  'jwt',
  'session',
  'sessionid',
  'sid'
]);

const MAX_REDACTION_DEPTH = 10;

function normalizeKey(key) {
  return String(key).toLowerCase().replace(/[^a-z0-9]/g, '');
}

/**
 * Checks whether an object key represents sensitive data that must never be logged.
 */
export function isSensitiveKey(key) {
  const normalized = normalizeKey(key);
  if (!normalized) return false;
  if (SENSITIVE_EXACT_KEYS.has(normalized)) return true;
  return SENSITIVE_KEY_SUBSTRINGS.some((fragment) => normalized.includes(fragment));
}

/**
 * Masks common token, credential, and secret patterns inside string values.
 */
export function redactString(value) {
  if (typeof value !== 'string') return value;

  return value
    .replace(/\b(Bearer|Basic)\s+[A-Za-z0-9\-._~+/]+=*/gi, '$1 [REDACTED]')
    .replace(/(https?:\/\/)([^/\s:@]+):([^/\s@]+)@/gi, '$1[REDACTED]:[REDACTED]@')
    .replace(
      /([?&](?:password|passwd|pwd|token|access_token|refresh_token|secret|api_key|apikey)=)[^&\s#]+/gi,
      '$1[REDACTED]'
    );
}

/**
 * Returns a request path without query strings or fragments so tokens in URLs are never logged.
 */
export function sanitizePath(rawUrl) {
  if (typeof rawUrl !== 'string' || rawUrl.length === 0) return '/';

  if (/^https?:\/\//i.test(rawUrl)) {
    try {
      return new URL(rawUrl).pathname || '/';
    } catch {
      return '/';
    }
  }

  const [pathPart] = rawUrl.split(/[?#]/);
  return pathPart || '/';
}

/**
 * Recursively clones and redacts sensitive fields from arbitrary metadata values.
 */
export function redactSensitive(value, seen = new WeakSet(), depth = 0) {
  if (value === null || value === undefined) return value;

  const valueType = typeof value;
  if (valueType === 'string') return redactString(value);
  if (valueType === 'number') return Number.isFinite(value) ? value : null;
  if (valueType === 'boolean') return value;
  if (valueType === 'bigint') return String(value);
  if (valueType === 'symbol' || valueType === 'function') return undefined;

  if (depth >= MAX_REDACTION_DEPTH) return '[MaxDepth]';

  if (value instanceof Date) {
    return Number.isNaN(value.getTime()) ? null : value.toISOString();
  }

  if (value instanceof Error) {
    if (seen.has(value)) return '[Circular]';
    seen.add(value);

    const serializedError = {
      name: value.name || 'Error',
      message: redactString(value.message || '')
    };

    if (process.env.NODE_ENV !== 'production' && typeof value.stack === 'string') {
      serializedError.stack = redactString(value.stack);
    }

    try {
      for (const [key, entryVal] of Object.entries(value)) {
        if (key === 'name' || key === 'message' || key === 'stack') continue;
        serializedError[key] = isSensitiveKey(key)
          ? '[REDACTED]'
          : redactSensitive(entryVal, seen, depth + 1);
      }
    } catch {
      // Ignore inaccessible custom error properties
    }

    return serializedError;
  }

  if (seen.has(value)) return '[Circular]';
  seen.add(value);

  if (Array.isArray(value)) {
    try {
      return value.map((item) => redactSensitive(item, seen, depth + 1));
    } catch {
      return '[Unserializable]';
    }
  }

  const sanitized = {};
  try {
    for (const [key, entryVal] of Object.entries(value)) {
      if (isSensitiveKey(key)) {
        sanitized[key] = '[REDACTED]';
      } else {
        const redactedVal = redactSensitive(entryVal, seen, depth + 1);
        if (redactedVal !== undefined) {
          sanitized[key] = redactedVal;
        }
      }
    }
  } catch {
    return '[Unserializable]';
  }

  return sanitized;
}

function resolveLogLevel(level) {
  const normalized = String(level || 'info').toLowerCase();
  return LOG_LEVELS[normalized] !== undefined ? normalized : 'info';
}

function safeStringify(entry) {
  try {
    return JSON.stringify(entry);
  } catch {
    return JSON.stringify({
      timestamp: new Date().toISOString(),
      level: 'error',
      message: 'Failed to serialize structured log entry'
    });
  }
}

function safeWrite(targetStream, line) {
  try {
    if (targetStream && typeof targetStream.write === 'function') {
      targetStream.write(`${line}\n`);
    }
  } catch {
    // Swallow logging failures so application execution is never interrupted
  }
}

/**
 * Creates a structured JSON logger with recursive redaction and fail-safe I/O.
 */
export function createLogger(options = {}) {
  const configuredLevel = resolveLogLevel(options.level ?? process.env.LOG_LEVEL);
  const threshold = LOG_LEVELS[configuredLevel];
  const stdoutStream = options.stream ?? options.stdout ?? process.stdout;
  const stderrStream = options.stream ?? options.stderr ?? process.stderr;
  const getTimestamp = typeof options.now === 'function'
    ? options.now
    : () => new Date().toISOString();

  function log(level, message, meta) {
    const normalizedLevel = resolveLogLevel(level);
    if (LOG_LEVELS[normalizedLevel] < threshold) return;

    let entry;
    try {
      const safeMeta = meta && typeof meta === 'object' && !Array.isArray(meta)
        ? redactSensitive(meta)
        : meta !== undefined
          ? { detail: redactSensitive(meta) }
          : {};

      entry = {
        timestamp: getTimestamp(),
        level: normalizedLevel,
        message: redactString(String(message ?? '')),
        ...(safeMeta && typeof safeMeta === 'object' ? safeMeta : {})
      };
    } catch {
      entry = {
        timestamp: new Date().toISOString(),
        level: 'error',
        message: 'Failed to construct structured log entry'
      };
    }

    const line = safeStringify(entry);
    const targetStream = normalizedLevel === 'error' ? stderrStream : stdoutStream;
    safeWrite(targetStream, line);
  }

  return {
    debug: (message, meta) => log('debug', message, meta),
    info: (message, meta) => log('info', message, meta),
    warn: (message, meta) => log('warn', message, meta),
    error: (message, meta) => log('error', message, meta),
    log
  };
}

export const logger = createLogger();
