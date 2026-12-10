/**
 * Small dependency-free CSV/TSV parser used by the task import workflow.
 *
 * It intentionally implements only what the importer needs: quoted fields,
 * escaped quotes ("") and CRLF/LF/CR line endings. Invalid input raises a
 * CsvError with a stable `code` so callers can turn it into a 400 response.
 */

const CANDIDATE_DELIMITERS = [',', '\t', ';'];

export class CsvError extends Error {
  constructor(message, code = 'INVALID_CSV') {
    super(message);
    this.name = 'CsvError';
    this.code = code;
    this.statusCode = 400;
  }
}

function countOutsideQuotes(line, delimiter) {
  let count = 0;
  let inQuotes = false;

  for (let index = 0; index < line.length; index += 1) {
    const character = line[index];

    if (character === '"') {
      if (inQuotes && line[index + 1] === '"') {
        index += 1;
      } else {
        inQuotes = !inQuotes;
      }
    } else if (character === delimiter && !inQuotes) {
      count += 1;
    }
  }

  return count;
}

export function detectDelimiter(text) {
  const firstLine = String(text).replace(/^\uFEFF/, '').split(/\r\n|\n|\r/, 1)[0] || '';
  let best = ',';
  let bestCount = -1;

  for (const delimiter of CANDIDATE_DELIMITERS) {
    const count = countOutsideQuotes(firstLine, delimiter);
    if (count > bestCount) {
      bestCount = count;
      best = delimiter;
    }
  }

  return best;
}

function splitRecords(text, delimiter) {
  const records = [];
  let record = [];
  let field = '';
  let inQuotes = false;
  let fieldStarted = false;

  for (let index = 0; index < text.length; index += 1) {
    const character = text[index];

    if (inQuotes) {
      if (character === '"') {
        if (text[index + 1] === '"') {
          field += '"';
          index += 1;
        } else {
          inQuotes = false;
        }
      } else {
        field += character;
      }
      continue;
    }

    if (character === '"') {
      inQuotes = true;
      fieldStarted = true;
      continue;
    }

    if (character === delimiter) {
      record.push(field);
      field = '';
      fieldStarted = false;
      continue;
    }

    if (character === '\r' || character === '\n') {
      record.push(field);
      records.push(record);
      record = [];
      field = '';
      fieldStarted = false;
      if (character === '\r' && text[index + 1] === '\n') index += 1;
      continue;
    }

    field += character;
    fieldStarted = true;
  }

  if (inQuotes) {
    throw new CsvError('The file contains an unterminated quoted value. Check for a missing closing quote.');
  }

  if (fieldStarted || field.length > 0 || record.length > 0) {
    record.push(field);
    records.push(record);
  }

  while (records.length > 0 && records[records.length - 1].every((value) => value.trim() === '')) {
    records.pop();
  }

  return records;
}

/**
 * @param {string} input raw CSV/TSV text
 * @param {{ delimiter?: string }} [options]
 * @returns {{ headers: string[], rows: string[][], delimiter: string }}
 */
export function parseCsvText(input, options = {}) {
  if (typeof input !== 'string') {
    throw new CsvError('The file content must be text.');
  }

  const text = input.replace(/^\uFEFF/, '');

  if (text.trim().length === 0) {
    throw new CsvError('The file is empty.', 'EMPTY_FILE');
  }

  const delimiter = options.delimiter || detectDelimiter(text);
  const records = splitRecords(text, delimiter);
  const headerRecord = records[0] || [];

  if (headerRecord.length === 0) {
    throw new CsvError('The file does not contain a header row.', 'MISSING_HEADERS');
  }

  const headers = headerRecord.map((header) => header.trim());
  const seen = new Set();

  for (const header of headers) {
    if (header.length === 0) {
      throw new CsvError('Every column needs a header. Remove empty column names and try again.', 'EMPTY_HEADER');
    }
    const key = header.toLowerCase();
    if (seen.has(key)) {
      throw new CsvError(`The header "${header}" appears more than once. Column names must be unique.`, 'DUPLICATE_HEADER');
    }
    seen.add(key);
  }

  const rows = [];
  const rowNumbers = [];
  records.slice(1).forEach((row, index) => {
    if (row.some((value) => value.trim() !== '')) {
      rows.push(row);
      // +2: the header is spreadsheet row 1.
      rowNumbers.push(index + 2);
    }
  });

  return { headers, rows, rowNumbers, delimiter };
}
