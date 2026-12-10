
import test from 'node:test';
import assert from 'node:assert/strict';

import {
  exportParamsSchema,
  exportQuerySchema,
  DEFAULT_EXPORT_FIELDS,
} from '../src/schemas/task-export.schema.js';

import {
  authorizeTaskExport,
  fetchTaskExportBatches,
} from '../src/services/task-export.service.js';

const project = {
  id: 'project-1',
  organizationId: 'org-1',
  status: 'ACTIVE',
};

test('applies default export fields', () => {
  const result = exportQuerySchema.parse({});

  assert.deepEqual(
    result.fields,
    [...DEFAULT_EXPORT_FIELDS],
  );
});

test('accepts selected allowed fields', () => {
  const result = exportQuerySchema.parse({
    fields: 'title,status,priority',
  });

  assert.deepEqual(result.fields, [
    'title',
    'status',
    'priority',
  ]);
});

test('rejects sensitive export fields', () => {
  for (const field of [
    'passwordHash',
    'tokenHash',
    'deletedById',
    'email',
  ]) {
    assert.equal(
      exportQuerySchema.safeParse({
        fields: field,
      }).success,
      false,
    );
  }
});

test('rejects duplicate fields', () => {
  assert.equal(
    exportQuerySchema.safeParse({
      fields: 'title,title',
    }).success,
    false,
  );
});

test('rejects invalid project UUID', () => {
  assert.equal(
    exportParamsSchema.safeParse({
      projectId: 'invalid-id',
    }).success,
    false,
  );
});

test('rejects client-supplied organization claims', () => {
  assert.equal(
    exportQuerySchema.safeParse({
      organizationId: 'another-org',
    }).success,
    false,
  );
});

test('rejects unauthenticated actors', async () => {
  await assert.rejects(
    authorizeTaskExport({
      projectId: project.id,
    }, {}),
    { statusCode: 401 },
  );
});

test('rejects inaccessible projects', async () => {
  const db = {
    project: {
      findFirst: async () => null,
    },
  };

  await assert.rejects(
    authorizeTaskExport({
      projectId: project.id,
      actorId: 'user-1',
    }, db),
    { statusCode: 404 },
  );
});

test('rejects insufficient membership permissions', async () => {
  const db = {
    project: {
      findFirst: async () => project,
    },
    membership: {
      findUnique: async () => ({
        role: 'GUEST',
      }),
    },
  };

  await assert.rejects(
    authorizeTaskExport({
      projectId: project.id,
      actorId: 'user-1',
    }, db),
    { statusCode: 403 },
  );
});

test('allows an authorized organization owner', async () => {
  const db = {
    project: {
      findFirst: async () => project,
    },
    membership: {
      findUnique: async () => ({
        role: 'OWNER',
      }),
    },
  };

  const result = await authorizeTaskExport({
    projectId: project.id,
    actorId: 'user-1',
  }, db);

  assert.deepEqual(result, project);
});

test('fetches tasks in bounded batches', async () => {
  const queries = [];

  const records = Array.from(
    { length: 250 },
    (_, index) => ({
      id: String(index + 1).padStart(4, '0'),
      title: `Task ${index + 1}`,
    }),
  );

  const db = {
    project: {
      findFirst: async () => project,
    },
    membership: {
      findUnique: async () => ({
        role: 'OWNER',
      }),
    },
    task: {
      findMany: async (query) => {
        queries.push(query);

        return records
          .filter((record) =>
            !query.where.id ||
            record.id > query.where.id.gt,
          )
          .slice(0, query.take);
      },
    },
  };

  const batchSizes = [];

  for await (const batch of fetchTaskExportBatches({
    projectId: project.id,
    actorId: 'user-1',
    fields: ['title'],
  }, db)) {
    batchSizes.push(batch.length);
  }

  assert.deepEqual(batchSizes, [100, 100, 50]);

  for (const query of queries) {
    assert.equal(query.take, 100);
    assert.equal(query.where.projectId, project.id);
    assert.equal(query.where.deletedAt, null);
    assert.deepEqual(query.select, {
      id: true,
      title: true,
    });
  }

  assert.equal(queries[1].where.id.gt, '0100');
  assert.equal(queries[2].where.id.gt, '0200');
});
