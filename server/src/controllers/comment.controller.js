import {
  createComment,
  listComments,
  editComment,
  deleteComment,
} from '../services/comment.service.js';
import {
  createPaginatedResult,
  parsePagination,
} from '../utils/pagination.js';
import { sendSuccess } from '../utils/api-response.js';

export function createCommentController(service = {
  createComment: (...args) => createComment(...args),
  listComments: (...args) => listComments(...args),
  editComment: (...args) => editComment(...args),
  deleteComment: (...args) => deleteComment(...args),
}) {
  return {
    create: async (req, res, next) => {
      try {
        const comment = await service.createComment({
          taskId: req.params.taskId,
          projectId: req.params.projectId,
          organizationId: req.organizationScopeId || req.validated.query.organizationId,
          actorId: req.user.id,
          content: req.validated.body.content,
        });
        return sendSuccess(res, {
          statusCode: 201,
          message: 'Comment created successfully',
          data: comment,
        });
      } catch (error) {
        return next(error);
      }
    },

    list: async (req, res, next) => {
      try {
        const pagination = parsePagination(req.validated.query);
        const result = await service.listComments({
          taskId: req.params.taskId,
          projectId: req.params.projectId,
          organizationId: req.organizationScopeId || req.validated.query.organizationId,
          actorId: req.user.id,
          skip: pagination.skip,
          take: pagination.take,
        });
        return sendSuccess(res, {
          message: 'Comments fetched successfully',
          data: createPaginatedResult(result.items, {
            page: pagination.page,
            limit: pagination.limit,
            total: result.total,
          }),
        });
      } catch (error) {
        return next(error);
      }
    },

    edit: async (req, res, next) => {
      try {
        const comment = await service.editComment({
          commentId: req.params.commentId,
          organizationId: req.organizationScopeId || req.validated.query.organizationId,
          actorId: req.user.id,
          content: req.validated.body.content,
        });
        return sendSuccess(res, {
          message: 'Comment updated successfully',
          data: comment,
        });
      } catch (error) {
        return next(error);
      }
    },

    remove: async (req, res, next) => {
      try {
        const result = await service.deleteComment({
          commentId: req.params.commentId,
          organizationId: req.organizationScopeId || req.validated.query.organizationId,
          actorId: req.user.id,
        });
        return sendSuccess(res, {
          message: 'Comment deleted successfully',
          data: result,
        });
      } catch (error) {
        return next(error);
      }
    },
  };
}
