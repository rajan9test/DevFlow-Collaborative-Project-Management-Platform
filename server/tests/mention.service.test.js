import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { extractMentions, createMentionService } from '../src/services/mention.service.js';
import { signJwt, verifyJwt } from '../src/utils/jwt.js';

describe('extractMentions unit tests', () => {
  it('extracts a single valid mention with exact offsets', () => {
    const text = 'Please review this, @alice';
    const result = extractMentions(text);

    assert.equal(result.tokens.length, 1);
    assert.deepEqual(result.tokens[0], {
      raw: '@alice',
      username: 'alice',
      normalizedUsername: 'alice',
      start: 20,
      end: 26
    });
    assert.deepEqual(result.groupedMentions, [
      {
        normalizedUsername: 'alice',
        occurrences: [{ raw: '@alice', start: 20, end: 26 }]
      }
    ]);
  });

  it('extracts multiple valid mentions in first-seen order', () => {
    const text = '@alice and @bob_2 should pair with @john.doe and @jane-dev';
    const result = extractMentions(text);

    assert.deepEqual(
      result.groupedMentions.map((m) => m.normalizedUsername),
      ['alice', 'bob_2', 'john.doe', 'jane-dev']
    );
  });

  it('deduplicates duplicate and mixed-case mentions while tracking all occurrences', () => {
    const text = 'Hey @Alice, can @bob ask @ALICE and @alice?';
    const result = extractMentions(text);

    assert.equal(result.tokens.length, 4);
    assert.equal(result.groupedMentions.length, 2);
    assert.deepEqual(result.groupedMentions[0], {
      normalizedUsername: 'alice',
      occurrences: [
        { raw: '@Alice', start: 4, end: 10 },
        { raw: '@ALICE', start: 25, end: 31 },
        { raw: '@alice', start: 36, end: 42 }
      ]
    });
    assert.deepEqual(result.groupedMentions[1], {
      normalizedUsername: 'bob',
      occurrences: [{ raw: '@bob', start: 16, end: 20 }]
    });
  });

  it('handles surrounding punctuation accurately', () => {
    const text = '(@alice), [@bob]! "@charlie": @dave; @eve? @frank... @grace\'s PR.';
    const result = extractMentions(text);

    assert.deepEqual(
      result.groupedMentions.map((m) => m.normalizedUsername),
      ['alice', 'bob', 'charlie', 'dave', 'eve', 'frank', 'grace']
    );
  });

  it('ignores email addresses, URL handles, and malformed @ tokens', () => {
    const overlong = '@' + 'a'.repeat(45);
    const text = [
      'Email alice@example.com or first.last+tag@sub.company.co.uk',
      'URL https://example.com/@alice',
      'Malformed: @ @@alice @alice@bob @alice..bob @alice--bob @alice- @-bob @_bob @!',
      overlong
    ].join('\n');

    const result = extractMentions(text);
    assert.equal(result.tokens.length, 0);
    assert.equal(result.groupedMentions.length, 0);
  });
});

describe('createMentionService unit tests', () => {
  it('enforces organization filter and returns only safe user fields without duplicates', async () => {
    let capturedQuery = null;
    const fakePrisma = {
      user: {
        async findMany(args) {
          capturedQuery = args;
          return [
            { id: 'u1', name: 'Alice Johnson', username: 'Alice' }
          ];
        }
      }
    };

    const service = createMentionService({ prisma: fakePrisma });
    const text = '  Hi @alice, @ALICE, and @unknown!  ';
    const result = await service.parseAndResolveMentions({
      organizationId: 'org-123',
      text
    });

    assert.equal(result.originalText, text);
    assert.deepEqual(capturedQuery.where.memberships, { some: { organizationId: 'org-123' } });
    assert.deepEqual(capturedQuery.select, { id: true, name: true, username: true });
    assert.deepEqual(result.mentions, [
      {
        user: { id: 'u1', name: 'Alice Johnson', username: 'Alice' },
        username: 'Alice',
        occurrences: [
          { raw: '@alice', start: 5, end: 11 },
          { raw: '@ALICE', start: 13, end: 19 }
        ]
      }
    ]);
    assert.deepEqual(result.unresolvedUsernames, ['unknown']);
    assert.deepEqual(result.meta, {
      totalParsedTokens: 3,
      uniqueParsedUsernames: 2,
      resolvedCount: 1
    });
  });

  it('skips database lookup when no valid mentions exist', async () => {
    let called = false;
    const fakePrisma = {
      user: {
        async findMany() {
          called = true;
          return [];
        }
      }
    };

    const service = createMentionService({ prisma: fakePrisma });
    const result = await service.parseAndResolveMentions({
      organizationId: 'org-123',
      text: 'Contact support@devflow.dev or @@nobody'
    });

    assert.equal(called, false);
    assert.equal(result.originalText, 'Contact support@devflow.dev or @@nobody');
    assert.deepEqual(result.mentions, []);
    assert.deepEqual(result.unresolvedUsernames, []);
    assert.deepEqual(result.meta, {
      totalParsedTokens: 0,
      uniqueParsedUsernames: 0,
      resolvedCount: 0
    });
  });
});

describe('jwt utility unit tests', () => {
  const secret = 'test_jwt_secret_with_at_least_32_characters_long';

  it('signs and verifies valid HS256 JWT tokens', () => {
    const token = signJwt({ sub: 'user-1' }, secret, { expiresInSeconds: 60 });
    const payload = verifyJwt(token, secret);
    assert.equal(payload.sub, 'user-1');
  });

  it('rejects expired or tampered JWT tokens', () => {
    const expired = signJwt({ sub: 'user-1' }, secret, { expiresInSeconds: -10 });
    assert.throws(() => verifyJwt(expired, secret), { statusCode: 401 });

    const valid = signJwt({ sub: 'user-1' }, secret, { expiresInSeconds: 60 });
    const tampered = `${valid.slice(0, -2)}xx`;
    assert.throws(() => verifyJwt(tampered, secret), { statusCode: 401 });
  });
});
