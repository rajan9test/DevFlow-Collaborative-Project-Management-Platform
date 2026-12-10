import { Router } from 'express';
import { z } from 'zod';
import { requireAuth } from '../middleware/require-auth.js';
import { validateRequest } from '../middleware/validate-request.js';
import { createAttachmentController } from '../controllers/attachment.controller.js';

const attachmentIdParams = z.object({
  id: z.string().uuid('Invalid attachment ID'),
});

const taskIdParams = z.object({
  taskId: z.string().uuid('Invalid task ID'),
});

export function createAttachmentRoutes(service) {
  const router = Router();
  const controller = createAttachmentController(service);

  router.get(
    '/:id/download',
    requireAuth,
    validateRequest({ params: attachmentIdParams }),
    controller.downloadAttachment,
  );

  router.delete(
    '/:id',
    requireAuth,
    validateRequest({ params: attachmentIdParams }),
    controller.deleteAttachment,
  );

  return router;
}

export function createTaskAttachmentRoutes(service) {
  const router = Router();
  const controller = createAttachmentController(service);

  router.get(
    '/:taskId/attachments',
    requireAuth,
    validateRequest({ params: taskIdParams }),
    controller.listTaskAttachments,
  );

  return router;
}

export const attachmentRoutes = createAttachmentRoutes();
export const taskAttachmentRoutes = createTaskAttachmentRoutes();
