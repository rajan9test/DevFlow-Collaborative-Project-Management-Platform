
import { z } from 'zod';

export const ALLOWED_EXPORT_FIELDS = Object.freeze([
  'id',
  'title',
  'description',
  'status',
  'priority',
  'dueDate',
  'createdAt',
  'updatedAt',
]);

export const DEFAULT_EXPORT_FIELDS = Object.freeze([
  'title',
  'description',
  'status',
  'priority',
  'dueDate',
]);

export const exportParamsSchema = z.object({
  projectId: z.string().uuid(),
}).strict();

export const exportQuerySchema = z.object({
  fields: z.string()
    .transform((value) =>
      value.split(',').map((field) => field.trim())
    )
    .pipe(
      z.array(z.enum(ALLOWED_EXPORT_FIELDS))
        .min(1)
        .max(ALLOWED_EXPORT_FIELDS.length)
        .refine(
          (fields) => new Set(fields).size === fields.length,
          'Duplicate export fields are not allowed'
        )
    )
    .optional()
    .transform((fields) =>
      fields ?? [...DEFAULT_EXPORT_FIELDS]
    ),

  status: z.string().trim().min(1).max(50).optional(),

  priority: z.string().trim().min(1).max(50).optional(),

  assigneeId: z.string().uuid().optional(),

}).strict();

