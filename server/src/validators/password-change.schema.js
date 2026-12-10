import { z } from 'zod';

const MAX_BCRYPT_BYTES = 72;

export const passwordChangeSchema = z.object({
  currentPassword: z.string().min(1).max(1024),
  newPassword: z.string()
    .min(12, 'New password must be at least 12 characters')
    .refine((password) => Buffer.byteLength(password, 'utf8') <= MAX_BCRYPT_BYTES, {
      message: 'New password must be at most 72 UTF-8 bytes'
    })
}).strict();

export function validatePasswordChange(req, res, next) {
  const result = passwordChangeSchema.safeParse(req.body);

  if (!result.success) {
    return res.status(400).json({
      success: false,
      message: 'Invalid password change request'
    });
  }

  req.body = result.data;
  return next();
}
