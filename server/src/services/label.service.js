import { workspaceRepository } from '../repositories/workspace.repository.js';
import { AppError } from '../utils/app-error.js';

const COLOR_PALETTE = ['#38bdf8', '#a78bfa', '#f472b6', '#f87171', '#34d399', '#fbbf24', '#7397ff'];

function pickFallbackColor(existingCount) {
  return COLOR_PALETTE[existingCount % COLOR_PALETTE.length];
}

/**
 * Creates label business-logic operations backed by a workspace repository.
 */
export function createLabelService(repo = workspaceRepository) {
  return {
    async listLabels(projectId) {
      const { project } = await repo.ensureProject(projectId);
      const labels = await repo.listLabels(project.id);
      return { project, labels };
    },

    async createLabel({ projectId, name, color }) {
      const { project } = await repo.ensureProject(projectId);
      const trimmedName = name.trim();
      const duplicate = await repo.findLabelByName(project.id, trimmedName);
      if (duplicate) {
        throw new AppError(409, `Label "${trimmedName}" already exists in this project`);
      }
      const existing = await repo.listLabels(project.id);
      return repo.createLabel({
        projectId: project.id,
        name: trimmedName,
        color: color || pickFallbackColor(existing.length)
      });
    },

    async updateLabel(id, { name, color }) {
      const existing = await repo.findLabelById(id);
      if (!existing) throw new AppError(404, 'Label not found');

      const updates = {};
      if (name !== undefined) {
        const trimmedName = name.trim();
        const conflict = await repo.findLabelByName(existing.projectId, trimmedName);
        if (conflict && conflict.id !== id) {
          throw new AppError(409, `Label "${trimmedName}" already exists in this project`);
        }
        updates.name = trimmedName;
      }
      if (color !== undefined) {
        updates.color = color;
      }

      return repo.updateLabel(id, updates);
    },

    async deleteLabel(id) {
      const existing = await repo.findLabelById(id);
      if (!existing) throw new AppError(404, 'Label not found');
      await repo.deleteLabel(id);
      return { id };
    }
  };
}

export const labelService = createLabelService();
