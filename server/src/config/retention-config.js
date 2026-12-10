const DEFAULTS = Object.freeze({ retentionDays: 90, archiveRetentionDays: 365, batchSize: 100, maxBatchesPerRun: 100, dryRun: false });
const BOUNDS = Object.freeze({ retentionDays: 36500, archiveRetentionDays: 36500, batchSize: 1000, maxBatchesPerRun: 10000 });

function positiveInteger(raw, name, fallback, max) {
  const value = raw === undefined || raw === '' ? fallback : Number(raw);
  if (!Number.isSafeInteger(value) || value < 1 || value > max) {
    throw new Error(`${name} must be an integer between 1 and ${max}`);
  }
  return value;
}

function booleanValue(raw, name, fallback) {
  if (raw === undefined || raw === '') return fallback;
  if (String(raw).toLowerCase() === 'true') return true;
  if (String(raw).toLowerCase() === 'false') return false;
  throw new Error(`${name} must be true or false`);
}

export function getRetentionConfig(env = process.env) {
  return {
    retentionDays: positiveInteger(env.AUDIT_RETENTION_DAYS, 'AUDIT_RETENTION_DAYS', DEFAULTS.retentionDays, BOUNDS.retentionDays),
    archiveRetentionDays: positiveInteger(env.AUDIT_ARCHIVE_RETENTION_DAYS, 'AUDIT_ARCHIVE_RETENTION_DAYS', DEFAULTS.archiveRetentionDays, BOUNDS.archiveRetentionDays),
    batchSize: positiveInteger(env.AUDIT_RETENTION_BATCH_SIZE, 'AUDIT_RETENTION_BATCH_SIZE', DEFAULTS.batchSize, BOUNDS.batchSize),
    maxBatchesPerRun: positiveInteger(env.AUDIT_RETENTION_MAX_BATCHES_PER_RUN, 'AUDIT_RETENTION_MAX_BATCHES_PER_RUN', DEFAULTS.maxBatchesPerRun, BOUNDS.maxBatchesPerRun),
    dryRun: booleanValue(env.AUDIT_RETENTION_DRY_RUN, 'AUDIT_RETENTION_DRY_RUN', DEFAULTS.dryRun),
  };
}
