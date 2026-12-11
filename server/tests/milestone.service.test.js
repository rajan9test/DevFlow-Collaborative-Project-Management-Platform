import test from 'node:test';
import assert from 'node:assert/strict';
import { createMilestoneService } from '../src/services/milestone.service.js';

const projectId = '11111111-1111-4111-8111-111111111111';
const milestoneId = '22222222-2222-4222-8222-222222222222';
const userId = '33333333-3333-4333-8333-333333333333';
const dueDate = new Date('2027-03-15T00:00:00.000Z');

function makeDb({
  visible = true,
  organizationRole = 'MEMBER',
  projectRole = null,
  existingMilestone = { id: milestoneId },
  conflict = false,
} = {}) {
  const calls = [];
  const milestone = {
    id: milestoneId,
    projectId,
    title: 'Public beta',
    description: null,
    dueDate,
    status: 'UPCOMING',
  };
  const tx = {
    project: {
      async findFirst(args) {
        calls.push(['project.findFirst', args]);
        if (!visible) return null;
        return {
          id: projectId,
          organization: { memberships: organizationRole ? [{ role: organizationRole }] : [] },
          members: projectRole ? [{ role: projectRole }] : [],
        };
      },
    },
    milestone: {
      async findMany(args) {
        calls.push(['milestone.findMany', args]);
        return [milestone];
      },
      async count(args) {
        calls.push(['milestone.count', args]);
        return 1;
      },
      async findFirst(args) {
        calls.push(['milestone.findFirst', args]);
        if (!existingMilestone || args.where.projectId !== projectId) return null;
        return { ...milestone, ...existingMilestone };
      },
      async create(args) {
        calls.push(['milestone.create', args]);
        return { ...milestone, ...args.data };
      },
      async update(args) {
        calls.push(['milestone.update', args]);
        return { ...milestone, ...args.data };
      },
      async delete(args) {
        calls.push(['milestone.delete', args]);
        return { id: args.where.id };
      },
    },
  };
  const db = {
    calls,
    transactionOptions: [],
    milestone: tx.milestone,
    async $transaction(callback, options) {
      this.transactionOptions.push(options);
      if (conflict) throw Object.assign(new Error('serialization conflict'), { code: 'P2034' });
      return callback(tx);
    },
  };
  return db;
}

test('lists project milestones only after checking current organization membership', async () => {
  const db = makeDb();
  const result = await createMilestoneService(db).listProjectMilestones({
    projectId,
    userId,
    skip: 10,
    take: 5,
  });

  assert.equal(result.total, 1);
  assert.equal(result.items[0].id, milestoneId);
  assert.deepEqual(db.calls.find(([name]) => name === 'milestone.findMany')[1], {
    where: { projectId },
    skip: 10,
    take: 5,
    orderBy: [{ dueDate: 'asc' }, { id: 'asc' }],
  });
  assert.deepEqual(db.calls[0][1].where.organization, {
    memberships: { some: { userId } },
  });
});

test('creates milestones with the default status and UTC date inside a serializable transaction', async () => {
  const db = makeDb({ organizationRole: 'OWNER' });
  const result = await createMilestoneService(db).createMilestone({
    projectId,
    userId,
    data: { title: 'Public beta', dueDate: '2027-03-15' },
  });

  assert.equal(result.status, 'UPCOMING');
  assert.equal(result.dueDate.toISOString(), dueDate.toISOString());
  assert.equal(db.transactionOptions[0].isolationLevel, 'Serializable');
});

test('reads one milestone only from the requested project and current organization', async () => {
  const db = makeDb();
  const result = await createMilestoneService(db).getMilestone({
    projectId,
    milestoneId,
    userId,
  });

  assert.equal(result.id, milestoneId);
  assert.deepEqual(db.calls[0][1].where, {
    id: milestoneId,
    projectId,
    project: { organization: { memberships: { some: { userId } } } },
  });
});

test('allows a project manager to update the milestone', async () => {
  const db = makeDb({ projectRole: 'MANAGER' });
  const result = await createMilestoneService(db).updateMilestone({
    projectId,
    milestoneId,
    userId,
    updates: { status: 'COMPLETED' },
  });

  assert.equal(result.status, 'COMPLETED');
  assert.deepEqual(db.calls.find(([name]) => name === 'milestone.findFirst')[1].where, {
    id: milestoneId,
    projectId,
  });
});

test('does not grant milestone write access to an unsupported organization manager role', async () => {
  const db = makeDb({ organizationRole: 'MANAGER' });

  await assert.rejects(
    createMilestoneService(db).createMilestone({
      projectId,
      userId,
      data: { title: 'Private', dueDate: '2027-03-15' },
    }),
    (error) => error.statusCode === 403 && error.code === 'FORBIDDEN'
  );
  assert.equal(
    db.calls.some(([name]) => name === 'milestone.create'),
    false
  );
});

test('deletes a milestone through its project scope', async () => {
  const db = makeDb({ organizationRole: 'ADMIN' });
  const result = await createMilestoneService(db).deleteMilestone({
    projectId,
    milestoneId,
    userId,
  });

  assert.deepEqual(result, { id: milestoneId, projectId });
  assert.equal(
    db.calls.some(([name]) => name === 'milestone.delete'),
    true
  );
});

test('conceals projects outside the user organization and blocks non-manager writes', async () => {
  await assert.rejects(
    createMilestoneService(makeDb({ visible: false })).createMilestone({
      projectId,
      userId,
      data: { title: 'Private', dueDate: '2027-03-15' },
    }),
    (error) => error.statusCode === 404 && error.code === 'PROJECT_NOT_FOUND'
  );
  const db = makeDb();
  await assert.rejects(
    createMilestoneService(db).createMilestone({
      projectId,
      userId,
      data: { title: 'Private', dueDate: '2027-03-15' },
    }),
    (error) => error.statusCode === 403 && error.code === 'FORBIDDEN'
  );
  assert.equal(
    db.calls.some(([name]) => name === 'milestone.create'),
    false
  );
});

test('does not list milestones when the project is outside the user organization', async () => {
  const db = makeDb({ visible: false });
  await assert.rejects(
    createMilestoneService(db).listProjectMilestones({ projectId, userId }),
    (error) => error.statusCode === 404 && error.code === 'PROJECT_NOT_FOUND'
  );
  assert.equal(
    db.calls.some(([name]) => name === 'milestone.findMany'),
    false
  );
  assert.equal(
    db.calls.some(([name]) => name === 'milestone.count'),
    false
  );
});

test('does not expose a milestone through a different project ID', async () => {
  const db = makeDb();
  await assert.rejects(
    createMilestoneService(db).getMilestone({
      projectId: '44444444-4444-4444-8444-444444444444',
      milestoneId,
      userId,
    }),
    (error) => error.statusCode === 404 && error.code === 'MILESTONE_NOT_FOUND'
  );
  assert.deepEqual(db.calls[0][1].where, {
    id: milestoneId,
    projectId: '44444444-4444-4444-8444-444444444444',
    project: { organization: { memberships: { some: { userId } } } },
  });
});

test('returns not found when a milestone does not exist in the authorized project', async () => {
  await assert.rejects(
    createMilestoneService(
      makeDb({ organizationRole: 'OWNER', existingMilestone: null })
    ).updateMilestone({
      projectId,
      milestoneId,
      userId,
      updates: { title: 'Updated' },
    }),
    (error) => error.statusCode === 404 && error.code === 'MILESTONE_NOT_FOUND'
  );
});

test('maps serializable write conflicts to a retryable conflict response', async () => {
  await assert.rejects(
    createMilestoneService(makeDb({ organizationRole: 'OWNER', conflict: true })).createMilestone({
      projectId,
      userId,
      data: { title: 'Public beta', dueDate: '2027-03-15' },
    }),
    (error) => error.statusCode === 409 && error.code === 'MILESTONE_UPDATE_CONFLICT'
  );
});

test('rejects a missing actor before database access', async () => {
  const db = makeDb();
  await assert.rejects(
    createMilestoneService(db).listProjectMilestones({ projectId, userId: null }),
    (error) => error.statusCode === 401 && error.code === 'UNAUTHENTICATED'
  );
  assert.equal(db.calls.length, 0);
});
