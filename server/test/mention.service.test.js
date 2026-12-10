import test from 'node:test';
import assert from 'node:assert/strict';
import { createMentionService, extractMentions } from '../src/services/mention.service.js';

test('extracts mentions with exact offsets and deduplicates case-insensitively', () => {
  const text = 'Hey @Alice, please sync with @carol.chen and @alice.';
  const result = extractMentions(text);

  assert.equal(result.tokens.length, 3);
  assert.deepEqual(result.groupedMentions.map((group) => group.normalizedUsername), [
    'alice',
    'carol.chen',
  ]);
  assert.deepEqual(result.groupedMentions[0].occurrences, [
    { raw: '@Alice', start: 4, end: 10 },
    { raw: '@alice', start: 45, end: 51 },
  ]);
  assert.deepEqual(result.groupedMentions[1].occurrences, [
    { raw: '@carol.chen', start: 29, end: 40 },
  ]);
});

test('ignores email addresses, URL handles, and malformed mention tokens', () => {
  const text = [
    'Email alice@example.com and first.last+tag@company.example',
    'URL https://example.com/@alice',
    'Malformed @@alice @alice@bob @alice..bob @-alice @_alice @alice- @',
  ].join(' ');

  const result = extractMentions(text);
  assert.deepEqual(result.tokens, []);
  assert.deepEqual(result.groupedMentions, []);
});

test('resolves only users in the authorized organization and returns safe fields', async () => {
  let query;
  const prisma = {
    user: {
      async findMany(args) {
        query = args;
        return [{ id: 'user-a', name: 'Alice Johnson', username: 'Alice' }];
      },
    },
  };
  const service = createMentionService({ prisma });
  const text = 'Hi @alice, @bob_ext and @missing';

  const result = await service.parseAndResolveMentions({
    organizationId: 'org-a',
    text,
  });

  assert.deepEqual(query.where.memberships, { some: { organizationId: 'org-a' } });
  assert.deepEqual(query.select, { id: true, name: true, username: true });
  assert.equal(query.where.OR.length, 3);
  assert.deepEqual(result.mentions, [{
    user: { id: 'user-a', name: 'Alice Johnson', username: 'Alice' },
    username: 'Alice',
    occurrences: [{ raw: '@alice', start: 3, end: 9 }],
  }]);
  assert.deepEqual(result.unresolvedUsernames, ['bob_ext', 'missing']);
  assert.deepEqual(result.meta, {
    totalParsedTokens: 3,
    uniqueParsedUsernames: 3,
    resolvedCount: 1,
  });
  assert.equal(result.originalText, text);
});

test('does not query the database when no valid mentions exist', async () => {
  let queried = false;
  const service = createMentionService({
    prisma: {
      user: {
        async findMany() {
          queried = true;
          return [];
        },
      },
    },
  });

  const result = await service.parseAndResolveMentions({
    organizationId: 'org-a',
    text: 'Send email to alice@example.com',
  });

  assert.equal(queried, false);
  assert.deepEqual(result.mentions, []);
  assert.deepEqual(result.unresolvedUsernames, []);
  assert.equal(result.meta.totalParsedTokens, 0);
});
