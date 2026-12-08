import {
  Employee,
  PayStructure,
  PayComponent,
  EmployeeCompensationOverride,
  getCollection,
} from "./db";
import { TAX_COMPONENT_ID, monthlyWithholding } from "./tax";
import { installmentFor, outstandingFor } from "./loans";
import { currentPeriodEnd } from "./cycle";
import { attendanceDeductions } from "./attendancePay";


/** Last day of a payroll month, e.g. ("June", "2035") → 30 Jun 2035 */
export function periodEndOf(month: string, year: string | number): Date {
  const idx = new Date(`${month} 1, 2000`).getMonth();
  const y = Number(year);
  if (isNaN(idx) || isNaN(y)) return currentPeriodEnd();
  return new Date(y, idx + 1, 0);
}

/**
 * Base salary after applying approved increments whose effective date falls on or
 * before the end of the payroll period. Revisions dated later are ignored.
 */
export function applySalaryRevisions(
  base: number,
  override: EmployeeCompensationOverride | undefined,
  periodEnd: Date = currentPeriodEnd()
): number {
  const revisions = override?.salaryRevisions;
  if (!revisions || revisions.length === 0) return base;
  const due = revisions
    .filter((r) => new Date(r.effectiveDate) <= periodEnd)
    .sort((a, b) => a.effectiveDate.localeCompare(b.effectiveDate));
  return due.length ? due[due.length - 1].baseSalary : base;
}

export interface ResolvedComponentItem {
  id: string;
  name: string;
  category: "earnings" | "deductions";
  type: "fixed" | "percentage";
  amount: number;
  percentage?: number;
  basis?: "basic" | "gross" | "flat";
  description?: string;
  isOverridden?: boolean;
  overrideReason?: string;
}

export interface ResolvedPayrollBreakdown {
  structureId?: string;
  structureName?: string;
  hasOverride: boolean;
  baseSalary: number;
  earningsComponents: ResolvedComponentItem[];
  totalAllowances: number;
  overtimeAmount: number;
  incentiveAmount: number;
  totalCustomReimbursements: number;
  arrearsAmount: number;
  grossEarnings: number;
  deductionsComponents: ResolvedComponentItem[];
  totalStatutoryDeductions: number;
  loanInstallment: number;
  loanOutstanding?: number;
  remainingInstallments?: number;
  effectiveLateDeduction: number;
  lateWaived: number;
  effectiveAbsenceDeduction: number;
  absenceWaived: number;
  totalAttendanceDeductions: number;
  /** How late/absence deductions were derived from attendance */
  attendanceBasis?: string;
  totalCustomDeductions: number;
  totalDeductions: number;
  netPayable: number;
}

/**
 * Resolves the applicable pay structure for an employee
 */
export function getEmployeePayStructure(
  empId: string,
  dept?: string,
  structures?: PayStructure[]
): PayStructure | undefined {
  const list = structures || getCollection<PayStructure[]>("db_pay_structures", []);
  if (!list || list.length === 0) return undefined;

  // 1. Direct assignment by employee ID
  const direct = list.find(
    (s) => s.status === "Active" && s.assignedEmployeeIds && s.assignedEmployeeIds.includes(empId)
  );
  if (direct) return direct;

  // 2. Department-level assignment
  if (dept) {
    const deptMatch = list.find(
      (s) =>
        s.status === "Active" &&
        s.assignedDepartments &&
        s.assignedDepartments.some((d) => d.toLowerCase() === dept.toLowerCase())
    );
    if (deptMatch) return deptMatch;
  }

  // 3. Fallback to first active structure or undefined
  return list.find((s) => s.status === "Active") || list[0];
}

/**
 * Resolves compensation overrides for an employee
 */
export function getEmployeeOverride(
  empId: string,
  structureId?: string,
  overrides?: EmployeeCompensationOverride[]
): EmployeeCompensationOverride | undefined {
  const list =
    overrides || getCollection<EmployeeCompensationOverride[]>("db_comp_overrides", []);
  if (!list || list.length === 0) return undefined;

  return list.find(
    (o) => o.employeeId === empId && (!structureId || !o.structureId || o.structureId === structureId)
  );
}

/**
 * Computes the full financial breakdown using the assigned Pay Structure and Overrides
 */
export function calculateEmployeePayrollBreakdown(params: {
  employee: any;
  structure?: PayStructure;
  override?: EmployeeCompensationOverride;
  manualBaseSalary?: number;
  overtime?: number;
  incentives?: number;
  customReimbursements?: { id: string; name: string; amount: number; reason?: string }[];
  /** One-time taxable back-pay included on this payslip */
  arrears?: number;
  customDeductions?: { id: string; name: string; amount: number; reason?: string }[];
  loanInstallment?: number;
  lateDeduction?: number;
  lateWaived?: number;
  absenceDeduction?: number;
  absenceWaived?: number;
  /** End of the payroll period being calculated; decides which increments apply */
  periodEnd?: Date;
}): ResolvedPayrollBreakdown {
  const { employee, structure, override } = params;

  // 1. Base Salary resolution
  const roleStr = String(employee?.role || "").toLowerCase();
  const defaultBaseFromRole =
    roleStr.includes("senior") || roleStr.includes("lead") || roleStr.includes("supervisor")
      ? 3200
      : roleStr.includes("intern") || roleStr.includes("support")
      ? 800
      : 2800;

  const baseFromStructure = structure?.earnings?.find((e) => e.id === "comp-base")?.defaultAmount;
  const contractualBase =
    override?.baseSalaryOverride !== undefined
      ? override.baseSalaryOverride
      : baseFromStructure !== undefined
      ? baseFromStructure
      : defaultBaseFromRole;
  const baseSalary =
    params.manualBaseSalary !== undefined
      ? params.manualBaseSalary
      : applySalaryRevisions(contractualBase, override, params.periodEnd);

  // 2. Earnings components resolution (excluding comp-base)
  const earningsComponents: ResolvedComponentItem[] = [];
  let totalAllowances = 0;

  if (structure && Array.isArray(structure.earnings)) {
    structure.earnings.forEach((comp) => {
      if (comp.id === "comp-base") return; // Handled as baseSalary

      const compOverride = override?.componentOverrides?.find(
        (co) => co.componentId === comp.id
      );

      let amount = 0;
      let isOverridden = false;
      let overrideReason: string | undefined = undefined;

      if (compOverride) {
        amount = compOverride.overrideAmount;
        isOverridden = true;
        overrideReason = compOverride.reason;
      } else if (comp.type === "percentage") {
        const pct = comp.percentage || 0;
        amount = Math.round((baseSalary * pct) / 100);
      } else if (comp.defaultAmount) {
        amount = comp.defaultAmount;
      }

      totalAllowances += amount;
      earningsComponents.push({
        id: comp.id,
        name: comp.name,
        category: "earnings",
        type: comp.type || "fixed",
        amount,
        percentage: comp.percentage,
        basis: comp.basis,
        description: comp.description,
        isOverridden,
        overrideReason,
      });
    });
  } else {
    // If no structure configured, use standardized default allowances
    const defaultHouse = Math.round(baseSalary * 0.08) || 200;
    const defaultTrans = 90;
    totalAllowances = defaultHouse + defaultTrans;
    earningsComponents.push(
      {
        id: "comp-house",
        name: "House Rent Allowance",
        category: "earnings",
        type: "percentage",
        amount: defaultHouse,
        percentage: 8,
        description: "Housing allowance subsidy",
      },
      {
        id: "comp-trans",
        name: "Transport Allowance",
        category: "earnings",
        type: "fixed",
        amount: defaultTrans,
        description: "Commuter transport stipend",
      }
    );
  }

  // Also reflect explicitly granted onboarding cash stipends saved on onboarded Employee records
  // (never double-counting structure earnings already covering the same category)
  if (employee && structure !== undefined) {
    const existingStructIds = new Set(earningsComponents.map((c) => c.id));
    for (const spec of ONBOARDING_STIPEND_SPECS) {
      if (!employee[spec.key]) continue;
      if (spec.structureMatchIds.some((id) => existingStructIds.has(id))) continue;
      totalAllowances += spec.amount;
      earningsComponents.push({
        id: spec.key,
        name: spec.label,
        category: "earnings",
        type: "fixed",
        amount: spec.amount,
        description: spec.formula,
      });
    }
  } else if (employee && !structure) {
    const existingStructIds = new Set(earningsComponents.map((c) => c.id));
    for (const spec of ONBOARDING_STIPEND_SPECS) {
      if (!employee[spec.key]) continue;
      if (spec.structureMatchIds.some((id) => existingStructIds.has(id))) continue;
      totalAllowances += spec.amount;
      earningsComponents.push({
        id: spec.key,
        name: spec.label,
        category: "earnings",
        type: "fixed",
        amount: spec.amount,
        description: spec.formula,
      });
    }
  }

  // Variable earnings
  const overtimeAmount = params.overtime !== undefined ? params.overtime : 0;
  const incentiveAmount = params.incentives !== undefined ? params.incentives : 0;
  const totalCustomReimbursements = (params.customReimbursements || []).reduce(
    (sum, r) => sum + (Number(r.amount) || 0),
    0
  );

  // Arrears (back-pay) are taxable earnings, unlike reimbursements
  const arrearsAmount = Math.max(0, params.arrears || 0);
  const grossEarnings =
    baseSalary + totalAllowances + overtimeAmount + incentiveAmount + arrearsAmount + totalCustomReimbursements;

  // 3. Deductions components resolution
  const deductionsComponents: ResolvedComponentItem[] = [];
  let totalStatutoryDeductions = 0;

  if (structure && Array.isArray(structure.deductions)) {
    structure.deductions.forEach((comp) => {
      const compOverride = override?.componentOverrides?.find(
        (co) => co.componentId === comp.id
      );

      let amount = 0;
      let isOverridden = false;
      let overrideReason: string | undefined = undefined;

      if (compOverride) {
        amount = compOverride.overrideAmount;
        isOverridden = true;
        overrideReason = compOverride.reason;
      } else if (comp.id === TAX_COMPONENT_ID) {
        // Progressive slabs on taxable pay; reimbursements are not income
        amount = monthlyWithholding(grossEarnings - totalCustomReimbursements);
      } else if (comp.type === "percentage") {
        const pct = comp.percentage || 0;
        const basisVal = comp.basis === "gross" ? grossEarnings : baseSalary;
        amount = Math.round((basisVal * pct) / 100);
      } else if (comp.defaultAmount) {
        amount = comp.defaultAmount;
      }

      totalStatutoryDeductions += amount;
      deductionsComponents.push({
        id: comp.id,
        name: comp.name,
        category: "deductions",
        type: comp.type || "percentage",
        amount,
        percentage: comp.percentage,
        basis: comp.basis,
        description: comp.description,
        isOverridden,
        overrideReason,
      });
    });
  } else {
    // Default statutory deductions
    const defaultTax = monthlyWithholding(grossEarnings - totalCustomReimbursements);
    const defaultSoc = Math.round(baseSalary * 0.04) || 60;
    totalStatutoryDeductions = defaultTax + defaultSoc;
    deductionsComponents.push(
      {
        id: "comp-tax",
        name: "Payroll Withholding Tax",
        category: "deductions",
        type: "percentage",
        amount: defaultTax,
        basis: "gross",
        description: "Progressive withholding per company tax slabs",
      },
      {
        id: "comp-soc",
        name: "Social Security Contribution",
        category: "deductions",
        type: "percentage",
        amount: defaultSoc,
        percentage: 4,
        basis: "basic",
        description: "Statutory social security",
      }
    );
  }

  // Loan, attendance, and custom deductions
  // Loan installment comes from the Loans & Advances register for this period
  const periodEnd = params.periodEnd || currentPeriodEnd();
  const loanPeriod = `${periodEnd.getFullYear()}-${String(periodEnd.getMonth() + 1).padStart(2, "0")}`;
  const loanInstallment =
    params.loanInstallment !== undefined
      ? params.loanInstallment
      : employee?.id
      ? installmentFor(employee.id, loanPeriod)
      : 0;
  const loanOutstanding = employee?.id ? outstandingFor(employee.id) : 0;

  // Late / absence deductions come from the month's attendance records unless the caller
  // passes saved amounts (e.g. a finalized payslip)
  const attendance = employee?.id ? attendanceDeductions(employee.id, loanPeriod, baseSalary) : null;
  const lateDeduction =
    params.lateDeduction !== undefined ? params.lateDeduction : attendance?.lateDeduction ?? 0;
  const lateWaived = params.lateWaived !== undefined ? params.lateWaived : 0;
  const effectiveLateDeduction = Math.max(0, lateDeduction - lateWaived);

  const absenceDeduction =
    params.absenceDeduction !== undefined ? params.absenceDeduction : attendance?.absenceDeduction ?? 0;
  const absenceWaived = params.absenceWaived !== undefined ? params.absenceWaived : 0;
  const effectiveAbsenceDeduction = Math.max(0, absenceDeduction - absenceWaived);

  const totalAttendanceDeductions = effectiveLateDeduction + effectiveAbsenceDeduction;
  const totalCustomDeductions = (params.customDeductions || []).reduce(
    (sum, d) => sum + (Number(d.amount) || 0),
    0
  );

  const totalDeductions =
    totalStatutoryDeductions +
    loanInstallment +
    totalAttendanceDeductions +
    totalCustomDeductions;

  const netPayable = Math.max(0, grossEarnings - totalDeductions);

  return {
    structureId: structure?.id,
    structureName: structure?.name,
    hasOverride: !!override,
    baseSalary,
    earningsComponents,
    totalAllowances,
    overtimeAmount,
    incentiveAmount,
    totalCustomReimbursements,
    arrearsAmount,
    grossEarnings,
    deductionsComponents,
    totalStatutoryDeductions,
    loanInstallment,
    loanOutstanding,
    remainingInstallments:
      loanInstallment > 0 ? Math.ceil(loanOutstanding / loanInstallment) : 0,
    effectiveLateDeduction,
    lateWaived,
    effectiveAbsenceDeduction,
    absenceWaived,
    totalAttendanceDeductions,
    attendanceBasis: attendance?.basis,
    totalCustomDeductions,
    totalDeductions,
    netPayable,
  };
}

export const ONBOARDING_STIPEND_SPECS = [
  {
    key: "allowanceTrans" as const,
    structureMatchId: "comp-trans",
    structureMatchIds: ["comp-trans", "comp-site"] as readonly string[],
    label: "Transportation Allowance",
    shortLabel: "Transportation",
    amount: 120,
    eligibility: "Hybrid & On-Site",
    formula: "Flat monthly commuter stipend applied when Pay Structure does not already grant transport.",
  },
  {
    key: "allowanceMeal" as const,
    structureMatchId: "comp-meal",
    structureMatchIds: ["comp-meal"] as readonly string[],
    label: "Meal Stipend",
    shortLabel: "Meal",
    amount: 110,
    eligibility: "Salaried & Trainee",
    formula: "Daily working meal allowance prorated on standard schedule when not in Pay Structure.",
  },
  {
    key: "allowanceInternet" as const,
    structureMatchId: "comp-internet",
    structureMatchIds: ["comp-internet"] as readonly string[],
    label: "Internet & Connectivity",
    shortLabel: "Internet",
    amount: 70,
    eligibility: "Remote & Hybrid",
    formula: "Home office broadband reimbursement eligible off-site.",
  },
] as const;

export const ONBOARDING_BENEFIT_SPECS = [
  { key: "benefitHealth" as const, label: "Health Insurance", badge: "Employer-funded", employerMonthlyValue: 120, coverage: "Medical, hospitalization, and outpatient employee coverage." },
  { key: "benefitLife" as const, label: "Life Insurance", badge: "Core plan", employerMonthlyValue: 40, coverage: "Group term life and accidental coverage." },
  { key: "benefitDevice" as const, label: "Company Device", badge: "IT-provisioned", employerMonthlyValue: 65, coverage: "Company laptop and standard work peripherals." },
  { key: "benefitTraining" as const, label: "Training Budget", badge: "Annual stipend", employerMonthlyValue: 80, coverage: "Role-relevant courses, workshops, and certifications." },
  { key: "benefitTuition" as const, label: "Tuition Support", badge: "Program-based", employerMonthlyValue: 90, coverage: "Approved degree or accredited continuing education support." },
  { key: "benefitFitness" as const, label: "Fitness Membership", badge: "Wellness", employerMonthlyValue: 50, coverage: "Monthly gym or physical wellness reimbursement." },
  { key: "benefitMental" as const, label: "Mental Health Support", badge: "EAP access", employerMonthlyValue: 45, coverage: "Confidential counseling and employee assistance sessions." },
] as const;

export interface OnboardingAllowanceLine {
  id: string;
  label: string;
  source: "structure" | "stipend";
  amount: number;
  note?: string;
}

export interface OnboardingDeductionLine {
  id: string;
  label: string;
  amount: number;
  note?: string;
}

export interface OnboardingBenefitItem {
  key: string;
  label: string;
  badge: string;
  employerMonthlyValue: number;
}

export interface OnboardingCompensationBreakdown {
  currency: string;
  payFrequency: "Monthly" | "Bi-Weekly" | "Hourly";
  enteredBaseAmount: number;
  monthlyEquivalentBase: number;
  conversionNote?: string;
  structureId?: string;
  structureName: string;
  allowanceLines: OnboardingAllowanceLine[];
  skippedDuplicateNotes: string[];
  coveredStipends: Record<string, string>;
  totalStructureAllowances: number;
  totalCashStipends: number;
  totalCashAllowances: number;
  grossMonthlyCashEarnings: number;
  hasConfiguredDeductions: boolean;
  deductionEstimateMessage?: string;
  deductionLines: OnboardingDeductionLine[];
  totalDeductions: number;
  estimatedMonthlyNetPay: number;
  nonCashBenefits: OnboardingBenefitItem[];
  totalNonCashBenefitsValue: number;
}

export function normalizeBaseToMonthly(
  enteredAmount: number,
  payFrequency: "Monthly" | "Bi-Weekly" | "Hourly"
): { monthlyBase: number; conversionNote?: string } {
  const safe = Math.max(0, Number.isFinite(enteredAmount) ? enteredAmount : 0);
  if (payFrequency === "Hourly") {
    return {
      monthlyBase: Math.round(safe * 160),
      conversionNote: `Converted from ${safe.toLocaleString()}/hr × 160 std hrs/mo`,
    };
  }
  if (payFrequency === "Bi-Weekly") {
    return {
      monthlyBase: Math.round((safe * 26) / 12),
      conversionNote: `Converted from ${safe.toLocaleString()}/bi-wk × 26 ÷ 12 mos`,
    };
  }
  return { monthlyBase: Math.round(safe) };
}

/**
 * Single authoritative compensation calculator shared by Stage 2, Stage 4, LivePreviewPanel,
 * Batch Onboarding, and Employee Profile saving so cash pay, deductions, and non-cash
 * employer benefits are never summed inconsistently or double-counted.
 */
export function calculateOnboardingCompensationBreakdown(params: {
  employee: { id?: string; role?: string; dept?: string };
  structure?: PayStructure;
  currency?: string;
  payFrequency?: "Monthly" | "Bi-Weekly" | "Hourly";
  enteredBaseSalary?: number;
  allowanceTrans?: boolean;
  allowanceMeal?: boolean;
  allowanceInternet?: boolean;
  benefitHealth?: boolean;
  benefitLife?: boolean;
  benefitDevice?: boolean;
  benefitTraining?: boolean;
  benefitTuition?: boolean;
  benefitFitness?: boolean;
  benefitMental?: boolean;
}): OnboardingCompensationBreakdown {
  const currency = params.currency || "USD";
  const payFrequency = params.payFrequency || "Monthly";
  const enteredRaw = params.enteredBaseSalary !== undefined ? params.enteredBaseSalary : 0;

  const baseFromStruct = params.structure?.earnings?.find((e) => e.id === "comp-base")?.defaultAmount;
  const effectiveEntered =
    enteredRaw > 0
      ? enteredRaw
      : baseFromStruct !== undefined
        ? baseFromStruct
        : 0;

  const { monthlyBase, conversionNote } = normalizeBaseToMonthly(effectiveEntered, payFrequency);

  // Resolve pay structure rules against normalized monthly base
  const core = calculateEmployeePayrollBreakdown({
    employee: params.employee,
    structure: params.structure,
    manualBaseSalary: monthlyBase,
  });

  const allowanceLines: OnboardingAllowanceLine[] = [];
  const existingStructNames = new Map<string, string>();
  let totalStructureAllowances = 0;

  if (params.structure && Array.isArray(params.structure.earnings)) {
    params.structure.earnings.forEach((comp) => {
      if (comp.id === "comp-base") return;
      const amount =
        comp.type === "percentage"
          ? Math.round((monthlyBase * (comp.percentage || 0)) / 100)
          : comp.defaultAmount || 0;
      if (amount <= 0) return;
      existingStructNames.set(comp.id, comp.name);
      totalStructureAllowances += amount;
      allowanceLines.push({
        id: comp.id,
        label: comp.name,
        source: "structure",
        amount,
        note:
          comp.type === "percentage" && comp.percentage
            ? `${comp.percentage}% of base`
            : "Included by Pay Structure",
      });
    });
  } else {
    core.earningsComponents.forEach((comp) => {
      if (comp.amount <= 0) return;
      existingStructNames.set(comp.id, comp.name);
      totalStructureAllowances += comp.amount;
      allowanceLines.push({
        id: comp.id,
        label: comp.name,
        source: "structure",
        amount: comp.amount,
        note:
          comp.type === "percentage" && comp.percentage
            ? `${comp.percentage}% of base`
            : "Included by Pay Structure",
      });
    });
  }

  // Add selected cash stipends without double-counting matching structure components
  const skippedDuplicateNotes: string[] = [];
  const coveredStipends: Record<string, string> = {};
  let totalCashStipends = 0;
  for (const spec of ONBOARDING_STIPEND_SPECS) {
    const matchedCompName = spec.structureMatchIds
      .map((id) => existingStructNames.get(id))
      .find(Boolean);
    if (matchedCompName) {
      coveredStipends[spec.key] = matchedCompName;
    }
    if (!params[spec.key]) continue;
    if (matchedCompName) {
      skippedDuplicateNotes.push(
        `${spec.label} covered by ${matchedCompName} in ${params.structure?.name || "selected Pay Structure"} (not double-counted).`
      );
      continue;
    }
    totalCashStipends += spec.amount;
    allowanceLines.push({
      id: spec.key,
      label: spec.label,
      source: "stipend",
      amount: spec.amount,
      note: "Selected onboarding stipend",
    });
  }

  const totalCashAllowances = totalStructureAllowances + totalCashStipends;
  const grossMonthlyCashEarnings = monthlyBase + totalCashAllowances;

  // Compute deductions dynamically over full grossMonthlyCashEarnings (taxable cash pay)
  const deductionLines: OnboardingDeductionLine[] = [];
  let totalDeductions = 0;
  let hasConfiguredDeductions = false;
  let deductionEstimateMessage: string | undefined;

  if (monthlyBase <= 0 && totalCashAllowances <= 0) {
    deductionEstimateMessage = "Estimate unavailable — enter starting compensation to calculate deductions.";
  } else if (params.structure && Array.isArray(params.structure.deductions)) {
    if (params.structure.deductions.length === 0) {
      deductionEstimateMessage = "Estimate unavailable — additional payroll deduction rules required on this structure.";
    } else {
      hasConfiguredDeductions = true;
      params.structure.deductions.forEach((comp) => {
        let amount = 0;
        let note = comp.description;
        if (comp.id === TAX_COMPONENT_ID) {
          amount = monthlyWithholding(grossMonthlyCashEarnings);
          note = "Progressive withholding on gross cash earnings";
        } else if (comp.type === "percentage") {
          const pct = comp.percentage || 0;
          const basisVal = comp.basis === "gross" ? grossMonthlyCashEarnings : monthlyBase;
          amount = Math.round((basisVal * pct) / 100);
          note = `${pct}% of ${comp.basis === "gross" ? "gross" : "base"}`;
        } else if (comp.defaultAmount) {
          amount = comp.defaultAmount;
        }
        totalDeductions += amount;
        deductionLines.push({
          id: comp.id,
          label: comp.name,
          amount,
          note,
        });
      });
    }
  } else {
    hasConfiguredDeductions = true;
    const defaultTax = monthlyWithholding(grossMonthlyCashEarnings);
    const defaultSoc = Math.round(monthlyBase * 0.04);
    totalDeductions = defaultTax + defaultSoc;
    deductionLines.push(
      {
        id: "comp-tax",
        label: "Payroll Withholding Tax",
        amount: defaultTax,
        note: "Progressive withholding on gross cash earnings",
      },
      {
        id: "comp-soc",
        label: "Social Security Contribution",
        amount: defaultSoc,
        note: "4% of base",
      }
    );
  }

  const estimatedMonthlyNetPay = Math.max(0, grossMonthlyCashEarnings - totalDeductions);

  const nonCashBenefits: OnboardingBenefitItem[] = [];
  let totalNonCashBenefitsValue = 0;
  for (const b of ONBOARDING_BENEFIT_SPECS) {
    if (params[b.key]) {
      nonCashBenefits.push({
        key: b.key,
        label: b.label,
        badge: b.badge,
        employerMonthlyValue: b.employerMonthlyValue,
      });
      totalNonCashBenefitsValue += b.employerMonthlyValue;
    }
  }

  return {
    currency,
    payFrequency,
    enteredBaseAmount: effectiveEntered,
    monthlyEquivalentBase: monthlyBase,
    conversionNote,
    structureId: params.structure?.id,
    structureName: params.structure?.name || "Default Structure",
    allowanceLines,
    skippedDuplicateNotes,
    coveredStipends,
    totalStructureAllowances,
    totalCashStipends,
    totalCashAllowances,
    grossMonthlyCashEarnings,
    hasConfiguredDeductions,
    deductionEstimateMessage,
    deductionLines,
    totalDeductions,
    estimatedMonthlyNetPay,
    nonCashBenefits,
    totalNonCashBenefitsValue,
  };
}

/**
 * Multi-month analytics aggregator for the Payroll Overview chart
 */
export function getMonthlyPayrollAnalytics(
  year: string,
  payrolls: any[],
  employees: Employee[],
  structures: PayStructure[],
  overrides: EmployeeCompensationOverride[]
) {
  const shortMonths = [
    "Jan",
    "Feb",
    "Mar",
    "Apr",
    "May",
    "Jun",
    "Jul",
    "Aug",
    "Sep",
    "Oct",
    "Nov",
    "Dec",
  ];
  const yearSuffix = year.slice(-2); // e.g. "35" from "2035"

  // Calculate baseline monthly total from current workforce and assigned structures
  let baselineMonthlySalary = 0;
  employees.forEach((emp) => {
    const struc = getEmployeePayStructure(emp.id, emp.dept, structures);
    const ov = getEmployeeOverride(emp.id, struc?.id, overrides);
    const breakdown = calculateEmployeePayrollBreakdown({ employee: emp, structure: struc, override: ov });
    baselineMonthlySalary += breakdown.baseSalary;
  });

  return shortMonths.map((m, idx) => {
    const targetMonthPrefix = m.toLowerCase();

    // Find actual finalized/recorded entries in db_payroll matching this month & year
    const matchedRecords = (payrolls || []).filter((p) => {
      if (!p) return false;
      const dStr = String(p.date || "").toLowerCase();
      // Match month abbreviation and year suffix
      const matchesMonth = dStr.includes(targetMonthPrefix);
      const matchesYear = dStr.includes(yearSuffix) || dStr.includes(year);
      return matchesMonth && matchesYear;
    });

    if (matchedRecords.length > 0) {
      let salSum = 0;
      let otSum = 0;
      let incSum = 0;

      matchedRecords.forEach((r) => {
        const sal = typeof r.salary === "number" ? r.salary : parseFloat(String(r.salary || "").replace(/[$,]/g, "")) || 0;
        const ot = typeof r.overtime === "number" ? r.overtime : parseFloat(String(r.overtime || "").replace(/[$,]/g, "")) || 0;
        const inc = typeof r.incen === "number" ? r.incen : parseFloat(String(r.incen || "").replace(/[$,]/g, "")) || 0;
        salSum += sal;
        otSum += ot;
        incSum += inc;
      });

      return {
        month: m,
        salary: Math.round(salSum),
        overtime: Math.round(otSum),
        incentives: Math.round(incSum),
        isActual: true,
      };
    }

    // For periods without processed records in the selected year,
    // generate an authentic baseline projection derived directly from the active workforce
    // with seasonal workforce variation (e.g. Q1-Q4 ramp) instead of arbitrary random multipliers
    const rampFactor = 0.88 + (idx / 11) * 0.18; // smooth 0.88 to 1.06 operational trend
    const projectedSalary = Math.round(baselineMonthlySalary * rampFactor);
    const projectedOvertime = Math.round(projectedSalary * 0.016);
    const projectedIncentives = Math.round(projectedSalary * 0.024);

    return {
      month: m,
      salary: projectedSalary,
      overtime: projectedOvertime,
      incentives: projectedIncentives,
      isActual: false,
    };
  });
}
