import { workspaceRepository } from '../repositories/workspace.repository.js';
import { AppError } from '../utils/app-error.js';

async function resolveValidLabelIds(repo, projectId, rawLabelIds) {
  const uniqueIds = [...new Set(rawLabelIds)];
  if (uniqueIds.length === 0) return [];
  const found = await repo.findLabelsByIds(projectId, uniqueIds);
  if (found.length !== uniqueIds.length) {
    const foundSet = new Set(found.map((l) => l.id));
    const missing = uniqueIds.filter((id) => !foundSet.has(id));
    throw new AppError(400, `Invalid label IDs for this project: ${missing.join(', ')}`);
  }
  return uniqueIds;
}

/**
 * Creates task and task-label business-logic operations backed by a workspace repository.
 */
export function createTaskService(repo = workspaceRepository) {
  return {
    async listTasks(filters) {
      const { project } = await repo.ensureProject(filters.projectId);
      const result = await repo.listTasks({ ...filters, projectId: project.id });
      return { project, ...result };
    },

    async getTaskById(id) {
      const task = await repo.findTaskById(id);
      if (!task) throw new AppError(404, 'Task not found');
      return task;
    },

    async createTask({ projectId, title, description, status, priority, dueDate, labelIds = [] }) {
      const { project, user } = await repo.ensureProject(projectId);
      const validLabelIds = await resolveValidLabelIds(repo, project.id, labelIds);
      return repo.createTask({
        projectId: project.id,
        title: title.trim(),
        description: description ?? null,
        status,
        priority,
        dueDate: dueDate ?? null,
        creatorId: user.id,
        labelIds: validLabelIds
      });
    },

    async updateTask(id, payload) {
      const existing = await repo.findTaskById(id);
      if (!existing) throw new AppError(404, 'Task not found');

      let validLabelIds;
      if (payload.labelIds !== undefined) {
        validLabelIds = await resolveValidLabelIds(repo, existing.projectId, payload.labelIds);
      }

      return repo.updateTask(id, {
        ...(payload.title !== undefined ? { title: payload.title.trim() } : {}),
        ...(payload.description !== undefined ? { description: payload.description } : {}),
        ...(payload.status !== undefined ? { status: payload.status } : {}),
        ...(payload.priority !== undefined ? { priority: payload.priority } : {}),
        ...(payload.dueDate !== undefined ? { dueDate: payload.dueDate } : {}),
        ...(validLabelIds !== undefined ? { labelIds: validLabelIds } : {})
      });
    },

    async setTaskLabels(id, labelIds) {
      const existing = await repo.findTaskById(id);
      if (!existing) throw new AppError(404, 'Task not found');
      const validLabelIds = await resolveValidLabelIds(repo, existing.projectId, labelIds);
      return repo.setTaskLabels(id, validLabelIds);
    },

    async addTaskLabels(id, rawIds) {
      const existing = await repo.findTaskById(id);
      if (!existing) throw new AppError(404, 'Task not found');
      const validLabelIds = await resolveValidLabelIds(repo, existing.projectId, rawIds);
      return repo.addTaskLabels(id, validLabelIds);
    },

    async removeTaskLabel(id, labelId) {
      const existing = await repo.findTaskById(id);
      if (!existing) throw new AppError(404, 'Task not found');
      return repo.removeTaskLabel(id, labelId);
    },

    async deleteTask(id) {
      const existing = await repo.findTaskById(id);
      if (!existing) throw new AppError(404, 'Task not found');
      await repo.deleteTask(id);
      return { id };
    }
  };
}

export const taskService = createTaskService();
