import { FIELD_ALIASES, IMPORT_FIELD_DEFINITIONS } from './constants.js';

function normalizeHeader(value) {
  return String(value).trim().toLowerCase().replace(/\s+/g, ' ');
}

/**
 * Suggests a mapping by matching common header names to import fields.
 * @param {string[]} headers
 * @returns {Record<string, string>}
 */
export function suggestMapping(headers) {
  const used = new Set();
  const mapping = {};

  for (const field of IMPORT_FIELD_DEFINITIONS) {
    const aliases = FIELD_ALIASES[field.key] || [];
    const match = headers.find(
      (header) => !used.has(header) && aliases.includes(normalizeHeader(header))
    );

    if (match) {
      mapping[field.key] = match;
      used.add(match);
    }
  }

  return mapping;
}

/**
 * Fast client-side checks so obvious mistakes are caught before a request.
 * The server remains authoritative.
 * @param {Record<string, string>} mapping
 * @returns {Array<{ field: string, code: string, message: string }>}
 */
export function validateMapping(mapping) {
  const errors = [];
  const used = new Map();

  if (!mapping.title) {
    errors.push({ field: 'title', code: 'REQUIRED_MAPPING', message: 'Map a column to Title before previewing.' });
  }

  for (const [field, column] of Object.entries(mapping)) {
    if (!column) continue;
    if (used.has(column)) {
      errors.push({
        field,
        code: 'DUPLICATE_COLUMN',
        message: `Column "${column}" is already mapped to ${used.get(column)}.`,
      });
    } else {
      used.set(column, field);
    }
  }

  return errors;
}
