import { z } from 'zod';

export const memberRoleParamsSchema = z.object({
  organizationId: z.string().uuid('organizationId must be a valid UUID'),
  memberId: z.string().uuid('memberId must be a valid UUID'),
}).strict();

export const updateMemberRoleBodySchema = z.object({
  role: z.enum(['OWNER', 'ADMIN', 'MEMBER']),
}).strict();
