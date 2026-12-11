import { test } from 'node:test';
import assert from 'node:assert/strict';
import { PrismaClient } from '@prisma/client';
import { randomUUID } from 'node:crypto';

const prisma = new PrismaClient();

test('notification creation, read status, and recipient cascade deletion', async () => {
  const email = `notification-test-${randomUUID()}@example.com`;

  let user;

  try {
    user = await prisma.user.create({
      data: {
        name: 'Notification Test User',
        email,
        passwordHash: 'test-password-hash'
      }
    });

    const notification = await prisma.notification.create({
      data: {
        recipientId: user.id,
        type: 'TASK_ASSIGNED',
        payload: { message: 'A task was assigned to you' }
      }
    });

    assert.equal(notification.recipientId, user.id);
    assert.equal(notification.type, 'TASK_ASSIGNED');
    assert.deepEqual(notification.payload, {
      message: 'A task was assigned to you'
    });
    assert.equal(notification.readAt, null);

    const readAt = new Date();

    const updated = await prisma.notification.update({
      where: { id: notification.id },
      data: { readAt }
    });

    assert.equal(updated.readAt.getTime(), readAt.getTime());

    await prisma.user.delete({
      where: { id: user.id }
    });

    user = null;

    const deletedNotification = await prisma.notification.findUnique({
      where: { id: notification.id }
    });

    assert.equal(deletedNotification, null);
  } finally {
    if (user) {
      await prisma.user.deleteMany({
        where: { id: user.id }
      });
    }
  }
});
test('notification creation fails for a nonexistent recipient', async () => {
  await assert.rejects(
    prisma.notification.create({
      data: {
        recipientId: randomUUID(),
        type: 'TASK_ASSIGNED',
        payload: { message: 'This should fail' }
      }
    }),
    (error) => error.code === 'P2003'
  );
});
test.after(async () => {
  await prisma.$disconnect();
});
