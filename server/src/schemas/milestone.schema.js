import { z } from 'zod';

const uuid = z.string().uuid();
const dateOnly = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/, 'dueDate must be YYYY-MM-DD')
  .refine((value) => {
    const [year, month, day] = value.split('-').map(Number);
    if (year < 1) return false;

    const date = new Date(0);
    date.setUTCFullYear(year, month - 1, day);
    return (
      date.getUTCFullYear() === year &&
      date.getUTCMonth() === month - 1 &&
      date.getUTCDate() === day
    );
  }, 'dueDate must be a valid calendar date');

export const milestoneProjectParamsSchema = z
  .object({
    projectId: uuid,
  })
  .strict();

export const milestoneParamsSchema = z
  .object({
    projectId: uuid,
    milestoneId: uuid,
  })
  .strict();

export const milestoneListQuerySchema = z
  .object({
    page: z.coerce.number().int().min(1).optional(),
    limit: z.coerce.number().int().min(1).max(100).optional(),
  })
  .strict();

const milestoneFields = {
  title: z.string().trim().min(1).max(200),
  description: z.string().trim().max(2000).nullable(),
  dueDate: dateOnly,
  status: z.enum(['UPCOMING', 'IN_PROGRESS', 'COMPLETED']),
};

export const createMilestoneBodySchema = z
  .object({
    title: milestoneFields.title,
    description: milestoneFields.description.optional(),
    dueDate: milestoneFields.dueDate,
    status: milestoneFields.status.optional(),
  })
  .strict();

export const updateMilestoneBodySchema = z
  .object({
    title: milestoneFields.title.optional(),
    description: milestoneFields.description.optional(),
    dueDate: milestoneFields.dueDate.optional(),
    status: milestoneFields.status.optional(),
  })
  .strict()
  .refine((body) => Object.keys(body).length > 0, 'At least one milestone field must be provided');
