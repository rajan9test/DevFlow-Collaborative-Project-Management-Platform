
import test from 'node:test';
import assert from 'node:assert/strict';
import {
  escapeCsvCell,
  toCsvRow,
} from '../src/utils/csv.js';

test('handles normal text', () => {
  assert.equal(escapeCsvCell('Task One'), '"Task One"');
});

test('handles null and undefined', () => {
  assert.equal(escapeCsvCell(null), '""');
  assert.equal(escapeCsvCell(undefined), '""');
});

test('handles commas', () => {
  assert.equal(escapeCsvCell('Hello, World'), '"Hello, World"');
});

test('escapes double quotes', () => {
  assert.equal(
    escapeCsvCell('Fix "login" bug'),
    '"Fix ""login"" bug"'
  );
});

test('neutralizes spreadsheet formulas', () => {
  const values = [
    '=SUM(1,2)',
    '+100',
    '-100',
    '@SUM(A1)',
    '  =1+1',
    '\tHello',
    '\rHello',
    '\nHello',
    '＝1+1',
  ];

  for (const value of values) {
    assert.equal(escapeCsvCell(value), `" '${value}"`.replace('" ', '"'));
  }
});

test('handles multiline text', () => {
  assert.equal(
    escapeCsvCell('Line 1\nLine 2'),
    '"Line 1\nLine 2"'
  );
});

test('formats dates', () => {
  const date = new Date('2026-12-10T00:00:00Z');
  assert.equal(
    escapeCsvCell(date),
    '"2026-12-10T00:00:00.000Z"'
  );
});

test('generates a complete CSV row', () => {
  assert.equal(
    toCsvRow(['Task One', 'TODO', 'HIGH']),
    '"Task One","TODO","HIGH"\r\n'
  );
});
