import { describe, it, before, after, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import crypto from 'node:crypto';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';

const tempStorageDir = await fs.mkdtemp(path.join(os.tmpdir(), 'devflow-attachments-test-'));

process.env.NODE_ENV = 'test';
process.env.DATABASE_URL = 'postgresql://postgres:postgres@localhost:5432/devflow_test';
process.env.JWT_SECRET = 'test-jwt-secret-that-is-at-least-32-characters-long';
process.env.LOCAL_STORAGE_DIR = tempStorageDir;
process.env.ATTACHMENT_MAX_SIZE_BYTES = '1024';

const { default: app } = await import('../src/app.js');
const { prisma } = await import('../src/config/database.js');
const { getStorageProvider } = await import('../src/services/storage/index.js');

function signJwt(payload, secret = process.env.JWT_SECRET) {
  const header = Buffer.from(JSON.stringify({ alg: 'HS256', typ: 'JWT' })).toString('base64url');
  const body = Buffer.from(JSON.stringify(payload)).toString('base64url');
  const sig = crypto.createHmac('sha256', secret).update(`${header}.${body}`).digest('base64url');
  return `${header}.${body}.${sig}`;
}

function buildMultipartBody({ fieldName = 'file', filename = 'test.jpg', contentType = 'image/jpeg', content, fields = {} }) {
  const boundary = '----DevFlowTestBoundary7MA4YWxkTrZu0gW';
  const chunks = [];

  for (const [key, value] of Object.entries(fields)) {
    chunks.push(Buffer.from(`--${boundary}\r\nContent-Disposition: form-data; name="${key}"\r\n\r\n${value}\r\n`));
  }

  if (content !== undefined) {
    chunks.push(
      Buffer.from(
        `--${boundary}\r\nContent-Disposition: form-data; name="${fieldName}"; filename="${filename}"\r\nContent-Type: ${contentType}\r\n\r\n`
      )
    );
    chunks.push(Buffer.isBuffer(content) ? content : Buffer.from(content));
    chunks.push(Buffer.from('\r\n'));
  }

  chunks.push(Buffer.from(`--${boundary}--\r\n`));
  return {
    boundary,
    body: Buffer.concat(chunks)
  };
}

const VALID_JPEG = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10, 0x4a, 0x46, 0x49, 0x46]);
const VALID_PDF = Buffer.from('%PDF-1.4\n1 0 obj\n<<>>\nendobj\n%%EOF');

describe('Secure Attachment Upload & Download API', () => {
  let server;
  let baseUrl;

  const tenantA = '11111111-1111-1111-1111-111111111111';
  const tenantB = '22222222-2222-2222-2222-222222222222';
  const userA = 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa';
  const userB = 'bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb';

  const tokenA = signJwt({ sub: userA, organizationId: tenantA, exp: Math.floor(Date.now() / 1000) + 3600 });
  const tokenB = signJwt({ sub: userB, organizationId: tenantB, exp: Math.floor(Date.now() / 1000) + 3600 });

  const attachmentsStore = new Map();

  before(async () => {
    server = http.createServer(app);
    await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
    const { port } = server.address();
    baseUrl = `http://127.0.0.1:${port}`;
  });

  after(async () => {
    await new Promise((resolve) => server.close(resolve));
    await fs.rm(tempStorageDir, { recursive: true, force: true });
  });

  beforeEach(() => {
    attachmentsStore.clear();

    prisma.membership.findUnique = async ({ where }) => {
      const { userId, organizationId } = where.userId_organizationId;
      if (userId === userA && organizationId === tenantA) return { id: 'mem-a', userId, organizationId, role: 'MEMBER' };
      if (userId === userB && organizationId === tenantB) return { id: 'mem-b', userId, organizationId, role: 'MEMBER' };
      return null;
    };

    prisma.task.findUnique = async ({ where }) => {
      if (where.id === 'task-a') return { id: 'task-a', project: { organizationId: tenantA } };
      if (where.id === 'task-b') return { id: 'task-b', project: { organizationId: tenantB } };
      return null;
    };

    prisma.attachment.create = async ({ data }) => {
      const record = { id: crypto.randomUUID(), ...data, createdAt: new Date() };
      attachmentsStore.set(record.storageKey, record);
      return record;
    };

    prisma.attachment.findUnique = async ({ where }) => {
      return attachmentsStore.get(where.storageKey) || null;
    };
  });

  it('uploads an allowed JPEG for an authenticated & authorized user with a unique server filename', async () => {
    const { boundary, body } = buildMultipartBody({
      filename: 'avatar.jpg',
      contentType: 'image/jpeg',
      content: VALID_JPEG,
      fields: { taskId: 'task-a' }
    });

    const res = await fetch(`${baseUrl}/api/attachments`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${tokenA}`,
        'Content-Type': `multipart/form-data; boundary=${boundary}`
      },
      body
    });

    assert.equal(res.status, 201);
    const json = await res.json();
    assert.equal(json.success, true);
    assert.equal(json.data.mimeType, 'image/jpeg');
    assert.equal(json.data.size, VALID_JPEG.length);
    assert.equal(json.data.organizationId, tenantA);
    assert.equal(json.data.taskId, 'task-a');
    assert.notEqual(json.data.filename, 'avatar.jpg');
    assert.match(json.data.filename, /^[0-9a-f-]{36}\.jpg$/);
  });

  it('uploads an allowed PDF and allows authorized download', async () => {
    const { boundary, body } = buildMultipartBody({
      filename: 'spec.pdf',
      contentType: 'application/pdf',
      content: VALID_PDF
    });

    const uploadRes = await fetch(`${baseUrl}/api/attachments`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${tokenA}`,
        'Content-Type': `multipart/form-data; boundary=${boundary}`
      },
      body
    });

    assert.equal(uploadRes.status, 201);
    const { data } = await uploadRes.json();

    const downloadRes = await fetch(`${baseUrl}/api/attachments/organizations/${tenantA}/${data.filename}`, {
      headers: { Authorization: `Bearer ${tokenA}` }
    });

    assert.equal(downloadRes.status, 200);
    assert.equal(downloadRes.headers.get('x-content-type-options'), 'nosniff');
    assert.equal(downloadRes.headers.get('content-type'), 'application/pdf');
    const downloaded = Buffer.from(await downloadRes.arrayBuffer());
    assert.deepEqual(downloaded, VALID_PDF);
  });

  it('rejects upload without authentication (401)', async () => {
    const { boundary, body } = buildMultipartBody({
      filename: 'avatar.jpg',
      contentType: 'image/jpeg',
      content: VALID_JPEG
    });

    const res = await fetch(`${baseUrl}/api/attachments`, {
      method: 'POST',
      headers: { 'Content-Type': `multipart/form-data; boundary=${boundary}` },
      body
    });

    assert.equal(res.status, 401);
  });

  it('rejects upload without organization authorization (403)', async () => {
    const { boundary, body } = buildMultipartBody({
      filename: 'avatar.jpg',
      contentType: 'image/jpeg',
      content: VALID_JPEG
    });

    const res = await fetch(`${baseUrl}/api/attachments/organizations/${tenantB}`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${tokenA}`,
        'Content-Type': `multipart/form-data; boundary=${boundary}`
      },
      body
    });

    assert.equal(res.status, 403);
  });

  it('rejects unsupported MIME type (415)', async () => {
    const { boundary, body } = buildMultipartBody({
      filename: 'script.sh',
      contentType: 'application/x-sh',
      content: Buffer.from('#!/bin/sh\necho hi')
    });

    const res = await fetch(`${baseUrl}/api/attachments`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${tokenA}`,
        'Content-Type': `multipart/form-data; boundary=${boundary}`
      },
      body
    });

    assert.equal(res.status, 415);
  });

  it('rejects file extension / MIME type and actual content mismatch (415)', async () => {
    const { boundary, body } = buildMultipartBody({
      filename: 'fake.jpg',
      contentType: 'image/jpeg',
      content: Buffer.from('NOT_A_REAL_JPEG_CONTENT')
    });

    const res = await fetch(`${baseUrl}/api/attachments`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${tokenA}`,
        'Content-Type': `multipart/form-data; boundary=${boundary}`
      },
      body
    });

    assert.equal(res.status, 415);
  });

  it('rejects oversized file (413)', async () => {
    const oversized = Buffer.concat([VALID_JPEG, Buffer.alloc(2048, 0x41)]);
    const { boundary, body } = buildMultipartBody({
      filename: 'huge.jpg',
      contentType: 'image/jpeg',
      content: oversized
    });

    const res = await fetch(`${baseUrl}/api/attachments`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${tokenA}`,
        'Content-Type': `multipart/form-data; boundary=${boundary}`
      },
      body
    });

    assert.equal(res.status, 413);
  });

  it('rejects empty or malformed upload (400)', async () => {
    const res = await fetch(`${baseUrl}/api/attachments`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${tokenA}`,
        'Content-Type': 'application/json'
      },
      body: JSON.stringify({ file: 'invalid' })
    });

    assert.equal(res.status, 400);
  });

  it('rejects path traversal filename (400)', async () => {
    const { boundary, body } = buildMultipartBody({
      filename: '../../etc/passwd',
      contentType: 'image/jpeg',
      content: VALID_JPEG
    });

    const res = await fetch(`${baseUrl}/api/attachments`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${tokenA}`,
        'Content-Type': `multipart/form-data; boundary=${boundary}`
      },
      body
    });

    assert.equal(res.status, 400);
  });

  it('rejects cross-tenant download attempt (403)', async () => {
    const { boundary, body } = buildMultipartBody({
      filename: 'secret.pdf',
      contentType: 'application/pdf',
      content: VALID_PDF
    });

    const uploadRes = await fetch(`${baseUrl}/api/attachments`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${tokenA}`,
        'Content-Type': `multipart/form-data; boundary=${boundary}`
      },
      body
    });

    const { data } = await uploadRes.json();

    const downloadRes = await fetch(`${baseUrl}/api/attachments/organizations/${tenantA}/${data.filename}`, {
      headers: { Authorization: `Bearer ${tokenB}` }
    });

    assert.equal(downloadRes.status, 403);
  });

  it('returns 404 for non-existent attachment', async () => {
    const res = await fetch(`${baseUrl}/api/attachments/organizations/${tenantA}/00000000-0000-0000-0000-000000000000.pdf`, {
      headers: { Authorization: `Bearer ${tokenA}` }
    });

    assert.equal(res.status, 404);
  });

  it('handles storage provider failure safely (500)', async () => {
    const storage = getStorageProvider();
    const originalSave = storage.save.bind(storage);
    storage.save = async () => {
      throw new Error('Disk full');
    };

    try {
      const { boundary, body } = buildMultipartBody({
        filename: 'avatar.jpg',
        contentType: 'image/jpeg',
        content: VALID_JPEG
      });

      const res = await fetch(`${baseUrl}/api/attachments`, {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${tokenA}`,
          'Content-Type': `multipart/form-data; boundary=${boundary}`
        },
        body
      });

      assert.equal(res.status, 500);
    } finally {
      storage.save = originalSave;
    }
  });

  it('cleans up stored file if database persistence fails', async () => {
    const tenantDir = path.join(tempStorageDir, tenantA);
    const filesBefore = await fs.readdir(tenantDir).catch(() => []);

    prisma.attachment.create = async () => {
      throw new Error('DB write failed');
    };

    const { boundary, body } = buildMultipartBody({
      filename: 'avatar.jpg',
      contentType: 'image/jpeg',
      content: VALID_JPEG
    });

    const res = await fetch(`${baseUrl}/api/attachments`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${tokenA}`,
        'Content-Type': `multipart/form-data; boundary=${boundary}`
      },
      body
    });

    assert.equal(res.status, 500);
    const filesAfter = await fs.readdir(tenantDir).catch(() => []);
    assert.equal(filesAfter.length, filesBefore.length);
  });
});
