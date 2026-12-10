import { Router } from 'express';
import { z } from 'zod';
import { createAttachmentController } from '../controllers/attachment.controller.js';
import { authenticate } from '../middleware/auth.middleware.js';
import { validateRequest } from '../middleware/validate-request.js';

const attachmentIdParams = z.object({
  id: z.string().uuid('Invalid id format')
});

const taskIdParams = z.object({
  taskId: z.string().uuid('Invalid taskId format')
});

/**
 * Creates attachment routes (/api/attachments/*).
 */
export function createAttachmentRoutes(attachmentService) {
  const router = Router();
  const controller = createAttachmentController(attachmentService);

  router.use(authenticate);

  router.get(
    '/:id/download',
    validateRequest({ params: attachmentIdParams }),
    controller.downloadAttachment
  );

  router.delete(
    '/:id',
    validateRequest({ params: attachmentIdParams }),
    controller.deleteAttachment
  );

  return router;
}

/**
 * Creates task-scoped attachment routes (/api/tasks/:taskId/attachments).
 */
export function createTaskAttachmentRoutes(attachmentService) {
  const router = Router();
  const controller = createAttachmentController(attachmentService);

  router.use(authenticate);

  router.get(
    '/:taskId/attachments',
    validateRequest({ params: taskIdParams }),
    controller.listTaskAttachments
  );

  return router;
}
