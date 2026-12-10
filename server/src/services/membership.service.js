const ALLOWED_ROLES = new Set(['OWNER', 'ADMIN', 'MEMBER']);

function serviceError(statusCode, message) {
  const error = new Error(message);
  error.statusCode = statusCode;
  return error;
}

/**
 * Changes a membership role inside one organization.
 * Actor authorization, target lookup, final-owner protection, and the update
 * execute in one serializable transaction to prevent cross-tenant writes and
 * concurrent removal of the final owner.
 */
export async function changeMemberRole({ prisma, actorId, organizationId, memberId, role }) {
  if (!ALLOWED_ROLES.has(role)) {
    throw serviceError(400, 'Role must be OWNER, ADMIN, or MEMBER');
  }

  try {
    return await prisma.$transaction(async (tx) => {
      const actorMembership = await tx.membership.findUnique({
        where: { userId_organizationId: { userId: actorId, organizationId } },
        select: { role: true },
      });

      if (!actorMembership || actorMembership.role !== 'OWNER') {
        throw serviceError(403, 'Only an organization owner can change member roles');
      }

      const targetMembership = await tx.membership.findFirst({
        where: { id: memberId, organizationId },
        select: { id: true, userId: true, role: true },
      });

      if (!targetMembership) {
        throw serviceError(404, 'Organization member was not found');
      }

      if (targetMembership.role === 'OWNER' && role !== 'OWNER') {
        const ownerCount = await tx.membership.count({
          where: { organizationId, role: 'OWNER' },
        });

        if (ownerCount <= 1) {
          throw serviceError(409, 'The final organization owner cannot be demoted');
        }
      }

      return tx.membership.update({
        where: { id: targetMembership.id, organizationId },
        data: { role },
        select: { id: true, userId: true, organizationId: true, role: true },
      });
    }, { isolationLevel: 'Serializable' });
  } catch (error) {
    if (error?.code === 'P2034') {
      throw serviceError(409, 'The membership changed concurrently. Please retry');
    }
    throw error;
  }
}
