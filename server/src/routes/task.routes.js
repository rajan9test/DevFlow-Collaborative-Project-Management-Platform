import { Router } from 'express';
import { z } from 'zod';
import { requireAuth } from '../middleware/require-auth.js';
import { validateRequest } from '../middleware/validate-request.js';
import { sendError } from '../utils/api-response.js';
import {
  createDeleteTaskController,
  createListProjectTasksController,
  createTaskController,
} from '../controllers/task.controller.js';
import { createTaskAssignmentController } from '../controllers/task-assignment.controller.js';
import { taskAssignmentBodySchema } from '../schemas/task-assignment.schema.js';
import { TASK_STATUSES } from '../services/task-status.service.js';
import { createCommentController } from '../controllers/comment.controller.js';
import { taskCommentParamsSchema, createCommentSchema, commentQuerySchema } from '../schemas/comment.schema.js';

const uuid = z.string().uuid();
const paramsSchema = z.object({ taskId: uuid, projectId: uuid.optional() });
const querySchema = z.object({ organizationId: uuid.optional() });
const projectParamsSchema = z.object({ projectId: uuid }).strict();
const paginationQuerySchema = z.object({
  page: z.string().optional(),
  limit: z.string().optional(),
}).strict();

function validateOrganizationHeader(req, res, next) {
  const organizationId = req.get('x-organization-id');
  if (!organizationId) return next();
  const parsed = uuid.safeParse(organizationId);
  if (!parsed.success) {
    return sendError(res, {
      statusCode: 400,
      message: 'Validation failed',
      requestId: req?.id || res?.locals?.requestId || null,
      errors: [{ field: 'headers.x-organization-id', message: 'Must be a valid organization UUID' }],
    });
  }
  req.organizationScopeId = parsed.data;
  return next();
}

/**
 * Supports both /tasks and /projects/:projectId/tasks.
 * Project task reads are enabled only when a projectId route param is present.
 * Existing task status, assignment, delete and comment endpoints remain intact.
 */
export function createTaskRouter(optionsOrService = {}, options = {}) {
  const isCustomOptions = optionsOrService &&
    (typeof optionsOrService.requireAuth === 'function' ||
      optionsOrService.controller !== undefined ||
      optionsOrService.assignmentController !== undefined);
  const service = isCustomOptions
    ? null
    : (Object.keys(optionsOrService ?? {}).length ? optionsOrService : undefined);
  const auth = isCustomOptions
    ? optionsOrService.requireAuth ?? requireAuth
    : options.authenticate ?? requireAuth;

  const statusController = isCustomOptions && optionsOrService.controller
    ? optionsOrService.controller
    : createTaskController(service?.changeTaskStatus ? { changeStatus: service.changeTaskStatus } : undefined);
  const assignmentController = isCustomOptions && optionsOrService.assignmentController
    ? optionsOrService.assignmentController
    : createTaskAssignmentController(service?.assignTask ? { assignTask: service.assignTask } : undefined);

  const router = Router({ mergeParams: true });
  const deleteController = createDeleteTaskController(
    service?.deleteTask ? { deleteTask: (args) => service.deleteTask(args) } : undefined,
  );
  const listController = createListProjectTasksController(
    service?.listProjectTasks ? { listProjectTasks: (args) => service.listProjectTasks(args) } : undefined,
  );
  const commentService = service?.createComment && service?.listComments ? {
    createComment: (args) => service.createComment(args),
    listComments: (args) => service.listComments(args),
  } : undefined;
  const commentController = createCommentController(commentService);
  const statusBodySchema = z.object({ status: z.enum(TASK_STATUSES) }).strict();

  router.get(
    '/',
    (req, _res, next) => (req.params.projectId ? next() : next('route')),
    auth,
    validateRequest({ params: projectParamsSchema, query: paginationQuerySchema }),
    listController,
  );

  router.patch('/:taskId/status', auth,
    validateRequest({ params: paramsSchema, body: statusBodySchema }),
    statusController.updateStatus);

  router.patch('/:taskId/assignee', auth,
    validateRequest({ params: paramsSchema, body: taskAssignmentBodySchema }),
    assignmentController);

  router.delete('/:taskId',
    validateOrganizationHeader,
    auth,
    validateRequest({ params: paramsSchema, query: querySchema }),
    deleteController);

  router.post('/:taskId/comments', auth, validateRequest({
    params: taskCommentParamsSchema, query: commentQuerySchema, body: createCommentSchema,
  }), commentController.create);
  router.get('/:taskId/comments', auth, validateRequest({
    params: taskCommentParamsSchema, query: commentQuerySchema,
  }), commentController.list);

  return router;
}

export default createTaskRouter();
