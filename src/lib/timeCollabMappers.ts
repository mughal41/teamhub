import type {
  AttendanceCorrectionDTO,
  AttendanceDayDTO,
  LeaveBalanceItemDTO,
  LeaveRequestDTO,
  NotificationDTO,
} from "../api/timeCollab";
import type { AttendanceRecord, LeaveActivityItem } from "./db";

const SHORT_MONTHS = [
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
] as const;

export function isoDateToDisplay(iso: string): string {
  const parts = iso.split("-").map(Number);
  if (parts.length !== 3 || parts.some(isNaN)) return iso;
  const [y, m, d] = parts;
  return `${String(d).padStart(2, "0")} ${SHORT_MONTHS[(m - 1 + 12) % 12]} ${y}`;
}

export function displayDateToIso(display: string): string {
  const trimmed = display.trim();
  if (/^\d{4}-\d{2}-\d{2}$/.test(trimmed)) return trimmed;
  const parsed = new Date(trimmed);
  if (!Number.isNaN(parsed.getTime())) {
    const y = parsed.getFullYear();
    const m = String(parsed.getMonth() + 1).padStart(2, "0");
    const d = String(parsed.getDate()).padStart(2, "0");
    return `${y}-${m}-${d}`;
  }
  return new Date().toISOString().slice(0, 10);
}

export function time12ToIsoTimestamp(workIsoDate: string, time12: string): string | null {
  const m = time12.trim().match(/^(\d{1,2}):(\d{2})\s*(AM|PM)$/i);
  if (!m) return null;
  let hh = Number(m[1]);
  const mm = Number(m[2]);
  const ap = m[3].toUpperCase();
  if (ap === "PM" && hh < 12) hh += 12;
  if (ap === "AM" && hh === 12) hh = 0;
  return new Date(
    `${workIsoDate}T${String(hh).padStart(2, "0")}:${String(mm).padStart(2, "0")}:00`
  ).toISOString();
}

export function formatIsoClock(iso: string | null | undefined, tz?: string): string {
  if (!iso) return "–";
  try {
    return new Date(iso).toLocaleTimeString("en-US", {
      hour: "2-digit",
      minute: "2-digit",
      hour12: true,
      ...(tz ? { timeZone: tz } : {}),
    });
  } catch {
    return new Date(iso).toLocaleTimeString("en-US", {
      hour: "2-digit",
      minute: "2-digit",
      hour12: true,
    });
  }
}

export function formatMinutesAsDuration(mins: number): string {
  if (!mins || mins <= 0) return "0h 00m";
  const h = Math.floor(mins / 60);
  const m = mins % 60;
  return `${h}h ${String(m).padStart(2, "0")}m`;
}

export const UI_LEAVE_TYPE_TO_API: Record<string, "annual" | "sick" | "personal" | "unpaid"> = {
  "Annual Leave": "annual",
  "Sick Leave": "sick",
  "Casual Leave": "personal",
  "Personal Leave": "personal",
  "Other Leave": "unpaid",
  "Unpaid Leave": "unpaid",
};

export const API_LEAVE_TYPE_TO_UI: Record<string, string> = {
  annual: "Annual Leave",
  sick: "Sick Leave",
  personal: "Casual Leave",
  unpaid: "Other Leave",
};

export const DEFAULT_AVATAR_URL =
  "data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 64 64'%3E%3Crect width='64' height='64' rx='32' fill='%23E4F2D3'/%3E%3Ccircle cx='32' cy='25' r='11' fill='%230E4D41'/%3E%3Cpath d='M14 54c3-10 11-15 18-15s15 5 18 15' fill='%230E4D41'/%3E%3C/svg%3E";

export function mapApiLeaveRequestToUi(
  req: LeaveRequestDTO,
  balances?: LeaveBalanceItemDTO[]
): LeaveActivityItem & {
  apiId: string;
  apiVersion: number;
  canReview: boolean;
  canCancel: boolean;
  isSelf: boolean;
} {
  const statusMap: Record<string, LeaveActivityItem["status"]> = {
    pending: "Pending",
    approved: "Approved",
    rejected: "Rejected",
    cancelled: "Cancelled",
  };
  const findBal = (t: string) =>
    Number(balances?.find((b) => b.leave_type === t)?.available_days ?? 0);
  const annualBal = findBal("annual");
  const sickBal = findBal("sick");
  const personalBal = findBal("personal");
  const matchedBal = findBal(req.leave_type);
  const startDisp = isoDateToDisplay(req.start_date);
  const endDisp = isoDateToDisplay(req.end_date);

  return {
    id: req.employee_number || req.employee_id,
    apiId: req.id,
    apiVersion: req.version,
    canReview: req.can_review,
    canCancel: req.can_cancel,
    isSelf: req.is_self,
    name: req.employee_name,
    role: req.is_self ? "Your Request" : "Employee",
    dept: "TeamHub",
    type: API_LEAVE_TYPE_TO_UI[req.leave_type] || "Annual Leave",
    submit: isoDateToDisplay(req.created_at.slice(0, 10)),
    period: req.start_date === req.end_date ? startDisp : `${startDisp} – ${endDisp}`,
    duration: `${req.requested_days} ${Number(req.requested_days) === 1 ? "Day" : "Days"}`,
    reason: req.reason,
    status: statusMap[req.status] || "Pending",
    avatar: DEFAULT_AVATAR_URL,
    remainingQuota: matchedBal,
    totalQuota: Number(
      balances?.find((b) => b.leave_type === req.leave_type)?.annual_allowance_days ?? 20
    ),
    annualLeavesRemaining: annualBal,
    sickLeavesRemaining: sickBal,
    casualLeavesRemaining: personalBal,
    otherLeavesRemaining: 0,
    startDate: req.start_date,
    endDate: req.end_date,
    forwardedTo: req.status === "pending" ? "Reviewer" : "Processed",
    forwardedStatus: statusMap[req.status] || "Pending",
    comment: req.reason,
    adminComment: req.decision_note || undefined,
    isHalfDay: req.portion !== "full_day",
    paidType: req.leave_type === "unpaid" ? "Unpaid" : "Paid",
  };
}

export function mapApiAttendanceToUi(
  day: AttendanceDayDTO,
  corr?: AttendanceCorrectionDTO
): AttendanceRecord & {
  apiDayId: string;
  apiCorrId?: string;
  apiCorrVersion?: number;
  canReviewCorr?: boolean;
  isSelf: boolean;
  isoWorkDate: string;
} {
  const statusMap: Record<string, AttendanceRecord["status"]> = {
    present: "On-Time",
    late: "Late",
    absent: "Absent",
    leave: "On Leave",
    holiday: "Holiday",
    corrected: "On-Time",
  };
  const corrStatusMap: Record<string, AttendanceRecord["forwardedStatus"]> = {
    pending_lead: "Pending",
    pending_hr: "Pending",
    approved: "Approved",
    rejected: "Rejected",
  };

  return {
    id: day.employee_number || day.employee_id,
    apiDayId: day.id,
    apiCorrId: corr?.id,
    apiCorrVersion: corr?.version,
    canReviewCorr: corr?.can_review ?? false,
    isSelf: day.is_self,
    isoWorkDate: day.work_date,
    name: day.employee_name,
    role: day.is_self ? "You" : "Employee",
    subRole: day.employee_number || "Staff",
    dept: day.timezone,
    date: isoDateToDisplay(day.work_date),
    model: "Hybrid",
    in: formatIsoClock(day.first_check_in_at, day.timezone),
    out: formatIsoClock(day.last_check_out_at, day.timezone),
    breakOut: day.break_start_at ? formatIsoClock(day.break_start_at, day.timezone) : undefined,
    breakIn: day.break_end_at ? formatIsoClock(day.break_end_at, day.timezone) : undefined,
    duration: formatMinutesAsDuration(day.worked_minutes),
    overtime: day.overtime_minutes > 0 ? formatMinutesAsDuration(day.overtime_minutes) : "–",
    status: statusMap[day.status] || "On-Time",
    avatar: DEFAULT_AVATAR_URL,
    correctionRequestsThisMonth: corr ? 1 : 0,
    comment: corr?.reason || "",
    requestedIn: corr?.requested_check_in_at
      ? formatIsoClock(corr.requested_check_in_at, day.timezone)
      : undefined,
    requestedOut: corr?.requested_check_out_at
      ? formatIsoClock(corr.requested_check_out_at, day.timezone)
      : undefined,
    forwardedStatus: corr ? corrStatusMap[corr.status] || "Pending" : "None",
    hrApprovalStatus: corr?.status === "pending_hr" ? "Pending" : corrStatusMap[corr?.status || ""] || "None",
    forwardedTo: corr?.status === "pending_hr" ? "HR Review" : corr ? "Team Lead" : "",
  };
}

export function mapApiNotificationToUi(n: NotificationDTO) {
  return {
    id: n.id,
    title: n.title,
    message: n.summary,
    category: n.category === "leave" || n.category === "attendance" ? "leave" : "system",
    timestamp: new Date(n.created_at).toLocaleString(),
    unread: n.unread,
    link: n.action_href,
    iconType: n.category,
  };
}
