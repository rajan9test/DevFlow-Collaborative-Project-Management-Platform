import { getProject } from '../services/project.service.js';
import { sendSuccess } from '../utils/api-response.js';

export function createProjectReadController(service = { getProject }) {
  return {
    async get(req, res, next) {
      try {
        const project = await service.getProject({
          projectId: req.validated.params.projectId,
          userId: req.user.id,
        });
        return sendSuccess(res, {
          message: 'Project fetched successfully',
          data: { project },
        });
      } catch (error) {
        return next(error);
      }
    },
  };
}
