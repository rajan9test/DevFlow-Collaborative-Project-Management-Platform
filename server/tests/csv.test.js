import test from 'node:test';
import assert from 'node:assert/strict';
import { detectDelimiter, parseCsvText } from '../src/utils/csv.js';

test('parseCsvText handles BOM, quoted commas, escaped quotes, newlines and CRLF', () => {
  const csv = '\uFEFFTitle,Description\r\n"Fix login, again","Line one\nLine two"\r\n"Say ""hello""",Plain\r\n';
  const result = parseCsvText(csv);

  assert.deepEqual(result.headers, ['Title', 'Description']);
  assert.equal(result.delimiter, ',');
  assert.deepEqual(result.rows, [
    ['Fix login, again', 'Line one\nLine two'],
    ['Say "hello"', 'Plain'],
  ]);
});

test('parseCsvText detects tab and semicolon delimiters', () => {
  const tsv = parseCsvText('Title\tStatus\nTask A\tTODO\n');
  assert.equal(tsv.delimiter, '\t');
  assert.deepEqual(tsv.rows, [['Task A', 'TODO']]);

  const semicolon = parseCsvText('Title;Priority\nTask B;HIGH\n');
  assert.equal(semicolon.delimiter, ';');
  assert.deepEqual(semicolon.rows, [['Task B', 'HIGH']]);
});

test('parseCsvText trims headers and drops fully blank data rows', () => {
  const result = parseCsvText(' Title , Status \nTask A,TODO\n,,\n   ,   \nTask B,DONE\n');
  assert.deepEqual(result.headers, ['Title', 'Status']);
  assert.deepEqual(result.rows, [
    ['Task A', 'TODO'],
    ['Task B', 'DONE'],
  ]);
  assert.deepEqual(result.rowNumbers, [2, 5]);
});

test('parseCsvText rejects empty files, empty headers, duplicate headers and unterminated quotes', () => {
  assert.throws(() => parseCsvText('   \n'), (error) => error.code === 'EMPTY_FILE');
  assert.throws(() => parseCsvText('Title,,Status\nA,B,C\n'), (error) => error.code === 'EMPTY_HEADER');
  assert.throws(() => parseCsvText('Title,title\nA,B\n'), (error) => error.code === 'DUPLICATE_HEADER');
  assert.throws(() => parseCsvText('Title\n"unterminated\n'), /unterminated quoted value/i);
});

test('detectDelimiter picks the delimiter that appears most in the header row', () => {
  assert.equal(detectDelimiter('a,b,c\n1,2,3'), ',');
  assert.equal(detectDelimiter('a\tb\tc\n1\t2\t3'), '\t');
});
