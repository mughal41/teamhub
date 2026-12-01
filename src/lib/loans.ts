/**
 * Employee loans and salary advances. Installments are deducted through payroll and
 * a repayment is recorded only when that payroll period is disbursed (Paid), so the
 * outstanding balance always matches money actually recovered.
 */

import { getCollection, saveCollection } from "./db";
import { formatDate } from "./dates";
import { logAudit } from "./audit";
import { notifyEmployee } from "./notify";

export const LOANS_KEY = "db_loans";
const LOANS_SEED_FLAG = "db_loans_v1";

export type LoanType = "Loan" | "Salary Advance";

export interface LoanRepayment {
  /** Payroll period key, e.g. "2035-06" */
  period: string;
  amount: number;
}

export interface EmployeeLoan {
  id: string;
  employeeId: string;
  type: LoanType;
  principal: number;
  installment: number;
  /** First payroll period that deducts an installment ("yyyy-mm") */
  startPeriod: string;
  reason: string;
  issuedOn: string;
  approvedBy: string;
  repayments: LoanRepayment[];
}

/** "June 2035" | "28 Jun 35" | "Jun 2035" → "2035-06" */
export function periodKey(label: string): string {
  const s = String(label || "").trim();
  if (/^\d{4}-\d{2}$/.test(s)) return s;
  const m = s.match(/([A-Za-z]{3})[a-z]*\s+(\d{2,4})\s*$/);
  if (!m) return s;
  const months = ["jan", "feb", "mar", "apr", "may", "jun", "jul", "aug", "sep", "oct", "nov", "dec"];
  const mm = months.indexOf(m[1].toLowerCase()) + 1;
  const yy = m[2].length === 2 ? `20${m[2]}` : m[2];
  return `${yy}-${String(mm).padStart(2, "0")}`;
}

export function periodLabel(key: string): string {
  const [y, m] = key.split("-").map(Number);
  if (!y || !m) return key;
  return new Date(y, m - 1, 1).toLocaleDateString("en-GB", { month: "long", year: "numeric" });
}

const SEED_LOANS: EmployeeLoan[] = [
  {
    id: "LN-301",
    employeeId: "EMP-0115",
    type: "Loan",
    principal: 1800,
    installment: 150,
    startPeriod: "2035-01",
    reason: "Family medical emergency",
    issuedOn: "20 Dec 2034",
    approvedBy: "Farah Nabila",
    repayments: ["01", "02", "03", "04", "05", "06"].map((m) => ({ period: `2035-${m}`, amount: 150 })),
  },
  {
    id: "LN-302",
    employeeId: "EMP-0291",
    type: "Salary Advance",
    principal: 600,
    installment: 150,
    startPeriod: "2035-04",
    reason: "Relocation costs",
    issuedOn: "25 Mar 2035",
    approvedBy: "Farah Nabila",
    repayments: ["04", "05", "06"].map((m) => ({ period: `2035-${m}`, amount: 150 })),
  },
];

function ensureSeeds() {
  if (localStorage.getItem(LOANS_SEED_FLAG)) return;
  localStorage.setItem(LOANS_KEY, JSON.stringify(SEED_LOANS));
  localStorage.setItem(LOANS_SEED_FLAG, "true");
}

export function getLoans(): EmployeeLoan[] {
  ensureSeeds();
  return getCollection<EmployeeLoan[]>(LOANS_KEY, []);
}

export function repaidTotal(loan: EmployeeLoan): number {
  return loan.repayments.reduce((s, r) => s + r.amount, 0);
}

export function outstanding(loan: EmployeeLoan): number {
  return Math.max(0, loan.principal - repaidTotal(loan));
}

export function isActive(loan: EmployeeLoan): boolean {
  return outstanding(loan) > 0;
}

export function remainingInstallments(loan: EmployeeLoan): number {
  return loan.installment > 0 ? Math.ceil(outstanding(loan) / loan.installment) : 0;
}

/**
 * Installment payroll should deduct for this employee in `period`:
 * the recorded repayment if the period was already paid, otherwise the scheduled
 * installment (capped at what is still owed).
 */
export function installmentFor(employeeId: string, period: string): number {
  const key = periodKey(period);
  return getLoans()
    .filter((l) => l.employeeId === employeeId && l.startPeriod <= key)
    .reduce((sum, l) => {
      const done = l.repayments.find((r) => r.period === key);
      if (done) return sum + done.amount;
      return sum + Math.min(l.installment, outstanding(l));
    }, 0);
}

export function outstandingFor(employeeId: string): number {
  return getLoans()
    .filter((l) => l.employeeId === employeeId)
    .reduce((s, l) => s + outstanding(l), 0);
}

/**
 * Record the amount actually recovered in `period` (from the paid payslip).
 * Spread across the employee's active loans, oldest first. Idempotent per period.
 */
export function recordRepayment(employeeId: string, period: string, amount: number): void {
  if (amount <= 0) return;
  const key = periodKey(period);
  let left = amount;
  const list = getLoans().map((l) => {
    if (l.employeeId !== employeeId || left <= 0 || l.startPeriod > key) return l;
    if (l.repayments.some((r) => r.period === key)) return l;
    const take = Math.min(left, outstanding(l));
    if (take <= 0) return l;
    left -= take;
    return { ...l, repayments: [...l.repayments, { period: key, amount: take }] };
  });
  saveCollection(LOANS_KEY, list);
}

export function createLoan(input: Omit<EmployeeLoan, "id" | "repayments" | "issuedOn">): EmployeeLoan {
  const list = getLoans();
  const next = list.reduce((m, l) => Math.max(m, parseInt(l.id.replace(/\D/g, ""), 10) || 0), 300) + 1;
  const loan: EmployeeLoan = {
    ...input,
    id: `LN-${next}`,
    issuedOn: formatDate(new Date()),
    repayments: [],
  };
  saveCollection(LOANS_KEY, [loan, ...list]);
  logAudit({
    module: "Loans",
    action: `Issued ${input.type.toLowerCase()}`,
    target: `${loan.id} · ${input.employeeId}`,
    amount: input.principal,
    note: `${input.installment}/month from ${periodLabel(input.startPeriod)}`,
  });
  notifyEmployee(input.employeeId, {
    title: `${input.type} ${loan.id} issued`,
    description: `Recovered through payroll from ${periodLabel(input.startPeriod)}. Track it under My Pay → Loans.`,
    link: "/my-pay",
    actionText: "View loan",
  });
  return loan;
}
