import test from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import dotenv from 'dotenv';
import { validateProductionConfig } from '../src/utils/release-preflight.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(__dirname, '../..');
const VALID_SECRET = '9f8e7d6c5b4a39281726354453627180abcdef1234567890';
const VALID_TLS_DB_URL =
  'postgresql://devflow:strong_db_pass_99@db.example.com:5432/devflow?sslmode=require';

test('validateProductionConfig accepts hardened production settings without exposing secrets', () => {
  const result = validateProductionConfig({
    NODE_ENV: 'production',
    PORT: '8080',
    CLIENT_URL: 'https://app.devflow.example.com',
    DATABASE_URL: VALID_TLS_DB_URL,
    JWT_SECRET: VALID_SECRET,
    JWT_EXPIRES_IN: '12h',
  });

  assert.equal(result.ok, true);
  assert.deepEqual(result.warnings, []);
  assert.deepEqual(result.summary, {
    nodeEnv: 'production',
    port: 8080,
    clientOriginProtocol: 'https:',
    databaseHasSslMode: true,
    jwtExpiresIn: '12h',
  });

  const serialized = JSON.stringify(result);
  assert.equal(serialized.includes(VALID_SECRET), false);
  assert.equal(serialized.includes('strong_db_pass_99'), false);
});

test('validateProductionConfig rejects non-HTTPS CLIENT_URL as a hard error and warns on missing sslmode', () => {
  assert.throws(
    () =>
      validateProductionConfig({
        NODE_ENV: 'production',
        CLIENT_URL: 'http://app.devflow.example.com',
        DATABASE_URL: VALID_TLS_DB_URL,
        JWT_SECRET: VALID_SECRET,
      }),
    /CLIENT_URL: must use https:\/\/ in production/
  );

  const withoutSslMode = validateProductionConfig({
    NODE_ENV: 'production',
    CLIENT_URL: 'https://app.devflow.example.com',
    DATABASE_URL: 'postgresql://devflow:strong_db_pass_99@db.example.com:5432/devflow',
    JWT_SECRET: VALID_SECRET,
  });

  assert.equal(withoutSslMode.ok, true);
  assert.equal(withoutSslMode.warnings.length, 1);
  assert.match(withoutSslMode.warnings[0], /sslmode/);
});

test('validateProductionConfig fails on missing JWT_SECRET, weak JWT_SECRET, invalid CLIENT_URL, and non-production NODE_ENV without leaking secrets', () => {
  assert.throws(
    () =>
      validateProductionConfig({
        NODE_ENV: 'production',
        CLIENT_URL: 'https://app.devflow.example.com',
        DATABASE_URL: VALID_TLS_DB_URL,
      }),
    /JWT_SECRET: is required/
  );

  const weakSecret = 'changeme_secret_that_is_over_32_characters_long';
  const dbSecret = 'super_secret_db_password_do_not_echo';
  assert.throws(
    () =>
      validateProductionConfig({
        NODE_ENV: 'production',
        CLIENT_URL: 'https://app.devflow.example.com',
        DATABASE_URL: `postgresql://devflow:${dbSecret}@db.example.com:5432/devflow?sslmode=require`,
        JWT_SECRET: weakSecret,
      }),
    (err) => {
      assert.match(err.message, /JWT_SECRET:/);
      assert.equal(err.message.includes(weakSecret), false);
      assert.equal(err.message.includes(dbSecret), false);
      return true;
    }
  );

  for (const invalidUrl of [
    'http://localhost:5173',
    'ftp://app.devflow.example.com',
    'not-a-url',
    'https://app.example.com/dashboard',
    'https://app.example.com/',
    'https://app.example.com?foo=bar',
    'https://app.example.com#section',
  ]) {
    assert.throws(
      () =>
        validateProductionConfig({
          NODE_ENV: 'production',
          CLIENT_URL: invalidUrl,
          DATABASE_URL: VALID_TLS_DB_URL,
          JWT_SECRET: VALID_SECRET,
        }),
      /CLIENT_URL:/
    );
  }

  for (const nonProdEnv of [undefined, 'development', 'test']) {
    assert.throws(
      () =>
        validateProductionConfig({
          ...(nonProdEnv !== undefined ? { NODE_ENV: nonProdEnv } : {}),
          CLIENT_URL: 'https://app.devflow.example.com',
          DATABASE_URL: VALID_TLS_DB_URL,
          JWT_SECRET: VALID_SECRET,
        }),
      /NODE_ENV: must be set to "production"/
    );
  }

  const envExamplePath = path.resolve(__dirname, '../.env.example');
  const parsedExample = dotenv.parse(fs.readFileSync(envExamplePath, 'utf8'));

  assert.throws(
    () => validateProductionConfig(parsedExample),
    (err) => {
      assert.match(err.message, /NODE_ENV:/);
      assert.match(err.message, /CLIENT_URL:/);
      assert.match(err.message, /DATABASE_URL:/);
      assert.match(err.message, /JWT_SECRET:/);
      assert.equal(err.message.includes('devflow_local_password'), false);
      assert.equal(err.message.includes('replace_this_'), false);
      return true;
    }
  );
});

test('release-preflight CLI exits non-zero on invalid env and zero on valid production env', () => {
  const scriptPath = path.resolve(__dirname, '../src/utils/release-preflight.js');
  const tempWorkDir = fs.mkdtempSync(path.join(repoRoot, 'server', '.tmp-preflight-'));

  try {
    const failed = spawnSync(process.execPath, [scriptPath], {
      cwd: tempWorkDir,
      env: {
        PATH: process.env.PATH,
        NODE_ENV: 'production',
        CLIENT_URL: 'http://localhost:5173',
        DATABASE_URL: 'postgresql://devflow:devflow_local_password@localhost:5432/devflow',
        JWT_SECRET: 'too_short',
      },
      encoding: 'utf8',
    });

    assert.notEqual(failed.status, 0);
    assert.match(failed.stderr, /Production preflight failed:/);
    assert.equal(failed.stderr.includes('devflow_local_password'), false);
    assert.equal(failed.stderr.includes('too_short'), false);

    const passed = spawnSync(process.execPath, [scriptPath], {
      cwd: tempWorkDir,
      env: {
        PATH: process.env.PATH,
        NODE_ENV: 'production',
        CLIENT_URL: 'https://app.devflow.example.com',
        DATABASE_URL: VALID_TLS_DB_URL,
        JWT_SECRET: VALID_SECRET,
      },
      encoding: 'utf8',
    });

    assert.equal(passed.status, 0);
    assert.match(passed.stdout, /Production preflight passed:/);
    assert.equal(passed.stdout.includes(VALID_SECRET), false);
    assert.equal(passed.stdout.includes('strong_db_pass_99'), false);
  } finally {
    fs.rmSync(tempWorkDir, { recursive: true, force: true });
  }
});

test('deployment and release guide covers all required operational areas and valid workspace scripts', () => {
  const guidePath = path.join(repoRoot, 'docs/DEPLOYMENT_AND_RELEASE_GUIDE.md');
  assert.equal(fs.existsSync(guidePath), true);

  const guide = fs.readFileSync(guidePath, 'utf8');
  for (const heading of [
    /Production Environment Setup/i,
    /Secret Management/i,
    /Database Migration/i,
    /Frontend & Backend Build and Start/i,
    /HTTPS/i,
    /Backups/i,
    /Logging/i,
    /Monitoring/i,
    /Rollback Checklist/i,
  ]) {
    assert.match(guide, heading);
  }

  const rootPkg = JSON.parse(fs.readFileSync(path.join(repoRoot, 'package.json'), 'utf8'));
  const serverPkg = JSON.parse(fs.readFileSync(path.join(repoRoot, 'server/package.json'), 'utf8'));
  const clientPkg = JSON.parse(fs.readFileSync(path.join(repoRoot, 'client/package.json'), 'utf8'));

  for (const script of ['build', 'test', 'db:generate', 'db:migrate']) {
    assert.ok(rootPkg.scripts[script], `Missing root script: ${script}`);
  }
  for (const script of ['check', 'start', 'test', 'db:generate', 'db:validate', 'release:check']) {
    assert.ok(serverPkg.scripts[script], `Missing server script: ${script}`);
  }
  for (const script of ['build', 'preview']) {
    assert.ok(clientPkg.scripts[script], `Missing client script: ${script}`);
  }

  const gitignore = fs.readFileSync(path.join(repoRoot, '.gitignore'), 'utf8');
  assert.match(gitignore, /^\.env$/m);
  assert.match(gitignore, /^\.env\.\*$/m);
  assert.match(gitignore, /^!\.env\.example$/m);
});
