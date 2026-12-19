/**
 * Isomorphic OWASP CSV formula injection neutralization helper.
 * Neutralizes cells starting with optional whitespace followed by `=`, `+`, `-`, `@`, `\t`, or `\r`.
 */

const FORMULA_TRIGGER_RE = /^\s*[=+\-@\t\r]/;

export function neutralizeCsvText(value: unknown): string {
  const raw = String(value ?? '');
  return FORMULA_TRIGGER_RE.test(raw) ? `'${raw}` : raw;
}

export function sanitizeCsvCell(value: unknown): string {
  const safe = neutralizeCsvText(value).replaceAll('"', '""');
  return `"${safe}"`;
}

export function formatCsvRow(values: unknown[]): string {
  return values.map((v) => sanitizeCsvCell(v)).join(',');
}
