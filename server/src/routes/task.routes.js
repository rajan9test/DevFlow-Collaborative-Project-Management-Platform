import { Router } from 'express';
import { z } from 'zod';
import { requireAuth } from '../middleware/require-auth.js';
import { validateRequest } from '../middleware/validate-request.js';
import { createDeleteTaskController } from '../controllers/task.controller.js';
import { createCommentController } from '../controllers/comment.controller.js';
import { taskCommentParamsSchema, createCommentSchema, commentQuerySchema } from '../schemas/comment.schema.js';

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
 * Router is mounted at both /tasks and /projects/:projectId/tasks.
 * The projectId route parameter, when present, is checked against the task's
 * persisted project by the service before authorization or mutation.
 */
export function createTaskRouter(service) {
  const router = Router({ mergeParams: true });
  const controller = createDeleteTaskController(
    service ? { deleteTask: (args) => service.deleteTask(args) } : undefined,
  );
  const commentController = createCommentController(service ? {
    createComment: (args) => service.createComment(args),
    listComments: (args) => service.listComments(args),
  } : undefined);

  router.delete(
    '/:taskId',
    requireAuth,
    validateRequest({ params: paramsSchema, query: querySchema }),
    validateOrganizationHeader,
    controller,
  );

  // Comment authorization derives tenant scope from Task -> Project -> Organization
  // and Membership in the service; client-provided organization headers are ignored.
  router.post('/:taskId/comments', requireAuth, validateRequest({
    params: taskCommentParamsSchema, query: commentQuerySchema, body: createCommentSchema,
  }), commentController.create);
  router.get('/:taskId/comments', requireAuth, validateRequest({
    params: taskCommentParamsSchema, query: commentQuerySchema,
  }), commentController.list);

  return router;
}

export default createTaskRouter();
