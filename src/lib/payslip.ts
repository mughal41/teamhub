/**
 * Payslip view model. The SAVED payslip record is the source of truth: its line items
 * (earningsBreakdown / deductionsBreakdown) and totals are shown exactly as finalized,
 * so the document always matches what payroll paid. Legacy records without line items
 * are rebuilt with the payroll engine (attendance-based, no placeholder amounts) and
 * reconciled to the recorded net.
 */

import { getCollection, type Employee } from "./db";
import { formatDate } from "./dates";
import { getRun, money, bankAccountFor } from "./payrollRun";
import { periodKey, periodLabel, getLoans } from "./loans";
import { attendanceDeductions } from "./attendancePay";
import { TAX_COMPONENT_ID } from "./tax";

export interface PayslipLine {
  id: string;
  name: string;
  amount: number;
  note?: string;
  kind?: "base" | "allowance" | "overtime" | "incentive" | "reimbursement" | "arrears" | "tax" | "statutory" | "loan" | "attendance" | "custom";
}

export interface PayslipView {
  record: any;
  employee?: Employee;
  periodKey: string;
  periodLabel: string;
  status: string;
  earnings: PayslipLine[];
  deductions: PayslipLine[];
  gross: number;
  totalDeductions: number;
  net: number;
  /** Rebuilt from the engine because the record had no line items */
  reconstructed: boolean;
  ref: string;
  bank: { bank: string; account: string };
  attendance: { late: number; absent: number; basis: string };
  ytd: { gross: number; tax: number; net: number; months: number };
  loanBalanceAfter: number;
  trail: { preparedBy?: string; preparedOn?: string; approvedBy?: string; approvedOn?: string; paidBy?: string; paidOn?: string };
  payDate: string;
}

function kindOf(id: string, category?: string): PayslipLine["kind"] {
  if (id === "comp-base") return "base";
  if (id === "overtime") return "overtime";
  if (id === "incentives") return "incentive";
  if (id.startsWith("med-") || category === "reimbursement") return "reimbursement";
  if (id.startsWith("arr-")) return "arrears";
  if (id === TAX_COMPONENT_ID) return "tax";
  if (id === "loan") return "loan";
  if (id === "late" || id === "absence") return "attendance";
  return undefined;
}

/** Lines for records saved by the payroll modal */
function savedLines(record: any): { earnings: PayslipLine[]; deductions: PayslipLine[] } | null {
  if (!Array.isArray(record.earningsBreakdown) || !Array.isArray(record.deductionsBreakdown)) return null;
  const earnings = record.earningsBreakdown
    .filter((e: any) => money(e.amount) > 0)
    .map((e: any) => ({
      id: String(e.id),
      name: e.name,
      amount: money(e.amount),
      // An overridden component is a fixed individual amount — its structure % no longer applies
      note:
        e.reason ||
        (e.isOverridden
          ? e.overrideReason || "Individual amount (contract override)"
          : e.type === "percentage" && e.percentage
          ? `${e.percentage}% of basic`
          : undefined),
      kind: kindOf(String(e.id), e.category) || "allowance",
    }));
  const deductions = record.deductionsBreakdown
    .filter((d: any) => money(d.amount) > 0)
    .map((d: any) => ({
      id: String(d.id),
      name: d.name,
      amount: money(d.amount),
      note:
        d.waived > 0
          ? `${money(d.waived)} waived${d.reason ? ` · ${d.reason}` : ""}`
          : d.id === TAX_COMPONENT_ID
          ? "Progressive tax slabs"
          : d.reason || undefined,
      kind: kindOf(String(d.id)) || "statutory",
    }));
  return { earnings, deductions };
}

/**
 * Lines for legacy records (seed data) that have no line items: built from the
 * record's OWN recorded amounts, never recalculated — so nothing is invented and the
 * payslip always adds up to what was paid. Only the loan repayment recorded for that
 * period is split out of the deduction total.
 */
function legacyLines(record: any, key: string) {
  const earnings: PayslipLine[] = [
    { id: "comp-base", name: "Basic Salary", amount: money(record.salary), kind: "base" as const },
    { id: "allowances", name: "Allowances", amount: money(record.allowance), kind: "allowance" as const },
    { id: "overtime", name: "Approved Overtime", amount: money(record.overtime), kind: "overtime" as const },
    { id: "incentives", name: "Performance Incentive", amount: money(record.incen), kind: "incentive" as const },
  ].filter((l) => l.amount > 0);
  const totalDed = money(record.deduct);
  const loanPaid = getLoans()
    .filter((l) => l.employeeId === record.id)
    .reduce((s, l) => s + (l.repayments.find((r) => r.period === key)?.amount || 0), 0);
  const loan = Math.min(loanPaid, totalDed);
  const deductions: PayslipLine[] = [
    ...(totalDed - loan > 0
      ? [{ id: "statutory", name: "Tax & statutory deductions", amount: totalDed - loan, kind: "tax" as const, note: "As recorded on the original payslip" }]
      : []),
    ...(loan > 0 ? [{ id: "loan", name: "Employee Loan Repayment", amount: loan, kind: "loan" as const }] : []),
  ];
  return { earnings, deductions };
}

const sum = (l: PayslipLine[]) => l.reduce((s, x) => s + x.amount, 0);

export function buildPayslipView(record: any): PayslipView {
  const employees = getCollection<Employee[]>("db_employees", []);
  const employee = employees.find((e) => e.id === record.id);
  const key = periodKey(record.date);
  const label = periodLabel(key);

  const saved = savedLines(record);
  const lines = saved || legacyLines(record, key);
  let { earnings, deductions } = lines;

  // The recorded net is what was paid. If rebuilt lines differ (old seed data), show an
  // explicit reconciliation line rather than silently showing a different net.
  const recordedNet = money(record.total);
  const recordedDeductions = money(record.deduct);
  let gross = sum(earnings);
  let totalDeductions = sum(deductions);
  if (!saved && recordedNet > 0) {
    const diff = Math.round(gross - totalDeductions - recordedNet);
    const note = "Reconciles to the amount recorded on the original payslip";
    if (diff > 0) {
      deductions = [...deductions, { id: "recon", name: "Other adjustments", amount: diff, note, kind: "custom" }];
    } else if (diff < 0) {
      earnings = [...earnings, { id: "recon", name: "Other additions", amount: -diff, note, kind: "custom" }];
    }
    totalDeductions = sum(deductions);
  }
  const net = recordedNet || Math.max(0, gross - totalDeductions);
  if (saved && recordedDeductions) totalDeductions = recordedDeductions;
  gross = net + totalDeductions;

  // Year to date: this employee's paid payslips in the same year up to this period
  // (earlier months count only once paid; this payslip always counts, even as a preview)
  const isThis = (p: any) => periodKey(p.date) === key;
  const all = getCollection<any[]>("db_payroll", []).filter(
    (p) =>
      p.id === record.id &&
      periodKey(p.date).slice(0, 4) === key.slice(0, 4) &&
      periodKey(p.date) <= key &&
      (p.status === "Paid" || isThis(p))
  );
  const taxOf = (p: any) => {
    const l = savedLines(p) || legacyLines(p, periodKey(p.date));
    return l.deductions.filter((x) => x.kind === "tax").reduce((s, x) => s + x.amount, 0);
  };
  const ytd = all.reduce(
    (acc, p) => {
      const thisOne = isThis(p);
      const pn = thisOne ? net : money(p.total);
      const pd = thisOne ? totalDeductions : money(p.deduct);
      const t = thisOne ? deductions.filter((x) => x.kind === "tax").reduce((s, x) => s + x.amount, 0) : taxOf(p);
      return { gross: acc.gross + pn + pd, tax: acc.tax + t, net: acc.net + pn, months: acc.months + 1 };
    },
    { gross: 0, tax: 0, net: 0, months: 0 }
  );

  const run = getRun(key) as any;
  const loanBalanceAfter = getLoans()
    .filter((l) => l.employeeId === record.id)
    .reduce((s, l) => {
      // Balance after this period's repayment
      const repaidUpTo = l.repayments.filter((r) => r.period <= key).reduce((a, r) => a + r.amount, 0);
      return s + Math.max(0, l.principal - repaidUpTo);
    }, 0);
  const att = employee ? attendanceDeductions(employee.id, key, money(record.salary)) : null;

  return {
    record,
    employee,
    periodKey: key,
    periodLabel: label,
    status: record.status,
    earnings,
    deductions,
    gross,
    totalDeductions,
    net,
    reconstructed: !saved,
    ref: `PS-${key.replace("-", "")}-${record.id}`,
    bank: bankAccountFor(record.id),
    attendance: { late: att?.lateCount || 0, absent: att?.absentCount || 0, basis: att?.basis || "" },
    ytd,
    loanBalanceAfter,
    trail: {
      preparedBy: run.submittedBy,
      preparedOn: run.submittedOn,
      approvedBy: run.approvedBy,
      approvedOn: run.approvedOn,
      paidBy: run.paidBy,
      paidOn: run.paidOn,
    },
    payDate: run.paidOn || (record.paidOn ? formatDate(new Date(record.paidOn)) : `28 ${label.slice(0, 3)} ${key.slice(0, 4)}`),
  };
}

/** Payslips an employee may see: only those already paid (published) */
export function getMyPayslips(employeeId: string): any[] {
  return getCollection<any[]>("db_payroll", [])
    .filter((p) => p.id === employeeId && p.status === "Paid")
    .sort((a, b) => periodKey(b.date).localeCompare(periodKey(a.date)));
}

/** Words for the net amount, e.g. "Four Thousand Seven Hundred Seventy-Eight" */
export function amountInWords(n: number): string {
  const ones = ["", "One", "Two", "Three", "Four", "Five", "Six", "Seven", "Eight", "Nine", "Ten", "Eleven", "Twelve", "Thirteen", "Fourteen", "Fifteen", "Sixteen", "Seventeen", "Eighteen", "Nineteen"];
  const tens = ["", "", "Twenty", "Thirty", "Forty", "Fifty", "Sixty", "Seventy", "Eighty", "Ninety"];
  const words = (x: number): string => {
    if (x < 20) return ones[x];
    if (x < 100) return tens[Math.floor(x / 10)] + (x % 10 ? `-${ones[x % 10]}` : "");
    if (x < 1000) return `${ones[Math.floor(x / 100)]} Hundred${x % 100 ? ` ${words(x % 100)}` : ""}`;
    if (x < 1_000_000) return `${words(Math.floor(x / 1000))} Thousand${x % 1000 ? ` ${words(x % 1000)}` : ""}`;
    return `${words(Math.floor(x / 1_000_000))} Million${x % 1_000_000 ? ` ${words(x % 1_000_000)}` : ""}`;
  };
  const whole = Math.floor(Math.abs(n));
  return whole === 0 ? "Zero" : words(whole);
}
