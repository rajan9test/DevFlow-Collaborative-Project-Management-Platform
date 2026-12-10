
import { z } from 'zod';

const DATE_PATTERN = /^\d{4}-\d{2}-\d{2}$/;

function isValidDate(value) {
  if (!DATE_PATTERN.test(value)) return false;

  const [year, month, day] = value.split('-').map(Number);
  const date = new Date(Date.UTC(year, month - 1, day));

  return date.getUTCFullYear() === year &&
    date.getUTCMonth() === month - 1 &&
    date.getUTCDate() === day;
}

function isValidTimezone(value) {
  try {
    new Intl.DateTimeFormat('en-US', { timeZone: value });
    return true;
  } catch {
    return false;
  }
}

export const calendarQuerySchema = z.object({
  from: z.string()
    .regex(DATE_PATTERN, 'from must use YYYY-MM-DD format')
    .refine(isValidDate, 'from must be a valid calendar date'),

  to: z.string()
    .regex(DATE_PATTERN, 'to must use YYYY-MM-DD format')
    .refine(isValidDate, 'to must be a valid calendar date'),

  timezone: z.string()
    .min(1, 'Timezone is required')
    .refine(isValidTimezone, 'Invalid IANA timezone'),

  page: z.coerce.number()
    .int('Page must be an integer')
    .positive('Page must be greater than zero')
    .default(1),

  limit: z.coerce.number()
    .int('Limit must be an integer')
    .positive('Limit must be greater than zero')
    .max(100, 'Limit cannot exceed 100')
    .default(20),
}).strict().refine(
  (data) => data.from <= data.to,
  {
    message: 'from must be earlier than or equal to to',
    path: ['from'],
  }
);
