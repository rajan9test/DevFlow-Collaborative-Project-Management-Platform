import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import app from '../src/app.js';

let server;
let baseUrl;

before(async () => {
  server = app.listen(0);
  await new Promise((resolve, reject) => {
    server.once('listening', resolve);
    server.once('error', reject);
  });

  const address = server.address();
  baseUrl = `http://127.0.0.1:${address.port}`;
});

after(async () => {
  if (!server) return;
  await new Promise((resolve, reject) => {
    server.close((error) => (error ? reject(error) : resolve()));
  });
});

test('GET / returns the API welcome response', async () => {
  const response = await fetch(baseUrl);
  const body = await response.json();

  assert.equal(response.status, 200);
  assert.equal(body.success, true);
  assert.equal(body.message, 'Welcome to DevFlow API');
});

test('GET /api/health returns a healthy status and timestamp', async () => {
  const response = await fetch(`${baseUrl}/api/health`);
  const body = await response.json();

  assert.equal(response.status, 200);
  assert.equal(body.success, true);
  assert.equal(body.data.status, 'healthy');
  assert.ok(Number.isFinite(Date.parse(body.data.timestamp)));
  assert.equal(typeof body.data.uptime, 'number');
});

test('project reads are mounted and require authentication', async () => {
  const response = await fetch(`${baseUrl}/api/v1/projects/11111111-1111-4111-8111-111111111111`);
  const body = await response.json();

  assert.equal(response.status, 401);
  assert.equal(body.code, 'UNAUTHENTICATED');
});

test('project task reads are mounted and require authentication', async () => {
  const response = await fetch(
    `${baseUrl}/api/v1/projects/11111111-1111-4111-8111-111111111111/tasks`,
  );
  const body = await response.json();

  assert.equal(response.status, 401);
  assert.equal(body.code, 'UNAUTHENTICATED');
});

test('unknown routes return a structured 404 response', async () => {
  const response = await fetch(`${baseUrl}/route-that-does-not-exist`);
  const body = await response.json();

  assert.equal(response.status, 404);
  assert.equal(body.success, false);
  assert.match(body.message, /Route not found/);
});

test('unsupported methods return a structured 404 response', async () => {
  const response = await fetch(`${baseUrl}/api/health`, { method: 'POST' });
  const body = await response.json();

  assert.equal(response.status, 404);
  assert.equal(body.success, false);
  assert.match(body.message, /Route not found: POST \/api\/health/);
});

test('malformed JSON requests return a client error', async () => {
  const response = await fetch(baseUrl, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: '{"invalid":'
  });
  const body = await response.json();

  assert.equal(response.status, 400);
  assert.equal(body.success, false);
  assert.equal(typeof body.message, 'string');
  assert.ok(body.message.length > 0);
});


test('organization member removal route is mounted and requires authentication', async () => {
  const response = await fetch(
    `${baseUrl}/api/v1/organizations/11111111-1111-4111-8111-111111111111/members/22222222-2222-4222-8222-222222222222`,
    { method: 'DELETE' },
  );
  const body = await response.json();
  assert.equal(response.status, 401);
  assert.equal(body.code, 'UNAUTHENTICATED');
});
