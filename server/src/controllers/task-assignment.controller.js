import { assignTask } from '../services/task-assignment.service.js';
import { sendSuccess } from '../utils/api-response.js';

export function createTaskAssignmentController(service = { assignTask: (...args) => assignTask(...args) }) {
  return async function assignTaskHandler(req, res, next) {
    try {
      const result = await service.assignTask({
        taskId: req.params.taskId,
        projectId: req.params.projectId,
        actorId: req.user.id,
        assigneeId: req.validated.body.assigneeId,
      });

      return sendSuccess(res, {
        message: result.assigneeId ? 'Task assigned successfully' : 'Task unassigned successfully',
        data: result,
      });
    } catch (error) {
      return next(error);
    }
  };
}
