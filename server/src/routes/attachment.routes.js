import { Router } from 'express';
import { z } from 'zod';
import { requireAuth } from '../middleware/require-auth.js';
import { validateRequest } from '../middleware/validate-request.js';
import { createAttachmentController } from '../controllers/attachment.controller.js';

const taskParams = z.object({ taskId: z.string().uuid() });
const organizationParams = z.object({ organizationId: z.string().uuid() });
const attachmentParams = z.object({ attachmentId: z.string().uuid() });

export function createAttachmentRoutes(service, { authenticate = requireAuth, maxSizeBytes } = {}) {
  const router = Router();
  const controller = createAttachmentController(service, { maxSizeBytes });
  router.post('/organizations/:organizationId/attachments', authenticate, validateRequest({ params: organizationParams }), controller.upload);
  router.get('/organizations/:organizationId/attachments', authenticate, validateRequest({ params: organizationParams }), controller.list);
  router.post('/tasks/:taskId/attachments', authenticate, validateRequest({ params: taskParams }), controller.upload);
  router.get('/tasks/:taskId/attachments', authenticate, validateRequest({ params: taskParams }), controller.list);
  router.get('/attachments/:attachmentId/download', authenticate, validateRequest({ params: attachmentParams }), controller.download);
  router.delete('/attachments/:attachmentId', authenticate, validateRequest({ params: attachmentParams }), controller.remove);
  return router;
}
export default createAttachmentRoutes();
