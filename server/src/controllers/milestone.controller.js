import { createMilestoneService } from '../services/milestone.service.js';
import { sendSuccess } from '../utils/api-response.js';
import { createPaginatedResult, parsePagination } from '../utils/pagination.js';

export function createMilestoneController(service = createMilestoneService()) {
  return {
    async list(req, res, next) {
      try {
        const { page, limit, skip, take } = parsePagination(req.validated.query, {
          defaultLimit: 20,
          maxLimit: 100,
        });
        const result = await service.listProjectMilestones({
          projectId: req.validated.params.projectId,
          userId: req.user.id,
          skip,
          take,
        });
        return sendSuccess(res, {
          message: 'Project milestones fetched successfully',
          data: createPaginatedResult(result.items, { page, limit, total: result.total }),
        });
      } catch (error) {
        return next(error);
      }
    },

    async get(req, res, next) {
      try {
        const milestone = await service.getMilestone({
          ...req.validated.params,
          userId: req.user.id,
        });
        return sendSuccess(res, {
          message: 'Milestone fetched successfully',
          data: { milestone },
        });
      } catch (error) {
        return next(error);
      }
    },

    async create(req, res, next) {
      try {
        const milestone = await service.createMilestone({
          projectId: req.validated.params.projectId,
          userId: req.user.id,
          data: req.validated.body,
        });
        return sendSuccess(res, {
          statusCode: 201,
          message: 'Milestone created successfully',
          data: { milestone },
        });
      } catch (error) {
        return next(error);
      }
    },

    async update(req, res, next) {
      try {
        const milestone = await service.updateMilestone({
          ...req.validated.params,
          userId: req.user.id,
          updates: req.validated.body,
        });
        return sendSuccess(res, {
          message: 'Milestone updated successfully',
          data: { milestone },
        });
      } catch (error) {
        return next(error);
      }
    },

    async remove(req, res, next) {
      try {
        const result = await service.deleteMilestone({
          ...req.validated.params,
          userId: req.user.id,
        });
        return sendSuccess(res, {
          message: 'Milestone deleted successfully',
          data: result,
        });
      } catch (error) {
        return next(error);
      }
    },
  };
}
