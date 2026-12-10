import assert from 'node:assert/strict';
import express from 'express';
import { after, before, test } from 'node:test';
import { createTaskRouter } from '../src/routes/task.routes.js';
import { createCommentRouter } from '../src/routes/comment.routes.js';
import { createErrorHandler } from '../src/middleware/error-handler.js';
import productionApp from '../src/app.js';

const ids = {
  task: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',
  project: '33333333-3333-4333-8333-333333333333',
  comment: 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb',
  organizationA: '11111111-1111-4111-8111-111111111111',
  organizationB: '22222222-2222-4222-8222-222222222222',
  actor: '55555555-5555-4555-8555-555555555555',
};

let server;
let productionServer;
let baseUrl;
let productionBaseUrl;
const calls = [];

function forbidden(message) {
  const error = new Error(message);
  error.statusCode = 403;
  error.code = 'TENANT_FORBIDDEN';
  return error;
}

const taskService = {
  async createComment(args) {
    calls.push({ operation: 'create', args });
    if (args.organizationId === ids.organizationB) throw forbidden('Tenant mismatch');
    return {
      id: ids.comment,
      taskId: args.taskId,
      authorId: args.actorId,
      content: args.content,
      deletedAt: null,
    };
  },
  async listComments(args) {
    calls.push({ operation: 'list', args });
    if (args.organizationId === ids.organizationB) throw forbidden('Tenant mismatch');
    return {
      items: [{
        id: ids.comment,
        taskId: args.taskId,
        authorId: ids.actor,
        content: null,
        deletedAt: new Date('2026-12-10T10:00:00.000Z'),
      }],
      total: 6,
    };
  },
};

const commentService = {
  async editComment(args) {
    calls.push({ operation: 'edit', args });
    return { id: args.commentId, content: args.content, editedAt: '2026-12-10T10:00:00.000Z' };
  },
  async deleteComment(args) {
    calls.push({ operation: 'delete', args });
    return { id: args.commentId, deletedAt: '2026-12-10T10:00:00.000Z', deletedById: args.actorId };
  },
};

const authenticate = (req, _res, next) => {
  req.user = { id: ids.actor, name: 'Test Member' };
  return next();
};

before(async () => {
  const app = express();
  app.use(express.json());
  app.use('/api/v1/tasks', createTaskRouter(taskService, { authenticate }));
  app.use('/api/v1/projects/:projectId/tasks', createTaskRouter(taskService, { authenticate }));
  app.use('/api/tasks', createTaskRouter(taskService, { authenticate }));
  app.use('/api/projects/:projectId/tasks', createTaskRouter(taskService, { authenticate }));
  app.use('/api/v1', createCommentRouter(commentService, { authenticate }));
  app.use('/api', createCommentRouter(commentService, { authenticate }));
  app.use(createErrorHandler({ warn() {}, error() {} }));

  server = app.listen(0, '127.0.0.1');
  await new Promise((resolve) => server.once('listening', resolve));
  baseUrl = 'http://127.0.0.1:' + server.address().port;

  productionServer = productionApp.listen(0, '127.0.0.1');
  await new Promise((resolve) => productionServer.once('listening', resolve));
  productionBaseUrl = 'http://127.0.0.1:' + productionServer.address().port;
});

after(async () => {
  await Promise.all([server, productionServer].map((activeServer) => new Promise((resolve, reject) => {
    activeServer.close((error) => (error ? reject(error) : resolve()));
  })));
});

test('POST task comments returns the shared success envelope and trusted actor scope', async () => {
  calls.length = 0;
  const response = await fetch(baseUrl + '/api/v1/tasks/' + ids.task + '/comments', {
    method: 'POST',
    headers: {
      'content-type': 'application/json',
      'x-organization-id': ids.organizationA,
    },
    body: JSON.stringify({ content: '  API integration comment  ' }),
  });
  const body = await response.json();

  assert.equal(response.status, 201);
  assert.deepEqual(body, {
    success: true,
    message: 'Comment created successfully',
    data: {
      id: ids.comment,
      taskId: ids.task,
      authorId: ids.actor,
      content: 'API integration comment',
      deletedAt: null,
    },
  });
  assert.deepEqual(calls[0], {
    operation: 'create',
    args: {
      taskId: ids.task,
      projectId: undefined,
      organizationId: ids.organizationA,
      actorId: ids.actor,
      content: 'API integration comment',
    },
  });
});

test('GET task comments returns paginated metadata and redacted deleted comments', async () => {
  calls.length = 0;
  const response = await fetch(
    baseUrl + '/api/v1/tasks/' + ids.task + '/comments?page=2&limit=5',
  );
  const body = await response.json();

  assert.equal(response.status, 200);
  assert.equal(body.success, true);
  assert.equal(body.message, 'Comments fetched successfully');
  assert.equal(body.data.items.length, 1);
  assert.equal(body.data.items[0].content, null);
  assert.ok(body.data.items[0].deletedAt);
  assert.deepEqual(body.data.pagination, {
    page: 2,
    limit: 5,
    total: 6,
    totalPages: 2,
    hasNextPage: false,
    hasPrevPage: true,
  });
  assert.equal(calls[0].args.skip, 5);
  assert.equal(calls[0].args.take, 5);
  assert.equal(calls[0].args.actorId, ids.actor);
});

test('project-scoped legacy task route forwards and checks its project parameter', async () => {
  calls.length = 0;
  const response = await fetch(
    baseUrl + '/api/projects/' + ids.project + '/tasks/' + ids.task + '/comments',
    { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ content: 'project route' }) },
  );
  const body = await response.json();

  assert.equal(response.status, 201);
  assert.equal(body.success, true);
  assert.equal(calls[0].args.projectId, ids.project);
});

test('tenant scope mismatch is returned through the standard error envelope', async () => {
  const response = await fetch(baseUrl + '/api/v1/tasks/' + ids.task + '/comments', {
    method: 'POST',
    headers: {
      'content-type': 'application/json',
      'x-organization-id': ids.organizationB,
    },
    body: JSON.stringify({ content: 'must be rejected' }),
  });
  const body = await response.json();

  assert.equal(response.status, 403);
  assert.equal(body.success, false);
  assert.equal(body.message, 'Tenant mismatch');
});

test('comment edit and delete use the standard response envelope on both route mounts', async () => {
  const edit = await fetch(baseUrl + '/api/v1/comments/' + ids.comment, {
    method: 'PATCH',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ content: 'updated' }),
  });
  const editBody = await edit.json();
  assert.equal(edit.status, 200);
  assert.equal(editBody.success, true);
  assert.equal(editBody.message, 'Comment updated successfully');
  assert.equal(editBody.data.content, 'updated');

  const deletion = await fetch(baseUrl + '/api/comments/' + ids.comment, { method: 'DELETE' });
  const deleteBody = await deletion.json();
  assert.equal(deletion.status, 200);
  assert.equal(deleteBody.success, true);
  assert.equal(deleteBody.message, 'Comment deleted successfully');
  assert.equal(deleteBody.data.deletedById, ids.actor);
});

test('production task comment routes retain shared authentication guards', async () => {
  const list = await fetch(
    productionBaseUrl + '/api/v1/tasks/' + ids.task + '/comments',
  );
  assert.equal(list.status, 401);

  const create = await fetch(
    productionBaseUrl + '/api/tasks/' + ids.task + '/comments',
    {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ content: 'unauthenticated' }),
    },
  );
  assert.equal(create.status, 401);
});

test('production project-scoped and comment mutation routes retain authentication guards', async () => {
  const projectRoute = await fetch(
    productionBaseUrl + '/api/v1/projects/' + ids.project + '/tasks/' + ids.task + '/comments',
  );
  assert.equal(projectRoute.status, 401);

  const edit = await fetch(
    productionBaseUrl + '/api/comments/' + ids.comment,
    {
      method: 'PATCH',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ content: 'unauthenticated' }),
    },
  );
  assert.equal(edit.status, 401);

  const deletion = await fetch(
    productionBaseUrl + '/api/v1/comments/' + ids.comment,
    { method: 'DELETE' },
  );
  assert.equal(deletion.status, 401);
});
