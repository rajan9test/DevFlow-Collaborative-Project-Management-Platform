import { formatDateTime } from '../../utils/dateTime.js';
import { isValidLocale, isValidTimeZone } from '../../utils/preferences.js';

const STATUS_LABELS = {
  TODO: 'To Do',
  IN_PROGRESS: 'In Progress',
  IN_REVIEW: 'In Review',
  DONE: 'Done',
  BLOCKED: 'Blocked'
};

const FIELD_LABELS = {
  title: 'title',
  description: 'description',
  priority: 'priority',
  dueDate: 'due date',
  status: 'status',
  assigneeId: 'assignee'
};

function formatStatusLabel(value) {
  if (typeof value !== 'string' || !value.trim()) return 'unknown';
  const normalized = value.trim().toUpperCase();
  return STATUS_LABELS[normalized] || value.trim().replace(/_/g, ' ').toLowerCase();
}

/**
 * Filters a project-scoped activity feed to events belonging to `taskId`.
 */
export function filterEventsByTask(events = [], taskId) {
  if (!Array.isArray(events)) return [];
  if (typeof taskId !== 'string' || !taskId.trim()) return events;

  const target = taskId.trim();
  return events.filter((event) => {
    if (!event || typeof event !== 'object') return false;
    if (event.taskId === target) return true;
    if (event.entityId === target && (!event.entityType || String(event.entityType).toUpperCase() === 'TASK')) {
      return true;
    }
    return false;
  });
}

/**
 * Safely resolves a display name for an activity actor without exposing
 * internal identifiers or crashing on deleted/deactivated accounts.
 */
export function formatActorName(actor) {
  if (!actor || typeof actor !== 'object') {
    return 'Former user';
  }

  if (actor.isDeleted) {
    return 'Former user';
  }

  if (actor.isActive === false || actor.deactivatedAt) {
    return 'Deactivated user';
  }

  const name = typeof actor.name === 'string' ? actor.name.trim() : '';
  return name || 'Former user';
}

export function getActorInitials(actorName) {
  const parts = String(actorName || '')
    .trim()
    .split(/\s+/)
    .filter(Boolean);

  if (parts.length === 0) return '?';
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase();
}

/**
 * Formats an activity event into a safe, human-readable summary without
 * exposing raw internal metadata, tokens, or database identifiers.
 */
export function formatActivitySummary(event) {
  if (!event || typeof event !== 'object') {
    return 'updated this task';
  }

  const action = typeof event.action === 'string' ? event.action.trim().toUpperCase() : '';
  const metadata = event.metadata && typeof event.metadata === 'object' ? event.metadata : {};

  switch (action) {
    case 'TASK_CREATED':
    case 'CREATED':
      return 'created this task';

    case 'STATUS_CHANGED': {
      const from = formatStatusLabel(metadata.fromStatus ?? metadata.from);
      const to = formatStatusLabel(metadata.toStatus ?? metadata.to);
      if (metadata.fromStatus || metadata.from || metadata.toStatus || metadata.to) {
        return `changed status from ${from} to ${to}`;
      }
      return 'changed task status';
    }

    case 'TASK_ASSIGNED':
    case 'ASSIGNED': {
      if (metadata.assignee === null || metadata.unassigned) {
        return 'unassigned this task';
      }
      if (metadata.assignee && typeof metadata.assignee === 'object') {
        return `assigned this task to ${formatActorName(metadata.assignee)}`;
      }
      if (typeof metadata.assigneeName === 'string' && metadata.assigneeName.trim()) {
        return `assigned this task to ${metadata.assigneeName.trim()}`;
      }
      return 'updated task assignment';
    }

    case 'TASK_UNASSIGNED':
    case 'UNASSIGNED':
      return 'unassigned this task';

    case 'COMMENT_ADDED':
    case 'COMMENTED':
      return 'commented on this task';

    case 'TASK_UPDATED':
    case 'UPDATED': {
      if (Array.isArray(metadata.fields) && metadata.fields.length > 0) {
        const safeFields = metadata.fields
          .map((field) => FIELD_LABELS[field] || null)
          .filter(Boolean);
        if (safeFields.length > 0) {
          return `updated ${safeFields.join(', ')}`;
        }
      }
      return 'updated task details';
    }

    default:
      return typeof event.summary === 'string' && event.summary.trim()
        ? event.summary.trim()
        : 'updated this task';
  }
}

/**
 * Formats an ISO timestamp for localized UI display and accessible screen-reader labels.
 */
export function formatActivityTimestamp(timestamp, localeOrPreferences) {
  if (!timestamp) {
    return {
      iso: '',
      display: 'Unknown time',
      ariaLabel: 'Activity time unavailable'
    };
  }

  const date = new Date(timestamp);
  if (Number.isNaN(date.getTime())) {
    return {
      iso: '',
      display: 'Unknown time',
      ariaLabel: 'Activity time unavailable'
    };
  }

  const preferences =
    localeOrPreferences && typeof localeOrPreferences === 'object'
      ? localeOrPreferences
      : { locale: localeOrPreferences };

  const safeLocale = isValidLocale(preferences.locale) ? preferences.locale : undefined;
  const safeTimeZone = isValidTimeZone(preferences.timeZone) ? preferences.timeZone : undefined;

  const display =
    preferences.locale || preferences.timeZone || preferences.dateFormat
      ? formatDateTime(date, {
          locale: safeLocale || 'en-US',
          dateFormat: preferences.dateFormat || 'locale',
          timeZone: safeTimeZone || 'UTC',
        })
      : new Intl.DateTimeFormat(undefined, {
          dateStyle: 'medium',
          timeStyle: 'short',
        }).format(date);

  const fullLabel = new Intl.DateTimeFormat(safeLocale, {
    dateStyle: 'full',
    timeStyle: 'short',
    ...(safeTimeZone ? { timeZone: safeTimeZone } : {}),
  }).format(date);

  return {
    iso: date.toISOString(),
    display,
    ariaLabel: `Occurred on ${fullLabel}`
  };
}

/**
 * Orders activity events deterministically in chronological order (oldest first)
 * with an id tie-breaker, and deduplicates by id.
 */
export function mergeChronologicalEvents(existingEvents = [], incomingEvents = []) {
  const byId = new Map();

  for (const event of [...existingEvents, ...incomingEvents]) {
    if (event && event.id) {
      byId.set(event.id, event);
    }
  }

  return Array.from(byId.values()).sort((a, b) => {
    const timeA = new Date(a.createdAt || 0).getTime();
    const timeB = new Date(b.createdAt || 0).getTime();
    const safeA = Number.isNaN(timeA) ? 0 : timeA;
    const safeB = Number.isNaN(timeB) ? 0 : timeB;

    if (safeA !== safeB) return safeA - safeB;
    return String(a.id).localeCompare(String(b.id));
  });
}
