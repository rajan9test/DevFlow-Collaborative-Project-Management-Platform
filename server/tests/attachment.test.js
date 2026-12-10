import { afterEach, beforeEach, describe, it } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { createApp } from '../src/app.js';
import { signJwt } from '../src/middleware/auth.middleware.js';
import { createAttachmentService } from '../src/services/attachment.service.js';

const TEST_JWT_SECRET = 'test_jwt_secret_at_least_32_characters_long_12345';

const IDS = {
  orgA: '11111111-1111-4111-8111-111111111111',
  orgB: '22222222-2222-4222-8222-222222222222',
  projectA1: '33333333-3333-4333-8333-333333333331',
  projectA2: '33333333-3333-4333-8333-333333333332',
  projectB1: '33333333-3333-4333-8333-333333333333',
  taskA1: '44444444-4444-4444-8444-444444444441',
  uploader: '55555555-5555-4555-8555-555555555551',
  memberA: '55555555-5555-4555-8555-555555555552',
  adminA: '55555555-5555-4555-8555-555555555553',
  outsiderB: '55555555-5555-4555-8555-555555555554',
  attValid: '66666666-6666-4666-8666-666666666661',
  attMissingFile: '66666666-6666-4666-8666-666666666662',
  attTraversal: '66666666-6666-4666-8666-666666666663',
  attAbsolute: '66666666-6666-4666-8666-666666666664',
  attUnknown: '66666666-6666-4666-8666-666666666699'
};

function createMockPrisma(seed) {
  const state = {
    projects: new Map(seed.projects.map((p) => [p.id, { ...p }])),
    tasks: new Map(seed.tasks.map((t) => [t.id, { ...t }])),
    memberships: new Map(
      seed.memberships.map((m) => [`${m.userId}:${m.organizationId}`, { ...m }])
    ),
    attachments: new Map(seed.attachments.map((a) => [a.id, { ...a }]))
  };

  function makeClient(store) {
    return {
      membership: {
        async findUnique({ where }) {
          const key = `${where.userId_organizationId.userId}:${where.userId_organizationId.organizationId}`;
          return store.memberships.get(key) || null;
        }
      },
      task: {
        async findUnique({ where, include }) {
          const task = store.tasks.get(where.id);
          if (!task) return null;
          if (include?.project) {
            return { ...task, project: store.projects.get(task.projectId) || null };
          }
          return { ...task };
        }
      },
      attachment: {
        async findUnique({ where, include }) {
          const att = store.attachments.get(where.id);
          if (!att) return null;
          if (include?.task) {
            const task = store.tasks.get(att.taskId);
            const project = task ? store.projects.get(task.projectId) || null : null;
            return { ...att, task: task ? { ...task, project } : null };
          }
          return { ...att };
        },
        async findMany({ where }) {
          return [...store.attachments.values()]
            .filter((a) => a.taskId === where.taskId)
            .sort((a, b) => b.createdAt - a.createdAt);
        },
        async delete({ where }) {
          const existing = store.attachments.get(where.id);
          if (!existing) throw new Error('Record not found');
          store.attachments.delete(where.id);
          return existing;
        }
      },
      async $transaction(fn) {
        const snapshot = new Map(store.attachments);
        try {
          return await fn(makeClient(store));
        } catch (err) {
          store.attachments = snapshot;
          throw err;
        }
      }
    };
  }

  return { client: makeClient(state), state };
}

async function startTestServer(app) {
  const server = http.createServer(app);
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const address = server.address();
  return {
    baseUrl: `http://127.0.0.1:${address.port}`,
    close: () => new Promise((resolve, reject) => server.close((err) => (err ? reject(err) : resolve())))
  };
}

describe('Attachment Download and Delete Security API', () => {
  let tmpRoot;
  let uploadDir;
  let outsideSecretPath;
  let mockPrisma;
  let serverHandle;
  let fsOverride;

  beforeEach(async () => {
    process.env.JWT_SECRET = TEST_JWT_SECRET;
    process.env.NODE_ENV = 'test';

    tmpRoot = await fs.mkdtemp(path.join(os.tmpdir(), 'devflow-att-test-'));
    uploadDir = path.join(tmpRoot, 'uploads');
    await fs.mkdir(uploadDir, { recursive: true });

    outsideSecretPath = path.join(tmpRoot, '.env');
    await fs.writeFile(outsideSecretPath, 'DATABASE_URL=secret_do_not_leak\n');

    await fs.writeFile(path.join(uploadDir, 'spec-doc.txt'), 'DevFlow specification bytes');

    mockPrisma = createMockPrisma({
      projects: [
        { id: IDS.projectA1, organizationId: IDS.orgA },
        { id: IDS.projectA2, organizationId: IDS.orgA },
        { id: IDS.projectB1, organizationId: IDS.orgB }
      ],
      tasks: [{ id: IDS.taskA1, projectId: IDS.projectA1 }],
      memberships: [
        { userId: IDS.uploader, organizationId: IDS.orgA, role: 'MEMBER' },
        { userId: IDS.memberA, organizationId: IDS.orgA, role: 'MEMBER' },
        { userId: IDS.adminA, organizationId: IDS.orgA, role: 'ADMIN' },
        { userId: IDS.outsiderB, organizationId: IDS.orgB, role: 'ADMIN' }
      ],
      attachments: [
        {
          id: IDS.attValid,
          taskId: IDS.taskA1,
          uploaderId: IDS.uploader,
          originalName: 'Release Notes (v1).txt',
          storageKey: 'spec-doc.txt',
          mimeType: 'text/plain',
          size: 27,
          createdAt: new Date('2026-01-01T00:00:00Z')
        },
        {
          id: IDS.attMissingFile,
          taskId: IDS.taskA1,
          uploaderId: IDS.uploader,
          originalName: 'gone.txt',
          storageKey: 'does-not-exist.txt',
          mimeType: 'text/plain',
          size: 10,
          createdAt: new Date('2026-01-02T00:00:00Z')
        },
        {
          id: IDS.attTraversal,
          taskId: IDS.taskA1,
          uploaderId: IDS.uploader,
          originalName: 'evil.env',
          storageKey: '../.env',
          mimeType: 'text/plain',
          size: 20,
          createdAt: new Date('2026-01-03T00:00:00Z')
        },
        {
          id: IDS.attAbsolute,
          taskId: IDS.taskA1,
          uploaderId: IDS.uploader,
          originalName: 'abs.env',
          storageKey: outsideSecretPath,
          mimeType: 'text/plain',
          size: 20,
          createdAt: new Date('2026-01-04T00:00:00Z')
        }
      ]
    });

    fsOverride = undefined;
    const fsProxy = {
      get promises() {
        return fsOverride || fs;
      }
    };

    const service = createAttachmentService({
      prismaClient: mockPrisma.client,
      uploadDir,
      fsModule: fsProxy
    });
    const app = createApp({ attachmentService: service });
    serverHandle = await startTestServer(app);
  });

  afterEach(async () => {
    await serverHandle.close();
    await fs.rm(tmpRoot, { recursive: true, force: true });
  });

  function authHeaders(userId, extraClaims = {}) {
    const token = signJwt({ sub: userId, ...extraClaims }, TEST_JWT_SECRET);
    return { Authorization: `Bearer ${token}` };
  }

  it('allows an authorized organization/project member to download an attachment', async () => {
    const res = await fetch(`${serverHandle.baseUrl}/api/attachments/${IDS.attValid}/download`, {
      headers: authHeaders(IDS.memberA)
    });

    assert.equal(res.status, 200);
    assert.equal(await res.text(), 'DevFlow specification bytes');
    assert.match(res.headers.get('content-disposition') || '', /Release Notes \(v1\)\.txt/);
    assert.equal(res.headers.get('x-content-type-options'), 'nosniff');
  });

  it('rejects unauthenticated download and delete requests with 401', async () => {
    const dlRes = await fetch(`${serverHandle.baseUrl}/api/attachments/${IDS.attValid}/download`);
    assert.equal(dlRes.status, 401);

    const delRes = await fetch(`${serverHandle.baseUrl}/api/attachments/${IDS.attValid}`, {
      method: 'DELETE'
    });
    assert.equal(delRes.status, 401);

    const badTokenRes = await fetch(`${serverHandle.baseUrl}/api/attachments/${IDS.attValid}/download`, {
      headers: { Authorization: 'Bearer invalid.token.here' }
    });
    assert.equal(badTokenRes.status, 401);
  });

  it('blocks unauthorized users and cross-tenant / cross-project access with 403', async () => {
    // User from Org B trying to access Org A's attachment
    const crossTenantDl = await fetch(
      `${serverHandle.baseUrl}/api/attachments/${IDS.attValid}/download`,
      { headers: authHeaders(IDS.outsiderB) }
    );
    assert.equal(crossTenantDl.status, 403);

    // Org A member presenting a mismatched tenant header
    const mismatchedTenantHeader = await fetch(
      `${serverHandle.baseUrl}/api/attachments/${IDS.attValid}/download`,
      {
        headers: {
          ...authHeaders(IDS.memberA),
          'x-organization-id': IDS.orgB
        }
      }
    );
    assert.equal(mismatchedTenantHeader.status, 403);

    // Org A member presenting a different projectId scope
    const crossProjectDl = await fetch(
      `${serverHandle.baseUrl}/api/attachments/${IDS.attValid}/download?projectId=${IDS.projectA2}`,
      { headers: authHeaders(IDS.memberA) }
    );
    assert.equal(crossProjectDl.status, 403);
  });

  it('allows the original uploader to delete their attachment and cleans up DB and disk', async () => {
    const res = await fetch(`${serverHandle.baseUrl}/api/attachments/${IDS.attValid}`, {
      method: 'DELETE',
      headers: authHeaders(IDS.uploader)
    });
    const body = await res.json();

    assert.equal(res.status, 200);
    assert.equal(body.success, true);
    assert.equal(body.data.fileRemoved, true);
    assert.equal(mockPrisma.state.attachments.has(IDS.attValid), false);
    await assert.rejects(() => fs.stat(path.join(uploadDir, 'spec-doc.txt')), { code: 'ENOENT' });
  });

  it('allows an organization admin to delete another user attachment', async () => {
    const res = await fetch(`${serverHandle.baseUrl}/api/attachments/${IDS.attValid}`, {
      method: 'DELETE',
      headers: authHeaders(IDS.adminA)
    });
    const body = await res.json();

    assert.equal(res.status, 200);
    assert.equal(body.success, true);
    assert.equal(mockPrisma.state.attachments.has(IDS.attValid), false);
    await assert.rejects(() => fs.stat(path.join(uploadDir, 'spec-doc.txt')), { code: 'ENOENT' });
  });

  it('forbids regular project members who are not the uploader from deleting', async () => {
    const res = await fetch(`${serverHandle.baseUrl}/api/attachments/${IDS.attValid}`, {
      method: 'DELETE',
      headers: authHeaders(IDS.memberA)
    });
    const body = await res.json();

    assert.equal(res.status, 403);
    assert.equal(body.success, false);
    assert.equal(mockPrisma.state.attachments.has(IDS.attValid), true);
    const stat = await fs.stat(path.join(uploadDir, 'spec-doc.txt'));
    assert.equal(stat.isFile(), true);
  });

  it('validates attachment IDs and returns 400 for malformed IDs and 404 for unknown IDs', async () => {
    const invalidRes = await fetch(
      `${serverHandle.baseUrl}/api/attachments/not-a-uuid/download`,
      { headers: authHeaders(IDS.memberA) }
    );
    assert.equal(invalidRes.status, 400);

    const missingRes = await fetch(
      `${serverHandle.baseUrl}/api/attachments/${IDS.attUnknown}/download`,
      { headers: authHeaders(IDS.memberA) }
    );
    assert.equal(missingRes.status, 404);
  });

  it('handles missing physical files cleanly without exposing server paths', async () => {
    const dlRes = await fetch(
      `${serverHandle.baseUrl}/api/attachments/${IDS.attMissingFile}/download`,
      { headers: authHeaders(IDS.memberA) }
    );
    const dlBody = await dlRes.json();

    assert.equal(dlRes.status, 404);
    assert.equal(dlBody.message.includes(uploadDir), false);
    assert.equal(dlBody.message.includes('does-not-exist'), false);

    // Deleting an attachment whose physical file is already gone cleans up the DB record
    const delRes = await fetch(
      `${serverHandle.baseUrl}/api/attachments/${IDS.attMissingFile}`,
      {
        method: 'DELETE',
        headers: authHeaders(IDS.uploader)
      }
    );
    const delBody = await delRes.json();

    assert.equal(delRes.status, 200);
    assert.equal(delBody.data.fileRemoved, false);
    assert.equal(mockPrisma.state.attachments.has(IDS.attMissingFile), false);
  });

  it('blocks path traversal attempts (relative ../.env and absolute paths) on download and delete', async () => {
    const dlTraversal = await fetch(
      `${serverHandle.baseUrl}/api/attachments/${IDS.attTraversal}/download`,
      { headers: authHeaders(IDS.memberA) }
    );
    assert.equal(dlTraversal.status, 403);

    const delTraversal = await fetch(
      `${serverHandle.baseUrl}/api/attachments/${IDS.attTraversal}`,
      {
        method: 'DELETE',
        headers: authHeaders(IDS.adminA)
      }
    );
    assert.equal(delTraversal.status, 403);

    const dlAbsolute = await fetch(
      `${serverHandle.baseUrl}/api/attachments/${IDS.attAbsolute}/download`,
      { headers: authHeaders(IDS.memberA) }
    );
    assert.equal(dlAbsolute.status, 403);

    // Outside file and DB record must remain untouched
    const envContent = await fs.readFile(outsideSecretPath, 'utf8');
    assert.equal(envContent, 'DATABASE_URL=secret_do_not_leak\n');
    assert.equal(mockPrisma.state.attachments.has(IDS.attTraversal), true);
  });

  it('rolls back database deletion if physical file deletion fails unexpectedly', async () => {
    fsOverride = {
      ...fs,
      async realpath(target) {
        return fs.realpath(target);
      },
      async unlink() {
        const err = new Error('Permission denied');
        err.code = 'EACCES';
        throw err;
      }
    };

    const res = await fetch(`${serverHandle.baseUrl}/api/attachments/${IDS.attValid}`, {
      method: 'DELETE',
      headers: authHeaders(IDS.uploader)
    });

    assert.equal(res.status, 500);
    assert.equal(mockPrisma.state.attachments.has(IDS.attValid), true);
    const stat = await fs.stat(path.join(uploadDir, 'spec-doc.txt'));
    assert.equal(stat.isFile(), true);
  });
});
