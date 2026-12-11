import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createNotification } from '../src/services/notification.service.js';

const validInput = {
  recipientId: 'user-123',
  type: 'TASK_ASSIGNED',
  payload: { message: 'Task assigned' }
};

test('creates a notification with valid input', async () => {
  let receivedData;

  const database = {
    notification: {
      create: async ({ data }) => {
        receivedData = data;
        return { id: 'notification-123', ...data };
      }
    }
  };

  const result = await createNotification(validInput, database);

  assert.equal(result.id, 'notification-123');
  assert.deepEqual(receivedData, validInput);
});

test('rejects invalid input without calling the database', async () => {
  let databaseCalled = false;

  const database = {
    notification: {
      create: async () => {
        databaseCalled = true;
      }
    }
  };

  await assert.rejects(
    createNotification({ ...validInput, recipientId: '' }, database),
    { message: 'recipientId is required', statusCode: 400 }
  );

  assert.equal(databaseCalled, false);
});

test('propagates database errors', async () => {
  const databaseError = new Error('Database unavailable');

  const database = {
    notification: {
      create: async () => {
        throw databaseError;
      }
    }
  };

  await assert.rejects(
    createNotification(validInput, database),
    (error) => error === databaseError
  );
});
