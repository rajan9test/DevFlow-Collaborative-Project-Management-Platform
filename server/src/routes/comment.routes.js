import { Router } from 'express';
import { requireAuth } from '../middleware/require-auth.js';
import { validateRequest } from '../middleware/validate-request.js';
import { createCommentController } from '../controllers/comment.controller.js';
import {
  commentIdParamsSchema,
  commentMutationQuerySchema,
  editCommentSchema,
} from '../schemas/comment.schema.js';

export function createCommentRouter(service, { authenticate = requireAuth } = {}) {
  const router = Router();
  const controller = createCommentController(
    service
      ? {
          editComment: (args) => service.editComment(args),
          deleteComment: (args) => service.deleteComment(args),
        }
      : undefined,
  );

  router.patch(
    '/comments/:commentId',
    authenticate,
    validateRequest({
      params: commentIdParamsSchema,
      query: commentMutationQuerySchema,
      body: editCommentSchema,
    }),
    controller.edit,
  );

  router.delete(
    '/comments/:commentId',
    authenticate,
    validateRequest({
      params: commentIdParamsSchema,
      query: commentMutationQuerySchema,
    }),
    controller.remove,
  );

  return router;
}

export default createCommentRouter();
