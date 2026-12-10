import { z } from 'zod';

export const DEACTIVATION_CONFIRMATION = 'DEACTIVATE';

/** Body for POST /api/users/me/deactivate. The user must type the exact phrase. */
export const deactivateAccountSchema = z
  .object({
    confirmation: z.literal(DEACTIVATION_CONFIRMATION, {
      errorMap: () => ({ message: `confirmation must be exactly "${DEACTIVATION_CONFIRMATION}"` }),
    }),
  })
  .strict();
