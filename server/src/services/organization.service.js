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


  async function removeOrganizationMember({ organizationId, targetUserId, actorUserId }) {
    try {
      return await prisma.$transaction(async (tx) => {
        // Lock authorization to current database membership, never token claims.
        const actorMembership = await tx.membership.findUnique({
          where: { userId_organizationId: { userId: actorUserId, organizationId } },
          select: { userId: true, organizationId: true, role: true },
        });
        if (!actorMembership) {
          throw httpError(403, 'You are not a member of this organization', 'FORBIDDEN');
        }

        const actorRole = String(actorMembership.role || '').trim().toUpperCase();
        if (!['OWNER', 'ADMIN'].includes(actorRole)) {
          throw httpError(403, 'Only organization owners and admins can remove members', 'FORBIDDEN');
        }

        const targetMembership = await tx.membership.findUnique({
          where: { userId_organizationId: { userId: targetUserId, organizationId } },
          select: { id: true, userId: true, organizationId: true, role: true },
        });
        if (!targetMembership) {
          throw httpError(404, 'Organization member not found', 'MEMBER_NOT_FOUND');
        }

        const targetRole = String(targetMembership.role || '').trim().toUpperCase();
        if (targetRole === 'OWNER') {
          if (actorRole !== 'OWNER') {
            throw httpError(403, 'Only an organization owner can remove another owner', 'FORBIDDEN');
          }
          const ownerCount = await tx.membership.count({
            where: { organizationId, role: 'OWNER' },
          });
          if (ownerCount <= 1) {
            throw httpError(409, 'The last organization owner cannot be removed', 'LAST_OWNER');
          }
        }

        await tx.membership.delete({
          where: { userId_organizationId: { userId: targetUserId, organizationId } },
        });

        // Keep the audit event atomic with the membership deletion.
        await tx.auditLog.create({
          data: {
            organizationId,
            actorId: actorUserId,
            action: 'ORGANIZATION_MEMBER_REMOVED',
            entityType: 'MEMBERSHIP',
            entityId: targetMembership.id,
            metadata: { removedUserId: targetUserId },
          },
        });

        return { organizationId, userId: targetUserId };
      }, { isolationLevel: 'Serializable' });
    } catch (error) {
      // A concurrent owner removal can invalidate the serializable snapshot.
      if (error?.code === 'P2034') {
        throw httpError(409, 'Organization membership changed concurrently; retry the request', 'TRANSACTION_CONFLICT');
      }
      throw error;
    }
  }

  return { getOrganization, updateOrganization, removeOrganizationMember };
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

export const removeOrganizationMember = (input) => service.removeOrganizationMember(input);
