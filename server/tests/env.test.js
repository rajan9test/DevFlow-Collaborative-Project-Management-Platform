import test from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import dotenv from 'dotenv';
import { getEmailConfig, getRetentionConfig, validateEnv } from '../src/config/env.schema.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const VALID_SECRET = '9f8e7d6c5b4a39281726354453627180abcdef1234567890';
const VALID_DB_URL =
  'postgresql://devflow:strong_db_pass_99@db.example.com:5432/devflow?schema=public';
const LOCAL_DB_URL =
  'postgresql://devflow:devflow_local_password@localhost:5432/devflow?schema=public';

test('validateEnv applies safe local defaults when optional variables are omitted', () => {
  const result = validateEnv({
    DATABASE_URL: LOCAL_DB_URL,
    JWT_SECRET: VALID_SECRET,
  });

  assert.deepEqual(result, {
    nodeEnv: 'development',
    port: 5000,
    clientUrl: 'http://localhost:5173',
    databaseUrl: LOCAL_DB_URL,
    jwtSecret: VALID_SECRET,
    jwtExpiresIn: '1d',
    auditRetention: {
      retentionDays: 90,
      archiveRetentionDays: 365,
      batchSize: 100,
      maxBatchesPerRun: 100,
      dryRun: false,
    },
    email: {
      provider: 'smtp',
      from: null,
      smtp: {
        host: null,
        port: 587,
        secure: false,
        user: null,
        password: null,
      },
      passwordResetUrl: null,
    },
  });
});

test('validateEnv accepts explicit valid configuration values and boundary ports', () => {
  const prodResult = validateEnv({
    NODE_ENV: 'production',
    PORT: '8080',
    CLIENT_URL: 'https://app.devflow.example.com',
    DATABASE_URL: VALID_DB_URL,
    JWT_SECRET: VALID_SECRET,
    JWT_EXPIRES_IN: '12h',
  });

  assert.deepEqual(prodResult, {
    nodeEnv: 'production',
    port: 8080,
    clientUrl: 'https://app.devflow.example.com',
    databaseUrl: VALID_DB_URL,
    jwtSecret: VALID_SECRET,
    jwtExpiresIn: '12h',
    auditRetention: {
      retentionDays: 90,
      archiveRetentionDays: 365,
      batchSize: 100,
      maxBatchesPerRun: 100,
      dryRun: false,
    },
    email: {
      provider: 'smtp',
      from: null,
      smtp: {
        host: null,
        port: 587,
        secure: false,
        user: null,
        password: null,
      },
      passwordResetUrl: null,
    },
  });

  const testEnvResult = validateEnv({
    NODE_ENV: 'test',
    PORT: '1',
    DATABASE_URL: 'postgres://devflow:strong_db_pass_99@localhost:5432/devflow_test',
    JWT_SECRET: VALID_SECRET,
    JWT_EXPIRES_IN: '3600',
  });
  assert.equal(testEnvResult.nodeEnv, 'test');
  assert.equal(testEnvResult.port, 1);
  assert.equal(testEnvResult.jwtExpiresIn, '3600');

  const maxPortResult = validateEnv({
    PORT: '65535',
    DATABASE_URL: LOCAL_DB_URL,
    JWT_SECRET: VALID_SECRET,
  });
  assert.equal(maxPortResult.port, 65535);
});

test('validateEnv supports comma-separated CLIENT_URL origins and rejects malformed entries', () => {
  const devMultiOrigin = validateEnv({
    CLIENT_URL: 'http://localhost:5173, http://localhost:5174',
    DATABASE_URL: LOCAL_DB_URL,
    JWT_SECRET: VALID_SECRET,
  });
  assert.equal(devMultiOrigin.clientUrl, 'http://localhost:5173, http://localhost:5174');

  assert.throws(
    () =>
      validateEnv({
        CLIENT_URL: 'http://localhost:5173,',
        DATABASE_URL: LOCAL_DB_URL,
        JWT_SECRET: VALID_SECRET,
      }),
    /CLIENT_URL: must be a valid http:\/\/ or https:\/\/ URL/
  );

  assert.throws(
    () =>
      validateEnv({
        NODE_ENV: 'production',
        CLIENT_URL: 'https://app.devflow.example.com,http://localhost:5174',
        DATABASE_URL: VALID_DB_URL,
        JWT_SECRET: VALID_SECRET,
      }),
    /CLIENT_URL: must not point to localhost or a loopback address in production/
  );
});

test('validateEnv fails fast when required variables are missing or whitespace-only', () => {
  assert.throws(
    () => validateEnv({}),
    (err) => {
      assert.match(err.message, /DATABASE_URL: is required/);
      assert.match(err.message, /JWT_SECRET: is required/);
      return true;
    }
  );

  assert.throws(
    () =>
      validateEnv({
        DATABASE_URL: '   ',
        JWT_SECRET: '                                    ',
      }),
    (err) => {
      assert.match(err.message, /DATABASE_URL: is required/);
      assert.match(err.message, /JWT_SECRET: is required/);
      return true;
    }
  );
});

test('validateEnv rejects invalid NODE_ENV, PORT, CLIENT_URL, DATABASE_URL, and JWT_EXPIRES_IN', () => {
  assert.throws(
    () =>
      validateEnv({
        NODE_ENV: 'staging',
        PORT: 'not-a-port',
        CLIENT_URL: 'ftp://invalid.local',
        DATABASE_URL: 'mysql://user:pass@localhost:3306/devflow',
        JWT_SECRET: VALID_SECRET,
        JWT_EXPIRES_IN: '0d',
      }),
    (err) => {
      assert.match(err.message, /NODE_ENV:/);
      assert.match(err.message, /PORT:/);
      assert.match(err.message, /CLIENT_URL:/);
      assert.match(err.message, /DATABASE_URL:/);
      assert.match(err.message, /JWT_EXPIRES_IN:/);
      return true;
    }
  );

  for (const badPort of ['0', '-1', '65536', '3.14']) {
    assert.throws(
      () =>
        validateEnv({
          PORT: badPort,
          DATABASE_URL: LOCAL_DB_URL,
          JWT_SECRET: VALID_SECRET,
        }),
      /PORT: must be an integer between 1 and 65535/
    );
  }

  assert.throws(
    () =>
      validateEnv({
        DATABASE_URL: 'postgresql://user:pass@localhost:5432',
        JWT_SECRET: VALID_SECRET,
      }),
    /DATABASE_URL: must be a valid PostgreSQL connection URL/
  );

  for (const badDuration of ['-1d', '1.5h', 'abc']) {
    assert.throws(
      () =>
        validateEnv({
          DATABASE_URL: LOCAL_DB_URL,
          JWT_SECRET: VALID_SECRET,
          JWT_EXPIRES_IN: badDuration,
        }),
      /JWT_EXPIRES_IN:/
    );
  }
});

test('validateEnv rejects weak JWT_SECRET values', () => {
  const weakSecrets = [
    'too_short_secret',
    'aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa',
    `  ${VALID_SECRET}`,
    `${VALID_SECRET}  `,
    'changeme_please_make_this_at_least_32_characters',
    '0123456789abcdef0123456789abcdef',
  ];

  for (const weakSecret of weakSecrets) {
    assert.throws(
      () =>
        validateEnv({
          DATABASE_URL: LOCAL_DB_URL,
          JWT_SECRET: weakSecret,
        }),
      (err) => {
        assert.match(err.message, /JWT_SECRET:/);
        assert.equal(err.message.includes(weakSecret), false);
        return true;
      }
    );
  }
});

test('validateEnv enforces stricter requirements in production', () => {
  assert.throws(
    () =>
      validateEnv({
        NODE_ENV: 'production',
        CLIENT_URL: 'http://localhost:5173',
        DATABASE_URL: LOCAL_DB_URL,
        JWT_SECRET: 'replace_this_with_a_long_random_secret_at_least_32_characters',
      }),
    (err) => {
      assert.match(err.message, /CLIENT_URL:/);
      assert.match(err.message, /DATABASE_URL:/);
      assert.match(err.message, /JWT_SECRET:/);
      return true;
    }
  );

  assert.throws(
    () =>
      validateEnv({
        NODE_ENV: 'production',
        DATABASE_URL: VALID_DB_URL,
        JWT_SECRET: VALID_SECRET,
      }),
    /CLIENT_URL: is required in production/
  );

  for (const loopbackUrl of [
    'http://localhost:5173',
    'http://127.0.0.1:5173',
    'http://[::1]:5173',
    'http://0.0.0.0:5173',
  ]) {
    assert.throws(
      () =>
        validateEnv({
          NODE_ENV: 'production',
          CLIENT_URL: loopbackUrl,
          DATABASE_URL: VALID_DB_URL,
          JWT_SECRET: VALID_SECRET,
        }),
      /CLIENT_URL: must not point to localhost or a loopback address in production/
    );
  }
});

test('server/.env.example works in development and fails fast if reused unmodified in production', () => {
  const envExamplePath = path.resolve(__dirname, '../.env.example');
  const parsedExample = dotenv.parse(fs.readFileSync(envExamplePath, 'utf8'));

  const devConfig = validateEnv(parsedExample);
  assert.equal(devConfig.nodeEnv, 'development');
  assert.equal(devConfig.port, 5000);
  assert.equal(devConfig.clientUrl, 'http://localhost:5173');
  assert.equal(devConfig.jwtExpiresIn, '1d');

  assert.throws(
    () => validateEnv({ ...parsedExample, NODE_ENV: 'production' }),
    (err) => {
      assert.match(err.message, /CLIENT_URL:/);
      assert.match(err.message, /DATABASE_URL:/);
      assert.match(err.message, /JWT_SECRET:/);
      return true;
    }
  );
});

test('validateEnv never prints secret values in thrown errors', () => {
  const sensitiveDbSecret = 'super_sensitive_db_password_XYZ_987';
  const sensitiveJwtSecret = 'short_secret_value_DO_NOT_PRINT_123';
  const dbUrlWithSecret = `http://user:${sensitiveDbSecret}@db.internal:5432/devflow`;

  assert.throws(
    () =>
      validateEnv({
        DATABASE_URL: dbUrlWithSecret,
        JWT_SECRET: sensitiveJwtSecret,
      }),
    (err) => {
      assert.equal(err.message.includes(sensitiveDbSecret), false);
      assert.equal(err.message.includes(dbUrlWithSecret), false);
      assert.equal(err.message.includes(sensitiveJwtSecret), false);
      return true;
    }
  );
});

test('server env.js and server.js fail fast on startup without printing secrets', () => {
  const envModulePath = path.resolve(__dirname, '../src/config/env.js');
  const serverModulePath = path.resolve(__dirname, '../src/server.js');
  const sensitiveJwt = 'short_secret_do_not_print';

  for (const targetPath of [envModulePath, serverModulePath]) {
    const child = spawnSync(
      process.execPath,
      ['--input-type=module', '-e', `import ${JSON.stringify(pathToFileURL(targetPath).href)};`],
      {
        env: {
          PATH: process.env.PATH,
          DATABASE_URL: LOCAL_DB_URL,
          JWT_SECRET: sensitiveJwt,
        },
        encoding: 'utf8',
      }
    );

    assert.notEqual(child.status, 0);
    assert.match(child.stderr, /Invalid environment configuration:/);
    assert.match(child.stderr, /JWT_SECRET:/);
    assert.equal(child.stderr.includes(sensitiveJwt), false);
    assert.equal(child.stderr.includes('devflow_local_password'), false);
  }
});

test('getRetentionConfig and validateEnv support configurable retention bounds and defaults', () => {
  assert.deepEqual(getRetentionConfig({}), {
    retentionDays: 90,
    archiveRetentionDays: 365,
    batchSize: 100,
    maxBatchesPerRun: 100,
    dryRun: false,
  });

  const custom = validateEnv({
    DATABASE_URL: LOCAL_DB_URL,
    JWT_SECRET: VALID_SECRET,
    AUDIT_RETENTION_DAYS: '30',
    AUDIT_ARCHIVE_RETENTION_DAYS: '180',
    AUDIT_RETENTION_BATCH_SIZE: '250',
    AUDIT_RETENTION_MAX_BATCHES_PER_RUN: '50',
    AUDIT_RETENTION_DRY_RUN: ' TRUE ',
  });

  assert.deepEqual(custom.auditRetention, {
    retentionDays: 30,
    archiveRetentionDays: 180,
    batchSize: 250,
    maxBatchesPerRun: 50,
    dryRun: true,
  });

  assert.throws(
    () =>
      getRetentionConfig({
        AUDIT_RETENTION_DAYS: '0',
        AUDIT_ARCHIVE_RETENTION_DAYS: '36501',
        AUDIT_RETENTION_BATCH_SIZE: '1001',
        AUDIT_RETENTION_MAX_BATCHES_PER_RUN: '0',
        AUDIT_RETENTION_DRY_RUN: 'yes',
      }),
    (err) => {
      assert.match(err.message, /AUDIT_RETENTION_DAYS:/);
      assert.match(err.message, /AUDIT_ARCHIVE_RETENTION_DAYS:/);
      assert.match(err.message, /AUDIT_RETENTION_BATCH_SIZE:/);
      assert.match(err.message, /AUDIT_RETENTION_MAX_BATCHES_PER_RUN:/);
      assert.match(err.message, /AUDIT_RETENTION_DRY_RUN:/);
      return true;
    }
  );
});

test('getEmailConfig and validateEnv validate email settings without exposing secrets', () => {
  assert.deepEqual(getEmailConfig({}), {
    provider: 'smtp',
    from: null,
    smtp: {
      host: null,
      port: 587,
      secure: false,
      user: null,
      password: null,
    },
    passwordResetUrl: null,
  });

  const configured = validateEnv({
    DATABASE_URL: LOCAL_DB_URL,
    JWT_SECRET: VALID_SECRET,
    EMAIL_PROVIDER: 'FAKE',
    MAIL_FROM: 'DevFlow <no-reply@devflow.test>',
    SMTP_HOST: 'smtp.example.com',
    SMTP_PORT: '465',
    SMTP_SECURE: 'true',
    SMTP_USER: 'mailer',
    SMTP_PASSWORD: 'secret-smtp-password',
    PASSWORD_RESET_URL: 'https://app.devflow.test/reset',
  });

  assert.deepEqual(configured.email, {
    provider: 'fake',
    from: 'DevFlow <no-reply@devflow.test>',
    smtp: {
      host: 'smtp.example.com',
      port: 465,
      secure: true,
      user: 'mailer',
      password: 'secret-smtp-password',
    },
    passwordResetUrl: 'https://app.devflow.test/reset',
  });

  assert.throws(
    () =>
      getEmailConfig({
        EMAIL_PROVIDER: 'sendgrid',
        SMTP_PORT: '70000',
        SMTP_SECURE: 'maybe',
        PASSWORD_RESET_URL: 'ftp://bad.example.com',
      }),
    (err) => {
      assert.match(err.message, /EMAIL_PROVIDER:/);
      assert.match(err.message, /SMTP_PORT:/);
      assert.match(err.message, /SMTP_SECURE:/);
      assert.match(err.message, /PASSWORD_RESET_URL:/);
      return true;
    },
  );

  assert.throws(
    () =>
      getEmailConfig({
        SMTP_PASSWORD: 'do-not-leak-this-password',
      }),
    (err) => {
      assert.match(err.message, /SMTP_USER:/);
      assert.equal(err.message.includes('do-not-leak-this-password'), false);
      return true;
    },
  );

  assert.throws(
    () =>
      getEmailConfig({
        NODE_ENV: 'production',
        PASSWORD_RESET_URL: 'http://app.example.com/reset',
      }),
    (err) => {
      assert.match(err.message, /PASSWORD_RESET_URL: must use https:\/\/ in production/);
      return true;
    },
  );
});
