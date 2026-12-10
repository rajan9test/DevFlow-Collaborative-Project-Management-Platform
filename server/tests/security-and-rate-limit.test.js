import { after, before, describe, it } from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';

process.env.NODE_ENV = 'test';
process.env.CLIENT_URL = 'http://localhost:5173';
process.env.RATE_LIMIT_MAX = '3';
process.env.RATE_LIMIT_WINDOW_MS = '60000';

const { default: app } = await import('../src/app.js');

describe('security headers, CORS, and API rate limiting', () => {
  let server;
  let baseUrl;

  before(async () => {
    server = http.createServer(app);
    await new Promise((resolve) => {
      server.listen(0, '127.0.0.1', resolve);
    });
    baseUrl = `http://127.0.0.1:${server.address().port}`;
  });

  after(async () => {
    await new Promise((resolve) => {
      server.close(resolve);
    });
  });

  it('sets Helmet security headers', async () => {
    const response = await fetch(`${baseUrl}/`);
    assert.equal(response.status, 200);
    assert.equal(response.headers.get('x-content-type-options'), 'nosniff');
    assert.ok(response.headers.get('x-frame-options'));
  });

  it('allows configured origins and rejects unconfigured origins with 403', async () => {
    const allowedResponse = await fetch(`${baseUrl}/api/health`, {
      headers: { Origin: 'http://localhost:5173' },
    });
    assert.equal(
      allowedResponse.headers.get('access-control-allow-origin'),
      'http://localhost:5173',
    );
    assert.equal(allowedResponse.headers.get('access-control-allow-credentials'), 'true');

    const blockedResponse = await fetch(`${baseUrl}/api/health`, {
      headers: { Origin: 'https://unauthorized-origin.example' },
    });
    assert.equal(blockedResponse.status, 403);
    assert.equal(blockedResponse.headers.get('access-control-allow-origin'), null);
  });

  it('returns 429 when the configured API rate limit is exceeded', async () => {
    const statuses = [];
    for (let index = 0; index < 6; index += 1) {
      const response = await fetch(`${baseUrl}/api/health`);
      statuses.push(response.status);
    }

    assert.ok(
      statuses.includes(429),
      `Expected at least one 429 response, received: ${statuses.join(', ')}`,
    );
  });
});
