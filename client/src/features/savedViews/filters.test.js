import { describe, expect, it } from 'vitest';
import { readFilters, sameFilters, validateFilters, writeFilters } from './filters.js';

describe('saved-view filter codec', () => {
  it('replaces all active filters and preserves unrelated URL state', () => {
    const params = writeFilters('TASK', new URLSearchParams('status=TODO&priority=LOW&page=3&tab=board'), { status: 'DONE' });
    expect(params.toString()).toBe('tab=board&status=DONE');
  });
  it('round trips all task and project filters', () => {
    const task = { status: 'TODO', priority: 'HIGH', assigneeId: '00000000-0000-4000-8000-000000000001', projectId: '00000000-0000-4000-8000-000000000002' };
    const project = { status: 'ACTIVE', search: 'R&D + UI' };
    for (const [scope, filters] of [['TASK', task], ['PROJECT', project]]) {
      expect(readFilters(scope, writeFilters(scope, new URLSearchParams(), filters))).toEqual({ valid: true, filters, invalid: [] });
    }
  });
  it('rejects unknown, malformed, cross-scope and obsolete filters atomically', () => {
    for (const filters of [null, [], { status: 'OLD' }, { priority: 'HIGH', unknown: 'x' }, { assigneeId: 'bad' }, { search: 'x' }, { status: 1 }]) {
      expect(validateFilters('TASK', filters).valid).toBe(false);
      expect(() => writeFilters('TASK', new URLSearchParams('status=TODO'), filters)).toThrow();
    }
  });
  it('reports malformed and duplicate URL values', () => {
    expect(readFilters('TASK', new URLSearchParams('status=OLD&priority=HIGH&priority=LOW')).valid).toBe(false);
  });
  it('uses the canonical task statuses and priorities', () => {
    expect(validateFilters('TASK', { status: 'IN_REVIEW', priority: 'URGENT' }).valid).toBe(true);
    expect(validateFilters('TASK', { status: 'BLOCKED' }).valid).toBe(true);
    expect(validateFilters('TASK', { status: 'REVIEW' }).valid).toBe(false);
    expect(validateFilters('PROJECT', { status: 'ON_HOLD' }).valid).toBe(true);
  });
  it('compares filter objects independently of key order', () => {
    expect(sameFilters({ priority: 'HIGH', status: 'TODO' }, { status: 'TODO', priority: 'HIGH' })).toBe(true);
    expect(sameFilters({}, { status: 'TODO' })).toBe(false);
  });
});
