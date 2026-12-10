import { prisma } from '../config/database.js';
import { commitTaskImport, previewTaskImport } from '../services/task-import.service.js';

export function createTaskImportController({ db = prisma } = {}) {
  return {
    async preview(req, res, next) {
      try {
        const { projectId } = req.validated.params;
        const { csvText, mapping } = req.validated.body;

        const data = await previewTaskImport({
          db,
          userId: req.user.id,
          projectId,
          csvText,
          mapping,
        });

        res.status(200).json({ success: true, message: 'Import preview ready', data });
      } catch (error) {
        next(error);
      }
    },

    async commit(req, res, next) {
      try {
        const { projectId } = req.validated.params;
        const { csvText, mapping, confirm, idempotencyKey } = req.validated.body;

        const data = await commitTaskImport({
          db,
          userId: req.user.id,
          projectId,
          csvText,
          mapping,
          confirm,
          idempotencyKey,
        });

        res.status(data.idempotentReplay ? 200 : 201).json({
          success: true,
          message: data.idempotentReplay
            ? `This import was already completed (${data.imported} task(s)).`
            : `${data.imported} task(s) imported`,
          data,
        });
      } catch (error) {
        next(error);
      }
    },
  };
}

export const taskImportController = createTaskImportController();
