import { z } from 'zod';

const uuid = z.string().uuid();

export const taskCommentParamsSchema = z.object({
  taskId: uuid,
  projectId: uuid.optional(),
});

export const commentIdParamsSchema = z.object({
  commentId: uuid,
});

export const createCommentSchema = z.object({
  content: z.string().trim().min(1).max(2000),
}).strict();

export const editCommentSchema = createCommentSchema;

export const commentQuerySchema = z.object({
  organizationId: uuid.optional(),
  page: z.string().optional(),
  limit: z.string().optional(),
}).strict();

export const commentMutationQuerySchema = z.object({
  organizationId: uuid.optional(),
}).strict();
