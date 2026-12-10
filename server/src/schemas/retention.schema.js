import { z } from 'zod';
import { RETENTION_DEFAULTS } from '../config/env.schema.js';

export const RETENTION_MODES = Object.freeze({
  ARCHIVE: 'ARCHIVE',
  PURGE: 'PURGE',
  FULL: 'FULL',
});

export const RETENTION_RUN_STATUSES = Object.freeze({
  RUNNING: 'RUNNING',
  COMPLETED: 'COMPLETED',
  FAILED: 'FAILED',
});

export const LEGAL_HOLD_STATUSES = Object.freeze({
  ACTIVE: 'ACTIVE',
  RELEASED: 'RELEASED',
});

export const organizationParamsSchema = z
  .object({
    organizationId: z.string().trim().uuid(),
  })
  .strict();

export const holdParamsSchema = z
  .object({
    organizationId: z.string().trim().uuid(),
    holdId: z.string().trim().uuid(),
  })
  .strict();

export const triggerRetentionRunBodySchema = z
  .object({
    mode: z
      .enum([RETENTION_MODES.ARCHIVE, RETENTION_MODES.PURGE, RETENTION_MODES.FULL])
      .default(RETENTION_MODES.FULL),
    dryRun: z.boolean().optional(),
    batchSize: z.number().int().min(1).max(RETENTION_DEFAULTS.maxBatchSize).optional(),
    maxBatches: z.number().int().min(1).max(RETENTION_DEFAULTS.maxBatchesLimit).optional(),
    retentionDays: z.number().int().min(1).max(RETENTION_DEFAULTS.maxRetentionDays).optional(),
    archiveRetentionDays: z
      .number()
      .int()
      .min(1)
      .max(RETENTION_DEFAULTS.maxRetentionDays)
      .optional(),
  })
  .strict();

export const createLegalHoldBodySchema = z
  .object({
    reason: z.string().trim().min(3).max(500),
    targetAuditLogId: z.string().trim().uuid().optional(),
  })
  .strict();

const paginationQueryFields = {
  page: z.string().optional(),
  limit: z.string().optional(),
};

export const listRunsQuerySchema = z
  .object({
    ...paginationQueryFields,
    mode: z.enum([RETENTION_MODES.ARCHIVE, RETENTION_MODES.PURGE, RETENTION_MODES.FULL]).optional(),
    status: z
      .enum([
        RETENTION_RUN_STATUSES.RUNNING,
        RETENTION_RUN_STATUSES.COMPLETED,
        RETENTION_RUN_STATUSES.FAILED,
      ])
      .optional(),
    dryRun: z
      .enum(['true', 'false'])
      .transform((value) => value === 'true')
      .optional(),
  })
  .strict();

export const listHoldsQuerySchema = z
  .object({
    ...paginationQueryFields,
    status: z.enum([LEGAL_HOLD_STATUSES.ACTIVE, LEGAL_HOLD_STATUSES.RELEASED]).optional(),
  })
  .strict();
