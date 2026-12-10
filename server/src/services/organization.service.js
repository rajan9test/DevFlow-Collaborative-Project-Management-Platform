import { prisma } from '../config/database.js';
import { createPaginatedResult } from '../utils/pagination.js';

export async function listOrganizationsForUser(userId, { page, limit, skip, take }) {
  const where = { userId };
  const total = await prisma.membership.count({ where });

  // Beyond the last page, avoid sending a potentially oversized offset to Prisma.
  const memberships =
    skip < total
      ? await prisma.membership.findMany({
          where,
          orderBy: { organizationId: 'asc' },
          skip,
          take,
          select: {
            role: true,
            organization: { select: { id: true, name: true, slug: true } },
          },
        })
      : [];

  const organizations = memberships.map(({ organization, role }) => ({
    ...organization,
    role,
  }));
  return createPaginatedResult(organizations, { page, limit, total });
}
