import { after, before, beforeEach, describe, it } from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import { createApp } from '../src/app.js';
import { signJwt } from '../src/utils/jwt.js';

const TEST_SECRET = 'devflow_test_jwt_secret_at_least_32_characters_12345';

const ORG_A_ID = '11111111-1111-4111-8111-111111111111';
const ORG_B_ID = '22222222-2222-4222-8222-222222222222';
const NON_EXISTENT_ORG_ID = '99999999-9999-4999-8999-999999999999';

const USER_ALICE = {
  id: 'aaaa1111-1111-4111-8111-111111111111',
  name: 'Alice Johnson',
  username: 'alice',
  email: 'alice@orga.dev',
  passwordHash: '$2b$10$secret_hash_alice'
};

const USER_CAROL = {
  id: 'cccc3333-3333-4333-8333-333333333333',
  name: 'Carol Chen',
  username: 'Carol.Chen',
  email: 'carol@orga.dev',
  passwordHash: '$2b$10$secret_hash_carol'
};

const USER_BOB_ORG_B = {
  id: 'bbbb2222-2222-4222-8222-222222222222',
  name: 'Bob External',
  username: 'bob_ext',
  email: 'bob@orgb.dev',
  passwordHash: '$2b$10$secret_hash_bob'
};

const MEMBERSHIPS = [
  { id: 'm1', userId: USER_ALICE.id, organizationId: ORG_A_ID, role: 'ADMIN' },
  { id: 'm2', userId: USER_CAROL.id, organizationId: ORG_A_ID, role: 'MEMBER' },
  { id: 'm3', userId: USER_BOB_ORG_B.id, organizationId: ORG_B_ID, role: 'MEMBER' }
];

const USERS = [USER_ALICE, USER_CAROL, USER_BOB_ORG_B];

function projectFields(record, select) {
  if (!select) return { ...record };
  const out = {};
  for (const [key, enabled] of Object.entries(select)) {
    if (enabled) out[key] = record[key];
  }
  return out;
}

function createFakePrisma(queryLog) {
  return {
    user: {
      async findUnique({ where, select }) {
        queryLog.userFindUnique.push({ where, select });
        const found = USERS.find((u) => u.id === where.id) || null;
        return found ? projectFields(found, select) : null;
      },
      async findMany({ where, select }) {
        queryLog.userFindMany.push({ where, select });
        const targetOrgId = where?.memberships?.some?.organizationId;
        const orConditions = where?.OR || [];

        const matched = USERS.filter((user) => {
          if (targetOrgId) {
            const isMember = MEMBERSHIPS.some(
              (m) => m.userId === user.id && m.organizationId === targetOrgId
            );
            if (!isMember) return false;
          }

          if (orConditions.length > 0) {
            return orConditions.some((cond) => {
              const target = cond?.username?.equals;
              if (!target || !user.username) return false;
              if (cond.username.mode === 'insensitive') {
                return user.username.toLowerCase() === target.toLowerCase();
              }
              return user.username === target;
            });
          }

          return true;
        });

        return matched.map((u) => projectFields(u, select));
      }
    },
    membership: {
      async findUnique({ where, select }) {
        queryLog.membershipFindUnique.push({ where, select });
        const key = where?.userId_organizationId;
        const found =
          MEMBERSHIPS.find(
            (m) => m.userId === key?.userId && m.organizationId === key?.organizationId
          ) || null;
        return found ? projectFields(found, select) : null;
      }
    }
  };
}

describe('POST /api/organizations/:organizationId/mentions/parse API tests', () => {
  let server;
  let baseUrl;
  let previousJwtSecret;
  let previousNodeEnv;
  const queryLog = {
    userFindUnique: [],
    userFindMany: [],
    membershipFindUnique: []
  };

  before(async () => {
    previousJwtSecret = process.env.JWT_SECRET;
    previousNodeEnv = process.env.NODE_ENV;
    process.env.JWT_SECRET = TEST_SECRET;
    process.env.NODE_ENV = 'test';

    const app = createApp({ prisma: createFakePrisma(queryLog) });
    server = http.createServer(app);
    await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
    const address = server.address();
    baseUrl = `http://127.0.0.1:${address.port}`;
  });

  after(async () => {
    if (previousJwtSecret === undefined) {
      delete process.env.JWT_SECRET;
    } else {
      process.env.JWT_SECRET = previousJwtSecret;
    }
    if (previousNodeEnv === undefined) {
      delete process.env.NODE_ENV;
    } else {
      process.env.NODE_ENV = previousNodeEnv;
    }
    await new Promise((resolve) => server.close(resolve));
  });

  beforeEach(() => {
    queryLog.userFindUnique.length = 0;
    queryLog.userFindMany.length = 0;
    queryLog.membershipFindUnique.length = 0;
  });

  async function requestParse(organizationId, body, token) {
    const headers = { 'Content-Type': 'application/json' };
    if (token !== undefined) {
      headers.Authorization = token;
    }
    const response = await fetch(`${baseUrl}/api/organizations/${organizationId}/mentions/parse`, {
      method: 'POST',
      headers,
      body: typeof body === 'string' ? body : JSON.stringify(body)
    });
    const json = await response.json();
    return { status: response.status, json };
  }

  function tokenFor(userId, extra = {}) {
    return `Bearer ${signJwt({ sub: userId, ...extra }, TEST_SECRET, { expiresInSeconds: 300 })}`;
  }

  describe('Successful cases', () => {
    it('parses and resolves a single valid mention with safe user fields only', async () => {
      const text = 'Hey @alice, please review the PR.';
      const { status, json } = await requestParse(ORG_A_ID, { text }, tokenFor(USER_ALICE.id));

      assert.equal(status, 200);
      assert.equal(json.success, true);
      assert.equal(json.data.originalText, text);
      assert.deepEqual(json.data.mentions, [
        {
          user: { id: USER_ALICE.id, name: 'Alice Johnson', username: 'alice' },
          username: 'alice',
          occurrences: [{ raw: '@alice', start: 4, end: 10 }]
        }
      ]);
      assert.deepEqual(json.data.unresolvedUsernames, []);
      assert.deepEqual(json.data.meta, {
        totalParsedTokens: 1,
        uniqueParsedUsernames: 1,
        resolvedCount: 1
      });
      assert.equal(json.data.mentions[0].user.email, undefined);
      assert.equal(json.data.mentions[0].user.passwordHash, undefined);
    });

    it('parses multiple mentions, deduplicates duplicates, matches case-insensitively, and handles punctuation', async () => {
      const text = '  (@ALICE), "@carol.chen"! Check with @alice and @Carol.Chen...  ';
      const { status, json } = await requestParse(ORG_A_ID, { text }, tokenFor(USER_ALICE.id));

      assert.equal(status, 200);
      assert.equal(json.data.originalText, text);
      assert.equal(json.data.mentions.length, 2);
      assert.deepEqual(json.data.mentions[0], {
        user: { id: USER_ALICE.id, name: 'Alice Johnson', username: 'alice' },
        username: 'alice',
        occurrences: [
          { raw: '@ALICE', start: 3, end: 9 },
          { raw: '@alice', start: 38, end: 44 }
        ]
      });
      assert.deepEqual(json.data.mentions[1], {
        user: { id: USER_CAROL.id, name: 'Carol Chen', username: 'Carol.Chen' },
        username: 'Carol.Chen',
        occurrences: [
          { raw: '@carol.chen', start: 13, end: 24 },
          { raw: '@Carol.Chen', start: 49, end: 60 }
        ]
      });
      assert.deepEqual(json.data.meta, {
        totalParsedTokens: 4,
        uniqueParsedUsernames: 2,
        resolvedCount: 2
      });
    });

    it('handles malformed mentions and emails gracefully without false matches', async () => {
      const text = 'Email alice@example.com or @@alice or @alice@bob or @!';
      const { status, json } = await requestParse(ORG_A_ID, { text }, tokenFor(USER_ALICE.id));

      assert.equal(status, 200);
      assert.equal(json.data.originalText, text);
      assert.deepEqual(json.data.mentions, []);
      assert.deepEqual(json.data.unresolvedUsernames, []);
      assert.equal(queryLog.userFindMany.length, 0);
    });
  });

  describe('Organization isolation and user resolution', () => {
    it('never returns users from another organization and hides whether external users exist', async () => {
      const text = 'Paging @alice, @bob_ext, and @nonexistent_user';
      const { status, json } = await requestParse(ORG_A_ID, { text }, tokenFor(USER_ALICE.id));

      assert.equal(status, 200);
      assert.equal(json.data.mentions.length, 1);
      assert.equal(json.data.mentions[0].user.id, USER_ALICE.id);
      assert.deepEqual(json.data.unresolvedUsernames, ['bob_ext', 'nonexistent_user']);
      assert.deepEqual(json.data.meta, {
        totalParsedTokens: 3,
        uniqueParsedUsernames: 3,
        resolvedCount: 1
      });
      assert.equal(queryLog.userFindMany.length, 1);
      assert.equal(queryLog.userFindMany[0].where.memberships.some.organizationId, ORG_A_ID);
    });
  });

  describe('Failure, validation, and security cases', () => {
    it('rejects unauthenticated requests with 401', async () => {
      const missingAuth = await requestParse(ORG_A_ID, { text: 'Hi @alice' });
      assert.equal(missingAuth.status, 401);
      assert.equal(missingAuth.json.success, false);

      const badFormat = await requestParse(ORG_A_ID, { text: 'Hi @alice' }, 'Basic abc123');
      assert.equal(badFormat.status, 401);

      const expired = await requestParse(
        ORG_A_ID,
        { text: 'Hi @alice' },
        `Bearer ${signJwt({ sub: USER_ALICE.id }, TEST_SECRET, { expiresInSeconds: -5 })}`
      );
      assert.equal(expired.status, 401);

      const unknownUser = await requestParse(
        ORG_A_ID,
        { text: 'Hi @alice' },
        tokenFor('00000000-0000-4000-8000-000000000000')
      );
      assert.equal(unknownUser.status, 401);
    });

    it('rejects unauthorized organization access with 403', async () => {
      const otherOrg = await requestParse(ORG_B_ID, { text: 'Hi @bob_ext' }, tokenFor(USER_ALICE.id));
      assert.equal(otherOrg.status, 403);
      assert.equal(otherOrg.json.success, false);
      assert.equal(queryLog.userFindMany.length, 0);

      const unknownOrg = await requestParse(
        NON_EXISTENT_ORG_ID,
        { text: 'Hi @alice' },
        tokenFor(USER_ALICE.id)
      );
      assert.equal(unknownOrg.status, 403);

      const tokenScopeMismatch = await requestParse(
        ORG_A_ID,
        { text: 'Hi @alice' },
        tokenFor(USER_ALICE.id, { organizationId: ORG_B_ID })
      );
      assert.equal(tokenScopeMismatch.status, 403);
    });

    it('rejects invalid organization ID with 400', async () => {
      const { status, json } = await requestParse('not-a-uuid', { text: 'Hi @alice' }, tokenFor(USER_ALICE.id));
      assert.equal(status, 400);
      assert.equal(json.success, false);
      assert.equal(queryLog.membershipFindUnique.length, 0);
    });

    it('rejects missing, empty, invalid, and excessively long comment text with 400', async () => {
      const missingText = await requestParse(ORG_A_ID, {}, tokenFor(USER_ALICE.id));
      assert.equal(missingText.status, 400);

      const emptyText = await requestParse(ORG_A_ID, { text: '' }, tokenFor(USER_ALICE.id));
      assert.equal(emptyText.status, 400);

      const whitespaceText = await requestParse(ORG_A_ID, { text: '   \n\t  ' }, tokenFor(USER_ALICE.id));
      assert.equal(whitespaceText.status, 400);

      const invalidType = await requestParse(ORG_A_ID, { text: 12345 }, tokenFor(USER_ALICE.id));
      assert.equal(invalidType.status, 400);

      const tooLong = await requestParse(
        ORG_A_ID,
        { text: 'a'.repeat(5001) },
        tokenFor(USER_ALICE.id)
      );
      assert.equal(tooLong.status, 400);
    });

    it('rejects attempts to manipulate organization context through request body', async () => {
      const { status, json } = await requestParse(
        ORG_A_ID,
        { text: 'Hi @bob_ext', organizationId: ORG_B_ID },
        tokenFor(USER_ALICE.id)
      );

      assert.equal(status, 400);
      assert.equal(json.success, false);
      assert.equal(queryLog.userFindMany.length, 0);
    });
  });
});
