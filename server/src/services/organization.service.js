
import { Prisma } from '@prisma/client';
import { prisma } from '../config/database.js';

function createError(message, statusCode, code) {
  const error = new Error(message);
  error.statusCode = statusCode;
  error.code = code;
  return error;
}

export async function removeOrganizationMember({
  organizationId,
  targetUserId,
  actorUserId,
  db = prisma
}) {
  return db.$transaction(
    async (tx) => {
      // Verify the requesting user's membership in this organization.
      const actorMembership = await tx.membership.findUnique({
        where: {
          userId_organizationId: {
            userId: actorUserId,
            organizationId
          }
        }
      });

      if (!actorMembership) {
        throw createError(
          'You are not a member of this organization',
          403,
          'FORBIDDEN'
        );
      }

      const actorRole = actorMembership.role.toUpperCase();

      if (!['OWNER', 'ADMIN'].includes(actorRole)) {
        throw createError(
          'Only organization owners and admins can remove members',
          403,
          'FORBIDDEN'
        );
      }

      // Find the target only inside the requested organization.
      const targetMembership = await tx.membership.findUnique({
        where: {
          userId_organizationId: {
            userId: targetUserId,
            organizationId
          }
        }
      });

      if (!targetMembership) {
        throw createError(
          'Organization member not found',
          404,
          'MEMBER_NOT_FOUND'
        );
      }

      // Never allow the last OWNER to be removed.
      if (targetMembership.role.toUpperCase() === 'OWNER') {
       const owners = await tx.membership.findMany({
  where: { organizationId },
  select: { role: true }
});

const ownerCount = owners.filter(
  (membership) => membership.role.toUpperCase() === 'OWNER'
).length;

        if (ownerCount <= 1) {
          throw createError(
            'The last organization owner cannot be removed',
            409,
            'LAST_OWNER'
          );
        }
      }

      await tx.membership.delete({
        where: {
          userId_organizationId: {
            userId: targetUserId,
            organizationId
          }
        }
      });

      return {
        organizationId,
        userId: targetUserId,
        message: 'Organization member removed successfully'
      };
    },
    {
      isolationLevel: Prisma.TransactionIsolationLevel.Serializable
    }
  );
}
