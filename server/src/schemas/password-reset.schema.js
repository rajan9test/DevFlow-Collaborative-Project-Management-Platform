import { z } from 'zod';

export const passwordResetRequestSchema = z
  .object({
    email: z.string().trim().email().max(254).transform((email) => email.toLowerCase()),
  })
  .strict();

export const passwordResetConfirmationSchema = z
  .object({
    token: z.string().regex(/^[A-Za-z0-9_-]{43}$/),
    newPassword: z
      .string()
      .min(12)
      .max(128)
      .regex(/[a-z]/, 'Must contain a lowercase letter')
      .regex(/[A-Z]/, 'Must contain an uppercase letter')
      .regex(/[0-9]/, 'Must contain a number')
      .regex(/[^A-Za-z0-9]/, 'Must contain a symbol')
      .refine(
        (password) => Buffer.byteLength(password, 'utf8') <= 72,
        'Password exceeds the supported byte length',
      ),
  })
  .strict();
