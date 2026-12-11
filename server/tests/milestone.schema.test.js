import test from 'node:test';
import assert from 'node:assert/strict';
import {
  createMilestoneBodySchema,
  milestoneListQuerySchema,
  milestoneParamsSchema,
  updateMilestoneBodySchema,
} from '../src/schemas/milestone.schema.js';

const ids = {
  projectId: '11111111-1111-4111-8111-111111111111',
  milestoneId: '22222222-2222-4222-8222-222222222222',
};

test('accepts a valid milestone and trims its title', () => {
  const result = createMilestoneBodySchema.safeParse({
    title: '  Public beta  ',
    dueDate: '2028-02-29',
  });
  assert.equal(result.success, true);
  assert.equal(result.data.title, 'Public beta');
});

test('accepts valid dates at low-year boundaries and rejects invalid calendar dates', () => {
  for (const dueDate of ['0001-01-01', '0004-02-29', '0099-12-31']) {
    assert.equal(
      createMilestoneBodySchema.safeParse({ title: 'Boundary', dueDate }).success,
      true,
      `${dueDate} should be a valid calendar date`
    );
  }

  for (const dueDate of ['0000-01-01', '0001-02-29', '0099-02-29']) {
    assert.equal(
      createMilestoneBodySchema.safeParse({ title: 'Boundary', dueDate }).success,
      false,
      `${dueDate} should be rejected`
    );
  }
});

test('accepts documented maximum field sizes and pagination boundaries', () => {
  assert.equal(
    createMilestoneBodySchema.safeParse({
      title: 'x'.repeat(200),
      description: 'x'.repeat(2000),
      dueDate: '2028-02-29',
      status: 'COMPLETED',
    }).success,
    true
  );
  assert.equal(milestoneListQuerySchema.safeParse({ page: '1', limit: '100' }).success, true);
});

test('rejects impossible dates, invalid status, unknown fields and empty updates', () => {
  assert.equal(
    createMilestoneBodySchema.safeParse({
      title: 'Public beta',
      dueDate: '2027-02-29',
    }).success,
    false
  );
  assert.equal(
    createMilestoneBodySchema.safeParse({
      title: 'Public beta',
      dueDate: '2027-03-15',
      status: 'DONE',
    }).success,
    false
  );
  assert.equal(
    createMilestoneBodySchema.safeParse({
      title: 'Public beta',
      dueDate: '2027-03-15',
      projectId: ids.projectId,
    }).success,
    false
  );
  assert.equal(updateMilestoneBodySchema.safeParse({}).success, false);
  assert.equal(
    createMilestoneBodySchema.safeParse({
      title: 'x'.repeat(201),
      dueDate: '2027-03-15',
    }).success,
    false
  );
  assert.equal(
    createMilestoneBodySchema.safeParse({
      title: 'Public beta',
      description: 'x'.repeat(2001),
      dueDate: '2027-03-15',
    }).success,
    false
  );
});

test('validates project/milestone UUIDs and bounded pagination values', () => {
  assert.equal(milestoneParamsSchema.safeParse(ids).success, true);
  assert.equal(
    milestoneParamsSchema.safeParse({
      ...ids,
      projectId: 'not-a-uuid',
    }).success,
    false
  );
  assert.equal(milestoneListQuerySchema.safeParse({ limit: '101' }).success, false);
});
