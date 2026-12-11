import { test } from 'node:test';
import assert from 'node:assert/strict';
import { validateNotificationInput } from '../src/utils/notification-validation.js';

const validInput = {
  recipientId: 'user-123',
  type: 'TASK_ASSIGNED',
  payload: { message: 'A task was assigned' }
};

test('accepts valid notification input', () => {
  assert.deepEqual(validateNotificationInput(validInput), {
    valid: true,
    error: null
  });
});

test('rejects non-object input', () => {
  assert.equal(validateNotificationInput(null).valid, false);
});

test('rejects missing recipientId', () => {
  assert.equal(
    validateNotificationInput({ ...validInput, recipientId: ' ' }).error,
    'recipientId is required'
  );
});

test('rejects missing notification type', () => {
  assert.equal(
    validateNotificationInput({ ...validInput, type: '' }).error,
    'type is required'
  );
});

test('rejects non-object payload', () => {
  assert.equal(
    validateNotificationInput({ ...validInput, payload: [] }).error,
    'payload must be an object'
  );
});
