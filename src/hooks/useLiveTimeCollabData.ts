import * as React from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useAuth } from "../context/AuthContext";
import { queryKeys } from "../api/queryKeys";
import { fetchDirectory } from "../api/people";
import {
  createCalendarEvent,
  decideAttendanceCorrection,
  decideLeaveRequest,
  fetchAttendanceCorrections,
  fetchAttendanceDays,
  fetchCalendarEvents,
  fetchHolidays,
  fetchLeaveBalances,
  fetchLeaveRequests,
  fetchTasks,
  recordPunch,
  updateTask,
} from "../api/timeCollab";
import type { Employee } from "../lib/db";
import { mapApiAttendanceToUi, mapApiLeaveRequestToUi } from "../lib/timeCollabMappers";

export function useLiveTimeCollabData() {
  const { isApiMode, activeOrgId, user, canView } = useAuth();
  const queryClient = useQueryClient();
  const enabled = Boolean(isApiMode && activeOrgId && user?.id);

  const canReadEmployees = canView("employees");
  const canReadAtt = canView("attendance");
  const canReadLeave = canView("leave");

  const daysQuery = useQuery({
    queryKey: enabled ? queryKeys.attendanceDays(activeOrgId!, user!.id, {}) : ["dash-days", "none"],
    queryFn: () => fetchAttendanceDays(activeOrgId!),
    enabled: Boolean(enabled && canReadAtt),
  });

  const corrsQuery = useQuery({
    queryKey: enabled
      ? queryKeys.attendanceCorrections(activeOrgId!, user!.id)
      : ["dash-corrs", "none"],
    queryFn: () => fetchAttendanceCorrections(activeOrgId!),
    enabled: Boolean(enabled && canReadAtt),
  });

  const leavesQuery = useQuery({
    queryKey: enabled ? queryKeys.leaveRequests(activeOrgId!, user!.id, {}) : ["dash-lvs", "none"],
    queryFn: () => fetchLeaveRequests(activeOrgId!),
    enabled: Boolean(enabled && canReadLeave),
  });

  const balancesQuery = useQuery({
    queryKey: enabled ? queryKeys.leaveBalances(activeOrgId!, user!.id) : ["dash-bal", "none"],
    queryFn: () => fetchLeaveBalances(activeOrgId!),
    enabled: Boolean(enabled && canReadLeave),
  });

  const tasksQuery = useQuery({
    queryKey: enabled ? queryKeys.tasks(activeOrgId!, user!.id) : ["dash-tasks", "none"],
    queryFn: () => fetchTasks(activeOrgId!),
    enabled: Boolean(enabled && (canReadAtt || canReadLeave)),
  });

  const eventsQuery = useQuery({
    queryKey: enabled ? queryKeys.calendarEvents(activeOrgId!, user!.id) : ["dash-ev", "none"],
    queryFn: () => fetchCalendarEvents(activeOrgId!),
    enabled: Boolean(enabled && (canReadAtt || canReadLeave)),
  });

  const holidaysQuery = useQuery({
    queryKey: enabled ? queryKeys.holidays(activeOrgId!, user!.id) : ["dash-hol", "none"],
    queryFn: () => fetchHolidays(activeOrgId!),
    enabled: Boolean(enabled && canReadAtt),
  });

  const dirQuery = useQuery({
    queryKey: enabled ? queryKeys.employees(activeOrgId!, user!.id, { limit: 100 } as never) : ["dash-emp", "none"],
    queryFn: () => fetchDirectory(activeOrgId!, { limit: 100 }),
    enabled: Boolean(enabled && canReadEmployees),
  });

  const attendance = React.useMemo(() => {
    if (!isApiMode || !daysQuery.data) return [];
    const corrs = corrsQuery.data?.items ?? [];
    const byDay = new Map<string, (typeof corrs)[number]>();
    const seen = new Set<string>();
    for (const c of corrs) byDay.set(c.attendance_day_id, c);
    const rows = daysQuery.data.items.map((d) => {
      const c = byDay.get(d.id);
      if (c) seen.add(c.id);
      return mapApiAttendanceToUi(d, c);
    });
    for (const c of corrs) {
      if (seen.has(c.id)) continue;
      rows.push(
        mapApiAttendanceToUi(
          {
            id: c.attendance_day_id,
            employee_id: c.employee_id,
            employee_name: c.employee_name,
            employee_number: c.employee_number,
            is_self: c.is_self,
            work_date: c.work_date,
            timezone: "UTC",
            worked_minutes: 0,
            status: "absent",
            late_minutes: 0,
            overtime_minutes: 0,
            version: 1,
          },
          c
        )
      );
    }
    return rows;
  }, [isApiMode, daysQuery.data, corrsQuery.data]);

  const leaves = React.useMemo(() => {
    if (!isApiMode || !leavesQuery.data) return [];
    return leavesQuery.data.items.map((r) =>
      mapApiLeaveRequestToUi(r, balancesQuery.data?.balances)
    );
  }, [isApiMode, leavesQuery.data, balancesQuery.data?.balances]);

  const tasks = React.useMemo(() => {
    if (!isApiMode || !tasksQuery.data) return [];
    return tasksQuery.data.items.map((t) => ({
      id: t.id,
      version: t.version,
      title: t.title,
      category: "Work",
      date: t.due_date || "Upcoming",
      completed: t.status === "completed",
      priority: (t.priority === "high" || t.priority === "urgent" ? "High" : "Normal") as
        | "High"
        | "Normal",
    }));
  }, [isApiMode, tasksQuery.data]);

  const schedules = React.useMemo(() => {
    if (!isApiMode) return [];
    const evs = (eventsQuery.data?.items ?? []).map((ev) => {
      const start = new Date(ev.starts_at);
      return {
        id: ev.id,
        day: start.getDate(),
        month: start.getMonth(),
        year: start.getFullYear(),
        title: ev.title,
        time: start.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" }),
        location: ev.location || "TeamHub",
        category: ev.visibility === "org" ? "All-Hands" : "Meeting",
        users: [] as string[],
        kind: "meeting" as const,
      };
    });
    const hols = (holidaysQuery.data?.items ?? []).map((h) => {
      const [hy, hm, hd] = h.holiday_date.split("-").map(Number);
      return {
        id: `hol-${h.id}`,
        day: hd,
        month: (hm || 1) - 1,
        year: hy,
        title: h.name,
        time: "All Day",
        location: h.location_code || "Company",
        category: "Holiday",
        users: [] as string[],
        kind: "holiday" as const,
      };
    });
    return [...evs, ...hols];
  }, [isApiMode, eventsQuery.data?.items, holidaysQuery.data?.items]);

  const employees = React.useMemo<Employee[]>(() => {
    if (!isApiMode || !dirQuery.data) return [];
    return dirQuery.data.items.map(
      (e) =>
        ({
          id: e.employee_number || e.id,
          apiUuid: e.id,
          name: e.full_name,
          role: e.job_title,
          dept: e.department_name || e.primary_team_name || "Organization",
          email: e.work_email,
          avatar:
            "https://images.unsplash.com/photo-1507003211169-0a1dd7228f2d?auto=format&fit=facearea&facepad=2&w=100&h=100&q=80",
          type: "Full-Time",
          model: "Hybrid",
          location: e.location || "Remote",
          status: e.status === "active" ? "Active" : "Inactive",
          joinDate: e.hire_date || "",
          joined: e.hire_date || "",
        }) as Employee & { apiUuid: string }
    );
  }, [isApiMode, dirQuery.data]);

  const invalidate = React.useCallback(async () => {
    if (activeOrgId && user?.id) {
      await queryClient.invalidateQueries({
        queryKey: queryKeys.orgScope(activeOrgId, user.id),
      });
    }
  }, [activeOrgId, user?.id, queryClient]);

  return {
    isApiMode,
    activeOrgId,
    enabled,
    attendance,
    leaves,
    balances: balancesQuery.data?.balances ?? [],
    tasks,
    schedules,
    employees,
    invalidate,
    recordLivePunch: async (kind: "check_in" | "check_out" | "break_start" | "break_end") => {
      if (!activeOrgId) throw new Error("No workspace");
      const res = await recordPunch(activeOrgId, { kind });
      await invalidate();
      return res;
    },
    toggleLiveTask: async (taskId: string, version: number, nextCompleted: boolean) => {
      if (!activeOrgId) return;
      await updateTask(activeOrgId, taskId, version, {
        status: nextCompleted ? "completed" : "open",
      });
      await invalidate();
    },
    decideLiveLeave: async (
      apiId: string,
      version: number,
      decision: "approve" | "reject" | "cancel",
      note = ""
    ) => {
      if (!activeOrgId) return;
      await decideLeaveRequest(activeOrgId, apiId, version, { decision, note });
      await invalidate();
    },
    decideLiveCorrection: async (
      apiCorrId: string,
      version: number,
      stage: "lead" | "hr" | undefined,
      decision: "approve" | "reject",
      note = ""
    ) => {
      if (!activeOrgId) return;
      await decideAttendanceCorrection(activeOrgId, apiCorrId, version, { stage, decision, note });
      await invalidate();
    },
    addLiveEvent: async (title: string, location: string, startsIso: string, endsIso: string) => {
      if (!activeOrgId) return;
      await createCalendarEvent(activeOrgId, {
        title,
        visibility: "team",
        starts_at: startsIso,
        ends_at: endsIso,
        location,
      });
      await invalidate();
    },
  };
}
