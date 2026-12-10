import { z } from 'zod';

const uuid = z.string().uuid();
const projectStatus = z.enum(['ACTIVE', 'ARCHIVED', 'ON_HOLD', 'COMPLETED']);

export const projectParamsSchema = z.object({
  organizationId: uuid,
  projectId: uuid,
}).strict();

export const organizationParamsSchema = z.object({
  organizationId: uuid,
}).strict();

export const projectListQuerySchema = z.object({
  page: z.coerce.number().int().min(1).optional(),
  limit: z.coerce.number().int().min(1).max(100).optional(),
  status: projectStatus.optional(),
}).strict();
