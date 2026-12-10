import { describe, expect, it } from 'vitest';
import { detectDelimiter, parseCsv } from './csv.js';

describe('parseCsv', () => {
  it('parses quoted values, escaped quotes, embedded newlines and CRLF', () => {
    const result = parseCsv('\uFEFFTitle,Description\r\n"Fix login, again","Line one\nLine two"\r\n"Say ""hello""",Plain\r\n');

    expect(result.headers).toEqual(['Title', 'Description']);
    expect(result.rows).toEqual([
      ['Fix login, again', 'Line one\nLine two'],
      ['Say "hello"', 'Plain'],
    ]);
  });

  it('detects tab and semicolon delimiters', () => {
    expect(detectDelimiter('a\tb\tc')).toBe('\t');
    expect(parseCsv('Title;Status\nA;TODO\n').rows).toEqual([['A', 'TODO']]);
  });

  it('drops blank rows and trims headers', () => {
    const result = parseCsv(' Title , Status \nA,TODO\n,,\nB,DONE\n');
    expect(result.headers).toEqual(['Title', 'Status']);
    expect(result.rows).toEqual([
      ['A', 'TODO'],
      ['B', 'DONE'],
    ]);
  });

  it('rejects empty files, duplicate headers and unterminated quotes', () => {
    expect(() => parseCsv('   ')).toThrow(/empty/i);
    expect(() => parseCsv('Title,title\nA,B\n')).toThrow(/more than once/i);
    expect(() => parseCsv('Title\n"unterminated\n')).toThrow(/unterminated/i);
  });
});
