import { prisma as defaultPrisma } from '../config/database.js';

const MENTION_REGEX =
  /(?<![a-zA-Z0-9_.+-@/])@([a-zA-Z0-9](?:[a-zA-Z0-9_]|[-.](?=[a-zA-Z0-9_])){0,38})(?![a-zA-Z0-9_@-]|[-.]+[a-zA-Z0-9_])/g;

export function extractMentions(text) {
  if (typeof text !== 'string' || text.length === 0) {
    return { tokens: [], groupedMentions: [] };
  }

  const tokens = [];
  const groups = new Map();

  for (const match of text.matchAll(MENTION_REGEX)) {
    const raw = match[0];
    const username = match[1];
    const normalizedUsername = username.toLowerCase();
    const start = match.index;
    const end = start + raw.length;

    tokens.push({ raw, username, normalizedUsername, start, end });

    if (!groups.has(normalizedUsername)) {
      groups.set(normalizedUsername, { normalizedUsername, occurrences: [] });
    }
    groups.get(normalizedUsername).occurrences.push({ raw, start, end });
  }

  return { tokens, groupedMentions: [...groups.values()] };
}

export function createMentionService({ prisma = defaultPrisma } = {}) {
  async function parseAndResolveMentions({ organizationId, text }) {
    const { tokens, groupedMentions } = extractMentions(text);

    if (groupedMentions.length === 0) {
      return {
        originalText: text,
        mentions: [],
        unresolvedUsernames: [],
        meta: {
          totalParsedTokens: 0,
          uniqueParsedUsernames: 0,
          resolvedCount: 0,
        },
      };
    }

    const users = await prisma.user.findMany({
      where: {
        memberships: { some: { organizationId } },
        OR: groupedMentions.map(({ normalizedUsername }) => ({
          username: { equals: normalizedUsername, mode: 'insensitive' },
        })),
      },
      select: { id: true, name: true, username: true },
    });

    const byUsername = new Map(
      users.filter((user) => user.username).map((user) => [user.username.toLowerCase(), user]),
    );

    const mentions = [];
    const unresolvedUsernames = [];
    const seenUserIds = new Set();

    for (const group of groupedMentions) {
      const user = byUsername.get(group.normalizedUsername);
      if (!user) {
        unresolvedUsernames.push(group.normalizedUsername);
        continue;
      }
      if (seenUserIds.has(user.id)) continue;
      seenUserIds.add(user.id);

      mentions.push({
        user: { id: user.id, name: user.name, username: user.username },
        username: user.username,
        occurrences: group.occurrences,
      });
    }

    return {
      originalText: text,
      mentions,
      unresolvedUsernames,
      meta: {
        totalParsedTokens: tokens.length,
        uniqueParsedUsernames: groupedMentions.length,
        resolvedCount: mentions.length,
      },
    };
  }

  return { parseAndResolveMentions };
}

export const mentionService = createMentionService();
