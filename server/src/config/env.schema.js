import { z } from 'zod';

const VALID_NODE_ENVS = ['development', 'test', 'production'];
const VALID_EMAIL_PROVIDERS = ['smtp', 'fake'];
const HEADER_INJECTION_RE = /[\r\n\0]/;
const DURATION_PATTERN = /^[1-9]\d*[smhdw]?$/;
const MAX_RETENTION_DAYS = 36500;
const MAX_RETENTION_BATCH_SIZE = 1000;
const MAX_RETENTION_BATCHES_PER_RUN = 10000;
const PLACEHOLDER_SECRET_PATTERNS = [
  /^replace_this_/i,
  /changeme/i,
  /your[_-]?secret/i,
  /default[_-]?secret/i,
  /jwt[_-]?secret/i,
  /secret[_-]?key/i,
  /password/i,
  /0123456789/,
  /qwerty/i,
];

function emptyToUndefined(value) {
  if (typeof value !== 'string') return value;
  const trimmed = value.trim();
  return trimmed.length === 0 ? undefined : trimmed;
}

function isLocalHostname(hostname) {
  const normalized = hostname.toLowerCase();
  return (
    normalized === 'localhost' ||
    normalized === '127.0.0.1' ||
    normalized === '::1' ||
    normalized === '[::1]' ||
    normalized === '0.0.0.0'
  );
}

function isValidHttpUrl(value) {
  try {
    const parsed = new URL(value);
    return (
      (parsed.protocol === 'http:' || parsed.protocol === 'https:') && Boolean(parsed.hostname)
    );
  } catch {
    return false;
  }
}

/** Parse one or more comma-separated frontend origins into trimmed values. */
export function parseClientOrigins(value) {
  if (typeof value !== 'string') return [];
  return value.split(',').map((origin) => origin.trim());
}

function parsePostgresUrl(value) {
  try {
    const parsed = new URL(value);
    const isPostgres = parsed.protocol === 'postgres:' || parsed.protocol === 'postgresql:';
    const hasDbName = parsed.pathname.length > 1;
    if (!isPostgres || !parsed.hostname || !hasDbName) return null;
    return parsed;
  } catch {
    return null;
  }
}

function getJwtSecretError(secret, isProduction) {
  if (secret.trim().length !== secret.length) {
    return 'must not start or end with whitespace';
  }
  if (secret.length < 32) {
    return 'must contain at least 32 characters';
  }
  if (new Set(secret).size < 8) {
    return 'is too repetitive; use a high-entropy random secret';
  }

  const matchedWeakPattern = PLACEHOLDER_SECRET_PATTERNS.some((pattern) => {
    if (!isProduction && pattern.source === '^replace_this_') return false;
    return pattern.test(secret);
  });
  if (matchedWeakPattern) {
    return 'must not use a placeholder or predictable value';
  }

  return null;
}

export const RETENTION_DEFAULTS = Object.freeze({
  retentionDays: 90,
  archiveRetentionDays: 365,
  batchSize: 100,
  maxBatchesPerRun: 100,
  dryRun: false,
  maxRetentionDays: MAX_RETENTION_DAYS,
  maxBatchSize: MAX_RETENTION_BATCH_SIZE,
  maxBatchesLimit: MAX_RETENTION_BATCHES_PER_RUN,
});

function positiveBoundedIntSchema(defaultValue, maxValue) {
  return z
    .string()
    .default(String(defaultValue))
    .refine((val) => /^\d+$/.test(val.trim()), {
      message: `must be an integer between 1 and ${maxValue}`,
    })
    .transform((val) => Number(val.trim()))
    .refine((num) => Number.isInteger(num) && num >= 1 && num <= maxValue, {
      message: `must be an integer between 1 and ${maxValue}`,
    });
}

function booleanStringSchema(defaultValue) {
  return z
    .string()
    .default(String(defaultValue))
    .transform((val) => val.trim().toLowerCase())
    .refine((val) => val === 'true' || val === 'false', {
      message: "must be 'true' or 'false'",
    })
    .transform((val) => val === 'true');
}

function buildRetentionSchemaShape() {
  return {
    AUDIT_RETENTION_DAYS: positiveBoundedIntSchema(
      RETENTION_DEFAULTS.retentionDays,
      MAX_RETENTION_DAYS
    ),
    AUDIT_ARCHIVE_RETENTION_DAYS: positiveBoundedIntSchema(
      RETENTION_DEFAULTS.archiveRetentionDays,
      MAX_RETENTION_DAYS
    ),
    AUDIT_RETENTION_BATCH_SIZE: positiveBoundedIntSchema(
      RETENTION_DEFAULTS.batchSize,
      MAX_RETENTION_BATCH_SIZE
    ),
    AUDIT_RETENTION_MAX_BATCHES_PER_RUN: positiveBoundedIntSchema(
      RETENTION_DEFAULTS.maxBatchesPerRun,
      MAX_RETENTION_BATCHES_PER_RUN
    ),
    AUDIT_RETENTION_DRY_RUN: booleanStringSchema(RETENTION_DEFAULTS.dryRun),
  };
}

function normalizeRetentionInput(rawEnv) {
  return {
    AUDIT_RETENTION_DAYS: emptyToUndefined(rawEnv.AUDIT_RETENTION_DAYS),
    AUDIT_ARCHIVE_RETENTION_DAYS: emptyToUndefined(rawEnv.AUDIT_ARCHIVE_RETENTION_DAYS),
    AUDIT_RETENTION_BATCH_SIZE: emptyToUndefined(rawEnv.AUDIT_RETENTION_BATCH_SIZE),
    AUDIT_RETENTION_MAX_BATCHES_PER_RUN: emptyToUndefined(
      rawEnv.AUDIT_RETENTION_MAX_BATCHES_PER_RUN
    ),
    AUDIT_RETENTION_DRY_RUN: emptyToUndefined(rawEnv.AUDIT_RETENTION_DRY_RUN),
  };
}

function mapRetentionConfig(data) {
  return {
    retentionDays: data.AUDIT_RETENTION_DAYS,
    archiveRetentionDays: data.AUDIT_ARCHIVE_RETENTION_DAYS,
    batchSize: data.AUDIT_RETENTION_BATCH_SIZE,
    maxBatchesPerRun: data.AUDIT_RETENTION_MAX_BATCHES_PER_RUN,
    dryRun: data.AUDIT_RETENTION_DRY_RUN,
  };
}

function buildEmailSchemaShape() {
  return {
    EMAIL_PROVIDER: z
      .string()
      .default('smtp')
      .transform((val) => val.trim().toLowerCase())
      .refine((val) => VALID_EMAIL_PROVIDERS.includes(val), {
        message: `must be one of: ${VALID_EMAIL_PROVIDERS.join(', ')}`,
      }),
    MAIL_FROM: z
      .string()
      .optional()
      .refine((val) => val === undefined || !HEADER_INJECTION_RE.test(val), {
        message: 'must not contain line breaks or control characters',
      }),
    SMTP_HOST: z
      .string()
      .optional()
      .refine((val) => val === undefined || !HEADER_INJECTION_RE.test(val), {
        message: 'must not contain line breaks or control characters',
      }),
    SMTP_PORT: positiveBoundedIntSchema(587, 65535),
    SMTP_SECURE: booleanStringSchema(false),
    SMTP_USER: z
      .string()
      .optional()
      .refine((val) => val === undefined || !HEADER_INJECTION_RE.test(val), {
        message: 'must not contain line breaks or control characters',
      }),
    SMTP_PASSWORD: z.string().optional(),
    PASSWORD_RESET_URL: z
      .string()
      .optional()
      .refine((val) => val === undefined || isValidHttpUrl(val), {
        message: 'must be a valid http:// or https:// URL',
      }),
  };
}

function normalizeEmailInput(rawEnv) {
  return {
    EMAIL_PROVIDER: emptyToUndefined(rawEnv.EMAIL_PROVIDER),
    MAIL_FROM: emptyToUndefined(rawEnv.MAIL_FROM),
    SMTP_HOST: emptyToUndefined(rawEnv.SMTP_HOST),
    SMTP_PORT: emptyToUndefined(rawEnv.SMTP_PORT),
    SMTP_SECURE: emptyToUndefined(rawEnv.SMTP_SECURE),
    SMTP_USER: emptyToUndefined(rawEnv.SMTP_USER),
    SMTP_PASSWORD:
      typeof rawEnv.SMTP_PASSWORD === 'string' && rawEnv.SMTP_PASSWORD.length === 0
        ? undefined
        : rawEnv.SMTP_PASSWORD,
    PASSWORD_RESET_URL: emptyToUndefined(rawEnv.PASSWORD_RESET_URL),
  };
}

function applyEmailSuperRefine(data, ctx, isProduction = false) {
  const hasUser = Boolean(data.SMTP_USER);
  const hasPassword = Boolean(data.SMTP_PASSWORD);
  if (hasUser !== hasPassword) {
    ctx.addIssue({
      code: z.ZodIssueCode.custom,
      path: [hasUser ? 'SMTP_PASSWORD' : 'SMTP_USER'],
      message: 'SMTP_USER and SMTP_PASSWORD must be configured together',
    });
  }

  if (isProduction && data.PASSWORD_RESET_URL) {
    const parsed = new URL(data.PASSWORD_RESET_URL);
    if (parsed.protocol !== 'https:') {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['PASSWORD_RESET_URL'],
        message: 'must use https:// in production',
      });
    }
  }
}

function mapEmailConfig(data) {
  return {
    provider: data.EMAIL_PROVIDER,
    from: data.MAIL_FROM ?? null,
    smtp: {
      host: data.SMTP_HOST ?? null,
      port: data.SMTP_PORT,
      secure: data.SMTP_SECURE,
      user: data.SMTP_USER ?? null,
      password: data.SMTP_PASSWORD ?? null,
    },
    passwordResetUrl: data.PASSWORD_RESET_URL ?? null,
  };
}

function formatEnvValidationError(issues) {
  // Format strictly as "<VAR_NAME>: <reason>" so secret values are never echoed.
  const seen = new Set();
  const lines = [];
  for (const issue of issues) {
    const key = String(issue.path[0] || 'ENVIRONMENT');
    const entry = `- ${key}: ${issue.message}`;
    if (!seen.has(entry)) {
      seen.add(entry);
      lines.push(entry);
    }
  }
  return new Error(`Invalid environment configuration:\n${lines.join('\n')}`);
}

/**
 * Validates and normalizes audit retention policy environment variables.
 * @param {Record<string, string | undefined>} [rawEnv=process.env]
 * @returns {{
 *   retentionDays: number,
 *   archiveRetentionDays: number,
 *   batchSize: number,
 *   maxBatchesPerRun: number,
 *   dryRun: boolean
 * }}
 */
export function getRetentionConfig(rawEnv = process.env) {
  const schema = z.object(buildRetentionSchemaShape());
  const result = schema.safeParse(normalizeRetentionInput(rawEnv));

  if (!result.success) {
    throw formatEnvValidationError(result.error.issues);
  }

  return mapRetentionConfig(result.data);
}

/**
 * Validates and normalizes email provider environment variables without exposing secrets.
 */
export function getEmailConfig(rawEnv = process.env) {
  const isProduction = emptyToUndefined(rawEnv.NODE_ENV) === 'production';
  const schema = z
    .object(buildEmailSchemaShape())
    .superRefine((data, ctx) => applyEmailSuperRefine(data, ctx, isProduction));
  const result = schema.safeParse(normalizeEmailInput(rawEnv));

  if (!result.success) {
    throw formatEnvValidationError(result.error.issues);
  }

  return mapEmailConfig(result.data);
}

/**
 * Validates and normalizes server environment variables without exposing secret values.
 * @param {Record<string, string | undefined>} [rawEnv=process.env]
 * @returns {{
 *   nodeEnv: 'development' | 'test' | 'production',
 *   port: number,
 *   clientUrl: string,
 *   databaseUrl: string,
 *   jwtSecret: string,
 *   jwtExpiresIn: string,
 *   auditRetention: {
 *     retentionDays: number,
 *     archiveRetentionDays: number,
 *     batchSize: number,
 *     maxBatchesPerRun: number,
 *     dryRun: boolean
 *   }
 * }}
 */
export function validateEnv(rawEnv = process.env) {
  const normalizedInput = {
    NODE_ENV: emptyToUndefined(rawEnv.NODE_ENV),
    PORT: emptyToUndefined(rawEnv.PORT),
    CLIENT_URL: emptyToUndefined(rawEnv.CLIENT_URL),
    DATABASE_URL: emptyToUndefined(rawEnv.DATABASE_URL),
    JWT_SECRET:
      typeof rawEnv.JWT_SECRET === 'string' && rawEnv.JWT_SECRET.trim().length === 0
        ? undefined
        : rawEnv.JWT_SECRET,
    JWT_EXPIRES_IN: emptyToUndefined(rawEnv.JWT_EXPIRES_IN),
    ...normalizeRetentionInput(rawEnv),
    ...normalizeEmailInput(rawEnv),
  };

  const isProduction = normalizedInput.NODE_ENV === 'production';

  const schema = z.object({
    NODE_ENV: z
      .string()
      .default('development')
      .refine((val) => VALID_NODE_ENVS.includes(val), {
        message: `must be one of: ${VALID_NODE_ENVS.join(', ')}`,
      }),
    PORT: z
      .string()
      .default('5000')
      .refine((val) => /^\d+$/.test(val.trim()), {
        message: 'must be an integer between 1 and 65535',
      })
      .transform((val) => Number(val.trim()))
      .refine((num) => Number.isInteger(num) && num >= 1 && num <= 65535, {
        message: 'must be an integer between 1 and 65535',
      }),
    CLIENT_URL: z
      .string()
      .optional()
      .superRefine((val, ctx) => {
        if (!val) {
          if (isProduction) {
            ctx.addIssue({
              code: z.ZodIssueCode.custom,
              message: 'is required in production',
            });
          }
          return;
        }
        const origins = parseClientOrigins(val);
        if (origins.some((origin) => !isValidHttpUrl(origin))) {
          ctx.addIssue({
            code: z.ZodIssueCode.custom,
            message: 'must be a valid http:// or https:// URL',
          });
          return;
        }
        if (isProduction && origins.some((origin) => isLocalHostname(new URL(origin).hostname))) {
          ctx.addIssue({
            code: z.ZodIssueCode.custom,
            message: 'must not point to localhost or a loopback address in production',
          });
        }
      }),
    DATABASE_URL: z
      .string({ required_error: 'is required' })
      .min(1, 'is required')
      .superRefine((val, ctx) => {
        const parsedDbUrl = parsePostgresUrl(val);
        if (!parsedDbUrl) {
          ctx.addIssue({
            code: z.ZodIssueCode.custom,
            message: 'must be a valid PostgreSQL connection URL (postgresql://...)',
          });
          return;
        }
        if (isProduction && parsedDbUrl.password === 'devflow_local_password') {
          ctx.addIssue({
            code: z.ZodIssueCode.custom,
            message: 'must not use the local development password in production',
          });
        }
      }),
    JWT_SECRET: z
      .string({ required_error: 'is required' })
      .min(1, 'is required')
      .superRefine((val, ctx) => {
        const secretError = getJwtSecretError(val, isProduction);
        if (secretError) {
          ctx.addIssue({
            code: z.ZodIssueCode.custom,
            message: secretError,
          });
        }
      }),
    JWT_EXPIRES_IN: z
      .string()
      .default('1d')
      .refine((val) => DURATION_PATTERN.test(val.trim()), {
        message: 'must be a positive duration (e.g. 15m, 1d, 7d) or seconds',
      })
      .transform((val) => val.trim()),
    ...buildRetentionSchemaShape(),
    ...buildEmailSchemaShape(),
  }).superRefine((data, ctx) => {
    applyEmailSuperRefine(data, ctx, isProduction);
  });

  const result = schema.safeParse(normalizedInput);

  if (!result.success) {
    throw formatEnvValidationError(result.error.issues);
  }

  return {
    nodeEnv: result.data.NODE_ENV,
    port: result.data.PORT,
    clientUrl: result.data.CLIENT_URL ?? 'http://localhost:5173',
    databaseUrl: result.data.DATABASE_URL,
    jwtSecret: result.data.JWT_SECRET,
    jwtExpiresIn: result.data.JWT_EXPIRES_IN,
    auditRetention: mapRetentionConfig(result.data),
    email: mapEmailConfig(result.data),
  };
}
