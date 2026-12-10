import { z } from 'zod';

export const organizationParamSchema = z.object({
  organizationId: z.string().uuid('Invalid organization ID'),
});

export const parseMentionsBodySchema = z.object({
  text: z
    .string({
      required_error: 'Comment text is required',
      invalid_type_error: 'Comment text must be a string',
    })
    .max(5000, 'Comment text must not exceed 5000 characters')
    .refine((value) => value.trim().length > 0, 'Comment text cannot be empty'),
}).strict('Unexpected fields in request body; organization context cannot be supplied in the body');
