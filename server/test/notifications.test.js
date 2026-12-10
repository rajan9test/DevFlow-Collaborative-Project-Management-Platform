import assert from 'node:assert/strict';
import { createHmac } from 'node:crypto';
import express from 'express';
import { after, before, test } from 'node:test';
import { createRequireAuth } from '../src/middleware/require-auth.js';
import { createNotificationsRouter } from '../src/routes/notifications.routes.js';

const userId = '9b7da5d2-9729-4c64-a23c-2cae1717a001';
const otherUserId = '9b7da5d2-9729-4c64-a23c-2cae1717a002';
const organizationId = '9b7da5d2-9729-4c64-a23c-2cae1717a003';
const otherOrganizationId = '9b7da5d2-9729-4c64-a23c-2cae1717a004';
const firstNotificationId = '9b7da5d2-9729-4c64-a23c-2cae1717a005';
const secondNotificationId = '9b7da5d2-9729-4c64-a23c-2cae1717a006';
const foreignNotificationId = '9b7da5d2-9729-4c64-a23c-2cae1717a007';
const nonMemberNotificationId = '9b7da5d2-9729-4c64-a23c-2cae1717a008';
const secret = 'test-secret-with-more-than-thirty-two-characters';

const notifications = [
  {
    id: firstNotificationId,
    recipientId: userId,
    organizationId,
    type: 'TASK_ASSIGNED',
    title: 'Task assigned',
    message: null,
    readAt: null,
    createdAt: new Date('2026-01-03T00:00:00.000Z'),
  },
  {
    id: secondNotificationId,
    recipientId: userId,
    organizationId,
    type: 'COMMENT_ADDED',
    title: 'New comment',
    message: 'A comment was added',
    readAt: new Date('2026-01-02T00:00:00.000Z'),
    createdAt: new Date('2026-01-02T00:00:00.000Z'),
  },
  {
    id: foreignNotificationId,
    recipientId: otherUserId,
    organizationId,
    type: 'TASK_ASSIGNED',
    title: 'Other user task',
    message: null,
    readAt: null,
    createdAt: new Date('2026-01-04T00:00:00.000Z'),
  },
  {
    id: nonMemberNotificationId,
    recipientId: userId,
    organizationId: otherOrganizationId,
    type: 'TASK_ASSIGNED',
    title: 'Other tenant task',
    message: null,
    readAt: null,
    createdAt: new Date('2026-01-05T00:00:00.000Z'),
  },
];

const memberships = [{ userId, organizationId }];
const users = [
  { id: userId, name: 'Current user', email: 'current@example.test', isActive: true },
  { id: otherUserId, name: 'Other user', email: 'other@example.test', isActive: true },
];

function matches(notification, where) {
  if (where.recipientId && notification.recipientId !== where.recipientId) return false;
  if (where.id && notification.id !== where.id) return false;
  if (where.readAt === null && notification.readAt !== null) return false;
  const memberId = where.organization?.memberships?.some?.userId;
  return (
    !memberId ||
    memberships.some(
      (membership) =>
        membership.organizationId === notification.organizationId && membership.userId === memberId
    )
  );
}

const prisma = {
  user: {
    async findUnique({ where }) {
      return users.find((user) => user.id === where.id) ?? null;
    },
  },
  notification: {
    async findMany({ where, skip, take }) {
      return notifications
        .filter((notification) => matches(notification, where))
        .sort((a, b) => b.createdAt - a.createdAt || b.id.localeCompare(a.id))
        .slice(skip, skip + take);
    },
    async count({ where }) {
      return notifications.filter((notification) => matches(notification, where)).length;
    },
    async updateMany({ where, data }) {
      const matchesToUpdate = notifications.filter((notification) => matches(notification, where));
      for (const notification of matchesToUpdate) notification.readAt = data.readAt;
      return { count: matchesToUpdate.length };
    },
    async findFirst({ where }) {
      const notification = notifications.find((candidate) => matches(candidate, where));
      return notification ? { id: notification.id, readAt: notification.readAt } : null;
    },
  },
};

function signToken(subject, overrides = {}) {
  const header = Buffer.from(JSON.stringify({ alg: 'HS256', typ: 'JWT' })).toString('base64url');
  const payload = Buffer.from(
    JSON.stringify({
      sub: subject,
      exp: Math.floor(Date.now() / 1000) + 60,
      ...overrides,
    })
  ).toString('base64url');
  const body = `${header}.${payload}`;
  const signature = createHmac('sha256', secret).update(body).digest('base64url');
  return `${body}.${signature}`;
}

let server;
let baseUrl;

before(async () => {
  process.env.JWT_SECRET = secret;
  const app = express();
  const authenticate = createRequireAuth({ db: prisma, getSecret: () => secret });
  app.use('/api/notifications', createNotificationsRouter(prisma, { authenticate }));
  server = app.listen(0, '127.0.0.1');
  await new Promise((resolve) => server.once('listening', resolve));
  baseUrl = `http://127.0.0.1:${server.address().port}/api/notifications`;
});

after(async () => {
  await new Promise((resolve, reject) =>
    server.close((error) => (error ? reject(error) : resolve()))
  );
});

async function request(path, { token = signToken(userId), ...options } = {}) {
  return fetch(`${baseUrl}${path}`, {
    ...options,
    headers: {
      ...(token ? { authorization: `Bearer ${token}` } : {}),
      ...options.headers,
    },
  });
}

test('lists only current-user notifications in member organizations with pagination', async () => {
  const response = await request('/?page=1&limit=1');
  const body = await response.json();

  assert.equal(response.status, 200);
  assert.equal(body.success, true);
  assert.equal(typeof body.message, 'string');
  assert.deepEqual(
    body.data.notifications.map((notification) => notification.id),
    [firstNotificationId]
  );
  assert.deepEqual(body.data.pagination, { page: 1, limit: 1, total: 2, totalPages: 2 });
});

test('rejects invalid pagination input', async () => {
  const response = await request('/?page=0');
  const excessiveOffset = await request('/?page=21474838&limit=100');
  const body = await response.json();
  assert.equal(response.status, 400);
  assert.equal(body.message, 'Validation failed');
  assert.ok(Array.isArray(body.errors));
  assert.equal(excessiveOffset.status, 400);
});

test('requires a valid authenticated user token', async () => {
  const [header, payload, signature] = signToken(userId).split('.');
  const corrupted = `${header}.${payload}.${signature[0] === 'a' ? 'b' : 'a'}${signature.slice(1)}`;
  const missing = await request('/', { token: null });
  const expired = await request('/', {
    token: signToken(userId, { exp: Math.floor(Date.now() / 1000) - 1 }),
  });
  const invalidSignature = await request('/', { token: corrupted });

  assert.equal(missing.status, 401);
  assert.equal(expired.status, 401);
  assert.equal(invalidSignature.status, 401);
});

test('counts unread notifications only in member organizations', async () => {
  const response = await request('/unread-count');
  const body = await response.json();

  assert.equal(response.status, 200);
  assert.equal(body.data.count, 1);
});

test('marks owned notifications read idempotently and hides other users notifications', async () => {
  const first = await request(`/${firstNotificationId}/read`, { method: 'PATCH' });
  const firstBody = await first.json();
  const repeated = await request(`/${firstNotificationId}/read`, { method: 'PATCH' });
  const foreign = await request(`/${foreignNotificationId}/read`, { method: 'PATCH' });

  assert.equal(first.status, 200);
  assert.equal(firstBody.data.id, firstNotificationId);
  assert.equal((await repeated.json()).data.readAt, firstBody.data.readAt);
  assert.equal(foreign.status, 404);
  assert.equal(
    notifications.find((notification) => notification.id === foreignNotificationId).readAt,
    null
  );
});

test('prevents reading notifications after organization membership is removed', async () => {
  const priorMembership = { userId, organizationId: otherOrganizationId };
  memberships.push(priorMembership);

  try {
    const visible = await request('/?page=1&limit=100');
    const visibleBody = await visible.json();
    assert.ok(
      visibleBody.data.notifications.some(
        (notification) => notification.id === nonMemberNotificationId
      )
    );
    const visibleUnreadCount = await request('/unread-count');
    assert.equal((await visibleUnreadCount.json()).data.count, 1);
  } finally {
    memberships.splice(memberships.indexOf(priorMembership), 1);
  }

  const nonMember = await request(`/${nonMemberNotificationId}/read`, { method: 'PATCH' });
  const nonMemberBody = await nonMember.json();
  const unreadCount = await request('/unread-count');

  assert.equal(nonMember.status, 404);
  assert.equal(nonMemberBody.code, 'NOTIFICATION_NOT_FOUND');
  assert.equal(
    notifications.find((notification) => notification.id === nonMemberNotificationId).readAt,
    null
  );
  assert.equal((await unreadCount.json()).data.count, 0);
});

test('validates notification identifiers', async () => {
  const response = await request('/not-a-uuid/read', { method: 'PATCH' });
  assert.equal(response.status, 400);
});
