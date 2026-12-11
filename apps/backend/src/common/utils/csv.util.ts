/**
 * Sanitizes and quotes a CSV cell value to prevent CSV Formula Injection
 * (cells starting with =, +, -, @, \t, or \r) and properly escape double quotes.
 */
export function escapeCsvCell(value: unknown): string {
  const text = value === null || value === undefined ? '' : String(value);
  const safeText = /^[=+\-@\t\r]/.test(text) ? `'${text}` : text;
  return `"${safeText.replace(/"/g, '""')}"`;
}
