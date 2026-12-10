import { z } from 'zod';

export const MAX_COMMENT_LENGTH = 5000;

export const organizationParamSchema = z.object({
  organizationId: z.string().uuid('Invalid organization ID')
});

export const parseMentionsBodySchema = z
  .object({
    text: z
      .string({
        required_error: 'Comment text is required',
        invalid_type_error: 'Comment text must be a string'
      })
      .max(MAX_COMMENT_LENGTH, `Comment text must not exceed ${MAX_COMMENT_LENGTH} characters`)
      .refine((value) => value.trim().length > 0, {
        message: 'Comment text cannot be empty'
      })
  })
  .strict('Unexpected fields in request body; organization context cannot be supplied in the body');
