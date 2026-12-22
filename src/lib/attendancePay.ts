/**
 * Attendance -> payroll deductions, computed from monthly attendance records and
 * tenant-configurable late deduction policy formulas (per-minute prorated,
 * fixed rate/min, fixed penalty / pay-threshold > X, or minute slabs).
 */

import { type AttendanceRecord, type Employee, getCollection, initialEmployees } from "./db";
import { periodKey } from "./loans";
import { computeLateDeductionByRule, getLateDeductionRules } from "./policyRules";

export const WORKING_DAYS_PER_MONTH = 22;
export const LATE_GRACE_PER_MONTH = 3;
export const LATE_PENALTY_DAY_FRACTION = 0.25;

export interface AttendanceDeduction {
  lateCount: number;
  lateMinutes: number;
  chargeableMinutes: number;
  chargeableLates: number;
  absentCount: number;
  dailyRate: number;
  lateDeduction: number;
  absenceDeduction: number;
  ruleName?: string;
  /** Human-readable basis, shown in payroll and stored with the payslip */
  basis: string;
  /** False when there are no attendance records for this employee in the month */
  hasRecords: boolean;
}

export function attendanceDeductions(
  employeeId: string,
  period: string,
  baseSalary: number,
  records: AttendanceRecord[] = getCollection<AttendanceRecord[]>("db_attendance", [])
): AttendanceDeduction {
  const key = periodKey(period);
  const mine = records.filter((r) => r.id === employeeId && periodKey(r.date) === key);
  const lateRecords = mine.filter((r) => r.status === "Late");
  const lateCount = lateRecords.length;
  const absentCount = mine.filter((r) => r.status === "Absent").length;
  const emp = getCollection<Employee[]>("db_employees", initialEmployees).find(
    (e) => e.id === employeeId
  );

  const computed = computeLateDeductionByRule(
    emp,
    lateRecords,
    baseSalary,
    getLateDeductionRules()
  );
  const dailyRate = baseSalary > 0 ? baseSalary / WORKING_DAYS_PER_MONTH : 0;
  const absenceDeduction = Math.round(absentCount * dailyRate);
  const basis = mine.length
    ? `${computed.basis} · ${absentCount} absent`
    : "No attendance records for this month";

  return {
    lateCount,
    lateMinutes: computed.totalLateMinutes,
    chargeableMinutes: computed.chargeableMinutes,
    chargeableLates: computed.chargeableMinutes > 0 ? lateCount : 0,
    absentCount,
    dailyRate,
    lateDeduction: computed.lateDeduction,
    absenceDeduction,
    ruleName: computed.ruleName,
    basis,
    hasRecords: mine.length > 0,
  };
}
