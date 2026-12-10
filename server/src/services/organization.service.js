import { prisma as defaultPrisma } from '../config/database.js';
import { DEFAULT_SAFE_SETTINGS, SAFE_SETTING_KEYS } from '../schemas/organization.schema.js';
import { createPaginatedResult } from '../utils/pagination.js';

const UPDATE_ROLES = new Set(['OWNER', 'ADMIN']);

function httpError(statusCode, message, code) {
  const error = new Error(message);
  error.statusCode = statusCode;
  error.code = code;
  return error;
}

function pickSafeSettings(rawSettings) {
  const source = rawSettings && typeof rawSettings === 'object' && !Array.isArray(rawSettings)
    ? rawSettings
    : {};
  const settings = { ...DEFAULT_SAFE_SETTINGS };
  for (const key of SAFE_SETTING_KEYS) {
    if (Object.prototype.hasOwnProperty.call(source, key)) settings[key] = source[key];
  }
  return settings;
}

function formatOrganization(organization, role) {
  return {
    id: organization.id,
    name: organization.name,
    slug: organization.slug,
    settings: pickSafeSettings(organization.settings),
    role,
    createdAt: organization.createdAt,
    updatedAt: organization.updatedAt,
  };
}

function tenantSelect(userId) {
  return {
    id: true,
    name: true,
    slug: true,
    settings: true,
    createdAt: true,
    updatedAt: true,
    memberships: {
      where: { userId },
      select: { role: true },
      take: 1,
    },
  };
}

export function createOrganizationService(prisma = defaultPrisma) {
  async function getOrganization({ organizationId, userId }) {
    const organization = await prisma.organization.findFirst({
      where: {
        id: organizationId,
        memberships: { some: { userId } },
      },
      select: tenantSelect(userId),
    });

    if (!organization || organization.memberships.length === 0) {
      throw httpError(404, 'Organization not found', 'ORGANIZATION_NOT_FOUND');
    }

    return formatOrganization(organization, organization.memberships[0].role);
  }

  async function updateOrganization({ organizationId, userId, payload }) {
    return prisma.$transaction(async (tx) => {
      const existing = await tx.organization.findFirst({
        where: {
          id: organizationId,
          memberships: { some: { userId } },
        },
        select: tenantSelect(userId),
      });

      if (!existing || existing.memberships.length === 0) {
        throw httpError(404, 'Organization not found', 'ORGANIZATION_NOT_FOUND');
      }

      const role = existing.memberships[0].role;
      if (!UPDATE_ROLES.has(role)) {
        throw httpError(403, 'Only organization OWNER or ADMIN can update organization settings', 'FORBIDDEN');
      }

      const currentSettings = pickSafeSettings(existing.settings);
      const nextSettings = payload.settings
        ? pickSafeSettings({ ...currentSettings, ...payload.settings })
        : currentSettings;

      const updateData = {};
      const updatedFields = [];
      const previous = {};
      const current = {};

      if (payload.name !== undefined) {
        updateData.name = payload.name;
        updatedFields.push('name');
        previous.name = existing.name;
        current.name = payload.name;
      }

      if (payload.settings !== undefined) {
        updateData.settings = nextSettings;
        updatedFields.push('settings');
        previous.settings = {};
        current.settings = {};
        for (const key of SAFE_SETTING_KEYS) {
          if (Object.prototype.hasOwnProperty.call(payload.settings, key)) {
            previous.settings[key] = currentSettings[key];
            current.settings[key] = nextSettings[key];
          }
        }
      }

      let updated;
      try {
        updated = await tx.organization.update({
          where: {
            id: organizationId,
            memberships: {
              some: { userId, role: { in: ['OWNER', 'ADMIN'] } },
            },
          },
          data: updateData,
          select: {
            id: true,
            name: true,
            slug: true,
            settings: true,
            createdAt: true,
            updatedAt: true,
          },
        });
      } catch (error) {
        if (error?.code === 'P2025') {
          throw httpError(403, 'Only organization OWNER or ADMIN can update organization settings', 'FORBIDDEN');
        }
        throw error;
      }

      await tx.auditLog.create({
        data: {
          organizationId,
          actorId: userId,
          action: 'ORGANIZATION_UPDATED',
          metadata: { updatedFields, previous, current },
        },
      });

      return formatOrganization(updated, role);
    });
  }

  return { getOrganization, updateOrganization };
}

const service = createOrganizationService();
export const getOrganization = (input) => service.getOrganization(input);
export const updateOrganization = (input) => service.updateOrganization(input);

export async function listOrganizationsForUser(userId, { page, limit, skip, take }) {
  const where = { userId };
  const total = await defaultPrisma.membership.count({ where });

  // Beyond the last page, avoid sending a potentially oversized offset to Prisma.
  const memberships =
    skip < total
      ? await defaultPrisma.membership.findMany({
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
