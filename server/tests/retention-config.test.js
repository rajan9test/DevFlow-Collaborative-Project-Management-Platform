import test from 'node:test';
import assert from 'node:assert/strict';
import { getRetentionConfig } from '../src/config/retention-config.js';

test('retention config uses safe defaults', () => {
  assert.deepEqual(getRetentionConfig({}), {
    retentionDays: 90,
    archiveRetentionDays: 365,
    batchSize: 100,
    maxBatchesPerRun: 100,
    dryRun: false,
  });
});

test('retention config parses bounded numeric values and dry-run flag', () => {
  assert.deepEqual(getRetentionConfig({
    AUDIT_RETENTION_DAYS: '30',
    AUDIT_ARCHIVE_RETENTION_DAYS: '180',
    AUDIT_RETENTION_BATCH_SIZE: '250',
    AUDIT_RETENTION_MAX_BATCHES_PER_RUN: '10',
    AUDIT_RETENTION_DRY_RUN: 'true',
  }), {
    retentionDays: 30,
    archiveRetentionDays: 180,
    batchSize: 250,
    maxBatchesPerRun: 10,
    dryRun: true,
  });
});

test('retention config rejects invalid and excessive values', () => {
  for (const env of [
    { AUDIT_RETENTION_DAYS: '0' },
    { AUDIT_ARCHIVE_RETENTION_DAYS: '36501' },
    { AUDIT_RETENTION_BATCH_SIZE: '1001' },
    { AUDIT_RETENTION_MAX_BATCHES_PER_RUN: '10001' },
    { AUDIT_RETENTION_DRY_RUN: 'yes' },
  ]) assert.throws(() => getRetentionConfig(env));
});
