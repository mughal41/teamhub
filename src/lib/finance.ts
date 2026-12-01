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
  initialOverrides,
} from "./db";
import {

  calculateEmployeePayrollBreakdown,
  getEmployeeOverride,
  getEmployeePayStructure,
} from "./payrollResolver";
import type { RoleId } from "./rbac";
import { ROLE_IDENTITY } from "./roleScope";
import { logAudit } from "./audit";
import { periodKey } from "./loans";
import {
  currentCycleLabel,
  currentPeriodEnd,
  currentPeriodKey,
  currentYear,
  firstOpenPeriodStartISO,
  isPeriodClosed,
} from "./cycle";

export const INCREMENTS_KEY = "db_increments";
export const MEDICAL_CLAIMS_KEY = "db_medical_claims";
const FINANCE_SEED_FLAG = "db_finance_v2";

/** Current payroll cycle and benefit year — derived from paid runs (see cycle.ts) */
export const CURRENT_CYCLE = (): string => currentCycleLabel();
export const CLAIM_YEAR = (): string => currentYear();

/** Monthly budget for salary increases approved in the current cycle */
/**
 * Yearly budget for salary increases. An increment's cost against a year is the
 * monthly raise × the months it is paid in that year (effective month → December),
 * so the budget resets every year instead of accumulating forever.
 */
export const ANNUAL_INCREMENT_BUDGET = 12000;

/** Cost of one increment inside `year` (0 when it takes effect in another year) */
export function incrementCostInYear(
  req: Pick<IncrementRequest, "currentSalary" | "proposedSalary" | "effectiveDate">,
  year: string = currentYear()
): number {
  const iso = toISODate(req.effectiveDate);
  if (iso.slice(0, 4) !== year) return 0;
  const months = 12 - Number(iso.slice(5, 7)) + 1;
  return Math.max(0, req.proposedSalary - req.currentSalary) * months;
}

/** Approved increment spend charged to `year` */
export function incrementBudgetUsed(list: IncrementRequest[], year: string = currentYear()): number {
  return list
    .filter((r) => r.status === "Approved")
    .reduce((s, r) => s + incrementCostInYear(r, year), 0);
}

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
  /** Payroll period whose payslip carries this claim (set when payroll is finalized) */
  includedInPayroll?: string;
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

/** Base salary the payroll engine uses for this employee in the period ending `periodEnd` */
export function getCurrentBaseSalary(employee: Employee, periodEnd: Date = currentPeriodEnd()): number {
  const structure = getEmployeePayStructure(employee.id, employee.dept);
  const override = getEmployeeOverride(employee.id, structure?.id);
  return calculateEmployeePayrollBreakdown({ employee, structure, override, periodEnd }).baseSalary;
}

const MONTHS = ["jan", "feb", "mar", "apr", "may", "jun", "jul", "aug", "sep", "oct", "nov", "dec"];

/** "01 Jul 2035" → "2035-07-01" (also accepts ISO input unchanged) */
export function toISODate(display: string): string {
  if (/^\d{4}-\d{2}-\d{2}$/.test(display)) return display;
  const m = display.trim().match(/^(\d{1,2})\s+([A-Za-z]{3})[a-z]*\s+(\d{4})$/);
  if (!m) return display;
  const month = MONTHS.indexOf(m[2].toLowerCase()) + 1;
  return `${m[3]}-${String(month).padStart(2, "0")}-${m[1].padStart(2, "0")}`;
}

/** Salary the employee earns on the day before `isoDate` (the baseline an increment builds on) */
function baseBefore(employee: Employee, isoDate: string): number {
  const d = new Date(isoDate);
  d.setDate(d.getDate() - 1);
  return getCurrentBaseSalary(employee, d);
}

/** True when an approved increment only starts after the current payroll period */
export function isScheduled(req: IncrementRequest): boolean {
  return req.status === "Approved" && new Date(toISODate(req.effectiveDate)) > currentPeriodEnd();
}

// ---------------------------------------------------------------------------
// Separation of duties — nobody approves their own salary or claim
// ---------------------------------------------------------------------------

export function getOwnEmployeeId(roleId: RoleId | undefined): string | undefined {
  return roleId ? ROLE_IDENTITY[roleId]?.employeeId : undefined;
}

export const FINANCE_EMPLOYEE_ID = ROLE_IDENTITY.finance_manager.employeeId;

/**
 * Who may approve/reject an item for `employeeId`:
 * - Finance manager (full access) for everyone except themself
 * - HR manager as second signatory for the Finance manager's own items
 */
export function canDecideFor(
  roleId: RoleId | undefined,
  hasFullAccess: boolean,
  employeeId: string
): boolean {
  if (!roleId) return false;
  if (employeeId === getOwnEmployeeId(roleId)) return false;
  if (hasFullAccess) return true;
  return roleId === "hr_manager" && employeeId === FINANCE_EMPLOYEE_ID;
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
    { id: "INC-1008", employeeId: "EMP-0320", type: "Annual", pct: 6, effectiveDate: "01 Jul 2035", reason: "Annual revision for the Finance manager — needs a second signatory (HR manager).", requestedBy: "Olivia Mason", requestedByRole: "HR manager", submittedOn: "19 Jun 2035", status: "Pending" },
    { id: "INC-1007", employeeId: "EMP-0178", type: "Performance", pct: 8, effectiveDate: "01 Jul 2035", reason: "Top performer in Q2 review (score 90/100); led the design-system rollout.", requestedBy: "Sara Kim", requestedByRole: "Team lead", submittedOn: "18 Jun 2035", status: "Pending" },
    { id: "INC-1006", employeeId: "EMP-0289", type: "Promotion", pct: 12, effectiveDate: "01 Jul 2035", reason: "Promoted from HR Officer to Senior HR Officer after onboarding programme results.", requestedBy: "Olivia Mason", requestedByRole: "HR manager", submittedOn: "16 Jun 2035", status: "Pending" },
    { id: "INC-1005", employeeId: "EMP-0159", type: "Annual", pct: 5, effectiveDate: "01 Jul 2035", reason: "Annual revision — completed 1 year; meets expectations.", requestedBy: "Olivia Mason", requestedByRole: "HR manager", submittedOn: "15 Jun 2035", status: "Pending" },
    { id: "INC-1004", employeeId: "EMP-0275", type: "Market Adjustment", pct: 10, effectiveDate: "01 Jul 2035", reason: "Salary below market band for Graphic Designer; retention risk flagged.", requestedBy: "Olivia Mason", requestedByRole: "HR manager", submittedOn: "12 Jun 2035", status: "Pending" },
    { id: "INC-1003", employeeId: "EMP-0115", type: "Annual", pct: 4, effectiveDate: "01 Jun 2035", reason: "Annual revision for site supervisors.", requestedBy: "Olivia Mason", requestedByRole: "HR manager", submittedOn: "20 May 2035", status: "Approved", reviewedBy: "Farah Nabila", reviewedOn: "24 May 2035", financeComment: "Within annual revision budget." },
    { id: "INC-1002", employeeId: "EMP-0356", type: "Performance", pct: 15, effectiveDate: "01 Jun 2035", reason: "Customer satisfaction score improvement.", requestedBy: "Olivia Mason", requestedByRole: "HR manager", submittedOn: "18 May 2035", status: "Rejected", reviewedBy: "Farah Nabila", reviewedOn: "22 May 2035", financeComment: "Exceeds the 10% performance cap; resubmit at 8% next cycle." },
  ];

  return rows.map(({ pct, ...r }) => {
    const emp = employees.find((e) => e.id === r.employeeId);
    const current = emp ? getBaseBefore(emp, toISODate(r.effectiveDate)) : 2800;
    const req: IncrementRequest = {
      ...r,
      currentSalary: current,
      proposedSalary: Math.round(current * (1 + pct / 100)),
    };
    // Approved seed increments must exist in payroll too
    if (emp && req.status === "Approved") {
      addSalaryRevision(emp, toISODate(req.effectiveDate), req.proposedSalary, req.id, true);
    }
    return req;
  });
}

const SEED_CLAIMS: MedicalClaim[] = [
  { id: "MED-2042", employeeId: "EMP-0320", category: "OPD", claimDate: "16 Jun 2035", provider: "CityCare Clinic", description: "Follow-up consultation and prescription.", amount: 90, receiptName: "citycare-0616.pdf", submittedOn: "17 Jun 2035", status: "Pending" },
  { id: "MED-2041", employeeId: "EMP-0312", category: "Hospitalization", claimDate: "14 Jun 2035", provider: "St. Mary General Hospital", description: "2-day admission for viral fever, room and lab charges.", amount: 850, receiptName: "hospital-invoice-0614.pdf", submittedOn: "17 Jun 2035", status: "Pending" },
  { id: "MED-2040", employeeId: "EMP-0178", category: "OPD", claimDate: "12 Jun 2035", provider: "CityCare Clinic", description: "General physician consultation and blood test.", amount: 120, receiptName: "citycare-receipt.pdf", submittedOn: "13 Jun 2035", status: "Pending" },
  { id: "MED-2039", employeeId: "EMP-0275", category: "Dental", claimDate: "10 Jun 2035", provider: "BrightSmile Dental", description: "Root canal treatment (first sitting).", amount: 420, receiptName: "brightsmile-0610.jpg", submittedOn: "11 Jun 2035", status: "Pending" },
  { id: "MED-2038", employeeId: "EMP-0115", category: "Optical", claimDate: "05 Jun 2035", provider: "VisionPlus Opticals", description: "Prescription glasses.", amount: 180, receiptName: "visionplus.pdf", submittedOn: "06 Jun 2035", status: "Approved", approvedAmount: 180, reviewedBy: "Farah Nabila", reviewedOn: "08 Jun 2035", financeComment: "Within optical sub-limit." },
  { id: "MED-2037", employeeId: "EMP-0289", category: "Medicines", claimDate: "28 May 2035", provider: "HealthFirst Pharmacy", description: "Monthly prescribed medicines.", amount: 95, receiptName: "pharmacy-may.pdf", submittedOn: "30 May 2035", status: "Reimbursed", approvedAmount: 95, reviewedBy: "Farah Nabila", reviewedOn: "02 Jun 2035", reimbursedOn: "05 Jun 2035", payoutCycle: "May 2035" },
  { id: "MED-2036", employeeId: "EMP-0234", category: "OPD", claimDate: "20 May 2035", provider: "CityCare Clinic", description: "Specialist consultation (ENT).", amount: 150, receiptName: "ent-consult.pdf", submittedOn: "21 May 2035", status: "Reimbursed", approvedAmount: 150, reviewedBy: "Farah Nabila", reviewedOn: "23 May 2035", reimbursedOn: "05 Jun 2035", payoutCycle: "May 2035" },
  { id: "MED-2035", employeeId: "EMP-0356", category: "Optical", claimDate: "15 May 2035", provider: "LuxEye Boutique", description: "Designer sunglasses (non-prescription).", amount: 310, receiptName: "luxeye.pdf", submittedOn: "16 May 2035", status: "Rejected", reviewedBy: "Farah Nabila", reviewedOn: "18 May 2035", financeComment: "Non-prescription eyewear is not covered by the medical policy." },
  { id: "MED-2034", employeeId: "EMP-0291", category: "Hospitalization", claimDate: "02 Apr 2035", provider: "Northside Surgical Centre", description: "Day-care surgery (minor).", amount: 1400, receiptName: "northside-surgery.pdf", submittedOn: "05 Apr 2035", status: "Reimbursed", approvedAmount: 1400, reviewedBy: "Farah Nabila", reviewedOn: "08 Apr 2035", reimbursedOn: "28 Apr 2035", payoutCycle: "Apr 2035" },
];

/**
 * v1 wrote approved increments straight into `baseSalaryOverride`, which ignored the
 * effective date. Undo those writes (restoring the original contract salary) before
 * re-seeding with date-aware salary revisions.
 */
function undoV1SalaryWrites() {
  const overrides = getCollection<EmployeeCompensationOverride[]>("db_comp_overrides", []);
  const cleaned = overrides.map((o) => {
    const { salaryRevisions: _drop, ...rest } = o;
    if (!/increment INC-\d+/.test(o.customNotes || "")) return rest;
    const original = initialOverrides.find((i) => i.employeeId === o.employeeId);
    const { baseSalaryOverride: _base, customNotes: _notes, ...withoutBase } = rest;
    return original
      ? { ...withoutBase, baseSalaryOverride: original.baseSalaryOverride, customNotes: original.customNotes }
      : withoutBase;
  });
  // Written silently: this runs during a render, so no change events may fire here
  localStorage.setItem("db_comp_overrides", JSON.stringify(cleaned));
}

function ensureFinanceSeeds() {
  if (localStorage.getItem(FINANCE_SEED_FLAG)) return;
  undoV1SalaryWrites();
  localStorage.setItem(INCREMENTS_KEY, JSON.stringify(buildSeedIncrements()));
  localStorage.setItem(MEDICAL_CLAIMS_KEY, JSON.stringify(SEED_CLAIMS));
  localStorage.removeItem("db_finance_v1");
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

/**
 * Records an approved salary as a dated revision. Payroll only uses it for periods
 * ending on or after `isoDate`, so a July increment never touches June's payroll.
 */
function addSalaryRevision(
  employee: Employee,
  isoDate: string,
  newBase: number,
  ref: string,
  silent = false
) {
  const overrides = getCollection<EmployeeCompensationOverride[]>("db_comp_overrides", []);
  const structure = getEmployeePayStructure(employee.id, employee.dept);
  const idx = overrides.findIndex((o) => o.employeeId === employee.id);
  const revision = { ref, effectiveDate: isoDate, baseSalary: newBase };
  if (idx >= 0) {
    const existing = (overrides[idx].salaryRevisions || []).filter((r) => r.ref !== ref);
    overrides[idx] = { ...overrides[idx], salaryRevisions: [...existing, revision] };
  } else {
    overrides.push({
      employeeId: employee.id,
      structureId: structure?.id || "",
      componentOverrides: [],
      salaryRevisions: [revision],
    });
  }
  if (silent) localStorage.setItem("db_comp_overrides", JSON.stringify(overrides));
  else saveCollection("db_comp_overrides", overrides);
}

export function isoToDisplay(iso: string): string {
  return new Date(`${iso}T00:00:00`).toLocaleDateString("en-GB", { day: "2-digit", month: "short", year: "numeric" });
}

/**
 * Effective date actually usable for payroll: if its month is already locked/paid,
 * move it to the first day of the earliest open payroll month.
 */
export function resolveEffectiveDate(display: string): { iso: string; moved: boolean } {
  const iso = toISODate(display);
  const key = iso.slice(0, 7);
  if (!isPeriodClosed(key) && key >= currentPeriodKey()) return { iso, moved: false };
  return { iso: firstOpenPeriodStartISO(key), moved: true };
}

/** Salary on the day before `isoDate` — the baseline an increment effective that day builds on */
export function getBaseBefore(employee: Employee, isoDate: string): number {
  return baseBefore(employee, isoDate);
}

export function approveIncrement(id: string, reviewer: string, comment: string): IncrementRequest | null {
  const list = getIncrements();
  const idx = list.findIndex((r) => r.id === id);
  if (idx < 0) return null;
  const req = list[idx];
  const employee = findEmployee(req.employeeId);
  if (!employee) return null;

  // A payroll month that is already locked/paid cannot change, so an increment dated in
  // it starts from the first open month instead (no silent retro-pay).
  const { iso, moved } = resolveEffectiveDate(req.effectiveDate);
  const effectiveDate = moved ? isoToDisplay(iso) : req.effectiveDate;

  // Re-read the salary in force just before the effective date, so the increment
  // stacks correctly on any other revision approved since submission
  const liveBase = baseBefore(employee, iso);
  const pct = incrementPercent(req);
  const proposed = liveBase === req.currentSalary ? req.proposedSalary : Math.round(liveBase * (1 + pct / 100));
  const movedNote = moved
    ? `Effective date moved from ${req.effectiveDate} to ${effectiveDate} (that payroll month was already locked; no back-pay included).`
    : "";

  const updated: IncrementRequest = {
    ...req,
    effectiveDate,
    currentSalary: liveBase,
    proposedSalary: proposed,
    status: "Approved",
    reviewedBy: reviewer,
    reviewedOn: formatToday(),
    financeComment: [comment, movedNote].filter(Boolean).join(" ") || undefined,
  };
  list[idx] = updated;
  saveCollection(INCREMENTS_KEY, list);
  addSalaryRevision(employee, iso, proposed, req.id);
  logAudit({
    module: "Increments",
    action: "Approved increment",
    target: `${req.id} · ${employee.name}`,
    amount: proposed - liveBase,
    note: `${req.currentSalary === liveBase ? "" : "re-based · "}new base ${proposed} from ${effectiveDate}${moved ? " (moved — month locked)" : ""}${comment ? ` · ${comment}` : ""}`,
  });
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
  logAudit({
    module: "Increments",
    action: "Rejected increment",
    target: `${list[idx].id} · ${findEmployee(list[idx].employeeId)?.name || list[idx].employeeId}`,
    note: comment,
  });
  return list[idx];
}

/** HR manager / team lead raise a request; Finance decides it later. */
export function requestIncrement(input: {
  employeeId: string;
  type: IncrementType;
  proposedSalary: number;
  effectiveDate: string;
  reason: string;
  requestedBy: string;
  requestedByRole: string;
}): IncrementRequest | null {
  const employee = findEmployee(input.employeeId);
  if (!employee) return null;
  const list = getIncrements();
  if (list.some((r) => r.employeeId === input.employeeId && r.status === "Pending")) return null;
  const nextNum =
    list.reduce((max, r) => Math.max(max, parseInt(r.id.replace(/\D/g, ""), 10) || 0), 1000) + 1;
  const req: IncrementRequest = {
    id: `INC-${nextNum}`,
    employeeId: employee.id,
    type: input.type,
    currentSalary: baseBefore(employee, toISODate(input.effectiveDate)),
    proposedSalary: input.proposedSalary,
    effectiveDate: input.effectiveDate,
    reason: input.reason,
    requestedBy: input.requestedBy,
    requestedByRole: input.requestedByRole,
    submittedOn: formatToday(),
    status: "Pending",
  };
  saveCollection(INCREMENTS_KEY, [req, ...list]);
  logAudit({
    module: "Increments",
    action: "Requested increment",
    target: `${req.id} · ${employee.name}`,
    amount: req.proposedSalary - req.currentSalary,
    note: `${req.type} from ${req.effectiveDate}`,
  });
  return req;
}

export function hasPendingIncrement(employeeId: string): boolean {
  return getIncrements().some((r) => r.employeeId === employeeId && r.status === "Pending");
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
  const iso = toISODate(input.effectiveDate);
  const current = baseBefore(employee, iso);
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
  addSalaryRevision(employee, iso, input.proposedSalary, req.id);
  logAudit({
    module: "Increments",
    action: "Granted increment",
    target: `${req.id} · ${employee.name}`,
    amount: input.proposedSalary - current,
    note: `${input.type} · new base ${input.proposedSalary} from ${input.effectiveDate}`,
  });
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
        c.claimDate.endsWith(CLAIM_YEAR())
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
  const res = updateClaim(id, {
    status: "Approved",
    approvedAmount,
    reviewedBy: reviewer,
    reviewedOn: formatToday(),
    financeComment: comment || undefined,
  });
  if (res) {
    logAudit({
      module: "Medical",
      action: approvedAmount < res.amount ? "Partly approved medical claim" : "Approved medical claim",
      target: `${res.id} · ${findEmployee(res.employeeId)?.name || res.employeeId}`,
      amount: approvedAmount,
      note: comment || undefined,
    });
  }
  return res;
}

export function rejectClaim(id: string, reviewer: string, comment: string) {
  const res = updateClaim(id, {
    status: "Rejected",
    reviewedBy: reviewer,
    reviewedOn: formatToday(),
    financeComment: comment,
  });
  if (res) {
    logAudit({
      module: "Medical",
      action: "Rejected medical claim",
      target: `${res.id} · ${findEmployee(res.employeeId)?.name || res.employeeId}`,
      note: comment,
    });
  }
  return res;
}

// ---------------------------------------------------------------------------
// Medical claims ↔ payroll. Approved claims are paid only through a payslip:
// 1. payroll modal pre-fills them as reimbursement lines (getPayableClaims)
// 2. finalizing the payroll tags them with the period (markClaimsIncluded)
// 3. marking that payroll Paid moves them to Reimbursed (markClaimsReimbursed)
// This keeps a claim from being paid twice or silently skipped.
// ---------------------------------------------------------------------------

export const MEDICAL_LINE_PREFIX = "med-";

/** Approved claims not yet on any payslip */
export function getPayableClaims(employeeId: string): MedicalClaim[] {
  return getMedicalClaims().filter(
    (c) => c.employeeId === employeeId && c.status === "Approved" && !c.includedInPayroll
  );
}

/** Claims already tagged to a payslip for this employee and period */
export function getClaimsInPayroll(employeeId: string, period: string): MedicalClaim[] {
  return getMedicalClaims().filter(
    (c) => c.employeeId === employeeId && c.status === "Approved" && c.includedInPayroll === period
  );
}

export function markClaimsIncluded(claimIds: string[], period: string) {
  if (claimIds.length === 0) return;
  const list = getMedicalClaims().map((c) =>
    claimIds.includes(c.id) && c.status === "Approved" ? { ...c, includedInPayroll: period } : c
  );
  saveCollection(MEDICAL_CLAIMS_KEY, list);
}

/** Called when an employee's payroll for `period` is marked Paid */
export function markClaimsReimbursed(employeeId: string, period: string): number {
  let count = 0;
  const list = getMedicalClaims().map((c) => {
    if (c.employeeId === employeeId && c.status === "Approved" && c.includedInPayroll === period) {
      count++;
      return { ...c, status: "Reimbursed" as const, reimbursedOn: formatToday(), payoutCycle: period };
    }
    return c;
  });
  if (count) saveCollection(MEDICAL_CLAIMS_KEY, list);
  return count;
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
  logAudit({
    module: "Medical",
    action: "Submitted medical claim",
    target: `${claim.id} · ${findEmployee(claim.employeeId)?.name || claim.employeeId}`,
    amount: claim.amount,
    note: claim.category,
  });
  return claim;
}

// ---------------------------------------------------------------------------
// Payroll summary (for the finance dashboard)
// ---------------------------------------------------------------------------

export function parseMoney(v: string | number | undefined): number {
  if (typeof v === "number") return v;
  return parseFloat(String(v || "").replace(/[^0-9.-]/g, "")) || 0;
}

/** Summary of one payroll period (defaults to the current cycle) */
export function getPayrollSummary(period: string = CURRENT_CYCLE()) {
  const key = periodKey(period);
  const payroll = getCollection<PayrollItem[]>("db_payroll", []).filter((p) => periodKey(p.date) === key);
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
