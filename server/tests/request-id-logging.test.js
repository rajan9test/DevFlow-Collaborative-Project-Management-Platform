import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import express from 'express';
import {
  isValidRequestId,
  resolveRequestId,
  requestIdMiddleware,
  REQUEST_ID_HEADER
} from '../src/middleware/request-id.js';
import { createRequestLogger } from '../src/middleware/request-logger.js';
import { createLogger, sanitizePath, redactSensitive, redactString } from '../src/utils/logger.js';
import { createErrorHandler } from '../src/middleware/error-handler.js';
import { notFound } from '../src/middleware/not-found.js';
import app from '../src/app.js';

const UUID_V4_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

function createMemoryLogSink() {
  const lines = [];
  const stream = {
    write(chunk) {
      lines.push(String(chunk).trimEnd());
    }
  };
  const logger = createLogger({
    level: 'debug',
    stream,
    now: () => '2026-12-10T00:00:00.000Z'
  });

  return {
    logger,
    lines,
    entries: () => lines.map((line) => JSON.parse(line))
  };
}

function createObservedTestApp(logger, configureRoutes) {
  const testApp = express();
  testApp.use(requestIdMiddleware);
  testApp.use(express.json({ limit: '1mb' }));
  testApp.use(createRequestLogger({ logger }));
  testApp.get('/', (_req, res) => res.json({ success: true, message: 'Welcome to DevFlow API' }));
  testApp.get('/api/health', (_req, res) => res.json({ success: true }));

  if (typeof configureRoutes === 'function') {
    configureRoutes(testApp);
  }

  testApp.use(notFound);
  testApp.use(createErrorHandler(logger));
  return testApp;
}

async function withServer(targetApp, fn) {
  const server = http.createServer(targetApp);
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const address = server.address();
  const baseUrl = `http://127.0.0.1:${address.port}`;

  try {
    return await fn(baseUrl);
  } finally {
    await new Promise((resolve, reject) => server.close((err) => (err ? reject(err) : resolve())));
  }
}

describe('Request ID validation and middleware', () => {
  it('generates a UUID v4 request ID when none is provided', () => {
    const req = { headers: {} };
    const headers = {};
    const res = {
      locals: {},
      setHeader(name, value) {
        headers[name] = value;
      }
    };
    let nextCalled = false;

    requestIdMiddleware(req, res, () => {
      nextCalled = true;
    });

    assert.equal(nextCalled, true);
    assert.match(req.id, UUID_V4_REGEX);
    assert.equal(res.locals.requestId, req.id);
    assert.equal(headers[REQUEST_ID_HEADER], req.id);
  });

  it('accepts a valid incoming X-Request-ID header', () => {
    const validIds = [
      '550e8400-e29b-41d4-a716-446655440000',
      'client-req_12345',
      'a'.repeat(64)
    ];

    for (const id of validIds) {
      assert.equal(isValidRequestId(id), true);
      assert.equal(resolveRequestId(id), id);
    }
  });

  it('rejects and replaces invalid, oversized, and injection-prone request IDs', () => {
    const invalidIds = [
      '',
      '   ',
      'invalid id with spaces',
      'abc\r\nX-Injected: true',
      'abc\n',
      'abc\0def',
      '<script>alert(1)</script>',
      '../etc/passwd',
      'a'.repeat(65),
      ['id-one', 'id-two'],
      null,
      undefined
    ];

    for (const badId of invalidIds) {
      assert.equal(isValidRequestId(badId), false);
      const resolved = resolveRequestId(badId);
      assert.match(resolved, UUID_V4_REGEX);
      assert.notEqual(resolved, badId);
    }
  });
});

describe('Structured logger and sensitive data redaction', () => {
  it('recursively redacts passwords, tokens, secrets, headers, and bodies', () => {
    const sink = createMemoryLogSink();

    sink.logger.info('Audit event', {
      requestId: 'req-123',
      password: 'plain-password',
      authorization: 'Bearer super-secret-jwt',
      cookie: 'session=xyz',
      body: { username: 'alice', secret: 'hidden' },
      nested: {
        apiKey: 'key-12345',
        tokens: [{ id: 1, value: 'secret-val' }],
        items: [{ refreshToken: 'ref-999', label: 'primary' }]
      },
      rawNote: 'Using Basic dXNlcjpwYXNz and https://admin:pw123@db.local/app?token=abc'
    });

    const [entry] = sink.entries();
    assert.equal(entry.timestamp, '2026-12-10T00:00:00.000Z');
    assert.equal(entry.level, 'info');
    assert.equal(entry.requestId, 'req-123');
    assert.equal(entry.password, '[REDACTED]');
    assert.equal(entry.authorization, '[REDACTED]');
    assert.equal(entry.cookie, '[REDACTED]');
    assert.equal(entry.body, '[REDACTED]');
    assert.equal(entry.nested.apiKey, '[REDACTED]');
    assert.equal(entry.nested.tokens, '[REDACTED]');
    assert.equal(entry.nested.items[0].refreshToken, '[REDACTED]');
    assert.equal(entry.nested.items[0].label, 'primary');

    const raw = JSON.stringify(entry);
    assert.ok(!raw.includes('plain-password'));
    assert.ok(!raw.includes('super-secret-jwt'));
    assert.ok(!raw.includes('key-12345'));
    assert.ok(!raw.includes('ref-999'));
    assert.ok(!raw.includes('dXNlcjpwYXNz'));
    assert.ok(!raw.includes('pw123'));
    assert.ok(!raw.includes('token=abc'));
  });

  it('scrubs free-form secret=, token=, password=, apiKey=, and DB credential strings', () => {
    const input = [
      'Auth failed with secret=myTopSecret99',
      'token=eyJhbGciOiJIUzI1NiJ9.payload.sig',
      'password="my secret pass"',
      "api_key='sk_live_51ABC'",
      'client_secret: cli-sec-42',
      'postgresql://devflow:dbSecretPass@db.internal:5432/devflow',
      'Authorization: Bearer headerSecretToken'
    ].join(' | ');

    const scrubbed = redactString(input);

    assert.ok(!scrubbed.includes('myTopSecret99'));
    assert.ok(!scrubbed.includes('eyJhbGciOiJIUzI1NiJ9'));
    assert.ok(!scrubbed.includes('my secret pass'));
    assert.ok(!scrubbed.includes('sk_live_51ABC'));
    assert.ok(!scrubbed.includes('cli-sec-42'));
    assert.ok(!scrubbed.includes('dbSecretPass'));
    assert.ok(!scrubbed.includes('headerSecretToken'));
    assert.ok(scrubbed.includes('[REDACTED]'));
    assert.equal(redactString('Request failed for requestId=req-42 status=500'), 'Request failed for requestId=req-42 status=500');
  });

  it('sanitizes sensitive values inside Error messages, Error.cause, and error metadata', () => {
    const sink = createMemoryLogSink();
    const rootCause = new Error('Upstream rejected token=cause-token-777 and password=cause-pw');
    const err = new Error('DB login failed secret=err-secret-888 postgresql://svc:pgpass99@localhost/app', {
      cause: rootCause
    });
    err.code = 'EAUTH';
    err.details = {
      apiKey: 'nested-api-key-111',
      note: 'Retry with token=retry-token-222'
    };

    sink.logger.error('Unhandled failure', {
      requestId: 'err-log-1',
      error: err,
      metadata: {
        secret: 'meta-secret-333',
        hint: 'password=inline-meta-pass'
      }
    });

    const rawOutput = sink.lines.join('\n');
    assert.ok(!rawOutput.includes('cause-token-777'));
    assert.ok(!rawOutput.includes('cause-pw'));
    assert.ok(!rawOutput.includes('err-secret-888'));
    assert.ok(!rawOutput.includes('pgpass99'));
    assert.ok(!rawOutput.includes('nested-api-key-111'));
    assert.ok(!rawOutput.includes('retry-token-222'));
    assert.ok(!rawOutput.includes('meta-secret-333'));
    assert.ok(!rawOutput.includes('inline-meta-pass'));

    const [entry] = sink.entries();
    assert.equal(entry.requestId, 'err-log-1');
    assert.equal(entry.error.details.apiKey, '[REDACTED]');
    assert.equal(entry.metadata.secret, '[REDACTED]');
  });

  it('strips query strings in sanitizePath', () => {
    assert.equal(sanitizePath('/api/auth/reset?token=secret123#frag'), '/api/auth/reset');
    assert.equal(sanitizePath('https://example.com/api/health?apiKey=123'), '/api/health');
    assert.equal(sanitizePath(''), '/');
  });

  it('never crashes on circular references, throwing getters, shared refs, or failing streams', () => {
    const circular = { name: 'node' };
    circular.self = circular;
    const shared = { label: 'shared-ok' };

    const throwingGetter = {};
    Object.defineProperty(throwingGetter, 'boom', {
      enumerable: true,
      get() {
        throw new Error('getter failure');
      }
    });

    const redactedCircular = redactSensitive({ circular, first: shared, second: shared });
    assert.equal(redactedCircular.circular.self, '[Circular]');
    assert.deepEqual(redactedCircular.first, { label: 'shared-ok' });
    assert.deepEqual(redactedCircular.second, { label: 'shared-ok' });

    const failingLogger = createLogger({
      stream: {
        write() {
          throw new Error('disk full');
        }
      }
    });

    assert.doesNotThrow(() => {
      failingLogger.info('Safe write', { circular, throwingGetter, count: 1n });
      failingLogger.error('Safe error', new Error('something broke'));
    });
  });
});

describe('Express app integration for request ID, structured logging, 404, and errors', () => {
  it('preserves real app routes, CORS, rate-limit headers, and X-Request-ID', async () => {
    await withServer(app, async (baseUrl) => {
      const rootRes = await fetch(`${baseUrl}/`, {
        headers: {
          Origin: 'http://localhost:5173',
          'X-Request-ID': 'app-root-check_1'
        }
      });
      assert.equal(rootRes.status, 200);
      assert.equal(rootRes.headers.get('x-request-id'), 'app-root-check_1');
      assert.equal(rootRes.headers.get('access-control-allow-origin'), 'http://localhost:5173');
      const rootBody = await rootRes.json();
      assert.equal(rootBody.success, true);
      assert.equal(rootBody.message, 'Welcome to DevFlow API');

      const healthRes = await fetch(`${baseUrl}/api/health`);
      assert.equal(healthRes.status, 200);
      assert.match(healthRes.headers.get('x-request-id'), UUID_V4_REGEX);
      assert.match(healthRes.headers.get('ratelimit') || '', /limit=300/);
      assert.ok(healthRes.headers.get('x-content-type-options'));
    });
  });

  it('returns X-Request-ID header and logs structured JSON without secrets', async () => {
    const sink = createMemoryLogSink();
    const testApp = createObservedTestApp(sink.logger);

    await withServer(testApp, async (baseUrl) => {
      const response = await fetch(`${baseUrl}/api/health?token=secretQueryToken&password=pw`, {
        method: 'GET',
        headers: {
          'X-Request-ID': 'valid-req_001',
          Authorization: 'Bearer top-secret-bearer',
          Cookie: 'sid=secret-cookie'
        }
      });

      assert.equal(response.status, 200);
      assert.equal(response.headers.get('x-request-id'), 'valid-req_001');
      const body = await response.json();
      assert.equal(body.success, true);
    });

    const entries = sink.entries();
    assert.equal(entries.length, 1);
    const log = entries[0];
    assert.equal(log.level, 'info');
    assert.equal(log.message, 'HTTP request');
    assert.equal(log.requestId, 'valid-req_001');
    assert.equal(log.method, 'GET');
    assert.equal(log.path, '/api/health');
    assert.equal(log.status, 200);
    assert.equal(typeof log.durationMs, 'number');

    const rawLog = JSON.stringify(log);
    assert.ok(!rawLog.includes('secretQueryToken'));
    assert.ok(!rawLog.includes('top-secret-bearer'));
    assert.ok(!rawLog.includes('secret-cookie'));
  });

  it('replaces invalid incoming X-Request-ID in response header and logs', async () => {
    const sink = createMemoryLogSink();
    const testApp = createObservedTestApp(sink.logger);

    await withServer(testApp, async (baseUrl) => {
      const badHeader = 'bad id with spaces and $chars!';
      const response = await fetch(`${baseUrl}/`, {
        headers: { 'X-Request-ID': badHeader }
      });

      assert.equal(response.status, 200);
      const responseId = response.headers.get('x-request-id');
      assert.match(responseId, UUID_V4_REGEX);
      assert.notEqual(responseId, badHeader);

      const [log] = sink.entries();
      assert.equal(log.requestId, responseId);
    });
  });

  it('assigns independent request IDs to multiple requests on real app', async () => {
    await withServer(app, async (baseUrl) => {
      const [res1, res2, res3] = await Promise.all([
        fetch(`${baseUrl}/api/health`),
        fetch(`${baseUrl}/api/health`),
        fetch(`${baseUrl}/api/health`)
      ]);

      const ids = [
        res1.headers.get('x-request-id'),
        res2.headers.get('x-request-id'),
        res3.headers.get('x-request-id')
      ];

      for (const id of ids) {
        assert.match(id, UUID_V4_REGEX);
      }
      assert.equal(new Set(ids).size, 3);
    });
  });

  it('includes requestId in 404 responses on real app and strips query params', async () => {
    await withServer(app, async (baseUrl) => {
      const response = await fetch(`${baseUrl}/api/non-existent?apiKey=leak123`, {
        headers: { 'X-Request-ID': 'trace-404-check' }
      });

      assert.equal(response.status, 404);
      assert.equal(response.headers.get('x-request-id'), 'trace-404-check');

      const data = await response.json();
      assert.equal(data.success, false);
      assert.equal(data.requestId, 'trace-404-check');
      assert.equal(data.message, 'Route not found: GET /api/non-existent');
      assert.ok(!data.message.includes('leak123'));
    });
  });

  it('scrubs secrets in error logs, includes requestId, and hides stacks in production', async () => {
    const sink = createMemoryLogSink();
    const testApp = createObservedTestApp(sink.logger, (instance) => {
      instance.post('/api/boom', (_req, _res, next) => {
        const err = new Error(
          'Database connection failed with secret=xyz-hidden token=tok-hidden password=pw-hidden'
        );
        err.statusCode = 500;
        next(err);
      });
    });

    const previousNodeEnv = process.env.NODE_ENV;
    process.env.NODE_ENV = 'production';

    try {
      await withServer(testApp, async (baseUrl) => {
        const response = await fetch(`${baseUrl}/api/boom`, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'X-Request-ID': 'err-req-500'
          },
          body: JSON.stringify({ password: 'my-secret-password' })
        });

        assert.equal(response.status, 500);
        assert.equal(response.headers.get('x-request-id'), 'err-req-500');

        const data = await response.json();
        assert.equal(data.success, false);
        assert.equal(data.message, 'Internal server error');
        assert.equal(data.requestId, 'err-req-500');
        assert.equal(data.stack, undefined);
      });
    } finally {
      if (previousNodeEnv === undefined) {
        delete process.env.NODE_ENV;
      } else {
        process.env.NODE_ENV = previousNodeEnv;
      }
    }

    const entries = sink.entries();
    assert.ok(entries.length >= 2);
    const allLogsRaw = sink.lines.join('\n');
    assert.ok(!allLogsRaw.includes('my-secret-password'));
    assert.ok(!allLogsRaw.includes('xyz-hidden'));
    assert.ok(!allLogsRaw.includes('tok-hidden'));
    assert.ok(!allLogsRaw.includes('pw-hidden'));
    assert.ok(entries.every((entry) => entry.requestId === 'err-req-500'));
  });

  it('sanitizes error metadata even when createErrorHandler receives a plain unredacted logger', () => {
    const captured = [];
    const rawLogger = {
      error(message, meta) {
        captured.push({ level: 'error', message, meta });
      },
      warn(message, meta) {
        captured.push({ level: 'warn', message, meta });
      }
    };

    const handler = createErrorHandler(rawLogger);
    const req = { id: 'raw-err-1', method: 'POST', originalUrl: '/api/auth/login?token=urltok' };
    const res = {
      headersSent: false,
      locals: { requestId: 'raw-err-1' },
      status() {
        return this;
      },
      json() {
        return this;
      }
    };

    const err = new Error('Login failed: password=plainPass123 secret=sec999 token=tok888');
    err.statusCode = 401;
    handler(err, req, res, () => {});

    assert.equal(captured.length, 1);
    const loggedJson = JSON.stringify(captured[0]);
    assert.ok(!loggedJson.includes('plainPass123'));
    assert.ok(!loggedJson.includes('sec999'));
    assert.ok(!loggedJson.includes('tok888'));
    assert.ok(!loggedJson.includes('urltok'));
    assert.equal(captured[0].meta.requestId, 'raw-err-1');
  });

  it('attaches requestId to 400 error responses caused by malformed JSON bodies on real app', async () => {
    await withServer(app, async (baseUrl) => {
      const response = await fetch(`${baseUrl}/api/health`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'X-Request-ID': 'bad-json-req-400'
        },
        body: '{"broken": '
      });

      assert.equal(response.status, 400);
      assert.equal(response.headers.get('x-request-id'), 'bad-json-req-400');

      const data = await response.json();
      assert.equal(data.success, false);
      assert.equal(data.requestId, 'bad-json-req-400');
    });
  });

  it('handles logger failures and edge cases inside errorHandler and notFound safely', () => {
    const throwingLogger = {
      error() {
        throw new Error('logger offline');
      },
      warn() {
        throw new Error('logger offline');
      }
    };

    const handler = createErrorHandler(throwingLogger);
    let capturedStatus;
    let capturedJson;
    const req = { id: 'safe-err-1', method: 'GET', originalUrl: '/api/fail?token=secret' };
    const res = {
      headersSent: false,
      locals: { requestId: 'safe-err-1' },
      status(code) {
        capturedStatus = code;
        return this;
      },
      json(payload) {
        capturedJson = payload;
        return this;
      }
    };

    const badErr = new Error('Malformed input');
    badErr.statusCode = 'not-a-number';

    assert.doesNotThrow(() => handler(badErr, req, res, () => {}));
    assert.equal(capturedStatus, 500);
    assert.equal(capturedJson.requestId, 'safe-err-1');
    assert.equal(capturedJson.success, false);

    let delegated = false;
    handler(badErr, req, { headersSent: true }, () => {
      delegated = true;
    });
    assert.equal(delegated, true);

    let notFoundJson;
    notFound(req, {
      locals: {},
      status() {
        return this;
      },
      json(payload) {
        notFoundJson = payload;
        return this;
      }
    });
    assert.equal(notFoundJson.requestId, 'safe-err-1');
    assert.equal(notFoundJson.message, 'Route not found: GET /api/fail');
  });
});
