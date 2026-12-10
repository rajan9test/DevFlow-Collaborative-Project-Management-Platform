import { Prisma } from '@prisma/client';
import { getRetentionConfig } from '../config/retention-config.js';
import {
  LEGAL_HOLD_STATUSES,
  RETENTION_MODES,
  RETENTION_RUN_STATUSES,
} from '../schemas/retention.schema.js';
import { createPaginatedResult } from '../utils/pagination.js';
import { recordAuditEvent } from './audit-log.service.js';

const MS_PER_DAY = 24 * 60 * 60 * 1000;

function httpError(statusCode, message) {
  const error = new Error(message);
  error.statusCode = statusCode;
  return error;
}

function computeCutoffDate(now, days) {
  return new Date(now.getTime() - days * MS_PER_DAY);
}

function sanitizeErrorMessage(error) {
  const raw = error instanceof Error ? error.message : String(error || 'Unknown retention error');
  const redacted = raw.replace(/postgres(?:ql)?:\/\/\S+/gi, '[REDACTED_URL]');
  return redacted.slice(0, 500);
}

function buildHoldFilters(activeHolds) {
  const orgIds = [];
  const orgSet = new Set();
  const recordClauses = [];
  const recordKeys = new Set();

  for (const hold of activeHolds) {
    if (!hold.targetAuditLogId) {
      if (!orgSet.has(hold.organizationId)) {
        orgSet.add(hold.organizationId);
        orgIds.push(hold.organizationId);
      }
      continue;
    }

    const key = `${hold.organizationId}:${hold.targetAuditLogId}`;
    if (!recordKeys.has(key)) {
      recordKeys.add(key);
      recordClauses.push({
        AND: [{ organizationId: hold.organizationId }, { id: hold.targetAuditLogId }],
      });
    }
  }

  const orClauses = [];
  if (orgIds.length > 0) {
    orClauses.push({ organizationId: { in: orgIds } });
  }
  orClauses.push(...recordClauses);
  return orClauses;
}

function stripNullMetadata(row) {
  return {
    id: row.id,
    organizationId: row.organizationId,
    actorId: row.actorId ?? null,
    action: row.action,
    entityType: row.entityType,
    entityId: row.entityId ?? null,
    ...(row.metadata !== null && row.metadata !== undefined ? { metadata: row.metadata } : {}),
    originalCreatedAt: row.createdAt,
  };
}

/**
 * Creates the retention service with injectable database, configuration, and clock.
 * @param {{ db?: any, getConfig?: Function, clock?: Function }} [deps]
 */
export function createRetentionService({
  db,
  getConfig = () => getRetentionConfig(process.env),
  clock = () => new Date(),
} = {}) {
  function requireDb() {
    if (!db) {
      throw new Error('Retention service requires a database client');
    }
    return db;
  }

  async function runInTransaction(client, callback) {
    if (typeof client.$transaction === 'function') {
      return client.$transaction(callback);
    }
    return callback(client);
  }

  async function countHeldArchivedCandidates(client, { organizationId, purgeCutoff }) {
    const activeHolds = await client.legalHold.findMany({
      where: {
        status: LEGAL_HOLD_STATUSES.ACTIVE,
        ...(organizationId ? { organizationId } : {}),
      },
      select: { organizationId: true, targetAuditLogId: true },
    });

    const holdClauses = buildHoldFilters(activeHolds);
    if (holdClauses.length === 0) {
      return 0;
    }

    return client.archivedAuditLog.count({
      where: {
        ...(organizationId ? { organizationId } : {}),
        archivedAt: { lte: purgeCutoff },
        OR: holdClauses,
      },
    });
  }

  async function archiveOneBatch(client, { organizationId, archiveCutoff, batchSize, batchTime }) {
    return runInTransaction(client, async (tx) => {
      const candidates = await tx.auditLog.findMany({
        where: {
          ...(organizationId ? { organizationId } : {}),
          createdAt: { lte: archiveCutoff },
        },
        orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
        take: batchSize,
      });

      if (candidates.length === 0) {
        return { fetched: 0, archived: 0 };
      }

      await tx.archivedAuditLog.createMany({
        data: candidates.map((row) => ({
          ...stripNullMetadata(row),
          archivedAt: batchTime,
        })),
        skipDuplicates: true,
      });

      const deleted = await tx.auditLog.deleteMany({
        where: { id: { in: candidates.map((row) => row.id) } },
      });

      return { fetched: candidates.length, archived: deleted.count };
    });
  }

  async function purgeOneBatch(client, { organizationId, purgeCutoff, batchSize }) {
    return runInTransaction(client, async (tx) => {
      // In PostgreSQL, execute an atomic conditional DELETE so concurrent holds
      // committed before statement execution are never bypassed.
      if (typeof tx.$executeRaw === 'function') {
        const orgFilterSql = organizationId
          ? Prisma.sql`AND a."organizationId" = ${organizationId}`
          : Prisma.empty;

        const deletedCount = await tx.$executeRaw(Prisma.sql`
          WITH candidates AS (
            SELECT a."id"
            FROM "ArchivedAuditLog" a
            WHERE a."archivedAt" <= ${purgeCutoff}
              ${orgFilterSql}
              AND NOT EXISTS (
                SELECT 1
                FROM "LegalHold" h
                WHERE h."status" = ${LEGAL_HOLD_STATUSES.ACTIVE}
                  AND h."organizationId" = a."organizationId"
                  AND (h."targetAuditLogId" IS NULL OR h."targetAuditLogId" = a."id")
              )
            ORDER BY a."archivedAt" ASC, a."id" ASC
            LIMIT ${batchSize}
            FOR UPDATE OF a SKIP LOCKED
          )
          DELETE FROM "ArchivedAuditLog" target
          USING candidates
          WHERE target."id" = candidates."id"
        `);

        const purged = Number(deletedCount) || 0;
        return { purged, hasMore: purged === batchSize };
      }

      const activeHolds = await tx.legalHold.findMany({
        where: {
          status: LEGAL_HOLD_STATUSES.ACTIVE,
          ...(organizationId ? { organizationId } : {}),
        },
        select: { organizationId: true, targetAuditLogId: true },
      });

      const holdClauses = buildHoldFilters(activeHolds);
      const baseWhere = {
        ...(organizationId ? { organizationId } : {}),
        archivedAt: { lte: purgeCutoff },
        ...(holdClauses.length > 0 ? { NOT: { OR: holdClauses } } : {}),
      };

      const candidates = await tx.archivedAuditLog.findMany({
        where: baseWhere,
        orderBy: [{ archivedAt: 'asc' }, { id: 'asc' }],
        take: batchSize,
        select: { id: true },
      });

      if (candidates.length === 0) {
        return { purged: 0, hasMore: false };
      }

      // Re-apply active hold exclusions in deleteMany rather than deleting by ID alone.
      const deleted = await tx.archivedAuditLog.deleteMany({
        where: {
          id: { in: candidates.map((row) => row.id) },
          archivedAt: { lte: purgeCutoff },
          ...(holdClauses.length > 0 ? { NOT: { OR: holdClauses } } : {}),
        },
      });

      return { purged: deleted.count, hasMore: candidates.length === batchSize };
    });
  }

  async function getPolicy({ organizationId }) {
    const client = requireDb();
    const config = getConfig();
    const activeHoldsCount = await client.legalHold.count({
      where: {
        organizationId,
        status: LEGAL_HOLD_STATUSES.ACTIVE,
      },
    });

    return {
      policy: config,
      activeHoldsCount,
    };
  }

  async function listRuns({ organizationId, page, limit, mode, status, dryRun }) {
    const client = requireDb();
    const skip = (page - 1) * limit;
    const where = {
      organizationId,
      ...(mode ? { mode } : {}),
      ...(status ? { status } : {}),
      ...(typeof dryRun === 'boolean' ? { dryRun } : {}),
    };

    const [items, total] = await Promise.all([
      client.retentionRun.findMany({
        where,
        orderBy: [{ startedAt: 'desc' }, { id: 'desc' }],
        skip,
        take: limit,
      }),
      client.retentionRun.count({ where }),
    ]);

    return createPaginatedResult(items, { page, limit, total });
  }

  async function listHolds({ organizationId, page, limit, status }) {
    const client = requireDb();
    const skip = (page - 1) * limit;
    const where = {
      organizationId,
      ...(status ? { status } : {}),
    };

    const [items, total] = await Promise.all([
      client.legalHold.findMany({
        where,
        orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
        skip,
        take: limit,
      }),
      client.legalHold.count({ where }),
    ]);

    return createPaginatedResult(items, { page, limit, total });
  }

  async function createLegalHold({ organizationId, createdById, reason, targetAuditLogId = null }) {
    const client = requireDb();
    const normalizedReason = String(reason || '').trim();
    if (normalizedReason.length < 3) {
      throw httpError(400, 'Legal hold reason must be at least 3 characters');
    }

    return runInTransaction(client, async (tx) => {
      if (targetAuditLogId) {
        const [activeRecord, archivedRecord] = await Promise.all([
          tx.auditLog.findFirst({
            where: { id: targetAuditLogId, organizationId },
            select: { id: true },
          }),
          tx.archivedAuditLog.findFirst({
            where: { id: targetAuditLogId, organizationId },
            select: { id: true },
          }),
        ]);

        if (!activeRecord && !archivedRecord) {
          throw httpError(404, 'Audit log record not found in this organization');
        }
      }

      const hold = await tx.legalHold.create({
        data: {
          organizationId,
          targetAuditLogId: targetAuditLogId ?? null,
          reason: normalizedReason,
          status: LEGAL_HOLD_STATUSES.ACTIVE,
          createdById,
        },
      });

      await recordAuditEvent(
        {
          organizationId,
          actorId: createdById,
          action: 'LEGAL_HOLD_PLACED',
          entityType: 'LegalHold',
          entityId: hold.id,
          metadata: {
            scope: hold.targetAuditLogId ? 'RECORD' : 'ORGANIZATION',
            targetAuditLogId: hold.targetAuditLogId,
            reason: hold.reason,
          },
        },
        tx.auditLog
      );

      return hold;
    });
  }

  async function releaseLegalHold({ organizationId, holdId, releasedById }) {
    const client = requireDb();

    return runInTransaction(client, async (tx) => {
      const existing = await tx.legalHold.findUnique({
        where: { id: holdId },
      });

      if (!existing || existing.organizationId !== organizationId) {
        throw httpError(404, 'Legal hold not found');
      }

      if (existing.status !== LEGAL_HOLD_STATUSES.ACTIVE) {
        throw httpError(409, 'Legal hold has already been released');
      }

      const releasedAt = clock();
      const updated = await tx.legalHold.updateMany({
        where: {
          id: holdId,
          organizationId,
          status: LEGAL_HOLD_STATUSES.ACTIVE,
        },
        data: {
          status: LEGAL_HOLD_STATUSES.RELEASED,
          releasedById,
          releasedAt,
        },
      });

      if (updated.count !== 1) {
        throw httpError(409, 'Legal hold has already been released');
      }

      const hold = await tx.legalHold.findUnique({ where: { id: holdId } });

      await recordAuditEvent(
        {
          organizationId,
          actorId: releasedById,
          action: 'LEGAL_HOLD_RELEASED',
          entityType: 'LegalHold',
          entityId: holdId,
          metadata: {
            scope: existing.targetAuditLogId ? 'RECORD' : 'ORGANIZATION',
            targetAuditLogId: existing.targetAuditLogId,
          },
        },
        tx.auditLog
      );

      return hold;
    });
  }

  async function runRetention({
    organizationId = null,
    triggeredById = null,
    mode = RETENTION_MODES.FULL,
    dryRun,
    batchSize,
    maxBatches,
    retentionDays,
    archiveRetentionDays,
  } = {}) {
    const client = requireDb();
    const config = getConfig();
    const now = clock();

    const effectiveDryRun = typeof dryRun === 'boolean' ? dryRun : config.dryRun;
    const effectiveBatchSize = batchSize ?? config.batchSize;
    const effectiveMaxBatches = maxBatches ?? config.maxBatchesPerRun;
    const effectiveRetentionDays = retentionDays ?? config.retentionDays;
    const effectiveArchiveRetentionDays = archiveRetentionDays ?? config.archiveRetentionDays;

    const shouldArchive = mode === RETENTION_MODES.ARCHIVE || mode === RETENTION_MODES.FULL;
    const shouldPurge = mode === RETENTION_MODES.PURGE || mode === RETENTION_MODES.FULL;

    const archiveCutoff = computeCutoffDate(now, effectiveRetentionDays);
    const purgeCutoff = computeCutoffDate(now, effectiveArchiveRetentionDays);

    const runRecord = await client.retentionRun.create({
      data: {
        organizationId: organizationId ?? null,
        triggeredById: triggeredById ?? null,
        mode,
        dryRun: effectiveDryRun,
        status: RETENTION_RUN_STATUSES.RUNNING,
        batchSize: effectiveBatchSize,
        retentionDays: effectiveRetentionDays,
        archiveRetentionDays: effectiveArchiveRetentionDays,
        startedAt: now,
      },
    });

    let batchesProcessed = 0;
    let candidatesFound = 0;
    let archivedCount = 0;
    let purgedCount = 0;
    let skippedDueToHoldCount = 0;

    try {
      const orgWhere = organizationId ? { organizationId } : {};

      const archiveCandidatesCount = shouldArchive
        ? await client.auditLog.count({
            where: { ...orgWhere, createdAt: { lte: archiveCutoff } },
          })
        : 0;

      const totalPurgeCandidatesCount = shouldPurge
        ? await client.archivedAuditLog.count({
            where: { ...orgWhere, archivedAt: { lte: purgeCutoff } },
          })
        : 0;

      if (shouldPurge) {
        skippedDueToHoldCount = await countHeldArchivedCandidates(client, {
          organizationId,
          purgeCutoff,
        });
      }

      candidatesFound = archiveCandidatesCount + totalPurgeCandidatesCount;

      let wouldArchiveCount = 0;
      let wouldPurgeCount = 0;

      if (effectiveDryRun) {
        wouldArchiveCount = archiveCandidatesCount;
        wouldPurgeCount = Math.max(0, totalPurgeCandidatesCount - skippedDueToHoldCount);
      } else {
        if (shouldArchive) {
          while (batchesProcessed < effectiveMaxBatches) {
            const batchResult = await archiveOneBatch(client, {
              organizationId,
              archiveCutoff,
              batchSize: effectiveBatchSize,
              batchTime: clock(),
            });

            if (batchResult.fetched === 0) {
              break;
            }

            batchesProcessed += 1;
            archivedCount += batchResult.archived;

            if (batchResult.fetched < effectiveBatchSize) {
              break;
            }
          }
        }

        if (shouldPurge) {
          while (batchesProcessed < effectiveMaxBatches) {
            const batchResult = await purgeOneBatch(client, {
              organizationId,
              purgeCutoff,
              batchSize: effectiveBatchSize,
            });

            if (batchResult.purged === 0) {
              break;
            }

            batchesProcessed += 1;
            purgedCount += batchResult.purged;

            if (!batchResult.hasMore) {
              break;
            }
          }
        }
      }

      const completedAt = clock();
      const completedRun = await client.retentionRun.update({
        where: { id: runRecord.id },
        data: {
          status: RETENTION_RUN_STATUSES.COMPLETED,
          batchesProcessed,
          candidatesFound,
          archivedCount,
          purgedCount,
          skippedDueToHoldCount,
          completedAt,
        },
      });

      if (organizationId) {
        await recordAuditEvent(
          {
            organizationId,
            actorId: triggeredById,
            action: 'RETENTION_RUN_EXECUTED',
            entityType: 'RetentionRun',
            entityId: completedRun.id,
            metadata: {
              mode,
              dryRun: effectiveDryRun,
              batchesProcessed,
              candidatesFound,
              archivedCount,
              purgedCount,
              skippedDueToHoldCount,
              ...(effectiveDryRun ? { wouldArchiveCount, wouldPurgeCount } : {}),
            },
          },
          client.auditLog
        );
      }

      return {
        run: completedRun,
        cutoffs: {
          archiveCutoff: shouldArchive ? archiveCutoff.toISOString() : null,
          purgeCutoff: shouldPurge ? purgeCutoff.toISOString() : null,
        },
        preview: effectiveDryRun
          ? {
              wouldArchiveCount,
              wouldPurgeCount,
              skippedDueToHoldCount,
            }
          : null,
      };
    } catch (error) {
      await client.retentionRun.update({
        where: { id: runRecord.id },
        data: {
          status: RETENTION_RUN_STATUSES.FAILED,
          batchesProcessed,
          candidatesFound,
          archivedCount,
          purgedCount,
          skippedDueToHoldCount,
          errorMessage: sanitizeErrorMessage(error),
          completedAt: clock(),
        },
      });
      throw error;
    }
  }

  return {
    getPolicy,
    listRuns,
    listHolds,
    createLegalHold,
    releaseLegalHold,
    runRetention,
  };
}

let defaultRetentionService;

async function getDefaultService() {
  if (!defaultRetentionService) {
    const { prisma } = await import('../config/database.js');
    defaultRetentionService = createRetentionService({ db: prisma });
  }
  return defaultRetentionService;
}

export async function getRetentionPolicy(input) {
  return (await getDefaultService()).getPolicy(input);
}

export async function listRetentionRuns(input) {
  return (await getDefaultService()).listRuns(input);
}

export async function listLegalHolds(input) {
  return (await getDefaultService()).listHolds(input);
}

export async function createLegalHold(input) {
  return (await getDefaultService()).createLegalHold(input);
}

export async function releaseLegalHold(input) {
  return (await getDefaultService()).releaseLegalHold(input);
}

export async function executeRetentionRun(input) {
  return (await getDefaultService()).runRetention(input);
}
