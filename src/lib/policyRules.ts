import type { AttendanceRecord, Employee } from "./db";
import { getCollection, saveCollection } from "./db";
import { currentPeriodEnd, currentYear } from "./cycle";
import { periodKey } from "./loans";

export const MEDICAL_RULES_KEY = "db_medical_quota_rules_v1";
export const LATE_RULES_KEY = "db_late_deduction_rules_v1";
export const APPROVAL_CHAIN_KEY = "db_approval_chain_rules_v1";
const POLICY_SEED_FLAG = "db_policy_rules_seeded_v1";

// ---------------------------------------------------------------------------
// 1. Contract Expiry Highlights
// ---------------------------------------------------------------------------

export interface ExpiringContractInfo {
  employee: Employee;
  endDateISO: string;
  daysRemaining: number;
  tier: "expired" | "critical" | "upcoming";
}

export function getOperationalTodayISO(): string {
  // Demo fixtures center around 19 Jun 2035 (period ending 2035-06-30)
  const periodEnd = currentPeriodEnd();
  if (periodEnd.getFullYear() === 2035 && periodEnd.getMonth() === 5) {
    return "2035-06-19";
  }
  const d = new Date(periodEnd.getTime());
  d.setDate(Math.min(19, d.getDate()));
  return d.toISOString().slice(0, 10);
}

export function parseContractEndISO(raw?: string): string | null {
  if (!raw) return null;
  const s = raw.trim();
  if (/^\d{4}-\d{2}-\d{2}$/.test(s)) return s;
  const d = new Date(s);
  if (Number.isNaN(d.getTime())) return null;
  return d.toISOString().slice(0, 10);
}

export function getEmployeeContractAlert(
  emp: Employee,
  withinDays = 60,
  asOfISO: string = getOperationalTodayISO()
): ExpiringContractInfo | null {
  const endISO = parseContractEndISO(emp.contractEndDate);
  if (!endISO) return null;
  if (emp.status === "Terminated" || emp.status === "Resigned") return null;
  const asOfMs = new Date(`${asOfISO}T00:00:00Z`).getTime();
  const endMs = new Date(`${endISO}T00:00:00Z`).getTime();
  const daysRemaining = Math.round((endMs - asOfMs) / (24 * 60 * 60 * 1000));
  if (daysRemaining > withinDays) return null;
  const tier: ExpiringContractInfo["tier"] =
    daysRemaining < 0 ? "expired" : daysRemaining <= 30 ? "critical" : "upcoming";
  return { employee: emp, endDateISO: endISO, daysRemaining, tier };
}

export function getExpiringContracts(
  employees: Employee[],
  withinDays = 60,
  asOfISO: string = getOperationalTodayISO()
): ExpiringContractInfo[] {
  return employees
    .map((e) => getEmployeeContractAlert(e, withinDays, asOfISO))
    .filter((x): x is ExpiringContractInfo => x !== null)
    .sort((a, b) => a.daysRemaining - b.daysRemaining);
}

// ---------------------------------------------------------------------------
// 2. Medical Quota Policy Engine (Monthly / Quarterly / Annual)
// ---------------------------------------------------------------------------

export type PolicyScopeType =
  | "employee"
  | "designation"
  | "role"
  | "employment_type"
  | "org_default";

export type QuotaPeriod = "monthly" | "quarterly" | "annual";

export interface MedicalQuotaRule {
  id: string;
  name: string;
  scopeType: PolicyScopeType;
  /** Employee ID, job designation substring/exact, role id, employment type, or "*" */
  targetValue: string;
  period: QuotaPeriod;
  limitAmount: number;
  active: boolean;
  notes?: string;
}

const DEFAULT_MEDICAL_RULES: MedicalQuotaRule[] = [
  {
    id: "MQR-001",
    name: "Standard Full-Time Annual Medical Cap",
    scopeType: "employment_type",
    targetValue: "Full-Time",
    period: "annual",
    limitAmount: 2400,
    active: true,
    notes: "Default annual medical pool for Full-Time staff.",
  },
  {
    id: "MQR-002",
    name: "Part-Time / Intern Quarterly Medical Allowance",
    scopeType: "employment_type",
    targetValue: "Part-Time",
    period: "quarterly",
    limitAmount: 400,
    active: true,
    notes: "Quarterly cap ($400/quarter) for Part-Time employees.",
  },
  {
    id: "MQR-003",
    name: "Engineering & Design Lead Monthly Cap",
    scopeType: "designation",
    targetValue: "UI Designer",
    period: "annual",
    limitAmount: 2600,
    active: true,
    notes: "Designation-specific annual medical allowance.",
  },
  {
    id: "MQR-004",
    name: "Company Fallback Quota",
    scopeType: "org_default",
    targetValue: "*",
    period: "annual",
    limitAmount: 1200,
    active: true,
    notes: "Applies when no employee, designation, role, or employment-type rule matches.",
  },
];

function ensureSeeds() {
  if (typeof window === "undefined") return;
  if (localStorage.getItem(POLICY_SEED_FLAG)) return;
  if (!localStorage.getItem(MEDICAL_RULES_KEY)) {
    localStorage.setItem(MEDICAL_RULES_KEY, JSON.stringify(DEFAULT_MEDICAL_RULES));
  }
  if (!localStorage.getItem(LATE_RULES_KEY)) {
    localStorage.setItem(LATE_RULES_KEY, JSON.stringify(DEFAULT_LATE_RULES));
  }
  if (!localStorage.getItem(APPROVAL_CHAIN_KEY)) {
    localStorage.setItem(APPROVAL_CHAIN_KEY, JSON.stringify(DEFAULT_APPROVAL_CHAINS));
  }
  localStorage.setItem(POLICY_SEED_FLAG, "true");
}

export function getMedicalQuotaRules(): MedicalQuotaRule[] {
  ensureSeeds();
  return getCollection<MedicalQuotaRule[]>(MEDICAL_RULES_KEY, DEFAULT_MEDICAL_RULES);
}

export function saveMedicalQuotaRule(rule: MedicalQuotaRule): MedicalQuotaRule[] {
  const list = getMedicalQuotaRules();
  const next = list.some((r) => r.id === rule.id)
    ? list.map((r) => (r.id === rule.id ? rule : r))
    : [rule, ...list];
  saveCollection(MEDICAL_RULES_KEY, next);
  return next;
}

export function deleteMedicalQuotaRule(id: string): MedicalQuotaRule[] {
  const next = getMedicalQuotaRules().filter((r) => r.id !== id);
  saveCollection(MEDICAL_RULES_KEY, next);
  return next;
}

const SCOPE_PRIORITY: PolicyScopeType[] = [
  "employee",
  "designation",
  "role",
  "employment_type",
  "org_default",
];

function matchesEmployeeTarget(
  emp: Employee,
  scopeType: PolicyScopeType,
  targetValue: string,
  roleId?: string
): boolean {
  const t = targetValue.trim().toLowerCase();
  if (scopeType === "org_default") return true;
  if (scopeType === "employee") return emp.id.toLowerCase() === t;
  if (scopeType === "designation") {
    const r = (emp.role || "").toLowerCase();
    return r === t || r.includes(t);
  }
  if (scopeType === "role") {
    return (roleId || emp.role || "").toLowerCase() === t;
  }
  if (scopeType === "employment_type") {
    return (emp.type || "").toLowerCase().includes(t);
  }
  return false;
}

export function resolveMedicalQuotaRule(
  emp: Employee,
  roleId?: string,
  rules: MedicalQuotaRule[] = getMedicalQuotaRules()
): MedicalQuotaRule {
  const active = rules.filter((r) => r.active);
  for (const scope of SCOPE_PRIORITY) {
    const found = active.find(
      (r) => r.scopeType === scope && matchesEmployeeTarget(emp, scope, r.targetValue, roleId)
    );
    if (found) return found;
  }
  return DEFAULT_MEDICAL_RULES[DEFAULT_MEDICAL_RULES.length - 1];
}

export function claimMatchesQuotaPeriod(
  claimDate: string,
  period: QuotaPeriod,
  referenceDateISO: string = getOperationalTodayISO()
): boolean {
  const pk = periodKey(claimDate);
  const refMonth = referenceDateISO.slice(0, 7);
  const refYear = currentYear() || referenceDateISO.slice(0, 4);
  if (period === "annual") {
    return claimDate.endsWith(refYear) || pk.startsWith(refYear);
  }
  if (period === "monthly") {
    return pk === refMonth;
  }
  // quarterly
  const [cy, cm] = pk.split("-").map(Number);
  const [ry, rm] = refMonth.split("-").map(Number);
  if (!cy || !cm || !ry || !rm) return false;
  return cy === ry && Math.floor((cm - 1) / 3) === Math.floor((rm - 1) / 3);
}

// ---------------------------------------------------------------------------
// 3. Universal Late-Arrival Deduction Rule Engine (Per-Min, Fixed, Slab, > X)
// ---------------------------------------------------------------------------

export type LateFormulaMode =
  | "per_minute_prorated"
  | "per_minute_fixed"
  | "fixed_per_late"
  | "slab";

export type LateScopeType =
  | "employee"
  | "designation"
  | "role"
  | "pay_threshold"
  | "org_default";

export interface LateSlabTier {
  id: string;
  minMinutes: number;
  maxMinutes: number | null;
  amount: number;
  rateType: "fixed" | "per_minute";
}

export interface LateDeductionRule {
  id: string;
  name: string;
  scopeType: LateScopeType;
  targetValue: string;
  /** Optional minimum base salary for pay_threshold or conditional fixed/rate overrides */
  minBaseSalary?: number;
  mode: LateFormulaMode;
  workingDaysPerMonth: number;
  shiftMinutesPerDay: number;
  /** Free late minutes allowed before penalty starts (e.g., 15 mins/month or 0) */
  graceMinutes: number;
  /** Used by per_minute_fixed ($/min) or fixed_per_late ($/late) */
  fixedRateOrAmount: number;
  slabs?: LateSlabTier[];
  active: boolean;
  notes?: string;
}

const DEFAULT_LATE_RULES: LateDeductionRule[] = [
  {
    id: "LDR-001",
    name: "Operations Tiered Late Slabs",
    scopeType: "designation",
    targetValue: "Site Supervisor",
    mode: "slab",
    workingDaysPerMonth: 22,
    shiftMinutesPerDay: 480,
    graceMinutes: 5,
    fixedRateOrAmount: 0,
    slabs: [
      { id: "sl-1", minMinutes: 1, maxMinutes: 15, amount: 12, rateType: "fixed" },
      { id: "sl-2", minMinutes: 16, maxMinutes: 30, amount: 28, rateType: "fixed" },
      { id: "sl-3", minMinutes: 31, maxMinutes: null, amount: 55, rateType: "fixed" },
    ],
    active: true,
    notes: "Fixed penalty slab per late arrival based on minutes late.",
  },
  {
    id: "LDR-002",
    name: "Senior Band Fixed Penalty (Base > $6,500)",
    scopeType: "pay_threshold",
    targetValue: "base > 6500",
    minBaseSalary: 6500,
    mode: "fixed_per_late",
    workingDaysPerMonth: 22,
    shiftMinutesPerDay: 480,
    graceMinutes: 10,
    fixedRateOrAmount: 35,
    active: true,
    notes: "Fixed $35 per late arrival for compensation above $6,500/month.",
  },
  {
    id: "LDR-003",
    name: "Standard Per-Minute Salary Proration",
    scopeType: "org_default",
    targetValue: "*",
    mode: "per_minute_prorated",
    workingDaysPerMonth: 22,
    shiftMinutesPerDay: 480,
    graceMinutes: 10,
    fixedRateOrAmount: 0,
    active: true,
    notes: "Formula: (Base Salary ÷ 22 days ÷ 480 mins) × chargeable late minutes.",
  },
];

export function getLateDeductionRules(): LateDeductionRule[] {
  ensureSeeds();
  return getCollection<LateDeductionRule[]>(LATE_RULES_KEY, DEFAULT_LATE_RULES);
}

export function saveLateDeductionRule(rule: LateDeductionRule): LateDeductionRule[] {
  const list = getLateDeductionRules();
  const next = list.some((r) => r.id === rule.id)
    ? list.map((r) => (r.id === rule.id ? rule : r))
    : [rule, ...list];
  saveCollection(LATE_RULES_KEY, next);
  return next;
}

export function deleteLateDeductionRule(id: string): LateDeductionRule[] {
  const next = getLateDeductionRules().filter((r) => r.id !== id);
  saveCollection(LATE_RULES_KEY, next);
  return next;
}

/** Parse "09:14 AM" vs default shift start 09:00 AM into minutes late */
export function parseLateMinutesFromRecord(rec: AttendanceRecord, shiftStartMinutes = 9 * 60): number {
  if (typeof rec.lateMinutes === "number" && rec.lateMinutes >= 0) {
    return rec.lateMinutes;
  }
  if (rec.status !== "Late") return 0;
  const raw = String(rec.in || "").trim();
  const m = raw.match(/^(\d{1,2}):(\d{2})\s*(AM|PM)?$/i);
  if (!m) return 15;
  let hh = parseInt(m[1], 10);
  const mm = parseInt(m[2], 10);
  const ampm = (m[3] || "").toUpperCase();
  if (ampm === "PM" && hh < 12) hh += 12;
  if (ampm === "AM" && hh === 12) hh = 0;
  return Math.max(0, hh * 60 + mm - shiftStartMinutes);
}

export function resolveLateDeductionRule(
  emp: Employee | undefined,
  baseSalary: number,
  rules: LateDeductionRule[] = getLateDeductionRules()
): LateDeductionRule {
  const active = rules.filter((r) => r.active);
  if (emp) {
    const byEmp = active.find(
      (r) => r.scopeType === "employee" && r.targetValue.trim().toLowerCase() === emp.id.toLowerCase()
    );
    if (byEmp) return byEmp;

    const empRole = (emp.role || "").toLowerCase();
    const byDesig = active.find(
      (r) =>
        r.scopeType === "designation" &&
        (empRole === r.targetValue.trim().toLowerCase() ||
          empRole.includes(r.targetValue.trim().toLowerCase()))
    );
    if (byDesig) return byDesig;

    const byRole = active.find(
      (r) => r.scopeType === "role" && empRole.includes(r.targetValue.trim().toLowerCase())
    );
    if (byRole) return byRole;
  }

  const thresholdMatches = active
    .filter((r) => r.scopeType === "pay_threshold" && baseSalary > (r.minBaseSalary ?? 0))
    .sort((a, b) => (b.minBaseSalary ?? 0) - (a.minBaseSalary ?? 0));
  if (thresholdMatches.length > 0) return thresholdMatches[0];

  return (
    active.find((r) => r.scopeType === "org_default") ||
    DEFAULT_LATE_RULES[DEFAULT_LATE_RULES.length - 1]
  );
}

export interface ComputedLateDeduction {
  lateCount: number;
  totalLateMinutes: number;
  chargeableMinutes: number;
  graceMinutes: number;
  perMinuteRate: number;
  lateDeduction: number;
  ruleId: string;
  ruleName: string;
  formulaMode: LateFormulaMode;
  basis: string;
}

export function computeLateDeductionByRule(
  emp: Employee | undefined,
  lateRecords: AttendanceRecord[],
  baseSalary: number,
  rules: LateDeductionRule[] = getLateDeductionRules()
): ComputedLateDeduction {
  const rule = resolveLateDeductionRule(emp, baseSalary, rules);
  const perEventMinutes = lateRecords.map((r) => parseLateMinutesFromRecord(r));
  const lateCount = lateRecords.length;
  const totalLateMinutes = perEventMinutes.reduce((s, m) => s + m, 0);
  const grace = Math.max(0, rule.graceMinutes || 0);
  const chargeableMinutes = Math.max(0, totalLateMinutes - grace);

  const days = Math.max(1, rule.workingDaysPerMonth || 22);
  const minsPerDay = Math.max(1, rule.shiftMinutesPerDay || 480);
  const proratedPerMin = baseSalary > 0 ? baseSalary / days / minsPerDay : 0;

  let lateDeduction = 0;
  let perMinuteRate = proratedPerMin;

  if (lateCount > 0 && chargeableMinutes > 0) {
    if (rule.mode === "per_minute_prorated") {
      lateDeduction = Math.round(chargeableMinutes * proratedPerMin * 100) / 100;
    } else if (rule.mode === "per_minute_fixed") {
      perMinuteRate = rule.fixedRateOrAmount;
      lateDeduction = Math.round(chargeableMinutes * rule.fixedRateOrAmount * 100) / 100;
    } else if (rule.mode === "fixed_per_late") {
      lateDeduction = Math.round(lateCount * rule.fixedRateOrAmount * 100) / 100;
    } else if (rule.mode === "slab") {
      const slabs = rule.slabs || [];
      let remainingGrace = grace;
      for (const mins of perEventMinutes) {
        const netMins = Math.max(0, mins - remainingGrace);
        remainingGrace = Math.max(0, remainingGrace - mins);
        if (netMins <= 0) continue;
        const tier = slabs.find(
          (s) => netMins >= s.minMinutes && (s.maxMinutes === null || netMins <= s.maxMinutes)
        );
        if (tier) {
          lateDeduction +=
            tier.rateType === "per_minute" ? netMins * tier.amount : tier.amount;
        }
      }
      lateDeduction = Math.round(lateDeduction * 100) / 100;
    }
  }

  const modeSummary =
    rule.mode === "per_minute_prorated"
      ? `@ ${proratedPerMin.toFixed(2)}/min prorated`
      : rule.mode === "per_minute_fixed"
        ? `@ ${rule.fixedRateOrAmount}/min fixed`
        : rule.mode === "fixed_per_late"
          ? `@ ${rule.fixedRateOrAmount}/late fixed`
          : "tiered minute slab";

  const basis =
    lateCount === 0
      ? `0 late mins · Rule: ${rule.name}`
      : `${lateCount} late (${totalLateMinutes} mins, ${grace}m grace, ${chargeableMinutes}m billed ${modeSummary}) · Rule: ${rule.name}`;

  return {
    lateCount,
    totalLateMinutes,
    chargeableMinutes,
    graceMinutes: grace,
    perMinuteRate,
    lateDeduction: Math.round(lateDeduction),
    ruleId: rule.id,
    ruleName: rule.name,
    formulaMode: rule.mode,
    basis,
  };
}

// ---------------------------------------------------------------------------
// 4. Configurable Approval Chain Labels
// ---------------------------------------------------------------------------

export interface ApprovalChainConfig {
  workflow: "increments" | "loans" | "medical_claims" | "document_requests";
  label: string;
  stages: string[];
}

const DEFAULT_APPROVAL_CHAINS: ApprovalChainConfig[] = [
  {
    workflow: "increments",
    label: "Salary Increment Requests",
    stages: ["HR Review & Forward", "Finance Officer Decision"],
  },
  {
    workflow: "loans",
    label: "Employee Loan & Advance Requests",
    stages: ["HR Review & Forward", "Finance Officer Approve / Reject"],
  },
  {
    workflow: "medical_claims",
    label: "Medical Reimbursements",
    stages: ["HR Verification & Forward", "Finance Officer Payout Decision"],
  },
  {
    workflow: "document_requests",
    label: "Official Document Requests",
    stages: ["HR Intake", "Finance / Authorized Signatory Issue"],
  },
];

export function getApprovalChainConfigs(): ApprovalChainConfig[] {
  ensureSeeds();
  return getCollection<ApprovalChainConfig[]>(APPROVAL_CHAIN_KEY, DEFAULT_APPROVAL_CHAINS);
}
