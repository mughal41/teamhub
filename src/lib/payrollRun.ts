/**
 * Payroll run per period — maker-checker approval and period lock.
 *
 *   Open ──(Finance submits)──▶ Submitted ──(HR approves)──▶ Approved ──(Finance disburses)──▶ Paid
 *     ▲                            │
 *     └────(HR sends back)─────────┘
 *
 * - Payslips can only be prepared or changed while the run is Open.
 * - The maker (Finance manager) cannot approve; the checker is the HR manager.
 * - Disbursal marks every payslip Paid, reimburses the medical claims on them, records
 *   loan repayments, and locks the period for good.
 *
 * Payroll records are identified by employee id AND period, so processing July never
 * overwrites June (the old code matched on employee id only).
 */

import { getCollection, saveCollection } from "./db";
import { formatDate } from "./dates";
import type { RoleId } from "./rbac";
import { logAudit } from "./audit";
import { markArrearsPaid, markClaimsReimbursed } from "./finance";
import { installmentFor, periodKey, periodLabel, recordRepayment } from "./loans";
import { RUNS_KEY, getStoredRuns } from "./cycle";
import { notify, notifyEmployee } from "./notify";

export { periodKey, periodLabel };

export const PAYROLL_KEY = "db_payroll";
export { RUNS_KEY };

/** Maker prepares and pays; checker approves. Change here if another role should check. */
export const PAYROLL_MAKER_ROLE: RoleId = "finance_manager";
export const PAYROLL_CHECKER_ROLE: RoleId = "hr_manager";

export type RunStatus = "Open" | "Submitted" | "Approved" | "Paid";

/** Plain-language status for finance and HR users. */
export function runStatusLabel(status: string): string {
  switch (status) {
    case "Open":
      return "In progress";
    case "Submitted":
      return "Waiting for HR";
    case "Approved":
      return "Ready to pay";
    case "Paid":
      return "Paid & locked";
    default:
      return status;
  }
}

/** Plain-language payslip status. Stored values stay unchanged. */
export function payslipStatusLabel(status: string | undefined): string {
  switch (status) {
    case "Not Processed":
      return "Needs review";
    case "Draft":
      return "Started";
    case "Pending":
      return "Waiting";
    case "Processed":
      return "Ready";
    case "Paid":
      return "Paid";
    default:
      return status || "Needs review";
  }
}

export function payrollNextStep(opts: {
  status: RunStatus | string;
  roleId?: RoleId;
  remaining: number;
  headcount: number;
  period: string;
}): { title: string; detail: string; cta: string } {
  const { status, roleId, remaining, headcount, period } = opts;
  const isMaker = roleId === PAYROLL_MAKER_ROLE;
  const isChecker = roleId === PAYROLL_CHECKER_ROLE;

  if (status === "Paid") {
    return {
      title: `${period} is closed`,
      detail: "Salaries are paid and this month is locked. Open any person to download a payslip.",
      cta: "View payroll",
    };
  }
  if (status === "Submitted") {
    if (isChecker) {
      return {
        title: "Review this month’s payroll",
        detail: `Finance sent ${headcount} payslips. Check the total, then approve it or send it back with a reason.`,
        cta: "Review payroll",
      };
    }
    return {
      title: "Waiting for HR",
      detail: "HR is checking the payroll. You can look at payslips, but you cannot change them until HR approves or sends it back.",
      cta: "View payroll",
    };
  }
  if (status === "Approved") {
    if (isMaker) {
      return {
        title: "Pay this month’s salaries",
        detail: "HR approved the total. Download the bank file, send it to the bank, then mark payroll as paid.",
        cta: "Pay payroll",
      };
    }
    return {
      title: "Waiting for Finance to pay",
      detail: "You approved this month. Finance will download the bank file and mark payroll as paid.",
      cta: "View payroll",
    };
  }
  if (remaining > 0) {
    if (isMaker) {
      return {
        title: "Check every person’s payslip",
        detail: `${remaining} of ${headcount} still need a look. Open each person, confirm the numbers, then mark the payslip ready.`,
        cta: "Continue preparing",
      };
    }
    return {
      title: "Finance is still preparing",
      detail: `${remaining} of ${headcount} payslips are not ready yet. You can approve once Finance finishes and sends the run.`,
      cta: "View payroll",
    };
  }
  if (isMaker) {
    return {
      title: "Send this month to HR",
      detail: `All ${headcount} payslips are ready. HR will check the total before anyone is paid.`,
      cta: "Send to HR",
    };
  }
  return {
    title: "Waiting for Finance to send payroll",
    detail: "Every payslip is ready. Finance still needs to send the run to you for approval.",
    cta: "View payroll",
  };
}

export interface PayrollRun {
  period: string; // "2035-06"
  status: RunStatus;
  submittedBy?: string;
  submittedOn?: string;
  approvedBy?: string;
  approvedOn?: string;
  returnedBy?: string;
  returnComment?: string;
  paidBy?: string;
  paidOn?: string;
  /** Snapshot when submitted, so the checker approves a fixed amount */
  headcount?: number;
  totalNet?: number;
}

const today = () =>
  formatDate(new Date());

export function money(v: unknown): number {
  if (typeof v === "number") return v;
  return parseFloat(String(v ?? "").replace(/[^0-9.-]/g, "")) || 0;
}

// ---------------------------------------------------------------------------
// Records
// ---------------------------------------------------------------------------

export function getPayrollRecords(): any[] {
  return getCollection<any[]>(PAYROLL_KEY, []);
}

export function recordsForPeriod(period: string, records = getPayrollRecords()): any[] {
  const key = periodKey(period);
  return records.filter((p) => periodKey(p.date) === key);
}

/** Insert or replace one employee's payslip for that payslip's own period. */
export function upsertPayrollRecord(record: any): { ok: boolean; reason?: string } {
  const key = periodKey(record.date);
  if (getRun(key).status !== "Open") {
    return { ok: false, reason: `${periodLabel(key)} payroll is locked (${runStatusLabel(getRun(key).status)}).` };
  }
  const list = getPayrollRecords();
  const idx = list.findIndex((p) => p.id === record.id && periodKey(p.date) === key);
  const updated = idx >= 0 ? list.map((p, i) => (i === idx ? record : p)) : [...list, record];
  saveCollection(PAYROLL_KEY, updated);
  return { ok: true };
}

// ---------------------------------------------------------------------------
// Runs
// ---------------------------------------------------------------------------

export function getRuns(): PayrollRun[] {
  return getStoredRuns() as unknown as PayrollRun[];
}

export function getRun(period: string): PayrollRun {
  const key = periodKey(period);
  return getRuns().find((r) => r.period === key) || { period: key, status: "Open" };
}

export function isLocked(period: string): boolean {
  return getRun(period).status !== "Open";
}

function saveRun(run: PayrollRun) {
  const runs = getRuns().filter((r) => r.period !== run.period);
  saveCollection(RUNS_KEY, [...runs, run]);
}

type Result = { ok: boolean; reason?: string };

/** Maker: send a fully processed period to the checker. */
export function submitRun(
  period: string,
  by: { name: string; roleId: RoleId },
  headcount: number
): Result {
  const run = getRun(period);
  if (by.roleId !== PAYROLL_MAKER_ROLE) return { ok: false, reason: "Only Finance can send payroll to HR." };
  if (run.status !== "Open") return { ok: false, reason: `This month is already ${runStatusLabel(run.status).toLowerCase()}.` };
  const recs = recordsForPeriod(period);
  const processed = recs.filter((p) => p.status === "Processed").length;
  if (processed < headcount) {
    return { ok: false, reason: `${headcount - processed} people still need their payslip marked ready.` };
  }
  const totalNet = recs.reduce((s, p) => s + money(p.total), 0);
  saveRun({ ...run, status: "Submitted", submittedBy: by.name, submittedOn: today(), headcount, totalNet, returnComment: undefined, returnedBy: undefined });
  logAudit({ module: "Payroll", action: "Submitted payroll for approval", target: periodLabel(run.period), amount: totalNet, note: `${headcount} payslips` });
  notify({
    title: `${periodLabel(run.period)} payroll needs your approval`,
    description: `${by.name} submitted ${headcount} payslips for approval.`,
    link: "/compensation/payroll",
    actionText: "Review payroll",
    recipientRole: PAYROLL_CHECKER_ROLE,
  });
  return { ok: true };
}

/** Checker: approve the submitted amount. The maker can never approve. */
export function approveRun(period: string, by: { name: string; roleId: RoleId }): Result {
  const run = getRun(period);
  if (by.roleId !== PAYROLL_CHECKER_ROLE) return { ok: false, reason: "Only the HR manager can approve payroll." };
  if (run.status !== "Submitted") return { ok: false, reason: "Nothing is waiting for approval." };
  if (run.submittedBy === by.name) return { ok: false, reason: "The person who submitted payroll cannot approve it." };
  saveRun({ ...run, status: "Approved", approvedBy: by.name, approvedOn: today() });
  logAudit({ module: "Payroll", action: "Approved payroll", target: periodLabel(run.period), amount: run.totalNet });
  notify({
    title: `${periodLabel(run.period)} payroll approved`,
    description: `${by.name} approved the run. Download the bank file and disburse.`,
    link: "/compensation/payroll",
    actionText: "Disburse",
    recipientRole: PAYROLL_MAKER_ROLE,
  });
  return { ok: true };
}

/** Checker: send back to Finance with a reason; the period opens for edits again. */
export function returnRun(period: string, by: { name: string; roleId: RoleId }, comment: string): Result {
  const run = getRun(period);
  if (by.roleId !== PAYROLL_CHECKER_ROLE) return { ok: false, reason: "Only the HR manager can send payroll back." };
  if (run.status !== "Submitted") return { ok: false, reason: "Nothing is waiting for approval." };
  if (!comment.trim()) return { ok: false, reason: "Add the reason for sending it back." };
  saveRun({ ...run, status: "Open", returnedBy: by.name, returnComment: comment.trim() });
  logAudit({ module: "Payroll", action: "Sent payroll back to Finance", target: periodLabel(run.period), note: comment.trim() });
  notify({
    title: `${periodLabel(run.period)} payroll sent back`,
    description: `${by.name}: ${comment.trim()}`,
    link: "/compensation/payroll",
    actionText: "Fix payroll",
    recipientRole: PAYROLL_MAKER_ROLE,
  });
  return { ok: true };
}

/** Maker: pay an approved run. Marks payslips Paid, settles claims and loans, locks the period. */
export function disburseRun(period: string, by: { name: string; roleId: RoleId }): Result & { paid?: number; claims?: number } {
  const run = getRun(period);
  if (by.roleId !== PAYROLL_MAKER_ROLE) return { ok: false, reason: "Only Finance can pay payroll." };
  if (run.status !== "Approved") return { ok: false, reason: "HR must approve payroll before anyone is paid." };
  const key = run.period;
  const label = periodLabel(key);
  let paid = 0;
  let claims = 0;
  const list = getPayrollRecords().map((p) => {
    if (periodKey(p.date) !== key || p.status !== "Processed") return p;
    paid++;
    notifyEmployee(p.id, {
      title: `Your ${label} payslip is ready`,
      description: "Your salary has been paid. Open My Pay to view or download the payslip.",
      link: "/my-pay",
      actionText: "View payslip",
    });
    claims += markClaimsReimbursed(p.id, label);
    markArrearsPaid(p.id, label);
    const loanLine = (p.deductionsBreakdown || []).find((d: any) => d.id === "loan");
    const loanAmount = loanLine ? money(loanLine.amount) : installmentFor(p.id, key);
    recordRepayment(p.id, key, loanAmount);
    return { ...p, status: "Paid", paidOn: new Date().toISOString() };
  });
  saveCollection(PAYROLL_KEY, list);
  saveRun({ ...run, status: "Paid", paidBy: by.name, paidOn: today() });
  logAudit({ module: "Payroll", action: "Disbursed payroll and locked period", target: label, amount: run.totalNet, note: `${paid} payslips · ${claims} medical claim(s) reimbursed` });
  return { ok: true, paid, claims };
}

// ---------------------------------------------------------------------------
// Files
// ---------------------------------------------------------------------------

const DEMO_BANKS = ["First National Bank", "Metro Commercial Bank", "Union Savings Bank"];

/**
 * Salary account on file. The seed data has no bank details, so this returns a demo
 * bank and a MASKED account derived from the employee id; replace with real master data.
 */
export function bankAccountFor(employeeId: string): { bank: string; account: string } {
  const n = parseInt(employeeId.replace(/\D/g, ""), 10) || 0;
  return {
    bank: DEMO_BANKS[n % DEMO_BANKS.length],
    account: `****${String((n * 7919) % 10000).padStart(4, "0")}`,
  };
}

function csvCell(v: unknown): string {
  const s = String(v ?? "");
  return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

export function toCSV(rows: (string | number)[][]): string {
  return rows.map((r) => r.map(csvCell).join(",")).join("\n");
}

export function downloadCSV(filename: string, rows: (string | number)[][]): void {
  const blob = new Blob([toCSV(rows)], { type: "text/csv;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
}

/** Bank transfer file — only for approved or paid runs. */
export function bankFileRows(period: string): (string | number)[][] {
  const key = periodKey(period);
  const tag = key.replace("-", "");
  const rows: (string | number)[][] = [["Employee ID", "Name", "Bank", "Account (masked)", "Net Pay (USD)", "Reference"]];
  recordsForPeriod(key)
    .filter((p) => p.status === "Processed" || p.status === "Paid")
    .forEach((p) => {
      const b = bankAccountFor(p.id);
      rows.push([p.id, p.name, b.bank, b.account, money(p.total), `SAL-${tag}-${p.id}`]);
    });
  return rows;
}

export function registerRows(period: string): (string | number)[][] {
  const rows: (string | number)[][] = [
    ["Employee ID", "Name", "Department", "Base", "Allowances", "Overtime", "Incentives", "Deductions", "Net Pay", "Status"],
  ];
  recordsForPeriod(period).forEach((p) =>
    rows.push([p.id, p.name, p.subRole || p.dept || "", money(p.salary), money(p.allowance), money(p.overtime), money(p.incen), money(p.deduct), money(p.total), p.status])
  );
  return rows;
}
