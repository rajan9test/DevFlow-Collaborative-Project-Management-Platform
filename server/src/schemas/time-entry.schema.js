import { z } from 'zod';

// Limits shared with the service and mirrored by database CHECK constraints.
export const MAX_ENTRY_SECONDS = 24 * 60 * 60;
export const MAX_NOTE_LENGTH = 500;

const id = z.string().uuid();
const timestamp = z
  .string()
  .datetime({ offset: true })
  .transform((value) => new Date(value));
const durationSeconds = z.number().int().min(1).max(MAX_ENTRY_SECONDS);
const note = z.string().trim().max(MAX_NOTE_LENGTH);

export const taskParamsSchema = z.object({ organizationId: id, taskId: id }).strict();
export const projectParamsSchema = z.object({ organizationId: id, projectId: id }).strict();
export const entryParamsSchema = z.object({ organizationId: id, entryId: id }).strict();

export const startTimerSchema = z.object({ note: note.optional() }).strict();

export const manualEntrySchema = z
  .object({
    startedAt: timestamp,
    durationSeconds,
    note: note.optional(),
  })
  .strict();

export const updateEntrySchema = z
  .object({
    startedAt: timestamp.optional(),
    durationSeconds: durationSeconds.optional(),
    note: note.nullable().optional(),
  })
  .strict()
  .refine((body) => Object.keys(body).length > 0, {
    message: 'Provide at least one field to update',
  });
