import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { z } from 'zod';
import { triggerRetentionRunBodySchema } from '../schemas/retention.schema.js';

const optionalUuidSchema = z.string().trim().uuid();

function parsePositiveIntFlag(rawValue, flagName) {
  if (!/^\d+$/.test(String(rawValue).trim())) {
    throw new Error(`${flagName} must be a positive integer`);
  }
  return Number(String(rawValue).trim());
}

/**
 * Parses and validates CLI flags for the background audit-retention job.
 * @param {string[]} [argv=[]]
 */
export function parseRetentionCliArgs(argv = []) {
  const parsed = {};

  for (let index = 0; index < argv.length; index += 1) {
    const arg = argv[index];
    if (arg === '--') continue;

    if (arg === '--dry-run') {
      parsed.dryRun = true;
      continue;
    }
    if (arg === '--no-dry-run') {
      parsed.dryRun = false;
      continue;
    }

    const eqIndex = arg.indexOf('=');
    const key = eqIndex === -1 ? arg : arg.slice(0, eqIndex);
    const inlineValue = eqIndex === -1 ? undefined : arg.slice(eqIndex + 1);

    const readValue = () => {
      if (inlineValue !== undefined) return inlineValue;
      const nextValue = argv[index + 1];
      if (nextValue === undefined || nextValue.startsWith('--')) {
        throw new Error(`${key} requires a value`);
      }
      index += 1;
      return nextValue;
    };

    switch (key) {
      case '--mode':
        parsed.mode = readValue().trim().toUpperCase();
        break;
      case '--org':
      case '--organization-id':
        parsed.organizationId = optionalUuidSchema.parse(readValue());
        break;
      case '--batch-size':
        parsed.batchSize = parsePositiveIntFlag(readValue(), '--batch-size');
        break;
      case '--max-batches':
        parsed.maxBatches = parsePositiveIntFlag(readValue(), '--max-batches');
        break;
      case '--retention-days':
        parsed.retentionDays = parsePositiveIntFlag(readValue(), '--retention-days');
        break;
      case '--archive-retention-days':
        parsed.archiveRetentionDays = parsePositiveIntFlag(readValue(), '--archive-retention-days');
        break;
      default:
        throw new Error(`Unknown CLI argument: ${arg}`);
    }
  }

  const { organizationId, ...runOptions } = parsed;
  const validatedRunOptions = triggerRetentionRunBodySchema.parse(runOptions);

  return {
    ...validatedRunOptions,
    ...(organizationId ? { organizationId } : {}),
  };
}

/**
 * Executes a single bounded retention pass for CLI / scheduled cron invocations.
 */
export async function runRetentionJob({
  argv = process.argv.slice(2),
  execute,
  disconnect,
  logger = console,
} = {}) {
  const options = parseRetentionCliArgs(argv);

  let executeFn = execute;
  let disconnectFn = disconnect;

  if (!executeFn) {
    await import('dotenv/config');
    const { validateEnv } = await import('../config/env.schema.js');
    validateEnv(process.env);
    const { executeRetentionRun } = await import('../services/retention.service.js');
    const { prisma } = await import('../config/database.js');
    executeFn = executeRetentionRun;
    disconnectFn = disconnectFn || (() => prisma.$disconnect());
  }

  try {
    const result = await executeFn({
      ...options,
      triggeredById: null,
    });

    logger.info(
      JSON.stringify({
        event: 'audit_retention_job_completed',
        runId: result.run.id,
        organizationId: result.run.organizationId,
        mode: result.run.mode,
        dryRun: result.run.dryRun,
        status: result.run.status,
        batchesProcessed: result.run.batchesProcessed,
        candidatesFound: result.run.candidatesFound,
        archivedCount: result.run.archivedCount,
        purgedCount: result.run.purgedCount,
        skippedDueToHoldCount: result.run.skippedDueToHoldCount,
      })
    );

    return result;
  } finally {
    if (typeof disconnectFn === 'function') {
      await disconnectFn();
    }
  }
}

function isDirectCliRun() {
  if (!process.argv[1]) return false;
  return pathToFileURL(path.resolve(process.argv[1])).href === import.meta.url;
}

if (isDirectCliRun()) {
  runRetentionJob().catch((error) => {
    const message = error instanceof Error ? error.message : String(error);
    console.error(`[retention-job] Failed: ${message}`);
    process.exitCode = 1;
  });
}
