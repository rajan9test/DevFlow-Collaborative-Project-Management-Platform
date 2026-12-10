import { describe, expect, it } from 'vitest';
import {
  filterTaskActivities,
  formatActivityDate,
  getActivitySummary,
  getActorName,
  hasMoreActivityPages,
  sortActivities,
} from './activityTimeline.utils.js';

describe('activity timeline utilities', () => {
  it('sorts events newest first and uses id as a stable tie breaker', () => {
    const events = [
      { id: 'a', createdAt: '2026-12-10T10:00:00.000Z' },
      { id: 'c', createdAt: '2026-12-10T11:00:00.000Z' },
      { id: 'b', createdAt: '2026-12-10T10:00:00.000Z' },
    ];
    expect(sortActivities(events).map((event) => event.id)).toEqual(['c', 'b', 'a']);
  });

  it('filters the project feed to the requested task only', () => {
    const events = [
      { id: '1', entityType: 'TASK', entityId: 'task-1' },
      { id: '2', entityType: 'TASK', entityId: 'task-2' },
      { id: '3', entityType: 'PROJECT', entityId: 'task-1' },
    ];
    expect(filterTaskActivities(events, 'task-1').map((event) => event.id)).toEqual(['1']);
  });

  it('determines whether another activity page is available', () => {
    expect(hasMoreActivityPages({ totalPages: 3 }, 2)).toBe(true);
    expect(hasMoreActivityPages({ totalPages: 3 }, 3)).toBe(false);
  });

  it('renders known task event variants using safe summaries', () => {
    expect(getActivitySummary({ action: 'TASK_CREATED' })).toBe('created this task');
    expect(getActivitySummary({ action: 'TASK_UPDATED' })).toBe('updated this task');
    expect(getActivitySummary({ action: 'TASK_ASSIGNED' })).toBe('changed the task assignment');
    expect(getActivitySummary({
      action: 'TASK_STATUS_CHANGED',
      metadata: { oldStatus: 'TODO', newStatus: 'DONE', internalSecret: 'hidden' },
    })).toBe('changed status from TODO to DONE');
    expect(getActivitySummary({
      action: 'TASK_COMMENTED',
      metadata: { commentPreview: 'Looks good', privateToken: 'hidden' },
    })).toBe('commented: “Looks good”');
  });

  it('renders deleted and deactivated actors safely', () => {
    expect(getActorName(null)).toBe('Former or unavailable member');
    expect(getActorName({ name: '  ' })).toBe('Former or unavailable member');
    expect(getActorName({ name: 'Former user', isActive: false })).toBe('Former or unavailable member');
    expect(getActorName({ name: 'Former user', deletedAt: '2026-12-01' })).toBe('Former or unavailable member');
    expect(getActorName({ name: 'Asha', isActive: true })).toBe('Asha');
  });

  it('formats valid timestamps locally and handles invalid values', () => {
    expect(formatActivityDate('not-a-date').label).toBe('Date unavailable');
    expect(formatActivityDate('2026-12-10T10:00:00.000Z').dateTime).toBe('2026-12-10T10:00:00.000Z');
  });
});
