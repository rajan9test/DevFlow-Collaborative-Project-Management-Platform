import { test } from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { prisma } from '../src/config/database.js';
import { createNotification } from '../src/services/notification.service.js';

test('notification service creates and persists a notification in the database', async () => {
  const email = `service-test-${randomUUID()}@example.com`;
  let user;

  try {
    user = await prisma.user.create({
      data: {
        name: 'Notification Service Test',
        email,
        passwordHash: 'test-password-hash'
      }
    });

    const notification = await createNotification({
      recipientId: user.id,
      type: 'TASK_ASSIGNED',
      payload: { message: 'Integration test notification' }
    });

    assert.ok(notification.id);
    assert.equal(notification.recipientId, user.id);
    assert.equal(notification.type, 'TASK_ASSIGNED');

    const savedNotification = await prisma.notification.findUnique({
      where: { id: notification.id }
    });

    assert.ok(savedNotification);
    assert.deepEqual(savedNotification.payload, {
      message: 'Integration test notification'
    });
    assert.equal(savedNotification.readAt, null);
  } finally {
    if (user) {
      await prisma.user.deleteMany({
        where: { id: user.id }
      });
    }
  }
});

test.after(async () => {
  await prisma.$disconnect();
});
