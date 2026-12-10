import { z } from 'zod';

const requestSchema = z.object({
  email: z.string().trim().email().max(254).transform((email) => email.toLowerCase())
}).strict();

const confirmationSchema = z.object({
  token: z.string().regex(/^[A-Za-z0-9_-]{43}$/),
  newPassword: z.string()
    .min(12)
    .max(128)
    .regex(/[a-z]/, 'Must contain a lowercase letter')
    .regex(/[A-Z]/, 'Must contain an uppercase letter')
    .regex(/[0-9]/, 'Must contain a number')
    .regex(/[^A-Za-z0-9]/, 'Must contain a symbol')
    .refine((password) => Buffer.byteLength(password, 'utf8') <= 72, 'Password exceeds the supported byte length')
}).strict();

function validate(schema) {
  return (req, res, next) => {
    const result = schema.safeParse(req.body);
    if (!result.success) {
      return res.status(400).json({
        success: false,
        message: 'Invalid request',
        errors: result.error.issues.map(({ path, message }) => ({ field: path.join('.'), message }))
      });
    }
    req.body = result.data;
    return next();
  };
}

export const validatePasswordResetRequest = validate(requestSchema);
export const validatePasswordResetConfirmation = validate(confirmationSchema);
