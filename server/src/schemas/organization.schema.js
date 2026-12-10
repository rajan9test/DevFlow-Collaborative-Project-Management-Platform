import { z } from 'zod';

export const SAFE_SETTING_KEYS = Object.freeze([
  'description',
  'timezone',
  'defaultProjectVisibility',
  'defaultTaskPriority',
  'allowMemberProjectCreate',
  'allowMemberInvites',
  'requireTaskDueDate',
]);

export const DEFAULT_SAFE_SETTINGS = Object.freeze({
  description: null,
  timezone: 'UTC',
  defaultProjectVisibility: 'ORGANIZATION',
  defaultTaskPriority: 'MEDIUM',
  allowMemberProjectCreate: true,
  allowMemberInvites: false,
  requireTaskDueDate: false,
});

function isValidTimeZone(value) {
  try {
    new Intl.DateTimeFormat('en-US', { timeZone: value });
    return true;
  } catch {
    return false;
  }
}

export const organizationIdParamSchema = z.object({
  organizationId: z.string().uuid('organizationId must be a valid UUID'),
});

export const safeOrganizationSettingsSchema = z.object({
  description: z.string().trim().max(500).nullable().optional(),
  timezone: z.string().trim().min(1).max(64).refine(isValidTimeZone, 'timezone must be a valid IANA time zone').optional(),
  defaultProjectVisibility: z.enum(['PRIVATE', 'ORGANIZATION']).optional(),
  defaultTaskPriority: z.enum(['LOW', 'MEDIUM', 'HIGH', 'URGENT']).optional(),
  allowMemberProjectCreate: z.boolean().optional(),
  allowMemberInvites: z.boolean().optional(),
  requireTaskDueDate: z.boolean().optional(),
}).strict().refine(
  (settings) => Object.keys(settings).length > 0,
  'settings must include at least one safe setting to update',
);

export const updateOrganizationSchema = z.object({
  name: z.string().trim().min(2).max(100)
    .refine((value) => !/[\\r\\n\\0]/.test(value), 'name cannot contain control characters')
    .optional(),
  settings: safeOrganizationSettingsSchema.optional(),
}).strict().refine(
  (payload) => payload.name !== undefined || payload.settings !== undefined,
  'At least one updatable field (name or settings) must be provided',
);
