/**
 * Attendance → payroll deductions, computed from the attendance records of the payroll
 * month (replaces the old placeholder "40% / 60% of last deduction or $25/$45").
 *
 * Policy (company settings — change here):
 *  - Daily rate            = monthly base salary / WORKING_DAYS_PER_MONTH
 *  - Late arrivals         = first LATE_GRACE_PER_MONTH are free; each further late
 *                            costs LATE_PENALTY_DAY_FRACTION of a day's pay
 *  - Unapproved absence    = one full day's pay per "Absent" day
 * "On Leave" days are not deducted here (leave pay type is handled by Leave).
 * Corrected attendance (status changed to On-Time after approval) is not penalised.
 */

import { type AttendanceRecord, getCollection } from "./db";
import { periodKey } from "./loans";

export const WORKING_DAYS_PER_MONTH = 22;
export const LATE_GRACE_PER_MONTH = 3;
export const LATE_PENALTY_DAY_FRACTION = 0.25;

export interface AttendanceDeduction {
  lateCount: number;
  chargeableLates: number;
  absentCount: number;
  dailyRate: number;
  lateDeduction: number;
  absenceDeduction: number;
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
  const lateCount = mine.filter((r) => r.status === "Late").length;
  const absentCount = mine.filter((r) => r.status === "Absent").length;
  const chargeableLates = Math.max(0, lateCount - LATE_GRACE_PER_MONTH);
  const dailyRate = baseSalary > 0 ? baseSalary / WORKING_DAYS_PER_MONTH : 0;
  const lateDeduction = Math.round(chargeableLates * LATE_PENALTY_DAY_FRACTION * dailyRate);
  const absenceDeduction = Math.round(absentCount * dailyRate);
  const basis = mine.length
    ? `${lateCount} late (${LATE_GRACE_PER_MONTH} free, ${chargeableLates} charged) · ${absentCount} absent · day rate ${Math.round(dailyRate)}`
    : "No attendance records for this month";
  return {
    lateCount,
    chargeableLates,
    absentCount,
    dailyRate,
    lateDeduction,
    absenceDeduction,
    basis,
    hasRecords: mine.length > 0,
  };
}
