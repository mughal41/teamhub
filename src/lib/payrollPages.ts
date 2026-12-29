import {
  getCollection,
  type Employee,
  type EmployeeCompensationOverride,
  type PayStructure,
} from "./db";
import { getPayableArrears, getPayableClaims } from "./finance";
import { periodKey, periodLabel } from "./loans";
import {
  calculateEmployeePayrollBreakdown,
  getEmployeeOverride,
  getEmployeePayStructure,
  periodEndOf,
} from "./payrollResolver";

const PERIOD_KEY_RE = /^\d{4}-\d{2}$/;

export function isPeriodKey(value: string | undefined | null): value is string {
  return !!value && PERIOD_KEY_RE.test(value);
}

export function periodPartsFromKey(key: string): { month: string; year: string } | null {
  if (!isPeriodKey(key)) return null;
  const [month, year] = periodLabel(key).split(" ");
  if (!month || !year) return null;
  return { month, year };
}

export function payrollListPath(period?: string): string {
  const key = period ? periodKey(period) : "";
  return isPeriodKey(key) ? `/compensation/payroll?period=${key}` : "/compensation/payroll";
}

export function payrollCheckPath(period: string, employeeId: string): string {
  return `/compensation/payroll/${periodKey(period)}/${encodeURIComponent(employeeId)}`;
}

export function payrollPayslipPath(
  period: string,
  employeeId: string,
  from: "list" | "check" = "list"
): string {
  const base = `${payrollCheckPath(period, employeeId)}/payslip`;
  return from === "check" ? `${base}?from=check` : base;
}

export function payrollRulesPath(tab: "late" | "medical" = "late", from?: string): string {
  const params = new URLSearchParams();
  if (tab === "medical") params.set("tab", "medical");
  if (from) params.set("from", from);
  const query = params.toString();
  return query ? `/compensation/payroll/rules?${query}` : "/compensation/payroll/rules";
}

export function structuresListPath(structureId?: string, extra?: Record<string, string>): string {
  const params = new URLSearchParams();
  if (structureId) params.set("id", structureId);
  if (extra) {
    Object.entries(extra).forEach(([key, value]) => params.set(key, value));
  }
  const query = params.toString();
  return query ? `/compensation/structures?${query}` : "/compensation/structures";
}

export function structureCreatePath(): string {
  return "/compensation/structures/new";
}

export function structureDuplicatePath(structureId: string): string {
  return `/compensation/structures/${encodeURIComponent(structureId)}/duplicate`;
}

export function structureAssignPath(structureId: string): string {
  return `/compensation/structures/${encodeURIComponent(structureId)}/assign`;
}

export function structureOverridePath(structureId: string, employeeId: string): string {
  return `/compensation/structures/${encodeURIComponent(structureId)}/people/${encodeURIComponent(employeeId)}`;
}

export function rulesBackPath(from: string | null): { to: string; label: string } {
  switch (from) {
    case "structures":
      return { to: "/compensation/structures", label: "Back to pay structures" };
    case "benefits":
      return { to: "/compensation/benefits", label: "Back to medical & benefits" };
    case "dashboard":
      return { to: "/", label: "Back to dashboard" };
    default:
      return { to: "/compensation/payroll", label: "Back to payroll" };
  }
}

/** One row per person for a payroll month, including people who still need a payslip. */
export function buildPeriodPayrolls({
  payrolls,
  employees,
  payStructures,
  compOverrides,
  month,
  year,
}: {
  payrolls: any[];
  employees: Employee[];
  payStructures: PayStructure[];
  compOverrides: EmployeeCompensationOverride[];
  month: string;
  year: string;
}): any[] {
  const list: any[] = [];
  const processedIds = new Set<string>();
  const targetMonthAbbr = String(month || "").slice(0, 3).toLowerCase();
  const targetYearSuffix = String(year || "").slice(-2);

  (payrolls || []).forEach((p) => {
    if (!p) return;
    const pDate = String(p.date || "").toLowerCase();
    const matchesMonth = targetMonthAbbr ? pDate.includes(targetMonthAbbr) : false;
    const matchesYear = pDate.includes(targetYearSuffix) || pDate.includes(year);

    if (matchesMonth && matchesYear) {
      const struc = getEmployeePayStructure(p.id, p.subRole || p.dept, payStructures);
      const override = getEmployeeOverride(p.id, struc?.id, compOverrides);
      list.push({
        ...p,
        structureId: p.structureId || struc?.id,
        structureName: p.structureName || struc?.name,
        hasOverride: p.hasOverride !== undefined ? p.hasOverride : !!override,
      });
      if (p.id) processedIds.add(p.id);
    }
  });

  (employees || []).forEach((emp) => {
    if (!emp || !emp.id) return;
    if (!processedIds.has(emp.id)) {
      const struc = getEmployeePayStructure(emp.id, emp.dept, payStructures);
      const override = getEmployeeOverride(emp.id, struc?.id, compOverrides);
      const breakdown = calculateEmployeePayrollBreakdown({
        employee: emp,
        structure: struc,
        override,
        periodEnd: periodEndOf(month, year),
        customReimbursements: getPayableClaims(emp.id).map((c) => ({
          id: c.id,
          name: `Medical claim ${c.id}`,
          amount: c.approvedAmount ?? c.amount,
        })),
        arrears: getPayableArrears(emp.id).reduce((s, x) => s + x.amount, 0),
      });

      list.push({
        id: emp.id,
        name: emp.name || "Employee",
        role: emp.role || "Staff",
        subRole: emp.dept || "Department",
        date: `28 ${(month || "Jun").slice(0, 3)} ${targetYearSuffix}`,
        salary: `$${breakdown.baseSalary.toLocaleString()}`,
        allowance: `$${breakdown.totalAllowances.toLocaleString()}`,
        overtime: breakdown.overtimeAmount > 0 ? `$${breakdown.overtimeAmount.toLocaleString()}` : "—",
        incen: breakdown.incentiveAmount > 0 ? `$${breakdown.incentiveAmount.toLocaleString()}` : "—",
        deduct: `$${breakdown.totalDeductions.toLocaleString()}`,
        total: `$${breakdown.netPayable.toLocaleString()}`,
        status: "Not Processed",
        avatar:
          emp.avatar ||
          "https://images.unsplash.com/photo-1534528741775-53994a69daeb?auto=format&fit=facearea&facepad=2&w=100&h=100&q=80",
        structureId: struc?.id,
        structureName: struc?.name,
        hasOverride: !!override,
      });
    }
  });

  return list;
}

export function loadPayrollWorkspace() {
  return {
    payrolls: getCollection<any[]>("db_payroll", []),
    employees: getCollection<Employee[]>("db_employees", []),
    payStructures: getCollection<PayStructure[]>("db_pay_structures", []),
    compOverrides: getCollection<EmployeeCompensationOverride[]>("db_comp_overrides", []),
  };
}

export function nextPersonToCheck(rows: any[], currentId: string): any | null {
  const ordered = [...rows].sort((a, b) => String(a.name || "").localeCompare(String(b.name || "")));
  const remaining = ordered.filter(
    (row) => row?.id && row.id !== currentId && row.status !== "Processed" && row.status !== "Paid"
  );
  if (remaining.length === 0) return null;
  const after = remaining.find(
    (row) => String(row.name || "").localeCompare(String(ordered.find((r) => r.id === currentId)?.name || "")) > 0
  );
  return after || remaining[0];
}
