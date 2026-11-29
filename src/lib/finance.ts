/**
 * Finance workspace data — increments (compensation revisions) and medical claims.
 * Stored in localStorage like the rest of the app (see db.ts). Seeds are created lazily
 * on first read so pages never render before the data exists.
 */

import {
  type Employee,
  type EmployeeCompensationOverride,
  type PayrollItem,
  getCollection,
  saveCollection,
  initialEmployees,
} from "./db";
import {
  calculateEmployeePayrollBreakdown,
  getEmployeeOverride,
  getEmployeePayStructure,
} from "./payrollResolver";

export const INCREMENTS_KEY = "db_increments";
export const MEDICAL_CLAIMS_KEY = "db_medical_claims";
const FINANCE_SEED_FLAG = "db_finance_v1";

/** Current payroll cycle used across the seed data */
export const CURRENT_CYCLE = "Jun 2035";
export const CLAIM_YEAR = "2035";

/** Monthly budget for salary increases approved in the current cycle */
export const MONTHLY_INCREMENT_BUDGET = 1500;

export type IncrementType = "Annual" | "Promotion" | "Performance" | "Market Adjustment";
export type IncrementStatus = "Pending" | "Approved" | "Rejected";

export interface IncrementRequest {
  id: string;
  employeeId: string;
  type: IncrementType;
  currentSalary: number;
  proposedSalary: number;
  effectiveDate: string;
  reason: string;
  requestedBy: string;
  requestedByRole: string;
  submittedOn: string;
  status: IncrementStatus;
  reviewedBy?: string;
  reviewedOn?: string;
  financeComment?: string;
}

export type ClaimCategory =
  | "OPD"
  | "Hospitalization"
  | "Dental"
  | "Optical"
  | "Medicines"
  | "Maternity";

export type ClaimStatus = "Pending" | "Approved" | "Rejected" | "Reimbursed";

export interface MedicalClaim {
  id: string;
  employeeId: string;
  category: ClaimCategory;
  claimDate: string;
  provider: string;
  description: string;
  amount: number;
  approvedAmount?: number;
  receiptName?: string;
  submittedOn: string;
  status: ClaimStatus;
  reviewedBy?: string;
  reviewedOn?: string;
  financeComment?: string;
  reimbursedOn?: string;
  payoutCycle?: string;
}

export const INCREMENT_TYPES: IncrementType[] = [
  "Annual",
  "Promotion",
  "Performance",
  "Market Adjustment",
];

export const CLAIM_CATEGORIES: ClaimCategory[] = [
  "OPD",
  "Hospitalization",
  "Dental",
  "Optical",
  "Medicines",
  "Maternity",
];

/** Yearly medical reimbursement limit by employment type */
export function getMedicalLimit(employmentType: string | undefined): number {
  const t = String(employmentType || "").toLowerCase();
  if (t.includes("full")) return 2000;
  if (t.includes("part")) return 1000;
  if (t.includes("intern")) return 500;
  if (t.includes("freelance")) return 300;
  return 1000;
}

export function formatToday(): string {
  return new Date().toLocaleDateString("en-GB", {
    day: "2-digit",
    month: "short",
    year: "numeric",
  });
}

export function getEmployees(): Employee[] {
  return getCollection<Employee[]>("db_employees", initialEmployees);
}

export function findEmployee(employeeId: string, employees?: Employee[]): Employee | undefined {
  return (employees || getEmployees()).find((e) => e.id === employeeId);
}

/** Base salary the payroll engine currently uses for this employee */
export function getCurrentBaseSalary(employee: Employee): number {
  const structure = getEmployeePayStructure(employee.id, employee.dept);
  const override = getEmployeeOverride(employee.id, structure?.id);
  return calculateEmployeePayrollBreakdown({ employee, structure, override }).baseSalary;
}

export function incrementPercent(req: Pick<IncrementRequest, "currentSalary" | "proposedSalary">): number {
  if (!req.currentSalary) return 0;
  return ((req.proposedSalary - req.currentSalary) / req.currentSalary) * 100;
}

// ---------------------------------------------------------------------------
// Seeds
// ---------------------------------------------------------------------------

function buildSeedIncrements(): IncrementRequest[] {
  const employees = getEmployees();
  type SeedRow = Omit<IncrementRequest, "currentSalary" | "proposedSalary"> & { pct: number };
  const rows: SeedRow[] = [
    { id: "INC-1007", employeeId: "EMP-0178", type: "Performance", pct: 8, effectiveDate: "01 Jul 2035", reason: "Top performer in Q2 review (score 90/100); led the design-system rollout.", requestedBy: "Sara Kim", requestedByRole: "Team lead", submittedOn: "18 Jun 2035", status: "Pending" },
    { id: "INC-1006", employeeId: "EMP-0289", type: "Promotion", pct: 12, effectiveDate: "01 Jul 2035", reason: "Promoted from HR Officer to Senior HR Officer after onboarding programme results.", requestedBy: "Olivia Mason", requestedByRole: "HR manager", submittedOn: "16 Jun 2035", status: "Pending" },
    { id: "INC-1005", employeeId: "EMP-0159", type: "Annual", pct: 5, effectiveDate: "01 Jul 2035", reason: "Annual revision — completed 1 year; meets expectations.", requestedBy: "Olivia Mason", requestedByRole: "HR manager", submittedOn: "15 Jun 2035", status: "Pending" },
    { id: "INC-1004", employeeId: "EMP-0275", type: "Market Adjustment", pct: 10, effectiveDate: "01 Jul 2035", reason: "Salary below market band for Graphic Designer; retention risk flagged.", requestedBy: "Olivia Mason", requestedByRole: "HR manager", submittedOn: "12 Jun 2035", status: "Pending" },
    { id: "INC-1003", employeeId: "EMP-0115", type: "Annual", pct: 4, effectiveDate: "01 Jun 2035", reason: "Annual revision for site supervisors.", requestedBy: "Olivia Mason", requestedByRole: "HR manager", submittedOn: "20 May 2035", status: "Approved", reviewedBy: "Farah Nabila", reviewedOn: "24 May 2035", financeComment: "Within annual revision budget." },
    { id: "INC-1002", employeeId: "EMP-0356", type: "Performance", pct: 15, effectiveDate: "01 Jun 2035", reason: "Customer satisfaction score improvement.", requestedBy: "Olivia Mason", requestedByRole: "HR manager", submittedOn: "18 May 2035", status: "Rejected", reviewedBy: "Farah Nabila", reviewedOn: "22 May 2035", financeComment: "Exceeds the 10% performance cap; resubmit at 8% next cycle." },
  ];

  return rows.map(({ pct, ...r }) => {
    const emp = employees.find((e) => e.id === r.employeeId);
    const current = emp ? getCurrentBaseSalary(emp) : 2800;
    return {
      ...r,
      currentSalary: current,
      proposedSalary: Math.round(current * (1 + pct / 100)),
    };
  });
}

const SEED_CLAIMS: MedicalClaim[] = [
  { id: "MED-2041", employeeId: "EMP-0312", category: "Hospitalization", claimDate: "14 Jun 2035", provider: "St. Mary General Hospital", description: "2-day admission for viral fever, room and lab charges.", amount: 850, receiptName: "hospital-invoice-0614.pdf", submittedOn: "17 Jun 2035", status: "Pending" },
  { id: "MED-2040", employeeId: "EMP-0178", category: "OPD", claimDate: "12 Jun 2035", provider: "CityCare Clinic", description: "General physician consultation and blood test.", amount: 120, receiptName: "citycare-receipt.pdf", submittedOn: "13 Jun 2035", status: "Pending" },
  { id: "MED-2039", employeeId: "EMP-0275", category: "Dental", claimDate: "10 Jun 2035", provider: "BrightSmile Dental", description: "Root canal treatment (first sitting).", amount: 420, receiptName: "brightsmile-0610.jpg", submittedOn: "11 Jun 2035", status: "Pending" },
  { id: "MED-2038", employeeId: "EMP-0115", category: "Optical", claimDate: "05 Jun 2035", provider: "VisionPlus Opticals", description: "Prescription glasses.", amount: 180, receiptName: "visionplus.pdf", submittedOn: "06 Jun 2035", status: "Approved", approvedAmount: 180, reviewedBy: "Farah Nabila", reviewedOn: "08 Jun 2035", financeComment: "Within optical sub-limit." },
  { id: "MED-2037", employeeId: "EMP-0289", category: "Medicines", claimDate: "28 May 2035", provider: "HealthFirst Pharmacy", description: "Monthly prescribed medicines.", amount: 95, receiptName: "pharmacy-may.pdf", submittedOn: "30 May 2035", status: "Reimbursed", approvedAmount: 95, reviewedBy: "Farah Nabila", reviewedOn: "02 Jun 2035", reimbursedOn: "05 Jun 2035", payoutCycle: "May 2035" },
  { id: "MED-2036", employeeId: "EMP-0234", category: "OPD", claimDate: "20 May 2035", provider: "CityCare Clinic", description: "Specialist consultation (ENT).", amount: 150, receiptName: "ent-consult.pdf", submittedOn: "21 May 2035", status: "Reimbursed", approvedAmount: 150, reviewedBy: "Farah Nabila", reviewedOn: "23 May 2035", reimbursedOn: "05 Jun 2035", payoutCycle: "May 2035" },
  { id: "MED-2035", employeeId: "EMP-0356", category: "Optical", claimDate: "15 May 2035", provider: "LuxEye Boutique", description: "Designer sunglasses (non-prescription).", amount: 310, receiptName: "luxeye.pdf", submittedOn: "16 May 2035", status: "Rejected", reviewedBy: "Farah Nabila", reviewedOn: "18 May 2035", financeComment: "Non-prescription eyewear is not covered by the medical policy." },
  { id: "MED-2034", employeeId: "EMP-0291", category: "Hospitalization", claimDate: "02 Apr 2035", provider: "Northside Surgical Centre", description: "Day-care surgery (minor).", amount: 1400, receiptName: "northside-surgery.pdf", submittedOn: "05 Apr 2035", status: "Reimbursed", approvedAmount: 1400, reviewedBy: "Farah Nabila", reviewedOn: "08 Apr 2035", reimbursedOn: "28 Apr 2035", payoutCycle: "Apr 2035" },
];

function ensureFinanceSeeds() {
  if (localStorage.getItem(FINANCE_SEED_FLAG)) return;
  localStorage.setItem(INCREMENTS_KEY, JSON.stringify(buildSeedIncrements()));
  localStorage.setItem(MEDICAL_CLAIMS_KEY, JSON.stringify(SEED_CLAIMS));
  localStorage.setItem(FINANCE_SEED_FLAG, "true");
}

export function getIncrements(): IncrementRequest[] {
  ensureFinanceSeeds();
  return getCollection<IncrementRequest[]>(INCREMENTS_KEY, []);
}

export function getMedicalClaims(): MedicalClaim[] {
  ensureFinanceSeeds();
  return getCollection<MedicalClaim[]>(MEDICAL_CLAIMS_KEY, []);
}

// ---------------------------------------------------------------------------
// Increment actions
// ---------------------------------------------------------------------------

/** Writes the new base salary into compensation overrides so Payroll picks it up. */
function applySalaryToPayroll(employee: Employee, newBase: number, note: string) {
  const overrides = getCollection<EmployeeCompensationOverride[]>("db_comp_overrides", []);
  const structure = getEmployeePayStructure(employee.id, employee.dept);
  const idx = overrides.findIndex((o) => o.employeeId === employee.id);
  if (idx >= 0) {
    overrides[idx] = { ...overrides[idx], baseSalaryOverride: newBase, customNotes: note };
  } else {
    overrides.push({
      employeeId: employee.id,
      structureId: structure?.id || "",
      baseSalaryOverride: newBase,
      componentOverrides: [],
      customNotes: note,
    });
  }
  saveCollection("db_comp_overrides", overrides);
}

export function approveIncrement(id: string, reviewer: string, comment: string): IncrementRequest | null {
  const list = getIncrements();
  const idx = list.findIndex((r) => r.id === id);
  if (idx < 0) return null;
  const req = list[idx];
  const employee = findEmployee(req.employeeId);
  if (!employee) return null;

  // Re-read the live salary so the increment applies on top of any change since submission
  const liveBase = getCurrentBaseSalary(employee);
  const pct = incrementPercent(req);
  const proposed = liveBase === req.currentSalary ? req.proposedSalary : Math.round(liveBase * (1 + pct / 100));

  const updated: IncrementRequest = {
    ...req,
    currentSalary: liveBase,
    proposedSalary: proposed,
    status: "Approved",
    reviewedBy: reviewer,
    reviewedOn: formatToday(),
    financeComment: comment || undefined,
  };
  list[idx] = updated;
  saveCollection(INCREMENTS_KEY, list);
  applySalaryToPayroll(
    employee,
    proposed,
    `${req.type} increment ${req.id} (+${pct.toFixed(1)}%) effective ${req.effectiveDate}`
  );
  return updated;
}

export function rejectIncrement(id: string, reviewer: string, comment: string): IncrementRequest | null {
  const list = getIncrements();
  const idx = list.findIndex((r) => r.id === id);
  if (idx < 0) return null;
  list[idx] = {
    ...list[idx],
    status: "Rejected",
    reviewedBy: reviewer,
    reviewedOn: formatToday(),
    financeComment: comment,
  };
  saveCollection(INCREMENTS_KEY, list);
  return list[idx];
}

/** Finance-initiated revision: recorded and applied in one step. */
export function createAndApplyIncrement(input: {
  employeeId: string;
  type: IncrementType;
  proposedSalary: number;
  effectiveDate: string;
  reason: string;
  reviewer: string;
  reviewerRole: string;
}): IncrementRequest | null {
  const employee = findEmployee(input.employeeId);
  if (!employee) return null;
  const list = getIncrements();
  const nextNum =
    list.reduce((max, r) => Math.max(max, parseInt(r.id.replace(/\D/g, ""), 10) || 0), 1000) + 1;
  const current = getCurrentBaseSalary(employee);
  const req: IncrementRequest = {
    id: `INC-${nextNum}`,
    employeeId: employee.id,
    type: input.type,
    currentSalary: current,
    proposedSalary: input.proposedSalary,
    effectiveDate: input.effectiveDate,
    reason: input.reason,
    requestedBy: input.reviewer,
    requestedByRole: input.reviewerRole,
    submittedOn: formatToday(),
    status: "Approved",
    reviewedBy: input.reviewer,
    reviewedOn: formatToday(),
    financeComment: "Initiated and approved by Finance.",
  };
  saveCollection(INCREMENTS_KEY, [req, ...list]);
  applySalaryToPayroll(
    employee,
    input.proposedSalary,
    `${input.type} increment ${req.id} effective ${input.effectiveDate}`
  );
  return req;
}

// ---------------------------------------------------------------------------
// Medical claim actions
// ---------------------------------------------------------------------------

/** Amount already granted (approved or paid) to an employee in the claim year */
export function getMedicalUsed(employeeId: string, claims?: MedicalClaim[], excludeId?: string): number {
  return (claims || getMedicalClaims())
    .filter(
      (c) =>
        c.employeeId === employeeId &&
        c.id !== excludeId &&
        (c.status === "Approved" || c.status === "Reimbursed") &&
        c.claimDate.endsWith(CLAIM_YEAR)
    )
    .reduce((sum, c) => sum + (c.approvedAmount ?? c.amount), 0);
}

export function getMedicalRemaining(employee: Employee, claims?: MedicalClaim[], excludeId?: string): number {
  return Math.max(0, getMedicalLimit(employee.type) - getMedicalUsed(employee.id, claims, excludeId));
}

function updateClaim(id: string, patch: Partial<MedicalClaim>): MedicalClaim | null {
  const list = getMedicalClaims();
  const idx = list.findIndex((c) => c.id === id);
  if (idx < 0) return null;
  list[idx] = { ...list[idx], ...patch };
  saveCollection(MEDICAL_CLAIMS_KEY, list);
  return list[idx];
}

export function approveClaim(id: string, approvedAmount: number, reviewer: string, comment: string) {
  return updateClaim(id, {
    status: "Approved",
    approvedAmount,
    reviewedBy: reviewer,
    reviewedOn: formatToday(),
    financeComment: comment || undefined,
  });
}

export function rejectClaim(id: string, reviewer: string, comment: string) {
  return updateClaim(id, {
    status: "Rejected",
    reviewedBy: reviewer,
    reviewedOn: formatToday(),
    financeComment: comment,
  });
}

export function markClaimReimbursed(id: string, cycle: string = CURRENT_CYCLE) {
  return updateClaim(id, {
    status: "Reimbursed",
    reimbursedOn: formatToday(),
    payoutCycle: cycle,
  });
}

export function submitClaim(input: {
  employeeId: string;
  category: ClaimCategory;
  claimDate: string;
  provider: string;
  description: string;
  amount: number;
  receiptName?: string;
}): MedicalClaim {
  const list = getMedicalClaims();
  const nextNum =
    list.reduce((max, c) => Math.max(max, parseInt(c.id.replace(/\D/g, ""), 10) || 0), 2000) + 1;
  const claim: MedicalClaim = {
    id: `MED-${nextNum}`,
    ...input,
    submittedOn: formatToday(),
    status: "Pending",
  };
  saveCollection(MEDICAL_CLAIMS_KEY, [claim, ...list]);
  return claim;
}

// ---------------------------------------------------------------------------
// Payroll summary (for the finance dashboard)
// ---------------------------------------------------------------------------

export function parseMoney(v: string | number | undefined): number {
  if (typeof v === "number") return v;
  return parseFloat(String(v || "").replace(/[^0-9.-]/g, "")) || 0;
}

export function getPayrollSummary() {
  const payroll = getCollection<PayrollItem[]>("db_payroll", []);
  const employees = getEmployees();
  const byStatus: Record<string, number> = {};
  const byDept: Record<string, number> = {};
  let totalNet = 0;
  let totalBase = 0;
  let totalDeductions = 0;
  payroll.forEach((p) => {
    byStatus[p.status] = (byStatus[p.status] || 0) + 1;
    const net = parseMoney(p.total);
    totalNet += net;
    totalBase += parseMoney(p.salary);
    totalDeductions += parseMoney(p.deduct);
    const dept = p.subRole || "Other";
    byDept[dept] = (byDept[dept] || 0) + net;
  });
  const processedIds = new Set(payroll.map((p) => p.id));
  const notProcessed = employees.filter((e) => !processedIds.has(e.id)).length;
  return {
    records: payroll.length,
    headcount: employees.length,
    notProcessed,
    paid: byStatus["Paid"] || 0,
    pending: (byStatus["Pending"] || 0) + (byStatus["Processed"] || 0) + (byStatus["Draft"] || 0),
    totalNet,
    totalBase,
    totalDeductions,
    byDept: Object.entries(byDept)
      .map(([dept, amount]) => ({ dept, amount }))
      .sort((a, b) => b.amount - a.amount),
  };
}
