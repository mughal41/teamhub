import { apiRequest } from "./client";
import type { components } from "./generated";

export type ShiftDTO = components["schemas"]["ShiftDTO"];
export type ShiftListResponse = components["schemas"]["ShiftListResponse"];
export type CreateShiftRequest = components["schemas"]["CreateShiftRequest"];
export type HolidayDTO = components["schemas"]["HolidayDTO"];
export type HolidayListResponse = components["schemas"]["HolidayListResponse"];
export type CreateHolidayRequest = components["schemas"]["CreateHolidayRequest"];
export type AttendanceDayDTO = components["schemas"]["AttendanceDayDTO"];
export type AttendanceDayListResponse = components["schemas"]["AttendanceDayListResponse"];
export type RecordPunchRequest = components["schemas"]["RecordPunchRequest"];
export type RecordPunchResponse = components["schemas"]["RecordPunchResponse"];
export type AttendanceCorrectionDTO = components["schemas"]["AttendanceCorrectionDTO"];
export type AttendanceCorrectionListResponse =
  components["schemas"]["AttendanceCorrectionListResponse"];
export type SubmitCorrectionRequest = components["schemas"]["SubmitCorrectionRequest"];
export type CorrectionDecisionRequest = components["schemas"]["CorrectionDecisionRequest"];
export type LeavePolicyDTO = components["schemas"]["LeavePolicyDTO"];
export type LeavePolicyListResponse = components["schemas"]["LeavePolicyListResponse"];
export type LeaveBalanceItemDTO = components["schemas"]["LeaveBalanceItemDTO"];
export type LeaveBalancesResponse = components["schemas"]["LeaveBalancesResponse"];
export type LeaveRequestDTO = components["schemas"]["LeaveRequestDTO"];
export type LeaveRequestListResponse = components["schemas"]["LeaveRequestListResponse"];
export type CreateLeaveRequest = components["schemas"]["CreateLeaveRequest"];
export type LeaveDecisionRequest = components["schemas"]["LeaveDecisionRequest"];
export type TaskDTO = components["schemas"]["TaskDTO"];
export type TaskListResponse = components["schemas"]["TaskListResponse"];
export type CreateTaskRequest = components["schemas"]["CreateTaskRequest"];
export type UpdateTaskRequest = components["schemas"]["UpdateTaskRequest"];
export type CalendarEventDTO = components["schemas"]["CalendarEventDTO"];
export type CalendarEventListResponse = components["schemas"]["CalendarEventListResponse"];
export type CreateCalendarEventRequest = components["schemas"]["CreateCalendarEventRequest"];
export type RsvpCalendarEventRequest = components["schemas"]["RsvpCalendarEventRequest"];
export type InboxThreadSummaryDTO = components["schemas"]["InboxThreadSummaryDTO"];
export type InboxThreadListResponse = components["schemas"]["InboxThreadListResponse"];
export type InboxThreadDetailResponse = components["schemas"]["InboxThreadDetailResponse"];
export type CreateInboxThreadRequest = components["schemas"]["CreateInboxThreadRequest"];
export type NotificationPreferenceDTO = components["schemas"]["NotificationPreferenceDTO"];
export type UpdateNotificationPreferenceRequest =
  components["schemas"]["UpdateNotificationPreferenceRequest"];
export type NotificationDTO = components["schemas"]["NotificationDTO"];
export type NotificationListResponse = components["schemas"]["NotificationListResponse"];
export type RecipientDTO = components["schemas"]["RecipientDTO"];
export type RecipientListResponse = components["schemas"]["RecipientListResponse"];
export type DashboardSummaryResponse = components["schemas"]["DashboardSummaryResponse"];

export function createIdempotencyKey(prefix: string): string {
  const rand =
    typeof crypto !== "undefined" && typeof crypto.randomUUID === "function"
      ? crypto.randomUUID()
      : `${Date.now()}-${Math.random().toString(16).slice(2)}`;
  return `${prefix}-${rand}`;
}

export async function fetchShifts(orgId: string): Promise<ShiftListResponse> {
  return apiRequest<ShiftListResponse>(`/orgs/${orgId}/time/shifts`);
}

export async function createShift(orgId: string, body: CreateShiftRequest): Promise<ShiftDTO> {
  return apiRequest<ShiftDTO, CreateShiftRequest>(`/orgs/${orgId}/time/shifts`, {
    method: "POST",
    body,
  });
}

export async function fetchHolidays(orgId: string): Promise<HolidayListResponse> {
  return apiRequest<HolidayListResponse>(`/orgs/${orgId}/time/holidays`);
}

export async function createHoliday(
  orgId: string,
  body: CreateHolidayRequest
): Promise<HolidayDTO> {
  return apiRequest<HolidayDTO, CreateHolidayRequest>(`/orgs/${orgId}/time/holidays`, {
    method: "POST",
    body,
  });
}

export async function fetchAttendanceDays(
  orgId: string,
  filters: { from?: string; to?: string; status?: string; q?: string } = {}
): Promise<AttendanceDayListResponse> {
  const params = new URLSearchParams();
  if (filters.from) params.set("from", filters.from);
  if (filters.to) params.set("to", filters.to);
  if (filters.status) params.set("status", filters.status);
  if (filters.q) params.set("q", filters.q);
  const qs = params.toString();
  return apiRequest<AttendanceDayListResponse>(
    `/orgs/${orgId}/attendance/days${qs ? `?${qs}` : ""}`
  );
}

export async function recordPunch(
  orgId: string,
  body: RecordPunchRequest,
  idempotencyKey = createIdempotencyKey("punch")
): Promise<RecordPunchResponse> {
  return apiRequest<RecordPunchResponse, RecordPunchRequest>(`/orgs/${orgId}/attendance/punches`, {
    method: "POST",
    body,
    idempotencyKey,
  });
}

export async function fetchAttendanceCorrections(
  orgId: string
): Promise<AttendanceCorrectionListResponse> {
  return apiRequest<AttendanceCorrectionListResponse>(`/orgs/${orgId}/attendance/corrections`);
}

export async function submitAttendanceCorrection(
  orgId: string,
  body: SubmitCorrectionRequest
): Promise<components["schemas"]["AttendanceCorrectionCreateResponse"]> {
  return apiRequest(`/orgs/${orgId}/attendance/corrections`, {
    method: "POST",
    body,
  });
}

export async function decideAttendanceCorrection(
  orgId: string,
  corrId: string,
  version: number,
  body: CorrectionDecisionRequest
): Promise<components["schemas"]["CorrectionDecisionResponse"]> {
  return apiRequest(`/orgs/${orgId}/attendance/corrections/${corrId}/decisions`, {
    method: "POST",
    body,
    ifMatch: `"${version}"`,
  });
}

export async function fetchLeavePolicies(orgId: string): Promise<LeavePolicyListResponse> {
  return apiRequest<LeavePolicyListResponse>(`/orgs/${orgId}/leave/policies`);
}

export async function fetchLeaveBalances(
  orgId: string,
  employeeId?: string
): Promise<LeaveBalancesResponse> {
  const qs = employeeId ? `?employee_id=${encodeURIComponent(employeeId)}` : "";
  return apiRequest<LeaveBalancesResponse>(`/orgs/${orgId}/leave/balances${qs}`);
}

export async function fetchLeaveRequests(
  orgId: string,
  filters: { status?: string; q?: string } = {}
): Promise<LeaveRequestListResponse> {
  const params = new URLSearchParams();
  if (filters.status) params.set("status", filters.status);
  if (filters.q) params.set("q", filters.q);
  const qs = params.toString();
  return apiRequest<LeaveRequestListResponse>(`/orgs/${orgId}/leave/requests${qs ? `?${qs}` : ""}`);
}

export async function createLeaveRequest(
  orgId: string,
  body: CreateLeaveRequest,
  idempotencyKey = createIdempotencyKey("leave")
): Promise<components["schemas"]["LeaveRequestCreateResponse"]> {
  return apiRequest(`/orgs/${orgId}/leave/requests`, {
    method: "POST",
    body,
    idempotencyKey,
  });
}

export async function decideLeaveRequest(
  orgId: string,
  reqId: string,
  version: number,
  body: LeaveDecisionRequest
): Promise<components["schemas"]["LeaveDecisionResponse"]> {
  return apiRequest(`/orgs/${orgId}/leave/requests/${reqId}/decisions`, {
    method: "POST",
    body,
    ifMatch: `"${version}"`,
  });
}

export async function fetchTasks(orgId: string, status?: string): Promise<TaskListResponse> {
  const qs = status ? `?status=${encodeURIComponent(status)}` : "";
  return apiRequest<TaskListResponse>(`/orgs/${orgId}/tasks${qs}`);
}

export async function createTask(
  orgId: string,
  body: CreateTaskRequest
): Promise<components["schemas"]["TaskCreateResponse"]> {
  return apiRequest(`/orgs/${orgId}/tasks`, { method: "POST", body });
}

export async function updateTask(
  orgId: string,
  taskId: string,
  version: number,
  body: UpdateTaskRequest
): Promise<components["schemas"]["TaskUpdateResponse"]> {
  return apiRequest(`/orgs/${orgId}/tasks/${taskId}`, {
    method: "PATCH",
    body,
    ifMatch: `"${version}"`,
  });
}

export async function fetchCalendarEvents(orgId: string): Promise<CalendarEventListResponse> {
  return apiRequest<CalendarEventListResponse>(`/orgs/${orgId}/calendar/events`);
}

export async function createCalendarEvent(
  orgId: string,
  body: CreateCalendarEventRequest
): Promise<components["schemas"]["CalendarEventCreateResponse"]> {
  return apiRequest(`/orgs/${orgId}/calendar/events`, { method: "POST", body });
}

export async function rsvpCalendarEvent(
  orgId: string,
  eventId: string,
  body: RsvpCalendarEventRequest
): Promise<components["schemas"]["RsvpResponse"]> {
  return apiRequest(`/orgs/${orgId}/calendar/events/${eventId}/rsvp`, { method: "POST", body });
}

export async function fetchInboxThreads(orgId: string): Promise<InboxThreadListResponse> {
  return apiRequest<InboxThreadListResponse>(`/orgs/${orgId}/inbox/threads`);
}

export async function fetchInboxThreadDetail(
  orgId: string,
  threadId: string
): Promise<InboxThreadDetailResponse> {
  return apiRequest<InboxThreadDetailResponse>(`/orgs/${orgId}/inbox/threads/${threadId}`);
}

export async function createInboxThread(
  orgId: string,
  body: CreateInboxThreadRequest
): Promise<components["schemas"]["CreateInboxThreadResponse"]> {
  return apiRequest(`/orgs/${orgId}/inbox/threads`, { method: "POST", body });
}

export async function replyInboxThread(
  orgId: string,
  threadId: string,
  body: string
): Promise<InboxThreadDetailResponse> {
  return apiRequest<InboxThreadDetailResponse, { body: string }>(
    `/orgs/${orgId}/inbox/threads/${threadId}`,
    { method: "POST", body: { body } }
  );
}

export async function markInboxThreadRead(
  orgId: string,
  threadId: string
): Promise<InboxThreadDetailResponse> {
  return apiRequest<InboxThreadDetailResponse>(`/orgs/${orgId}/inbox/threads/${threadId}/read`, {
    method: "POST",
  });
}

export async function fetchNotificationPreferences(
  orgId: string
): Promise<NotificationPreferenceDTO> {
  return apiRequest<NotificationPreferenceDTO>(`/orgs/${orgId}/notification-preferences`);
}

export async function updateNotificationPreferences(
  orgId: string,
  version: number,
  body: UpdateNotificationPreferenceRequest
): Promise<NotificationPreferenceDTO> {
  return apiRequest<NotificationPreferenceDTO, UpdateNotificationPreferenceRequest>(
    `/orgs/${orgId}/notification-preferences`,
    {
      method: "PATCH",
      body,
      ifMatch: `"${version}"`,
    }
  );
}

export async function fetchNotifications(orgId: string): Promise<NotificationListResponse> {
  return apiRequest<NotificationListResponse>(`/orgs/${orgId}/notifications`);
}

export async function markNotificationRead(
  orgId: string,
  notifId: string
): Promise<components["schemas"]["NotificationReadResponse"]> {
  return apiRequest(`/orgs/${orgId}/notifications/${notifId}/read`, { method: "POST" });
}

export async function fetchRecipients(orgId: string): Promise<RecipientListResponse> {
  return apiRequest<RecipientListResponse>(`/orgs/${orgId}/recipients`);
}

export async function fetchDashboardSummary(orgId: string): Promise<DashboardSummaryResponse> {
  return apiRequest<DashboardSummaryResponse>(`/orgs/${orgId}/dashboard`);
}
