import { setTimeout as sleep } from 'node:timers/promises';
import { Prisma } from '@prisma/client';

/** Same convention as the other services: the shared error handler sends statusCode + message. */
function httpError(statusCode, message, code, details) {
  const error = new Error(message);
  error.statusCode = statusCode;
  error.code = code;
  if (details !== undefined) error.details = details;
  return error;
}

export const OWNER_ROLE = 'OWNER';
export const DONE_STATUS = 'DONE';
export const MAX_TRANSACTION_ATTEMPTS = 3;

/**
 * Prisma reports PostgreSQL serialization failures (40001) and deadlocks as P2034.
 * Both mean "a concurrent transaction conflicted with this one; retrying is safe".
 */
export function isRetryableTransactionError(err) {
  return err?.code === 'P2034';
}

/**
 * Deactivates the given user's own account.
 *
 * Behaviour:
 *  1. The user is marked inactive (isActive=false, deactivatedAt=now), conditional on
 *     isActive=true so duplicate requests are detected.
 *  2. If the user is the only OWNER of an organization that still has other members,
 *     the whole operation is rolled back with 409 SOLE_OWNER: ownership must be
 *     transferred first so no organization is left without an owner.
 *  3. Unfinished, non-deleted tasks (status != DONE, deletedAt = null) assigned to the user,
 *     inside the user's own organizations, are unassigned so the team can pick them up.
 *     Task history is preserved: DONE tasks and soft-deleted tasks keep their assignee,
 *     and tasks the user created are untouched.
 *  4. All of the user's organization memberships are removed, revoking tenant access.
 *
 * Concurrency: the steps run in one SERIALIZABLE transaction. If two co-owners of the
 * same organization deactivate at the same time, each would read the other as a
 * remaining owner; PostgreSQL detects this conflict and aborts one transaction, which
 * is then retried and sees the true state (and gets 409 SOLE_OWNER). After
 * MAX_TRANSACTION_ATTEMPTS conflicts the request fails with 409 CONCURRENT_UPDATE.
 *
 * @param {import('@prisma/client').PrismaClient} db
 * @param {string} userId - always the authenticated user's id, never client input
 */
export async function deactivateAccount(db, userId) {
  for (let attempt = 1; ; attempt += 1) {
    try {
      return await db.$transaction((tx) => deactivateInTransaction(tx, userId), {
        isolationLevel: Prisma.TransactionIsolationLevel.Serializable,
      });
    } catch (err) {
      if (!isRetryableTransactionError(err)) throw err;
      if (attempt >= MAX_TRANSACTION_ATTEMPTS) {
        throw httpError(
          409,
          'Your account was being changed at the same time. Please try again.',
          'CONCURRENT_UPDATE'
        );
      }
      // Short, randomized back-off so competing transactions don't collide again in lockstep.
      await sleep(attempt * 20 + Math.floor(Math.random() * 20));
    }
  }
}

/** The four steps, run inside one transaction (`tx`). Throwing rolls everything back. */
async function deactivateInTransaction(tx, userId) {
  const deactivatedAt = new Date();

  // 1. Flip the flag first: conditional on isActive=true, so duplicate requests are detected.
  const { count } = await tx.user.updateMany({
    where: { id: userId, isActive: true },
    data: { isActive: false, deactivatedAt },
  });
  if (count === 0) {
    const existing = await tx.user.findUnique({ where: { id: userId }, select: { id: true } });
    if (!existing) throw httpError(404, 'User not found', 'USER_NOT_FOUND');
    throw httpError(409, 'Account is already deactivated', 'ALREADY_DEACTIVATED');
  }

  // 2. Ownership check, limited to the user's own organizations (tenant scope).
  const memberships = await tx.membership.findMany({
    where: { userId },
    select: {
      organizationId: true,
      role: true,
      organization: { select: { id: true, name: true } },
    },
  });
  const organizationIds = memberships.map((m) => m.organizationId);

  const blockingOrganizations = [];
  for (const membership of memberships.filter((m) => m.role === OWNER_ROLE)) {
    const otherOwners = await tx.membership.count({
      where: {
        organizationId: membership.organizationId,
        role: OWNER_ROLE,
        userId: { not: userId },
      },
    });
    if (otherOwners > 0) continue;
    const otherMembers = await tx.membership.count({
      where: { organizationId: membership.organizationId, userId: { not: userId } },
    });
    if (otherMembers > 0) blockingOrganizations.push(membership.organization);
  }
  if (blockingOrganizations.length > 0) {
    // Throwing inside $transaction rolls back step 1.
    const names = blockingOrganizations.map((o) => o.name).join(', ');
    throw httpError(
      409,
      `Transfer ownership of these organizations before deactivating your account: ${names}`,
      'SOLE_OWNER',
      { organizations: blockingOrganizations }
    );
  }

  // 3. Unassign unfinished, non-deleted tasks in the user's organizations only.
  //    DONE and soft-deleted tasks keep their assignee so task history is preserved.
  const { count: tasksUnassigned } = await tx.task.updateMany({
    where: {
      assigneeId: userId,
      status: { not: DONE_STATUS },
      deletedAt: null,
      project: { organizationId: { in: organizationIds } },
    },
    data: { assigneeId: null },
  });

  // 4. Remove memberships (revokes access to every organization).
  const { count: membershipsRemoved } = await tx.membership.deleteMany({
    where: { userId, organizationId: { in: organizationIds } },
  });

  return {
    user: { id: userId, isActive: false, deactivatedAt },
    membershipsRemoved,
    tasksUnassigned,
  };
}
