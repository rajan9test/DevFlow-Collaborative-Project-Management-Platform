import test from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { createRetentionService } from '../src/services/retention.service.js';
import { parseRetentionCliArgs, runRetentionJob } from '../src/jobs/retention.job.js';

const ORG_A = '11111111-1111-4111-8111-111111111111';
const ORG_B = '22222222-2222-4222-8222-222222222222';
const USER_1 = '33333333-3333-4333-8333-333333333333';
const FIXED_NOW = new Date('2026-12-10T12:00:00.000Z');
const MS_PER_DAY = 24 * 60 * 60 * 1000;

function daysAgo(days, offsetMs = 0) {
  return new Date(FIXED_NOW.getTime() - days * MS_PER_DAY + offsetMs);
}

function matchesWhere(record, where = {}) {
  for (const [key, value] of Object.entries(where)) {
    if (value === undefined) continue;

    if (key === 'AND') {
      if (!value.every((clause) => matchesWhere(record, clause))) return false;
      continue;
    }
    if (key === 'OR') {
      if (!value.some((clause) => matchesWhere(record, clause))) return false;
      continue;
    }
    if (key === 'NOT') {
      if (matchesWhere(record, value)) return false;
      continue;
    }

    if (value !== null && typeof value === 'object' && !(value instanceof Date)) {
      if (Object.hasOwn(value, 'lte') && !(record[key] <= value.lte)) return false;
      if (Object.hasOwn(value, 'in') && !value.in.includes(record[key])) return false;
      continue;
    }

    if (record[key] !== value) return false;
  }
  return true;
}

function sortRecords(records, orderBy = []) {
  const list = [...records];
  if (!Array.isArray(orderBy) || orderBy.length === 0) return list;

  list.sort((a, b) => {
    for (const clause of orderBy) {
      const [field, direction] = Object.entries(clause)[0];
      const valA = a[field] instanceof Date ? a[field].getTime() : a[field];
      const valB = b[field] instanceof Date ? b[field].getTime() : b[field];
      if (valA === valB) continue;
      const cmp = valA < valB ? -1 : 1;
      return direction === 'desc' ? -cmp : cmp;
    }
    return 0;
  });

  return list;
}

function createInMemoryDb({
  auditLogs = [],
  archivedAuditLogs = [],
  legalHolds = [],
  retentionRuns = [],
  failOnArchiveBatch = null,
} = {}) {
  const state = {
    auditLogs: auditLogs.map((row) => ({ ...row })),
    archivedAuditLogs: archivedAuditLogs.map((row) => ({ ...row })),
    legalHolds: legalHolds.map((row) => ({ ...row })),
    retentionRuns: retentionRuns.map((row) => ({ ...row })),
    archiveBatchAttempts: 0,
  };

  function makeTable(collectionName) {
    return {
      findMany: async ({ where = {}, orderBy, skip = 0, take, select } = {}) => {
        let rows = sortRecords(
          state[collectionName].filter((row) => matchesWhere(row, where)),
          orderBy
        );
        if (skip) rows = rows.slice(skip);
        if (typeof take === 'number') rows = rows.slice(0, take);
        if (select) {
          return rows.map((row) => {
            const picked = {};
            for (const key of Object.keys(select)) {
              if (select[key]) picked[key] = row[key];
            }
            return picked;
          });
        }
        return rows.map((row) => ({ ...row }));
      },
      findFirst: async ({ where = {}, select } = {}) => {
        const found = state[collectionName].find((row) => matchesWhere(row, where));
        if (!found) return null;
        if (!select) return { ...found };
        const picked = {};
        for (const key of Object.keys(select)) {
          if (select[key]) picked[key] = found[key];
        }
        return picked;
      },
      findUnique: async ({ where }) => {
        const found = state[collectionName].find((row) => matchesWhere(row, where));
        return found ? { ...found } : null;
      },
      count: async ({ where = {} } = {}) =>
        state[collectionName].filter((row) => matchesWhere(row, where)).length,
      create: async ({ data }) => {
        const record = {
          id: data.id || randomUUID(),
          createdAt: data.createdAt || new Date(FIXED_NOW),
          ...data,
        };
        state[collectionName].push(record);
        return { ...record };
      },
      createMany: async ({ data, skipDuplicates = false }) => {
        let count = 0;
        for (const item of data) {
          const exists = state[collectionName].some((row) => row.id === item.id);
          if (exists) {
            if (!skipDuplicates) throw new Error(`Duplicate id: ${item.id}`);
            continue;
          }
          state[collectionName].push({
            id: item.id || randomUUID(),
            ...item,
          });
          count += 1;
        }
        return { count };
      },
      update: async ({ where, data }) => {
        const record = state[collectionName].find((row) => matchesWhere(row, where));
        if (!record) throw new Error(`Record not found in ${collectionName}`);
        Object.assign(record, data);
        return { ...record };
      },
      updateMany: async ({ where, data }) => {
        let count = 0;
        for (const record of state[collectionName]) {
          if (matchesWhere(record, where)) {
            Object.assign(record, data);
            count += 1;
          }
        }
        return { count };
      },
      deleteMany: async ({ where }) => {
        const before = state[collectionName].length;
        state[collectionName] = state[collectionName].filter((row) => !matchesWhere(row, where));
        return { count: before - state[collectionName].length };
      },
    };
  }

  const db = {
    state,
    auditLog: makeTable('auditLogs'),
    archivedAuditLog: makeTable('archivedAuditLogs'),
    legalHold: makeTable('legalHolds'),
    retentionRun: makeTable('retentionRuns'),
    $transaction: async (callback) => {
      // Snapshot for rollback semantics on transaction errors
      const snapshot = {
        auditLogs: state.auditLogs.map((r) => ({ ...r })),
        archivedAuditLogs: state.archivedAuditLogs.map((r) => ({ ...r })),
        legalHolds: state.legalHolds.map((r) => ({ ...r })),
        retentionRuns: state.retentionRuns.map((r) => ({ ...r })),
      };

      const txArchiveTable = makeTable('archivedAuditLogs');
      const wrappedArchiveTable = {
        ...txArchiveTable,
        createMany: async (args) => {
          state.archiveBatchAttempts += 1;
          if (failOnArchiveBatch && state.archiveBatchAttempts === failOnArchiveBatch) {
            throw new Error(
              'Transient failure connecting to postgresql://user:secret@localhost:5432/devflow'
            );
          }
          return txArchiveTable.createMany(args);
        },
      };

      try {
        return await callback({
          auditLog: makeTable('auditLogs'),
          archivedAuditLog: wrappedArchiveTable,
          legalHold: makeTable('legalHolds'),
          retentionRun: makeTable('retentionRuns'),
        });
      } catch (error) {
        state.auditLogs = snapshot.auditLogs;
        state.archivedAuditLogs = snapshot.archivedAuditLogs;
        state.legalHolds = snapshot.legalHolds;
        state.retentionRuns = snapshot.retentionRuns;
        throw error;
      }
    },
  };

  return db;
}

function makeConfig(overrides = {}) {
  return () => ({
    retentionDays: 90,
    archiveRetentionDays: 365,
    batchSize: 2,
    maxBatchesPerRun: 100,
    dryRun: false,
    ...overrides,
  });
}

test('retention cutoff boundaries archive and purge at exact day threshold without touching newer logs', async () => {
  const db = createInMemoryDb({
    auditLogs: [
      {
        id: 'log-boundary-archive',
        organizationId: ORG_A,
        actorId: USER_1,
        action: 'TASK_CREATED',
        entityType: 'Task',
        entityId: 't-1',
        metadata: null,
        createdAt: daysAgo(90, 0),
      },
      {
        id: 'log-too-new',
        organizationId: ORG_A,
        actorId: USER_1,
        action: 'TASK_UPDATED',
        entityType: 'Task',
        entityId: 't-2',
        metadata: { field: 'status' },
        createdAt: daysAgo(90, 1),
      },
    ],
    archivedAuditLogs: [
      {
        id: 'arch-boundary-purge',
        organizationId: ORG_A,
        actorId: USER_1,
        action: 'TASK_DELETED',
        entityType: 'Task',
        entityId: 't-3',
        metadata: null,
        originalCreatedAt: daysAgo(500),
        archivedAt: daysAgo(365, 0),
      },
      {
        id: 'arch-keep',
        organizationId: ORG_A,
        actorId: USER_1,
        action: 'TASK_CREATED',
        entityType: 'Task',
        entityId: 't-4',
        metadata: null,
        originalCreatedAt: daysAgo(500),
        archivedAt: daysAgo(365, 1),
      },
    ],
  });

  const service = createRetentionService({
    db,
    getConfig: makeConfig(),
    clock: () => new Date(FIXED_NOW),
  });

  const result = await service.runRetention({
    organizationId: ORG_A,
    triggeredById: USER_1,
    mode: 'FULL',
  });

  assert.equal(result.run.status, 'COMPLETED');
  assert.equal(result.run.archivedCount, 1);
  assert.equal(result.run.purgedCount, 1);
  assert.equal(result.run.skippedDueToHoldCount, 0);

  // Too-new active log stays in auditLogs (+ 1 RETENTION_RUN_EXECUTED log)
  assert.equal(
    db.state.auditLogs.some((r) => r.id === 'log-too-new'),
    true
  );
  assert.equal(
    db.state.auditLogs.some((r) => r.id === 'log-boundary-archive'),
    false
  );

  // Boundary archived log was purged; newly archived + 1ms-newer archived remain
  assert.equal(
    db.state.archivedAuditLogs.some((r) => r.id === 'arch-boundary-purge'),
    false
  );
  assert.equal(
    db.state.archivedAuditLogs.some((r) => r.id === 'log-boundary-archive'),
    true
  );
  assert.equal(
    db.state.archivedAuditLogs.some((r) => r.id === 'arch-keep'),
    true
  );
});

test('dry-run reports candidates and skipped hold counts without modifying audit or archived tables', async () => {
  const db = createInMemoryDb({
    auditLogs: [
      {
        id: 'log-1',
        organizationId: ORG_A,
        action: 'A',
        entityType: 'Task',
        createdAt: daysAgo(120),
      },
    ],
    archivedAuditLogs: [
      {
        id: 'arch-held',
        organizationId: ORG_A,
        action: 'B',
        entityType: 'Task',
        originalCreatedAt: daysAgo(500),
        archivedAt: daysAgo(400),
      },
      {
        id: 'arch-purgeable',
        organizationId: ORG_B,
        action: 'C',
        entityType: 'Task',
        originalCreatedAt: daysAgo(500),
        archivedAt: daysAgo(400),
      },
    ],
    legalHolds: [
      {
        id: 'hold-org-a',
        organizationId: ORG_A,
        targetAuditLogId: null,
        reason: 'Audit',
        status: 'ACTIVE',
        createdById: USER_1,
      },
    ],
  });

  const service = createRetentionService({
    db,
    getConfig: makeConfig(),
    clock: () => new Date(FIXED_NOW),
  });

  const result = await service.runRetention({ dryRun: true, mode: 'FULL' });

  assert.equal(result.run.dryRun, true);
  assert.equal(result.run.candidatesFound, 3);
  assert.equal(result.run.archivedCount, 0);
  assert.equal(result.run.purgedCount, 0);
  assert.equal(result.run.skippedDueToHoldCount, 1);
  assert.deepEqual(result.preview, {
    wouldArchiveCount: 1,
    wouldPurgeCount: 1,
    skippedDueToHoldCount: 1,
  });

  // Zero data deleted or moved
  assert.equal(db.state.auditLogs.length, 1);
  assert.equal(db.state.archivedAuditLogs.length, 2);
});

test('bounded batches, mid-run failure, error redaction, and idempotent retry work safely', async () => {
  const logs = Array.from({ length: 5 }, (_, index) => ({
    id: `log-${index + 1}`,
    organizationId: ORG_A,
    action: 'TASK_CREATED',
    entityType: 'Task',
    createdAt: daysAgo(100 + index),
  }));

  const db = createInMemoryDb({
    auditLogs: logs,
    failOnArchiveBatch: 2, // Crash during batch #2 of first run
  });

  const service = createRetentionService({
    db,
    getConfig: makeConfig({ batchSize: 2, maxBatchesPerRun: 2 }),
    clock: () => new Date(FIXED_NOW),
  });

  await assert.rejects(
    () => service.runRetention({ organizationId: ORG_A, triggeredById: USER_1, mode: 'ARCHIVE' }),
    /Transient failure/
  );

  // Batch #1 committed (2 rows), batch #2 rolled back, RetentionRun marked FAILED without leaking URL
  assert.equal(db.state.retentionRuns.length, 1);
  assert.equal(db.state.retentionRuns[0].status, 'FAILED');
  assert.equal(db.state.retentionRuns[0].batchesProcessed, 1);
  assert.equal(db.state.retentionRuns[0].archivedCount, 2);
  assert.match(db.state.retentionRuns[0].errorMessage, /\[REDACTED_URL\]/);
  assert.equal(db.state.retentionRuns[0].errorMessage.includes('secret'), false);
  assert.equal(db.state.archivedAuditLogs.length, 2);
  assert.equal(db.state.auditLogs.length, 3);

  // Retry succeeds cleanly across bounded batches (batchSize: 2, maxBatches: 2 -> handles remaining 3)
  const retryResult = await service.runRetention({
    organizationId: ORG_A,
    triggeredById: USER_1,
    mode: 'ARCHIVE',
  });

  assert.equal(retryResult.run.status, 'COMPLETED');
  assert.equal(retryResult.run.archivedCount, 3);
  assert.equal(db.state.archivedAuditLogs.length, 5);
  assert.equal(db.state.auditLogs.filter((row) => row.action === 'TASK_CREATED').length, 0);
});

test('legal holds block purge while allowing archival, handle overlapping holds, and enforce tenant isolation', async () => {
  const db = createInMemoryDb({
    auditLogs: [
      {
        id: 'org-a-active',
        organizationId: ORG_A,
        action: 'TASK_CREATED',
        entityType: 'Task',
        createdAt: daysAgo(120),
      },
      {
        id: 'org-b-active',
        organizationId: ORG_B,
        action: 'TASK_CREATED',
        entityType: 'Task',
        createdAt: daysAgo(120),
      },
    ],
    archivedAuditLogs: [
      {
        id: 'org-a-arch-1',
        organizationId: ORG_A,
        action: 'OLD_1',
        entityType: 'Task',
        originalCreatedAt: daysAgo(500),
        archivedAt: daysAgo(400),
      },
      {
        id: 'org-a-arch-2',
        organizationId: ORG_A,
        action: 'OLD_2',
        entityType: 'Task',
        originalCreatedAt: daysAgo(500),
        archivedAt: daysAgo(400),
      },
      {
        id: 'org-b-arch-1',
        organizationId: ORG_B,
        action: 'OLD_B',
        entityType: 'Task',
        originalCreatedAt: daysAgo(500),
        archivedAt: daysAgo(400),
      },
    ],
  });

  const service = createRetentionService({
    db,
    getConfig: makeConfig(),
    clock: () => new Date(FIXED_NOW),
  });

  // Cross-tenant record hold & release attempts must fail with 404
  await assert.rejects(
    () =>
      service.createLegalHold({
        organizationId: ORG_A,
        createdById: USER_1,
        reason: 'Cross tenant probe',
        targetAuditLogId: 'org-b-arch-1',
      }),
    (err) => err.statusCode === 404
  );

  // Place overlapping org-wide hold + record-level hold in Org A
  const orgHold = await service.createLegalHold({
    organizationId: ORG_A,
    createdById: USER_1,
    reason: 'Org A legal investigation',
  });
  await service.createLegalHold({
    organizationId: ORG_A,
    createdById: USER_1,
    reason: 'Preserve specific record',
    targetAuditLogId: 'org-a-arch-1',
  });

  await assert.rejects(
    () =>
      service.releaseLegalHold({
        organizationId: ORG_B,
        holdId: orgHold.id,
        releasedById: USER_1,
      }),
    (err) => err.statusCode === 404
  );

  // System-wide FULL run: archives both orgs, purges Org B only, skips Org A held rows
  const firstRun = await service.runRetention({ mode: 'FULL' });
  assert.equal(firstRun.run.archivedCount, 2);
  assert.equal(firstRun.run.purgedCount, 1);
  assert.equal(firstRun.run.skippedDueToHoldCount, 2);
  assert.equal(
    db.state.archivedAuditLogs.some((r) => r.id === 'org-b-arch-1'),
    false
  );
  assert.equal(
    db.state.archivedAuditLogs.some((r) => r.id === 'org-a-arch-1'),
    true
  );
  assert.equal(
    db.state.archivedAuditLogs.some((r) => r.id === 'org-a-arch-2'),
    true
  );

  // Release org-wide hold; record-level hold still protects org-a-arch-1 while org-a-arch-2 purges
  await service.releaseLegalHold({
    organizationId: ORG_A,
    holdId: orgHold.id,
    releasedById: USER_1,
  });

  const secondRun = await service.runRetention({ organizationId: ORG_A, mode: 'PURGE' });
  assert.equal(secondRun.run.purgedCount, 1);
  assert.equal(secondRun.run.skippedDueToHoldCount, 1);
  assert.equal(
    db.state.archivedAuditLogs.some((r) => r.id === 'org-a-arch-1'),
    true
  );
  assert.equal(
    db.state.archivedAuditLogs.some((r) => r.id === 'org-a-arch-2'),
    false
  );
});

test('parseRetentionCliArgs and runRetentionJob validate CLI arguments and log non-sensitive summaries', async () => {
  assert.deepEqual(
    parseRetentionCliArgs([
      '--',
      '--dry-run',
      '--mode=archive',
      '--org',
      ORG_A,
      '--batch-size=50',
      '--max-batches',
      '5',
      '--retention-days=60',
      '--archive-retention-days=180',
    ]),
    {
      dryRun: true,
      mode: 'ARCHIVE',
      organizationId: ORG_A,
      batchSize: 50,
      maxBatches: 5,
      retentionDays: 60,
      archiveRetentionDays: 180,
    }
  );

  assert.throws(() => parseRetentionCliArgs(['--unknown']), /Unknown CLI argument/);
  assert.throws(() => parseRetentionCliArgs(['--batch-size=0']), /Number must be/);

  const logs = [];
  let disconnected = false;
  await runRetentionJob({
    argv: ['--dry-run', '--mode=PURGE'],
    execute: async (opts) => {
      assert.equal(opts.dryRun, true);
      assert.equal(opts.mode, 'PURGE');
      assert.equal(opts.triggeredById, null);
      return {
        run: {
          id: 'run-1',
          organizationId: null,
          mode: 'PURGE',
          dryRun: true,
          status: 'COMPLETED',
          batchesProcessed: 0,
          candidatesFound: 4,
          archivedCount: 0,
          purgedCount: 0,
          skippedDueToHoldCount: 1,
        },
      };
    },
    disconnect: async () => {
      disconnected = true;
    },
    logger: { info: (msg) => logs.push(msg) },
  });

  assert.equal(disconnected, true);
  assert.equal(logs.length, 1);
  assert.equal(JSON.parse(logs[0]).runId, 'run-1');
});
