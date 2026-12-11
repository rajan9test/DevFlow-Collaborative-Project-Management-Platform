import './helpers/setup-env.js';
import test, { after, before } from 'node:test';
import assert from 'node:assert/strict';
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
  await new Promise((resolve, reject) => server.close((error) => error ? reject(error) : resolve()));
});

test('GET /api/docs describes mounted API modules without exposing environment configuration', async () => {
  const response = await fetch(`${baseUrl}/api/docs`);
  const payload = await response.json();

  assert.equal(response.status, 200);
  assert.equal(payload.success, true);
  assert.equal(payload.data.name, 'DevFlow API');
  assert.equal(payload.data.basePath, '/api');
  assert.ok(payload.data.modules.some((module) => module.name === 'Users' && module.paths.includes('/api/v1/users')));
  assert.ok(payload.data.modules.some((module) => module.name === 'Task import' && module.paths.includes('/api/v1')));
  assert.ok(payload.data.modules.some((module) => (
    module.name === 'Milestones' &&
    module.paths.includes('/api/v1/projects/:projectId/milestones') &&
    module.paths.includes('/api/projects/:projectId/milestones')
  )));
  assert.ok(payload.data.conventions.authentication);
  assert.equal(JSON.stringify(payload).includes(process.env.DATABASE_URL), false);
  assert.equal(JSON.stringify(payload).includes(process.env.JWT_SECRET), false);
});
