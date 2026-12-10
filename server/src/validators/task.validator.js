import { z } from 'zod';

export const TASK_STATUSES = ['TODO', 'IN_PROGRESS', 'IN_REVIEW', 'DONE'];
export const TASK_PRIORITIES = ['LOW', 'MEDIUM', 'HIGH', 'URGENT'];

const labelIdsSchema = z.array(z.string().min(1)).max(20);

export const listTasksSchema = {
  query: z.object({
    projectId: z.string().min(1).optional(),
    status: z.enum(TASK_STATUSES).optional(),
    priority: z.enum(TASK_PRIORITIES).optional(),
    labelId: z.string().min(1).optional(),
    search: z.string().trim().max(120).optional(),
    page: z.coerce.number().int().min(1).default(1),
    limit: z.coerce.number().int().min(1).max(100).default(50)
  })
};

export const taskIdParamSchema = {
  params: z.object({
    id: z.string().min(1)
  })
};

export const createTaskSchema = {
  body: z.object({
    projectId: z.string().min(1).optional(),
    title: z.string().trim().min(1, 'Task title is required').max(140, 'Task title must be at most 140 characters'),
    description: z.string().trim().max(2000).optional().nullable(),
    status: z.enum(TASK_STATUSES).default('TODO'),
    priority: z.enum(TASK_PRIORITIES).default('MEDIUM'),
    dueDate: z.string().datetime({ offset: true }).or(z.string().regex(/^\d{4}-\d{2}-\d{2}$/)).optional().nullable(),
    labelIds: labelIdsSchema.default([])
  })
};

export const updateTaskSchema = {
  params: z.object({
    id: z.string().min(1)
  }),
  body: z
    .object({
      title: z.string().trim().min(1, 'Task title cannot be empty').max(140).optional(),
      description: z.string().trim().max(2000).optional().nullable(),
      status: z.enum(TASK_STATUSES).optional(),
      priority: z.enum(TASK_PRIORITIES).optional(),
      dueDate: z.string().datetime({ offset: true }).or(z.string().regex(/^\d{4}-\d{2}-\d{2}$/)).optional().nullable(),
      labelIds: labelIdsSchema.optional()
    })
    .refine((data) => Object.keys(data).length > 0, {
      message: 'Provide at least one field to update'
    })
};

export const setTaskLabelsSchema = {
  params: z.object({
    id: z.string().min(1)
  }),
  body: z.object({
    labelIds: labelIdsSchema
  })
};

export const addTaskLabelsSchema = {
  params: z.object({
    id: z.string().min(1)
  }),
  body: z
    .object({
      labelId: z.string().min(1).optional(),
      labelIds: labelIdsSchema.optional()
    })
    .refine((data) => Boolean(data.labelId || (data.labelIds && data.labelIds.length > 0)), {
      message: 'Provide labelId or labelIds'
    })
};

export const removeTaskLabelParamSchema = {
  params: z.object({
    id: z.string().min(1),
    labelId: z.string().min(1)
  })
};
