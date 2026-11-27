const FORMULA_TRIGGER_PREFIXES = ["=", "+", "-", "@", "\t", "\r"];

/**
 * Neutralizes spreadsheet CSV formula injection (DDE/Excel/Sheets)
 * and applies RFC-4180 quoting.
 */
export function sanitizeCsvCell(value: unknown): string {
  if (value === null || value === undefined) {
    return '""';
  }

  let str = String(value).replace(/\r\n/g, "\n").replace(/\r/g, "\n");
  if (FORMULA_TRIGGER_PREFIXES.some((prefix) => str.startsWith(prefix))) {
    str = `'${str}`;
  }

  return `"${str.replace(/"/g, '""')}"`;
}

export function serializeCsvRow(cells: readonly unknown[]): string {
  return cells.map(sanitizeCsvCell).join(",");
}
