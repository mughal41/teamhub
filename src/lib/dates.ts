/**
 * One date format for every finance record: "05 Sep 2035".
 * `toLocaleDateString("en-GB", { month: "short" })` is not stable — newer Chrome writes
 * "Sept" — and stored dates are parsed back by period/effective-date logic, so the format
 * must never depend on the browser.
 */
const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

export function formatDate(d: Date): string {
  return `${String(d.getDate()).padStart(2, "0")} ${MONTHS[d.getMonth()]} ${d.getFullYear()}`;
}

/** "2035-09-01" → "01 Sep 2035" (parsed as a local date, no timezone shift) */
export function formatISODate(iso: string): string {
  const [y, m, d] = iso.split("-").map(Number);
  return formatDate(new Date(y, (m || 1) - 1, d || 1));
}

export function today(): string {
  return formatDate(new Date());
}
