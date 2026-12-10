import { describe, it, before, after } from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';

process.env.NODE_ENV = 'test';
process.env.CLIENT_URL = 'http://localhost:5173';
process.env.RATE_LIMIT_MAX = '3';
process.env.RATE_LIMIT_WINDOW_MS = '60000';

const { default: app } = await import('../src/app.js');

describe('Security headers, CORS, and rate limiting', () => {
  let server;
  let baseUrl;

  before(async () => {
    server = http.createServer(app);
    await new Promise((resolve) => {
      server.listen(0, '127.0.0.1', resolve);
    });
    const { port } = server.address();
    baseUrl = `http://127.0.0.1:${port}`;
  });

  after(async () => {
    await new Promise((resolve) => {
      server.close(resolve);
    });
  });

  it('sets Helmet security headers on responses', async () => {
    const res = await fetch(`${baseUrl}/`);
    assert.equal(res.status, 200);
    assert.equal(res.headers.get('x-content-type-options'), 'nosniff');
    assert.ok(res.headers.get('x-frame-options'));
  });

  it('allows configured origin and blocks disallowed origin', async () => {
    const allowedRes = await fetch(`${baseUrl}/api/health`, {
      headers: { Origin: 'http://localhost:5173' },
    });
    assert.equal(allowedRes.headers.get('access-control-allow-origin'), 'http://localhost:5173');

    const blockedRes = await fetch(`${baseUrl}/api/health`, {
      headers: { Origin: 'https://unauthorized-origin.example' },
    });
    assert.equal(blockedRes.headers.get('access-control-allow-origin'), null);
    assert.ok(blockedRes.status === 403 || blockedRes.status === 500);
  });

  it('returns 429 when /api rate limit is exceeded', async () => {
    const statuses = [];
    for (let i = 0; i < 6; i += 1) {
      const res = await fetch(`${baseUrl}/api/health`);
      statuses.push(res.status);
    }

    assert.ok(statuses.includes(429), `Expected at least one 429 in statuses: ${statuses.join(', ')}`);
  });
});