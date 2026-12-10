import { deleteTask } from '../services/task.service.js';
import { changeTaskStatus } from '../services/task-status.service.js';
import { sendSuccess } from '../utils/api-response.js';

export function createDeleteTaskController(service = { deleteTask: (...args) => deleteTask(...args) }) {
  return async function deleteTaskHandler(req, res, next) {
    try {
      const result = await service.deleteTask({
        taskId: req.params.taskId,
        projectId: req.params.projectId,
        organizationId: req.organizationScopeId || req.validated?.query?.organizationId,
        actorId: req.user.id,
      });

      return sendSuccess(res, {
        message: 'Task deleted successfully',
        data: result,
      });
    } catch (error) {
      return next(error);
    }
  };
}

export const deleteTaskController = createDeleteTaskController();

export function createTaskController({ changeStatus = changeTaskStatus } = {}) {
  return {
    async updateStatus(req, res, next) {
      try {
        const task = await changeStatus({
          taskId: req.validated.params.taskId,
          projectId: req.validated.params.projectId,
          status: req.validated.body.status,
          userId: req.user.id,
        });
        return sendSuccess(res, {
          message: 'Task status updated successfully',
          data: { task },
        });
      } catch (error) {
        return next(error);
      }
    },
  };
}

export const taskController = createTaskController();
