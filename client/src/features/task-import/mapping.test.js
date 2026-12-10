import { describe, expect, it } from 'vitest';
import { suggestMapping, validateMapping } from './mapping.js';

describe('suggestMapping', () => {
  it('matches common header aliases without reusing a column', () => {
    const mapping = suggestMapping(['Task Title', 'Notes', 'State', 'Priority', 'Deadline']);
    expect(mapping).toEqual({
      title: 'Task Title',
      description: 'Notes',
      status: 'State',
      priority: 'Priority',
      dueDate: 'Deadline',
    });
  });

  it('leaves unknown columns unmapped', () => {
    expect(suggestMapping(['Owner', 'Sprint'])).toEqual({});
  });
});

describe('validateMapping', () => {
  it('requires a title mapping', () => {
    expect(validateMapping({ status: 'Status' })).toEqual([
      expect.objectContaining({ field: 'title', code: 'REQUIRED_MAPPING' }),
    ]);
  });

  it('reports duplicate source columns', () => {
    const errors = validateMapping({ title: 'Title', description: 'Title' });
    expect(errors).toEqual([expect.objectContaining({ field: 'description', code: 'DUPLICATE_COLUMN' })]);
  });

  it('accepts a valid mapping', () => {
    expect(validateMapping({ title: 'Title', priority: 'Priority' })).toEqual([]);
  });
});
