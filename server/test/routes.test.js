import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import app from '../src/app.js';

let server;
let baseUrl;

before(async () => {
  server = app.listen(0, '127.0.0.1');
  await new Promise((resolve, reject) => {
    server.once('listening', resolve);
    server.once('error', reject);
  });
  baseUrl = `http://127.0.0.1:${server.address().port}`;
});

after(async () => {
  if (!server) return;
  await new Promise((resolve, reject) => {
    server.close((error) => error ? reject(error) : resolve());
  });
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

test('task routes require the shared bearer-token authentication contract', async () => {
  const response = await fetch(`${baseUrl}/api/v1/projects/00000000-0000-0000-0000-000000000000/tasks`);
  const body = await response.json();

  assert.equal(response.status, 401);
  assert.equal(body.success, false);
  assert.equal(body.code, 'UNAUTHENTICATED');
});
