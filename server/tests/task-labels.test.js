import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { after, before, describe, it } from 'node:test';

const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'devflow-labels-test-'));
process.env.NODE_ENV = 'test';
process.env.DATABASE_URL = 'postgresql://devflow:devflow_local_password@localhost:5432/devflow?schema=public';
process.env.JWT_SECRET = 'test_secret_with_at_least_thirty_two_characters';
process.env.DEVFLOW_STORE_PATH = path.join(tempDir, 'store.json');

const { createWorkspaceRepository, DEFAULT_LABELS } = await import(
  '../src/repositories/workspace.repository.js'
);
const { createLabelService } = await import('../src/services/label.service.js');
const { createTaskService } = await import('../src/services/task.service.js');
const { default: app } = await import('../src/app.js');

describe('Task Labels service layer', () => {
  it('seeds default labels and supports full label + task lifecycle', async () => {
    const repo = createWorkspaceRepository({ usePrisma: false, filePath: null });
    const labelSvc = createLabelService(repo);
    const taskSvc = createTaskService(repo);

    const { labels: initialLabels } = await labelSvc.listLabels();
    assert.equal(initialLabels.length, DEFAULT_LABELS.length);

    const frontend = initialLabels.find((l) => l.name === 'Frontend');
    const bugFixes = initialLabels.find((l) => l.name === 'Bug Fixes');
    assert.ok(frontend && bugFixes);

    // Create task with multiple labels
    const created = await taskSvc.createTask({
      title: 'Fix tag alignment on task cards',
      description: 'Wrap long label lists cleanly',
      status: 'TODO',
      priority: 'HIGH',
      labelIds: [frontend.id, bugFixes.id]
    });
    assert.equal(created.labels.length, 2);

    // Filter tasks by label
    const filtered = await taskSvc.listTasks({ labelId: bugFixes.id, page: 1, limit: 50 });
    assert.ok(filtered.items.some((t) => t.id === created.id));

    // Create custom label & prevent case-insensitive duplicate
    const custom = await labelSvc.createLabel({ name: 'Performance', color: '#22d3ee' });
    assert.equal(custom.name, 'Performance');
    await assert.rejects(
      () => labelSvc.createLabel({ name: 'performance', color: '#ffffff' }),
      (err) => err.statusCode === 409
    );

    // Add label to existing task (idempotent)
    const afterAdd = await taskSvc.addTaskLabels(created.id, [custom.id, frontend.id]);
    assert.equal(afterAdd.labels.length, 3);

    // Remove a single label
    const afterRemove = await taskSvc.removeTaskLabel(created.id, bugFixes.id);
    assert.deepEqual(
      afterRemove.labels.map((l) => l.name),
      ['Frontend', 'Performance']
    );

    // Update task replacing labels
    const afterUpdate = await taskSvc.updateTask(created.id, {
      status: 'IN_PROGRESS',
      labelIds: [custom.id]
    });
    assert.equal(afterUpdate.status, 'IN_PROGRESS');
    assert.deepEqual(
      afterUpdate.labels.map((l) => l.id),
      [custom.id]
    );

    // Deleting a label removes it from associated tasks
    await labelSvc.deleteLabel(custom.id);
    const fetched = await taskSvc.getTaskById(created.id);
    assert.equal(fetched.labels.length, 0);
  });
});

describe('Task Labels REST API', () => {
  let server;
  let baseUrl;

  before(async () => {
    await new Promise((resolve) => {
      server = app.listen(0, () => {
        const { port } = server.address();
        baseUrl = `http://127.0.0.1:${port}`;
        resolve();
      });
    });
  });

  after(async () => {
    if (server) {
      await new Promise((resolve) => server.close(resolve));
    }
    fs.rmSync(tempDir, { recursive: true, force: true });
  });

  it('keeps /api/health working and supports creating/updating/removing task labels over HTTP', async () => {
    const healthRes = await fetch(`${baseUrl}/api/health`);
    assert.equal(healthRes.status, 200);
    const healthBody = await healthRes.json();
    assert.equal(healthBody.success, true);

    const labelsRes = await fetch(`${baseUrl}/api/labels`);
    assert.equal(labelsRes.status, 200);
    const labelsBody = await labelsRes.json();
    assert.ok(labelsBody.data.labels.length >= 6);

    const testingLabel = labelsBody.data.labels.find((l) => l.name === 'Testing');
    const docsLabel = labelsBody.data.labels.find((l) => l.name === 'Documentation');

    // Create custom label via API
    const createLabelRes = await fetch(`${baseUrl}/api/labels`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ name: 'Security', color: '#fb7185' })
    });
    assert.equal(createLabelRes.status, 201);
    const { data: createdLabelData } = await createLabelRes.json();
    const securityLabel = createdLabelData.label;

    // Validation error on invalid color
    const badLabelRes = await fetch(`${baseUrl}/api/labels`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ name: 'BadColor', color: 'red' })
    });
    assert.equal(badLabelRes.status, 400);

    // Create task with multiple labels
    const createTaskRes = await fetch(`${baseUrl}/api/tasks`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        title: 'Write API tests for task labels',
        priority: 'HIGH',
        labelIds: [testingLabel.id, securityLabel.id]
      })
    });
    assert.equal(createTaskRes.status, 201);
    const { data: createdTaskData } = await createTaskRes.json();
    const taskId = createdTaskData.task.id;
    assert.equal(createdTaskData.task.labels.length, 2);

    // Replace labels with PUT /api/tasks/:id/labels
    const putLabelsRes = await fetch(`${baseUrl}/api/tasks/${taskId}/labels`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ labelIds: [docsLabel.id, testingLabel.id] })
    });
    assert.equal(putLabelsRes.status, 200);
    const putLabelsData = await putLabelsRes.json();
    assert.deepEqual(
      putLabelsData.data.task.labels.map((l) => l.name),
      ['Documentation', 'Testing']
    );

    // Remove one label with DELETE /api/tasks/:id/labels/:labelId
    const removeRes = await fetch(`${baseUrl}/api/tasks/${taskId}/labels/${docsLabel.id}`, {
      method: 'DELETE'
    });
    assert.equal(removeRes.status, 200);
    const removeData = await removeRes.json();
    assert.deepEqual(
      removeData.data.task.labels.map((l) => l.name),
      ['Testing']
    );
  });
});
