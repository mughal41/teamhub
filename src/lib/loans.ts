/**
 * Employee loans and salary advances. Installments are deducted through payroll and
 * a repayment is recorded only when that payroll period is disbursed (Paid), so the
 * outstanding balance always matches money actually recovered.
 */

import { getCollection, saveCollection } from "./db";
import { formatDate } from "./dates";
import { logAudit } from "./audit";
import { notify, notifyEmployee } from "./notify";

export const LOANS_KEY = "db_loans";
export const LOAN_REQUESTS_KEY = "db_loan_requests_v1";
const LOANS_SEED_FLAG = "db_loans_v1";
const LOAN_REQ_SEED_FLAG = "db_loan_reqs_seeded_v1";

export type LoanType = "Loan" | "Salary Advance";
export type LoanRequestStatus = "Pending HR" | "Pending Finance" | "Approved" | "Rejected";

export interface LoanRequest {
  id: string;
  employeeId: string;
  type: LoanType;
  principal: number;
  installment: number;
  startPeriod: string;
  reason: string;
  submittedOn: string;
  status: LoanRequestStatus;
  hrReviewedBy?: string;
  hrReviewedOn?: string;
  hrComment?: string;
  financeReviewedBy?: string;
  financeReviewedOn?: string;
  financeComment?: string;
  issuedLoanId?: string;
}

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

const SEED_LOAN_REQUESTS: LoanRequest[] = [
  {
    id: "LNREQ-310",
    employeeId: "EMP-0178",
    type: "Loan",
    principal: 1200,
    installment: 200,
    startPeriod: "2035-07",
    reason: "Home workstation upgrade & relocation deposit.",
    submittedOn: "18 Jun 2035",
    status: "Pending HR",
  },
  {
    id: "LNREQ-311",
    employeeId: "EMP-0289",
    type: "Salary Advance",
    principal: 500,
    installment: 250,
    startPeriod: "2035-07",
    reason: "Emergency family travel expenses.",
    submittedOn: "16 Jun 2035",
    status: "Pending Finance",
    hrReviewedBy: "Olivia Mason",
    hrReviewedOn: "17 Jun 2035",
    hrComment: "Tenure verified — forwarding to Finance Officer for payout approval.",
  },
];

function ensureLoanRequestSeeds() {
  if (typeof window === "undefined") return;
  if (localStorage.getItem(LOAN_REQ_SEED_FLAG)) return;
  localStorage.setItem(LOAN_REQUESTS_KEY, JSON.stringify(SEED_LOAN_REQUESTS));
  localStorage.setItem(LOAN_REQ_SEED_FLAG, "true");
}

export function getLoanRequests(): LoanRequest[] {
  ensureLoanRequestSeeds();
  return getCollection<LoanRequest[]>(LOAN_REQUESTS_KEY, []);
}

export function submitLoanRequest(input: {
  employeeId: string;
  type: LoanType;
  principal: number;
  installment: number;
  startPeriod: string;
  reason: string;
  initialStage?: "Pending HR" | "Pending Finance";
}): LoanRequest {
  const list = getLoanRequests();
  const next =
    list.reduce((m, r) => Math.max(m, parseInt(r.id.replace(/\D/g, ""), 10) || 0), 310) + 1;
  const req: LoanRequest = {
    id: `LNREQ-${next}`,
    employeeId: input.employeeId,
    type: input.type,
    principal: input.principal,
    installment: input.installment,
    startPeriod: input.startPeriod,
    reason: input.reason.trim(),
    submittedOn: formatDate(new Date()),
    status: input.initialStage ?? "Pending HR",
  };
  saveCollection(LOAN_REQUESTS_KEY, [req, ...list]);
  logAudit({
    module: "Loans",
    action: "Submitted loan request",
    target: `${req.id} · ${req.employeeId}`,
    amount: req.principal,
    note: `${req.type} · ${req.installment}/mo starting ${periodLabel(req.startPeriod)}`,
  });
  notify({
    title: `New ${req.type.toLowerCase()} application`,
    description: `${req.id} (${req.principal}) awaits ${req.status === "Pending Finance" ? "Finance review" : "HR initial review"}.`,
    link: "/compensation/loans",
    actionText: "Review",
    category: "requests",
    recipientRole: req.status === "Pending Finance" ? "finance_manager" : "hr_manager",
  });
  return req;
}

export function forwardLoanRequestToFinance(
  id: string,
  reviewer: string,
  comment: string
): LoanRequest | null {
  const list = getLoanRequests();
  const idx = list.findIndex((r) => r.id === id);
  if (idx < 0) return null;
  const updated: LoanRequest = {
    ...list[idx],
    status: "Pending Finance",
    hrReviewedBy: reviewer,
    hrReviewedOn: formatDate(new Date()),
    hrComment: comment.trim() || "Eligibility checked by HR — forwarded to Finance Officer.",
  };
  list[idx] = updated;
  saveCollection(LOAN_REQUESTS_KEY, list);
  logAudit({
    module: "Loans",
    action: "Forwarded loan request to Finance",
    target: `${updated.id} · ${updated.employeeId}`,
    amount: updated.principal,
    note: updated.hrComment,
  });
  notify({
    title: `Loan application ${updated.id} forwarded`,
    description: `HR forwarded ${updated.employeeId}'s request to Finance Officer.`,
    link: "/compensation/loans",
    actionText: "Decide",
    category: "requests",
    recipientRole: "finance_manager",
  });
  return updated;
}

export function approveLoanRequest(
  id: string,
  reviewer: string,
  comment: string
): { request: LoanRequest; loan: EmployeeLoan } | null {
  const list = getLoanRequests();
  const idx = list.findIndex((r) => r.id === id);
  if (idx < 0) return null;
  const req = list[idx];
  const loan = createLoan({
    employeeId: req.employeeId,
    type: req.type,
    principal: req.principal,
    installment: req.installment,
    startPeriod: req.startPeriod,
    reason: req.reason,
    approvedBy: reviewer,
  });
  const updated: LoanRequest = {
    ...req,
    status: "Approved",
    financeReviewedBy: reviewer,
    financeReviewedOn: formatDate(new Date()),
    financeComment: comment.trim() || "Approved and scheduled for payroll recovery.",
    issuedLoanId: loan.id,
  };
  list[idx] = updated;
  saveCollection(LOAN_REQUESTS_KEY, list);
  return { request: updated, loan };
}

export function rejectLoanRequest(
  id: string,
  reviewer: string,
  comment: string,
  stage: "HR" | "Finance"
): LoanRequest | null {
  const list = getLoanRequests();
  const idx = list.findIndex((r) => r.id === id);
  if (idx < 0) return null;
  const today = formatDate(new Date());
  const req = list[idx];
  const updated: LoanRequest = {
    ...req,
    status: "Rejected",
    ...(stage === "HR"
      ? { hrReviewedBy: reviewer, hrReviewedOn: today, hrComment: comment }
      : { financeReviewedBy: reviewer, financeReviewedOn: today, financeComment: comment }),
  };
  list[idx] = updated;
  saveCollection(LOAN_REQUESTS_KEY, list);
  logAudit({
    module: "Loans",
    action: `Rejected loan request (${stage})`,
    target: `${updated.id} · ${updated.employeeId}`,
    amount: updated.principal,
    note: comment,
  });
  notifyEmployee(updated.employeeId, {
    title: `Loan request ${updated.id} rejected`,
    description: `Reason: ${comment}`,
    link: "/compensation/loans",
    category: "requests",
  });
  return updated;
}
