import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildImportPreview,
  commitTaskImport,
  normalizeMapping,
  previewTaskImport,
} from '../src/services/task-import.service.js';

const HEADERS = ['Title', 'Description', 'Status', 'Priority', 'Due Date'];

const VALID_MAPPING = {
  title: 'Title',
  description: 'Description',
  status: 'Status',
  priority: 'Priority',
  dueDate: 'Due Date',
};

function csv(...rows) {
  return [HEADERS.join(','), ...rows].join('\n');
}

function createFakeDb({ project = { id: 'project-1', organizationId: 'org-1' }, membership = { id: 'membership-1', role: 'MEMBER' }, failNextTransaction = false } = {}) {
  const tasks = [];
  const batches = new Map();
  let nextId = 1;
  let shouldFail = failNextTransaction;
  const tx = {
    task: {
      create: async ({ data }) => {
        const task = { id: `task-${nextId++}`, ...data };
        tasks.push(task);
        return task;
      },
    },
    taskImportBatch: {
      findUnique: async ({ where }) => batches.get(where.idempotencyKey) || null,
      create: async ({ data }) => {
        const batch = { id: `batch-${nextId++}`, importedCount: 0, ...data };
        batches.set(data.idempotencyKey, batch);
        return batch;
      },
      update: async ({ where, data }) => {
        const batch = [...batches.values()].find((item) => item.id === where.id);
        Object.assign(batch, data);
        return batch;
      },
    },
  };
  return {
    tasks,
    batches,
    project: { findUnique: async ({ where }) => (project && project.id === where.id ? project : null) },
    membership: {
      findUnique: async ({ where }) => {
        const key = where.userId_organizationId;
        return membership && key.organizationId === project?.organizationId ? membership : null;
      },
    },
    task: tx.task,
    taskImportBatch: tx.taskImportBatch,
    $transaction: async (callback) => {
      if (shouldFail) {
        shouldFail = false;
        throw new Error('database unavailable');
      }
      const taskSnapshot = tasks.slice();
      const batchSnapshot = new Map(batches);
      try {
        return await callback(tx);
      } catch (error) {
        tasks.splice(0, tasks.length, ...taskSnapshot);
        batches.clear();
        for (const [key, value] of batchSnapshot) batches.set(key, value);
        throw error;
      }
    },
  };
}

test('normalizeMapping accepts a valid mapping and rejects unknown, missing and duplicate columns', () => {
  assert.deepEqual(normalizeMapping({ title: 'Title', status: 'Status' }, HEADERS), {
    title: 'Title',
    status: 'Status',
  });

  assert.throws(
    () => normalizeMapping({ title: 'Title', owner: 'Title' }, HEADERS),
    (error) => error.code === 'INVALID_MAPPING' && error.details.errors[0].code === 'UNKNOWN_FIELD'
  );

  assert.throws(
    () => normalizeMapping({ status: 'Status' }, HEADERS),
    (error) => error.details.errors.some((item) => item.code === 'REQUIRED_MAPPING')
  );

  assert.throws(
    () => normalizeMapping({ title: 'Nope' }, HEADERS),
    (error) => error.details.errors[0].code === 'COLUMN_NOT_FOUND'
  );

  assert.throws(
    () => normalizeMapping({ title: 'Title', description: 'Title' }, HEADERS),
    (error) => error.details.errors[0].code === 'DUPLICATE_COLUMN'
  );
});

test('buildImportPreview reports exact row numbers and fields for invalid rows', () => {
  const preview = buildImportPreview({
    csvText: csv(
      'Write docs,Explain the API,TODO,HIGH,2026-01-15',
      ',Missing title,DONE,LOW,not-a-date',
      'Bad status,Row,BLOCKED,NORMAL,2026-02-30'
    ),
    mapping: VALID_MAPPING,
  });

  assert.equal(preview.summary.total, 3);
  assert.equal(preview.summary.valid, 1);
  assert.equal(preview.summary.invalid, 2);
  assert.equal(preview.rows[0].rowNumber, 2);
  assert.equal(preview.rows[0].errors.length, 0);
  assert.equal(preview.rows[0].normalized.status, 'TODO');
  assert.equal(preview.rows[0].normalized.priority, 'HIGH');

  const second = preview.rows[1];
  assert.equal(second.rowNumber, 3);
  assert.deepEqual(
    second.errors.map((error) => error.field).sort(),
    ['dueDate', 'title']
  );

  const third = preview.rows[2];
  assert.equal(third.rowNumber, 4);
  assert.equal(third.errors.find((error) => error.field === 'status').code, 'INVALID_VALUE');
  assert.equal(third.errors.find((error) => error.field === 'dueDate').code, 'INVALID_DATE');
  assert.equal(third.normalized.priority, 'MEDIUM');
});

test('buildImportPreview normalizes status/priority aliases and ISO dates', () => {
  const preview = buildImportPreview({
    csvText: csv('Task,Desc,in progress,critical,2026-03-04'),
    mapping: VALID_MAPPING,
  });

  assert.deepEqual(preview.rows[0].normalized, {
    title: 'Task',
    description: 'Desc',
    status: 'IN_PROGRESS',
    priority: 'URGENT',
    dueDate: '2026-03-04T00:00:00.000Z',
  });
});

test('buildImportPreview keeps spreadsheet row numbers when blank lines are skipped', () => {
  const preview = buildImportPreview({
    csvText: 'Title,Status\nTask A,TODO\n,\nTask B,BLOCKED\n',
    mapping: { title: 'Title', status: 'Status' },
  });

  assert.equal(preview.rows.length, 2);
  assert.equal(preview.rows[0].rowNumber, 2);
  assert.equal(preview.rows[1].rowNumber, 4);
  assert.equal(preview.rows[1].errors[0].field, 'status');
});

test('buildImportPreview rejects files without data rows and files over the row limit', () => {
  assert.throws(
    () => buildImportPreview({ csvText: HEADERS.join(','), mapping: VALID_MAPPING }),
    (error) => error.code === 'NO_DATA_ROWS'
  );

  const tooMany = csv(...Array.from({ length: 1001 }, (_, index) => `Task ${index},,,,`));
  assert.throws(
    () => buildImportPreview({ csvText: tooMany, mapping: VALID_MAPPING }),
    (error) => error.code === 'TOO_MANY_ROWS'
  );
});

test('previewTaskImport requires project access before returning a preview', async () => {
  const body = { csvText: csv('Task,,,,'), mapping: { title: 'Title' } };

  await assert.rejects(
    previewTaskImport({ db: createFakeDb({ project: null }), userId: 'user-1', projectId: 'missing', ...body }),
    (error) => error.statusCode === 404 && error.code === 'PROJECT_NOT_FOUND'
  );

  await assert.rejects(
    previewTaskImport({ db: createFakeDb({ membership: null }), userId: 'user-1', projectId: 'project-1', ...body }),
    (error) => error.statusCode === 403 && error.code === 'FORBIDDEN'
  );

  const preview = await previewTaskImport({
    db: createFakeDb(),
    userId: 'user-1',
    projectId: 'project-1',
    ...body,
  });
  assert.equal(preview.summary.valid, 1);
});

test('commitTaskImport refuses to write until the user explicitly confirms', async () => {
  const db = createFakeDb();

  await assert.rejects(
    commitTaskImport({
      db,
      userId: 'user-1',
      projectId: 'project-1',
      csvText: csv('Task,,,,'),
      mapping: { title: 'Title' },
    }),
    (error) => error.statusCode === 400 && error.code === 'CONFIRMATION_REQUIRED'
  );

  assert.equal(db.tasks.length, 0);
});

test('commitTaskImport refuses to write rows that still have preview errors', async () => {
  const db = createFakeDb();

  await assert.rejects(
    commitTaskImport({
      db,
      userId: 'user-1',
      projectId: 'project-1',
      csvText: csv(',Only a description,,,'),
      mapping: { title: 'Title' },
      confirm: true,
      idempotencyKey: '11111111-1111-4111-8111-111111111111',
    }),
    (error) => error.statusCode === 422 && error.code === 'IMPORT_HAS_ERRORS' && error.details.summary.invalid === 1
  );

  assert.equal(db.tasks.length, 0);
});

test('commitTaskImport writes normalized tasks and can be retried after a failure', async () => {
  const db = createFakeDb({ failNextTransaction: true });
  const input = {
    db,
    userId: 'user-1',
    projectId: 'project-1',
    csvText: csv('First task,Desc,DONE,HIGH,2026-05-01', 'Second task,,,,'),
    mapping: VALID_MAPPING,
    confirm: true,
    idempotencyKey: '44444444-4444-4444-8444-444444444444',
  };

  await assert.rejects(commitTaskImport(input), /database unavailable/);
  assert.equal(db.tasks.length, 0);

  const result = await commitTaskImport(input);
  assert.deepEqual(result, { imported: 2, projectId: 'project-1', idempotentReplay: false });
  assert.equal(db.tasks.length, 2);
  assert.equal(db.tasks[0].projectId, 'project-1');
  assert.equal(db.tasks[0].creatorId, 'user-1');
  assert.equal(db.tasks[0].title, 'First task');
  assert.equal(db.tasks[0].priority, 'HIGH');
  assert.equal(db.tasks[0].status, 'DONE');
  assert.equal(db.tasks[1].description, null);
  assert.equal(db.tasks[1].status, 'TODO');
});


test('replaying the same confirmed import key does not create duplicate tasks', async () => {
  const db = createFakeDb();
  const input = {
    db,
    userId: 'user-1',
    projectId: 'project-1',
    csvText: csv('Once only,,,,'),
    mapping: { title: 'Title' },
    confirm: true,
    idempotencyKey: '22222222-2222-4222-8222-222222222222',
  };
  const first = await commitTaskImport(input);
  const replay = await commitTaskImport(input);
  assert.equal(first.imported, 1);
  assert.equal(first.idempotentReplay, false);
  assert.equal(replay.imported, 1);
  assert.equal(replay.idempotentReplay, true);
  assert.equal(db.tasks.length, 1);
});

test('reusing an import key with different CSV content is rejected', async () => {
  const db = createFakeDb();
  const input = {
    db,
    userId: 'user-1',
    projectId: 'project-1',
    csvText: csv('Original,,,,'),
    mapping: { title: 'Title' },
    confirm: true,
    idempotencyKey: '33333333-3333-4333-8333-333333333333',
  };
  await commitTaskImport(input);
  await assert.rejects(
    () => commitTaskImport({ ...input, csvText: csv('Changed,,,,') }),
    (error) => error.statusCode === 409 && error.code === 'IDEMPOTENCY_KEY_REUSED'
  );
  assert.equal(db.tasks.length, 1);
});


test('buildImportPreview flags rows with missing or extra columns instead of silently truncating them', () => {
  const preview = buildImportPreview({
    csvText: 'Title,Status\nTask A,TODO,EXTRA\nTask B\n',
    mapping: { title: 'Title', status: 'Status' },
  });
  assert.equal(preview.summary.invalid, 2);
  assert.equal(preview.rows[0].errors[0].code, 'COLUMN_COUNT_MISMATCH');
  assert.equal(preview.rows[1].errors[0].code, 'COLUMN_COUNT_MISMATCH');
});

test('due dates reject locale-specific and impossible ISO timestamps', () => {
  const preview = buildImportPreview({
    csvText: 'Title,Due Date\nTask A,01/02/2026\nTask B,2026-02-30T10:00:00Z\n',
    mapping: { title: 'Title', dueDate: 'Due Date' },
  });
  assert.equal(preview.summary.invalid, 2);
  assert.ok(preview.rows.every((row) => row.errors.some((error) => error.field === 'dueDate')));
});
