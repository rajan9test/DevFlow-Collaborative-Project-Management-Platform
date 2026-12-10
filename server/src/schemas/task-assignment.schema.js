import { z } from 'zod';

export const taskAssignmentBodySchema = z.object({
  assigneeId: z.string().uuid('assigneeId must be a valid user UUID').nullable(),
}).strict('Unexpected fields in request body');
