import { prisma } from '../config/database.js';
import { validateNotificationInput } from '../utils/notification-validation.js';

export async function createNotification(input, database = prisma) {
  const validation = validateNotificationInput(input);

  if (!validation.valid) {
    const error = new Error(validation.error);
    error.statusCode = 400;
    throw error;
  }

  return database.notification.create({
    data: {
      recipientId: input.recipientId,
      type: input.type,
      payload: input.payload
    }
  });
}
