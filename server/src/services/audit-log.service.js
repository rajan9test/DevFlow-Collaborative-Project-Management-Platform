import { prisma as defaultPrisma } from '../config/database.js';

function createValidationError(message) {
  const error = new Error(message);
  error.statusCode = 400;
  return error;
}

/**
 * Creates an audit-log service bound to a Prisma-like repository.
 * @param {{ auditLogRepository?: { create: Function } }} [deps]
 */
export function createAuditLogService({ auditLogRepository } = {}) {
  async function recordEvent(
    { organizationId, actorId = null, action, entityType, entityId = null, metadata = null },
    txRepository = auditLogRepository
  ) {
    if (typeof organizationId !== 'string' || organizationId.trim().length === 0) {
      throw createValidationError('organizationId is required for audit logging');
    }
    if (typeof action !== 'string' || action.trim().length === 0) {
      throw createValidationError('action is required for audit logging');
    }
    if (typeof entityType !== 'string' || entityType.trim().length === 0) {
      throw createValidationError('entityType is required for audit logging');
    }

    const repo = txRepository || defaultPrisma.auditLog;
    const data = {
      organizationId: organizationId.trim(),
      actorId: actorId ?? null,
      action: action.trim(),
      entityType: entityType.trim(),
      entityId: entityId ?? null,
      ...(metadata !== null && metadata !== undefined ? { metadata } : {}),
    };

    return repo.create({ data });
  }

  return { recordEvent };
}

export async function recordAuditEvent(event, txRepository) {
  const repo = txRepository || defaultPrisma.auditLog;
  return createAuditLogService({ auditLogRepository: repo }).recordEvent(event, repo);
}
