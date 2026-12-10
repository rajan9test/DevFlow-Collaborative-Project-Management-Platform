import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import jwt from 'jsonwebtoken';
import app from '../src/app.js';
import { prisma } from '../src/config/database.js';

const secret = 'issue-22-test-secret-at-least-32-characters';
const memberships = [
  {
    userId: 'alice',
    organizationId: '1',
    role: 'OWNER',
    organization: { id: '1', name: 'Alpha', slug: 'alpha' },
  },
  {
    userId: 'alice',
    organizationId: '2',
    role: 'MEMBER',
    organization: { id: '2', name: 'Beta', slug: 'beta' },
  },
  {
    userId: 'other',
    organizationId: '3',
    role: 'OWNER',
    organization: { id: '3', name: 'Private', slug: 'private' },
  },
];
let server;
let url;
const previousSecret = process.env.JWT_SECRET;

before(async () => {
  process.env.JWT_SECRET = secret;
  await new Promise((resolve, reject) => {
    server = app.listen(0, '127.0.0.1', resolve);
    server.once('error', reject);
  });
  url = `http://127.0.0.1:${server.address().port}/api/v1/organizations`;
});

after(async () => {
  if (previousSecret === undefined) delete process.env.JWT_SECRET;
  else process.env.JWT_SECRET = previousSecret;
  if (server?.listening) await new Promise((resolve) => server.close(resolve));
});

function request(query = '', userId) {
  const headers = {};
  if (userId) {
    const token = jwt.sign({ orgId: '3' }, secret, { subject: userId, expiresIn: '5m' });
    headers.Authorization = `Bearer ${token}`;
  }
  return fetch(url + query, { headers });
}

function mockDatabase(t, authenticatedUserId) {
  const originalUser = prisma.user;
  const originalMembership = prisma.membership;

  function matchingMemberships(where) {
    assert.deepEqual(where, { userId: authenticatedUserId });
    return memberships.filter(({ userId }) => userId === where.userId);
  }

  const count = t.mock.fn(async ({ where }) => matchingMemberships(where).length);
  const findMany = t.mock.fn(async ({ where, orderBy, skip, take, select }) => {
    assert.deepEqual(orderBy, { organizationId: 'asc' });
    assert.deepEqual(select, {
      role: true,
      organization: { select: { id: true, name: true, slug: true } },
    });
    return matchingMemberships(where).slice(skip, skip + take);
  });

  prisma.user = {
    async findUnique({ where: { id } }) {
      return ['alice', 'empty'].includes(id) ? { id, isActive: true } : null;
    },
  };
  prisma.membership = { count, findMany };
  t.after(() => {
    prisma.user = originalUser;
    prisma.membership = originalMembership;
  });

  return { count, findMany };
}

test('lists the signed-in user’s organizations and isolates results and totals', async (t) => {
  mockDatabase(t, 'alice');
  const first = await request('?limit=1&userId=other', 'alice');
  assert.equal(first.status, 200);
  const { success, message, data } = await first.json();
  assert.equal(success, true);
  assert.equal(message, 'Organizations fetched successfully');
  assert.deepEqual(data.items, [{ id: '1', name: 'Alpha', slug: 'alpha', role: 'OWNER' }]);
  assert.deepEqual(data.pagination, {
    page: 1,
    limit: 1,
    total: 2,
    totalPages: 2,
    hasNextPage: true,
    hasPrevPage: false,
  });

  const second = await request('?page=2&limit=1', 'alice');
  assert.equal(second.status, 200);
  assert.deepEqual((await second.json()).data.items, [
    { id: '2', name: 'Beta', slug: 'beta', role: 'MEMBER' },
  ]);
});

test('returns an empty list to a user with zero memberships', async (t) => {
  mockDatabase(t, 'empty');
  const response = await request('', 'empty');
  assert.equal(response.status, 200);
  const { data } = await response.json();
  assert.deepEqual(data.items, []);
  assert.equal(data.pagination.total, 0);
});

test('returns an empty list for an out-of-range page without querying rows', async (t) => {
  const { findMany } = mockDatabase(t, 'alice');
  const response = await request('?page=9007199254740991&limit=1', 'alice');
  assert.equal(response.status, 200);
  const { data } = await response.json();
  assert.deepEqual(data.items, []);
  assert.equal(data.pagination.total, 2);
  assert.equal(findMany.mock.callCount(), 0);
});

test('rejects invalid pagination before querying memberships', async (t) => {
  const { count } = mockDatabase(t, 'alice');
  for (const query of ['?page=0', '?limit=2.5', '?page=1&page=2']) {
    const response = await request(query, 'alice');
    assert.equal(response.status, 400);
    assert.equal((await response.json()).success, false);
  }
  assert.equal(count.mock.callCount(), 0);
});

test('rejects requests without authentication or for a missing user', async (t) => {
  const { count } = mockDatabase(t);
  assert.equal((await request()).status, 401);
  assert.equal((await request('', 'missing')).status, 401);
  assert.equal(count.mock.callCount(), 0);
});
