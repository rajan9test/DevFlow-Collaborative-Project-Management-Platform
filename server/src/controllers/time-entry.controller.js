import { timeEntryService } from '../services/time-entry.service.js';
import { parsePagination } from '../utils/pagination.js';

// Forwards rejected promises to the shared error handler.
function handle(action) {
  return async (req, res, next) => {
    try {
      await action(req, res);
    } catch (error) {
      next(error);
    }
  };
}

// The acting user and role come from requireAuth and authorizeRoles, never the request body.
function actorOf(req) {
  return { userId: req.user.id, role: req.membership.role };
}

export function createTimeEntryHandlers({ service = timeEntryService } = {}) {
  return {
    startTimer: handle(async (req, res) => {
      const { organizationId, taskId } = req.validated.params;
      const entry = await service.startTimer({
        organizationId,
        taskId,
        actor: actorOf(req),
        note: req.validated.body.note,
      });
      res.status(201).json({ success: true, data: entry });
    }),

    stopTimer: handle(async (req, res) => {
      const { organizationId, entryId } = req.validated.params;
      const entry = await service.stopTimer({ organizationId, entryId, actor: actorOf(req) });
      res.status(200).json({ success: true, data: entry });
    }),

    createManualEntry: handle(async (req, res) => {
      const { organizationId, taskId } = req.validated.params;
      const entry = await service.createManualEntry({
        organizationId,
        taskId,
        actor: actorOf(req),
        ...req.validated.body,
      });
      res.status(201).json({ success: true, data: entry });
    }),

    updateEntry: handle(async (req, res) => {
      const { organizationId, entryId } = req.validated.params;
      const entry = await service.updateEntry({
        organizationId,
        entryId,
        actor: actorOf(req),
        changes: req.validated.body,
      });
      res.status(200).json({ success: true, data: entry });
    }),

    deleteEntry: handle(async (req, res) => {
      const { organizationId, entryId } = req.validated.params;
      await service.deleteEntry({ organizationId, entryId, actor: actorOf(req) });
      res.status(204).end();
    }),

    listTaskEntries: handle(async (req, res) => {
      const { organizationId, taskId } = req.validated.params;
      const result = await service.listTaskEntries({
        organizationId,
        taskId,
        pagination: parsePagination(req.query),
      });
      res.status(200).json({ success: true, data: result });
    }),

    getTaskSummary: handle(async (req, res) => {
      const summary = await service.getTaskSummary(req.validated.params);
      res.status(200).json({ success: true, data: summary });
    }),

    getProjectSummary: handle(async (req, res) => {
      const summary = await service.getProjectSummary(req.validated.params);
      res.status(200).json({ success: true, data: summary });
    }),
  };
}

export const timeEntryHandlers = createTimeEntryHandlers();
