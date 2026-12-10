import { z } from 'zod';

const hexColorSchema = z
  .string()
  .trim()
  .regex(/^#[0-9a-fA-F]{6}$/, 'Color must be a 6-digit hex code like #7397ff');

export const listLabelsSchema = {
  query: z.object({
    projectId: z.string().min(1).optional()
  })
};

export const createLabelSchema = {
  body: z.object({
    name: z.string().trim().min(1, 'Label name is required').max(32, 'Label name must be at most 32 characters'),
    color: hexColorSchema.optional(),
    projectId: z.string().min(1).optional()
  })
};

export const updateLabelSchema = {
  params: z.object({
    id: z.string().min(1)
  }),
  body: z
    .object({
      name: z.string().trim().min(1, 'Label name cannot be empty').max(32, 'Label name must be at most 32 characters').optional(),
      color: hexColorSchema.optional()
    })
    .refine((data) => data.name !== undefined || data.color !== undefined, {
      message: 'Provide at least one field to update'
    })
};

export const labelIdParamSchema = {
  params: z.object({
    id: z.string().min(1)
  })
};
