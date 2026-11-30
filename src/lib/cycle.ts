/**
 * The current payroll cycle, derived from data instead of hardcoded:
 * it is the month after the latest PAID payroll run (or the first period of the
 * data set when nothing has been paid yet). Paying July therefore moves every
 * finance screen to August automatically.
 *
 * Payroll run storage lives here (not in payrollRun.ts) so that finance.ts and
 * payrollResolver.ts can read the cycle without importing each other in a circle.
 */

import { getCollection } from "./db";
import { periodKey, periodLabel } from "./loans";

export const RUNS_KEY = "db_payroll_runs";
const RUNS_SEED_FLAG = "db_payroll_runs_v1";

/** First payroll period of the seed data */
export const FIRST_PERIOD = "2035-06";

export interface StoredRun {
  period: string; // "yyyy-mm"
  status: "Open" | "Submitted" | "Approved" | "Paid";
  [key: string]: unknown;
}

const money = (v: unknown) =>
  typeof v === "number" ? v : parseFloat(String(v ?? "").replace(/[^0-9.-]/g, "")) || 0;

/** Periods whose seed payslips were all paid before runs existed are recorded as Paid. */
function ensureRunSeeds() {
  if (localStorage.getItem(RUNS_SEED_FLAG)) return;
  const byPeriod = new Map<string, any[]>();
  getCollection<any[]>("db_payroll", []).forEach((p) => {
    const k = periodKey(p.date);
    byPeriod.set(k, [...(byPeriod.get(k) || []), p]);
  });
  const runs: StoredRun[] = [];
  byPeriod.forEach((list, period) => {
    if (list.length && list.every((p) => p.status === "Paid")) {
      runs.push({
        period,
        status: "Paid",
        paidBy: "Farah Nabila",
        paidOn: "28 Jun 2035",
        approvedBy: "Olivia Mason",
        headcount: list.length,
        totalNet: list.reduce((s, p) => s + money(p.total), 0),
      });
    }
  });
  localStorage.setItem(RUNS_KEY, JSON.stringify(runs));
  localStorage.setItem(RUNS_SEED_FLAG, "true");
}

export function getStoredRuns(): StoredRun[] {
  ensureRunSeeds();
  return getCollection<StoredRun[]>(RUNS_KEY, []);
}

export function nextPeriod(key: string): string {
  const [y, m] = key.split("-").map(Number);
  return m === 12 ? `${y + 1}-01` : `${y}-${String(m + 1).padStart(2, "0")}`;
}

/** True when that month's payroll is submitted, approved or paid (no more changes) */
export function isPeriodClosed(key: string): boolean {
  const run = getStoredRuns().find((r) => r.period === key);
  return !!run && run.status !== "Open";
}

/** First day (yyyy-mm-dd) of the earliest month on/after `fromKey` whose payroll is still open */
export function firstOpenPeriodStartISO(fromKey: string = currentPeriodKey()): string {
  let key = fromKey < currentPeriodKey() ? currentPeriodKey() : fromKey;
  for (let i = 0; i < 24 && isPeriodClosed(key); i++) key = nextPeriod(key);
  return `${key}-01`;
}

/** "yyyy-mm" of the most recent paid payroll, or null when nothing is paid yet */
export function lastPaidPeriodKey(): string | null {
  const paid = getStoredRuns()
    .filter((r) => r.status === "Paid")
    .map((r) => r.period)
    .sort();
  return paid.length ? paid[paid.length - 1] : null;
}

/** "yyyy-mm" of the cycle Finance is working on now */
export function currentPeriodKey(): string {
  const paid = getStoredRuns()
    .filter((r) => r.status === "Paid")
    .map((r) => r.period)
    .sort();
  const next = paid.length ? nextPeriod(paid[paid.length - 1]) : FIRST_PERIOD;
  return next < FIRST_PERIOD ? FIRST_PERIOD : next;
}

/** e.g. "July 2035" */
export function currentCycleLabel(): string {
  return periodLabel(currentPeriodKey());
}

/** { month: "July", year: "2035" } for month pickers */
export function currentCycleParts(): { month: string; year: string } {
  const [month, year] = currentCycleLabel().split(" ");
  return { month, year };
}

/** Last day of the current cycle */
export function currentPeriodEnd(): Date {
  const [y, m] = currentPeriodKey().split("-").map(Number);
  return new Date(y, m, 0);
}

/** First day of the current cycle as yyyy-mm-dd */
export function currentPeriodStartISO(): string {
  return `${currentPeriodKey()}-01`;
}

/** Benefit / budget year = calendar year of the current cycle */
export function currentYear(): string {
  return currentPeriodKey().slice(0, 4);
}
