import { Router } from 'express';
import { timeEntryHandlers as handlers } from '../controllers/time-entry.controller.js';
import { requireAuth } from '../middleware/require-auth.js';
import { ORG_ROLES, authorizeRoles } from '../middleware/role.middleware.js';
import { validateRequest } from '../middleware/validate-request.js';
import {
  entryParamsSchema,
  manualEntrySchema,
  projectParamsSchema,
  startTimerSchema,
  taskParamsSchema,
  updateEntrySchema,
} from '../schemas/time-entry.schema.js';

// Mounted at /api/v1/organizations/:organizationId; mergeParams exposes that id.
const router = Router({ mergeParams: true });

// Any organization member may track time. Ownership rules are enforced in the service.
// Guards are attached per route so other /organizations routes are not affected.
const member = [requireAuth, authorizeRoles(Object.values(ORG_ROLES))];

router.post(
  '/tasks/:taskId/time-entries/start',
  ...member,
  validateRequest({ params: taskParamsSchema, body: startTimerSchema }),
  handlers.startTimer
);

router.post(
  '/tasks/:taskId/time-entries',
  ...member,
  validateRequest({ params: taskParamsSchema, body: manualEntrySchema }),
  handlers.createManualEntry
);

router.get(
  '/tasks/:taskId/time-entries',
  ...member,
  validateRequest({ params: taskParamsSchema }),
  handlers.listTaskEntries
);

router.get(
  '/tasks/:taskId/time-summary',
  ...member,
  validateRequest({ params: taskParamsSchema }),
  handlers.getTaskSummary
);

router.get(
  '/projects/:projectId/time-summary',
  ...member,
  validateRequest({ params: projectParamsSchema }),
  handlers.getProjectSummary
);

router.post(
  '/time-entries/:entryId/stop',
  ...member,
  validateRequest({ params: entryParamsSchema }),
  handlers.stopTimer
);

router.patch(
  '/time-entries/:entryId',
  ...member,
  validateRequest({ params: entryParamsSchema, body: updateEntrySchema }),
  handlers.updateEntry
);

router.delete(
  '/time-entries/:entryId',
  ...member,
  validateRequest({ params: entryParamsSchema }),
  handlers.deleteEntry
);

export default router;
