import { describe, expect, it } from 'vitest';
import { MAX_FILE_SIZE_BYTES } from './constants.js';
import { formatBytes, validateImportFile } from './file-validation.js';

function file(name, content = 'Title\nTask\n', type = 'text/csv') {
  return new File([content], name, { type });
}

describe('validateImportFile', () => {
  it('requires a file', () => {
    expect(validateImportFile(null)).toEqual({ valid: false, error: 'Choose a CSV or TSV file to import.' });
  });

  it('accepts CSV and TSV files', () => {
    expect(validateImportFile(file('tasks.csv'))).toEqual({ valid: true });
    expect(validateImportFile(file('tasks.tsv', 'Title\nTask\n', 'text/tab-separated-values'))).toEqual({ valid: true });
  });

  it('rejects unsupported extensions and content types', () => {
    expect(validateImportFile(file('tasks.pdf', 'x', 'application/pdf')).error).toMatch(/Unsupported file type/);
    expect(validateImportFile(file('tasks.csv', 'x', 'application/pdf')).error).toMatch(/Unsupported file content type/);
  });

  it('rejects empty and oversized files', () => {
    expect(validateImportFile(file('empty.csv', '')).error).toMatch(/empty/i);

    const oversized = new File([new Uint8Array(MAX_FILE_SIZE_BYTES + 1)], 'big.csv', { type: 'text/csv' });
    expect(validateImportFile(oversized).error).toMatch(/maximum size/i);
  });

  it('formats byte sizes for messages', () => {
    expect(formatBytes(0)).toBe('0 B');
    expect(formatBytes(1536)).toBe('1.5 KB');
    expect(formatBytes(MAX_FILE_SIZE_BYTES)).toBe('1.0 MB');
  });
});
