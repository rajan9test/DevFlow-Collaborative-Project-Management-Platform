import { prisma as defaultPrisma } from '../config/database.js';

/**
 * Matches valid @username mentions while ignoring email addresses, URL handles,
 * double-@@ tokens, trailing hyphens, consecutive dots/hyphens, and overlong handles.
 */
const MENTION_REGEX =
  /(?<![a-zA-Z0-9_.+-@/])@([a-zA-Z0-9](?:[a-zA-Z0-9_]|[-.](?=[a-zA-Z0-9_])){0,38})(?![a-zA-Z0-9_@-]|[-.]+[a-zA-Z0-9_])/g;

/**
 * Extracts valid @mention tokens from comment text without modifying the original text.
 * Deduplicates by case-insensitive normalized username while preserving first-seen order
 * and recording all occurrence offsets.
 *
 * @param {string} text
 * @returns {{
 *   tokens: Array<{ raw: string, username: string, normalizedUsername: string, start: number, end: number }>,
 *   groupedMentions: Array<{ normalizedUsername: string, occurrences: Array<{ raw: string, start: number, end: number }> }>
 * }}
 */
export function extractMentions(text) {
  if (typeof text !== 'string' || text.length === 0) {
    return { tokens: [], groupedMentions: [] };
  }

  const tokens = [];
  const groupsByKey = new Map();

  for (const match of text.matchAll(MENTION_REGEX)) {
    const raw = match[0];
    const username = match[1];
    const normalizedUsername = username.toLowerCase();
    const start = match.index;
    const end = start + raw.length;

    tokens.push({ raw, username, normalizedUsername, start, end });

    if (!groupsByKey.has(normalizedUsername)) {
      groupsByKey.set(normalizedUsername, {
        normalizedUsername,
        occurrences: []
      });
    }
    groupsByKey.get(normalizedUsername).occurrences.push({ raw, start, end });
  }

  return {
    tokens,
    groupedMentions: Array.from(groupsByKey.values())
  };
}

/**
 * Creates the mention service bound to a Prisma client.
 * @param {{ prisma?: import('@prisma/client').PrismaClient }} [deps]
 */
export function createMentionService({ prisma = defaultPrisma } = {}) {
  /**
   * Parses @mentions from comment text and resolves them strictly against users
   * who hold membership in the authorized organization.
   *
   * @param {{ organizationId: string, text: string }} input
   */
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
          resolvedCount: 0
        }
      };
    }

    const uniqueUsernames = groupedMentions.map((group) => group.normalizedUsername);

    const orgUsers = await prisma.user.findMany({
      where: {
        memberships: {
          some: { organizationId }
        },
        OR: uniqueUsernames.map((username) => ({
          username: { equals: username, mode: 'insensitive' }
        }))
      },
      select: {
        id: true,
        name: true,
        username: true
      }
    });

    const usersByNormalizedUsername = new Map();
    for (const user of orgUsers) {
      if (user.username) {
        usersByNormalizedUsername.set(user.username.toLowerCase(), user);
      }
    }

    const mentions = [];
    const unresolvedUsernames = [];
    const seenUserIds = new Set();

    for (const group of groupedMentions) {
      const matchedUser = usersByNormalizedUsername.get(group.normalizedUsername);
      if (!matchedUser) {
        unresolvedUsernames.push(group.normalizedUsername);
        continue;
      }

      if (seenUserIds.has(matchedUser.id)) {
        continue;
      }
      seenUserIds.add(matchedUser.id);

      mentions.push({
        user: {
          id: matchedUser.id,
          name: matchedUser.name,
          username: matchedUser.username
        },
        username: matchedUser.username,
        occurrences: group.occurrences
      });
    }

    return {
      originalText: text,
      mentions,
      unresolvedUsernames,
      meta: {
        totalParsedTokens: tokens.length,
        uniqueParsedUsernames: groupedMentions.length,
        resolvedCount: mentions.length
      }
    };
  }

  return { parseAndResolveMentions };
}

export const mentionService = createMentionService();
