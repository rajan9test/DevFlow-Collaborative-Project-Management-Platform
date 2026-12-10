export function escapeCsvCell(value) {
  if (value === null || value === undefined) {
    return '""';
  }

  let cell =
    value instanceof Date
      ? value.toISOString()
      : String(value);

  // Prevent spreadsheet formula injection
  if (
    /^\s*[=+\-@＝＋－＠]/u.test(cell) ||
    /^ *[\t\r\n]/u.test(cell)
  ) {
    cell = "'" + cell;
  }

  // Escape double quotes
  cell = cell.replace(/"/g, '""');

  return `"${cell}"`;
}

export function toCsvRow(values) {
  return values.map(escapeCsvCell).join(',') + '\r\n';
}