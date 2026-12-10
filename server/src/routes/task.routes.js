import { Router } from 'express';
import { z } from 'zod';
import { requireAuth } from '../middleware/require-auth.js';
import { validateRequest } from '../middleware/validate-request.js';
import { createDeleteTaskController } from '../controllers/task.controller.js';
import { createCommentController } from '../controllers/comment.controller.js';
import {
  taskCommentParamsSchema,
  createCommentSchema,
  commentQuerySchema,
} from '../schemas/comment.schema.js';

const uuid = z.string().uuid();
const paramsSchema = z.object({
  taskId: uuid,
  projectId: uuid.optional(),
});
const querySchema = z.object({
  organizationId: uuid.optional(),
});

function validateOrganizationHeader(req, res, next) {
  const organizationId = req.get('x-organization-id');
  if (!organizationId) return next();

  const parsed = uuid.safeParse(organizationId);
  if (!parsed.success) {
    return res.status(400).json({
      success: false,
      message: 'Validation failed',
      errors: [{ field: 'headers.x-organization-id', message: 'Must be a valid organization UUID' }],
    });
  }

  req.organizationScopeId = parsed.data;
  return next();
}

/**
 * Mounted at both /tasks and /projects/:projectId/tasks.
 * Comment authorization derives organization scope from the persisted
 * task -> project -> organization relationship in the comment service.
 * The optional middleware override keeps the router testable without weakening
 * the production default, which remains the shared requireAuth middleware.
 */
export function createTaskRouter(service, { authenticate = requireAuth } = {}) {
  const router = Router({ mergeParams: true });
  const controller = createDeleteTaskController(
    service ? { deleteTask: (args) => service.deleteTask(args) } : undefined,
  );
  const commentController = createCommentController(
    service
      ? {
          createComment: (args) => service.createComment(args),
          listComments: (args) => service.listComments(args),
        }
      : undefined,
  );

  router.delete(
    '/:taskId',
    authenticate,
    validateRequest({ params: paramsSchema, query: querySchema }),
    validateOrganizationHeader,
    controller,
  );

  router.post(
    '/:taskId/comments',
    authenticate,
    validateRequest({
      params: taskCommentParamsSchema,
      query: commentQuerySchema,
      body: createCommentSchema,
    }),
    validateOrganizationHeader,
    commentController.create,
  );

  router.get(
    '/:taskId/comments',
    authenticate,
    validateRequest({
      params: taskCommentParamsSchema,
      query: commentQuerySchema,
    }),
    validateOrganizationHeader,
    commentController.list,
  );

  return router;
}

export default createTaskRouter();
