import { createHash } from 'node:crypto';
import { parseCsvText } from '../utils/csv.js';
import { createHttpError } from '../utils/http-error.js';

export const IMPORT_LIMITS = Object.freeze({
  maxCsvChars: 1_000_000,
  maxRows: 1000,
  maxTitleLength: 200,
  maxDescriptionLength: 2000,
});

export const IMPORT_FIELDS = Object.freeze(['title', 'description', 'status', 'priority', 'dueDate']);
export const REQUIRED_IMPORT_FIELDS = Object.freeze(['title']);
export const TASK_STATUSES = Object.freeze(['TODO', 'IN_PROGRESS', 'DONE']);
export const TASK_PRIORITIES = Object.freeze(['LOW', 'MEDIUM', 'HIGH', 'URGENT']);

const STATUS_ALIASES = Object.freeze({
  OPEN: 'TODO',
  TO_DO: 'TODO',
  INPROGRESS: 'IN_PROGRESS',
  'IN PROGRESS': 'IN_PROGRESS',
  COMPLETE: 'DONE',
  COMPLETED: 'DONE',
});

const PRIORITY_ALIASES = Object.freeze({
  NORMAL: 'MEDIUM',
  CRITICAL: 'URGENT',
});

function normalizeHeader(value) {
  return String(value).trim().toLowerCase().replace(/\s+/g, ' ');
}

function normalizeEnum(value, aliases, allowed) {
  const key = value.trim().toUpperCase().replace(/[-]+/g, '_');
  const normalized = aliases[key] || key;
  return allowed.includes(normalized) ? normalized : null;
}

function normalizeDueDate(value) {
  const trimmed = value.trim();
  if (trimmed.length === 0) return { value: null };

  if (/^\d{4}-\d{2}-\d{2}$/.test(trimmed)) {
    const [year, month, day] = trimmed.split('-').map(Number);
    const date = new Date(Date.UTC(year, month - 1, day));

    if (
      date.getUTCFullYear() !== year ||
      date.getUTCMonth() !== month - 1 ||
      date.getUTCDate() !== day
    ) {
      return { error: `"${trimmed}" is not a real calendar date. Use YYYY-MM-DD.` };
    }

    return { value: date.toISOString() };
  }

  const isoDateTime = /^(\\d{4}-\\d{2}-\\d{2})T\\d{2}:\\d{2}(?::\\d{2}(?:\\.\\d{1,3})?)?(?:Z|[+-]\\d{2}:\\d{2})$/;
  const match = trimmed.match(isoDateTime);
  if (!match) {
    return { error: `"${trimmed}" is not a valid date. Use YYYY-MM-DD or an ISO-8601 date-time.` };
  }
  const [year, month, day] = match[1].split('-').map(Number);
  const calendarDate = new Date(Date.UTC(year, month - 1, day));
  if (calendarDate.getUTCFullYear() !== year || calendarDate.getUTCMonth() !== month - 1 || calendarDate.getUTCDate() !== day) {
    return { error: `"${trimmed}" is not a real calendar date.` };
  }
  const parsed = Date.parse(trimmed);
  if (Number.isNaN(parsed)) return { error: `"${trimmed}" is not a valid ISO-8601 date-time.` };
  return { value: new Date(parsed).toISOString() };
}

/**
 * Validates that a mapping only targets supported fields, references real
 * columns and does not map the same column twice.
 */
export function normalizeMapping(mapping, headers) {
  if (mapping === null || typeof mapping !== 'object' || Array.isArray(mapping)) {
    throw createHttpError(400, 'INVALID_MAPPING', 'Column mapping must be an object.', {
      errors: [{ field: 'mapping', code: 'INVALID', message: 'Column mapping must be an object.' }],
    });
  }

  const headerLookup = new Map(headers.map((header) => [normalizeHeader(header), header]));
  const errors = [];
  const normalized = {};
  const usedColumns = new Map();

  for (const [target, rawColumn] of Object.entries(mapping)) {
    if (!IMPORT_FIELDS.includes(target)) {
      errors.push({
        field: target,
        code: 'UNKNOWN_FIELD',
        message: `"${target}" is not an importable field. Use one of: ${IMPORT_FIELDS.join(', ')}.`,
      });
      continue;
    }

    if (typeof rawColumn !== 'string' || rawColumn.trim().length === 0) {
      errors.push({ field: target, code: 'INVALID_COLUMN', message: `Choose a column for ${target}.` });
      continue;
    }

    const header = headerLookup.get(normalizeHeader(rawColumn));
    if (!header) {
      errors.push({
        field: target,
        code: 'COLUMN_NOT_FOUND',
        message: `Column "${rawColumn}" was not found. Available columns: ${headers.join(', ')}.`,
      });
      continue;
    }

    if (usedColumns.has(header)) {
      errors.push({
        field: target,
        code: 'DUPLICATE_COLUMN',
        message: `Column "${header}" is already mapped to ${usedColumns.get(header)}. Each column can be mapped once.`,
      });
      continue;
    }

    usedColumns.set(header, target);
    normalized[target] = header;
  }

  for (const required of REQUIRED_IMPORT_FIELDS) {
    if (!normalized[required]) {
      errors.push({
        field: required,
        code: 'REQUIRED_MAPPING',
        message: `Map a column to ${required} before previewing the import.`,
      });
    }
  }

  if (errors.length > 0) {
    throw createHttpError(400, 'INVALID_MAPPING', 'Column mapping needs attention.', { errors });
  }

  return normalized;
}

function validateRow(values) {
  const errors = [];
  const normalized = {
    title: values.title.trim(),
    description: values.description.trim(),
    status: 'TODO',
    priority: 'MEDIUM',
    dueDate: null,
  };

  if (normalized.title.length === 0) {
    errors.push({ field: 'title', code: 'REQUIRED', message: 'Title is required.' });
  } else if (normalized.title.length > IMPORT_LIMITS.maxTitleLength) {
    errors.push({
      field: 'title',
      code: 'TOO_LONG',
      message: `Title must be ${IMPORT_LIMITS.maxTitleLength} characters or fewer (received ${normalized.title.length}).`,
    });
  }

  if (normalized.description.length > IMPORT_LIMITS.maxDescriptionLength) {
    errors.push({
      field: 'description',
      code: 'TOO_LONG',
      message: `Description must be ${IMPORT_LIMITS.maxDescriptionLength} characters or fewer (received ${normalized.description.length}).`,
    });
  }

  if (values.status.trim().length > 0) {
    const status = normalizeEnum(values.status, STATUS_ALIASES, TASK_STATUSES);
    if (!status) {
      errors.push({
        field: 'status',
        code: 'INVALID_VALUE',
        message: `Status "${values.status.trim()}" is not recognized. Use one of: ${TASK_STATUSES.join(', ')}.`,
      });
    } else {
      normalized.status = status;
    }
  }

  if (values.priority.trim().length > 0) {
    const priority = normalizeEnum(values.priority, PRIORITY_ALIASES, TASK_PRIORITIES);
    if (!priority) {
      errors.push({
        field: 'priority',
        code: 'INVALID_VALUE',
        message: `Priority "${values.priority.trim()}" is not recognized. Use one of: ${TASK_PRIORITIES.join(', ')}.`,
      });
    } else {
      normalized.priority = priority;
    }
  }

  if (values.dueDate.trim().length > 0) {
    const dueDate = normalizeDueDate(values.dueDate);
    if (dueDate.error) {
      errors.push({ field: 'dueDate', code: 'INVALID_DATE', message: dueDate.error });
    } else {
      normalized.dueDate = dueDate.value;
    }
  }

  return { normalized, errors };
}

/**
 * Parses and validates the uploaded text without touching the database.
 */
export function buildImportPreview({ csvText, mapping }) {
  let parsed;
  try {
    parsed = parseCsvText(csvText);
  } catch (error) {
    if (error.code === 'EMPTY_FILE' || error.code === 'MISSING_HEADERS') {
      throw createHttpError(400, error.code, error.message);
    }
    throw createHttpError(400, error.code || 'INVALID_CSV', error.message);
  }

  const { headers, rows, rowNumbers } = parsed;

  if (rows.length === 0) {
    throw createHttpError(400, 'NO_DATA_ROWS', 'The file has a header row but no task rows to import.');
  }

  if (rows.length > IMPORT_LIMITS.maxRows) {
    throw createHttpError(
      400,
      'TOO_MANY_ROWS',
      `Import at most ${IMPORT_LIMITS.maxRows} rows at a time (received ${rows.length}).`
    );
  }

  const normalizedMapping = normalizeMapping(mapping, headers);
  const columnIndexes = Object.fromEntries(
    Object.entries(normalizedMapping).map(([target, header]) => [target, headers.indexOf(header)])
  );

  const previewRows = rows.map((row, index) => {
    const values = {};
    for (const field of IMPORT_FIELDS) {
      const columnIndex = columnIndexes[field];
      values[field] = columnIndex === undefined ? '' : String(row[columnIndex] ?? '');
    }

    const { normalized, errors } = validateRow(values);
    if (row.length !== headers.length) {
      errors.push({
        field: 'row',
        code: 'COLUMN_COUNT_MISMATCH',
        message: `This row has ${row.length} column(s), but the header has ${headers.length}. Check for a missing or extra delimiter.`,
      });
    }

    return {
      rowNumber: rowNumbers[index],
      values,
      normalized,
      errors,
    };
  });

  const invalid = previewRows.filter((row) => row.errors.length > 0).length;

  return {
    columns: headers,
    mapping: normalizedMapping,
    summary: {
      total: previewRows.length,
      valid: previewRows.length - invalid,
      invalid,
    },
    rows: previewRows,
  };
}

async function authorizeProject(db, projectId, userId) {
  const project = await db.project.findUnique({
    where: { id: projectId },
    select: { id: true, organizationId: true },
  });

  if (!project) {
    throw createHttpError(404, 'PROJECT_NOT_FOUND', 'Project not found.');
  }

  const membership = await db.membership.findUnique({
    where: { userId_organizationId: { userId, organizationId: project.organizationId } },
    select: { id: true, role: true },
  });

  if (!membership) {
    throw createHttpError(403, 'FORBIDDEN', 'You do not have access to this project.');
  }

  return project;
}

export async function previewTaskImport({ db, userId, projectId, csvText, mapping }) {
  await authorizeProject(db, projectId, userId);
  return buildImportPreview({ csvText, mapping });
}

function createImportRequestHash(csvText, mapping) {
  const stableMapping = Object.fromEntries(
    Object.entries(mapping || {}).sort(([left], [right]) => left.localeCompare(right))
  );
  return createHash('sha256').update(JSON.stringify({ csvText, mapping: stableMapping })).digest('hex');
}

function replayImport(existing, { projectId, userId, requestHash }) {
  if (
    existing.projectId !== projectId ||
    existing.userId !== userId ||
    existing.requestHash !== requestHash
  ) {
    throw createHttpError(
      409,
      'IDEMPOTENCY_KEY_REUSED',
      'This idempotency key was already used for a different import request.'
    );
  }
  return { imported: existing.importedCount, projectId, idempotentReplay: true };
}

export async function commitTaskImport({
  db, userId, projectId, csvText, mapping, confirm, idempotencyKey,
}) {
  const project = await authorizeProject(db, projectId, userId);
  if (confirm !== true) {
    throw createHttpError(400, 'CONFIRMATION_REQUIRED', 'Review the preview and confirm the import before committing.');
  }
  if (typeof idempotencyKey !== 'string' || !/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(idempotencyKey)) {
    throw createHttpError(400, 'IDEMPOTENCY_KEY_REQUIRED', 'A valid idempotency key is required for task imports.');
  }

  const preview = buildImportPreview({ csvText, mapping });
  if (preview.summary.invalid > 0) {
    throw createHttpError(
      422,
      'IMPORT_HAS_ERRORS',
      `${preview.summary.invalid} row(s) still have errors. Fix them and preview again.`,
      { summary: preview.summary, rows: preview.rows.filter((row) => row.errors.length > 0) }
    );
  }

  const requestHash = createImportRequestHash(csvText, mapping);
  const existing = await db.taskImportBatch.findUnique({ where: { idempotencyKey } });
  if (existing) return replayImport(existing, { projectId: project.id, userId, requestHash });

  try {
    return await db.$transaction(async (tx) => {
      const racedBatch = await tx.taskImportBatch.findUnique({ where: { idempotencyKey } });
      if (racedBatch) return replayImport(racedBatch, { projectId: project.id, userId, requestHash });

      const batch = await tx.taskImportBatch.create({
        data: { idempotencyKey, requestHash, projectId: project.id, userId },
      });
      const created = await Promise.all(preview.rows.map((row) => tx.task.create({
        data: {
          projectId: project.id,
          creatorId: userId,
          title: row.normalized.title,
          description: row.normalized.description || null,
          status: row.normalized.status,
          priority: row.normalized.priority,
          dueDate: row.normalized.dueDate ? new Date(row.normalized.dueDate) : null,
        },
      })));
      await tx.taskImportBatch.update({
        where: { id: batch.id },
        data: { importedCount: created.length },
      });
      return { imported: created.length, projectId: project.id, idempotentReplay: false };
    });
  } catch (error) {
    if (error?.code === 'P2002') {
      const racedBatch = await db.taskImportBatch.findUnique({ where: { idempotencyKey } });
      if (racedBatch) return replayImport(racedBatch, { projectId: project.id, userId, requestHash });
    }
    throw error;
  }
}
