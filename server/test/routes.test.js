import assert from 'node:assert/strict';
import { once } from 'node:events';
import { createServer } from 'node:http';
import test from 'node:test';
import app from '../src/app.js';

let server;
let baseUrl;

test.before(async () => {
  server = createServer(app);
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  baseUrl = `http://127.0.0.1:${server.address().port}`;
});

test.after(async () => {
  server.close();
  await once(server, 'close');
});

for (const path of ['/api/v1/health', '/api/health']) {
  test(`GET ${path} returns the health response`, async () => {
    const response = await fetch(`${baseUrl}${path}`);
    const body = await response.json();

    assert.equal(response.status, 200);
    assert.equal(body.success, true);
    assert.equal(body.message, 'DevFlow API is running');
    assert.equal(body.data.status, 'healthy');
    assert.equal(typeof body.data.timestamp, 'string');
    assert.equal(typeof body.data.uptime, 'number');
  });
}
