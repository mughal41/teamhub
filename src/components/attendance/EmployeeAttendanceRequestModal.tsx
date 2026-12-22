import * as React from "react";
import { createPortal } from "react-dom";
import {
  X,
  AlertCircle,
  CheckCircle,
  CheckCircle2,
  Cpu,
  Zap,
  WifiOff,
  Fingerprint,
  HelpCircle,
  RotateCcw,
  ChevronDown,
  Check,
  ArrowRight,
  Calendar as CalendarIcon,
} from "lucide-react";
import { cn } from "@/src/lib/utils";
import {
  AttendanceRecord,
  Employee,
  getCollection,
  initialAttendance,
  initialEmployees,
} from "../../lib/db";
import { ROLE_IDENTITY } from "../../lib/roleScope";
import { useAuth } from "../../context/AuthContext";
import { TeamHubCalendarPopover } from "./TeamHubCalendarPopover";
import {
  TimeWheelPicker,
  formatTimeDelta,
  toMinutes24,
} from "../ui/TimeWheelPicker";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { queryKeys } from "../../api/queryKeys";
import { fetchMyProfile } from "../../api/people";
import {
  fetchAttendanceCorrections,
  fetchAttendanceDays,
  fetchShifts,
  submitAttendanceCorrection,
} from "../../api/timeCollab";
import { ApiError } from "../../api/client";
import {
  displayDateToIso,
  isoDateToDisplay,
  mapApiAttendanceToUi,
  time12ToIsoTimestamp,
} from "../../lib/timeCollabMappers";

export interface EmployeeAttendanceRequestModalProps {
  isOpen: boolean;
  onClose: () => void;
  record: AttendanceRecord | null;
  onUpdateRecord?: (updatedRecord: AttendanceRecord) => void;
  onWithdraw?: (record: AttendanceRecord) => void;
}

const REASON_CATEGORIES = [
  {
    id: "Missed Punch",
    label: "Missed Punch",
    placeholder:
      "Describe when you arrived or left and why the punch was missed...",
    Icon: Fingerprint,
  },
  {
    id: "Machine Error",
    label: "Machine Error",
    placeholder:
      "Describe the biometric scanner or terminal fault (e.g. reader offline at 09:00 AM)...",
    Icon: Cpu,
  },
  {
    id: "Power Issue",
    label: "Power Issue",
    placeholder:
      "Describe the power or facility outage that prevented punch logging...",
    Icon: Zap,
  },
  {
    id: "Remote Sync",
    label: "Remote Sync",
    placeholder:
      "Describe any app, browser, or VPN sync delay during check-in or check-out...",
    Icon: WifiOff,
  },
  {
    id: "Other",
    label: "Other",
    placeholder:
      "Explain why your recorded punch time needs an adjustment...",
    Icon: HelpCircle,
  },
] as const;

const WORK_MODELS = ["Hybrid", "Remote", "On-Site"] as const;
const AUTO_CLOSE_MS = 3500;

export function EmployeeAttendanceRequestModal({
  isOpen,
  onClose,
  record,
  onUpdateRecord,
  onWithdraw,
}: EmployeeAttendanceRequestModalProps) {
  const { user, isApiMode, activeOrgId } = useAuth();
  const queryClient = useQueryClient();
  const fallbackAvatar =
    user?.avatar ||
    "https://images.unsplash.com/photo-1507003211169-0a1dd7228f2d?auto=format&fit=facearea&facepad=2&w=100&h=100&q=80";

  const apiEnabled = Boolean(isApiMode && isOpen && activeOrgId && user?.id);
  const myProfileQuery = useQuery({
    queryKey: apiEnabled
      ? queryKeys.myProfile(activeOrgId!, user!.id)
      : ["att-modal-profile", "none"],
    queryFn: () => fetchMyProfile(activeOrgId!),
    enabled: apiEnabled,
  });
  const apiDaysQuery = useQuery({
    queryKey: apiEnabled
      ? queryKeys.attendanceDays(activeOrgId!, user!.id, {})
      : ["att-modal-days", "none"],
    queryFn: () => fetchAttendanceDays(activeOrgId!),
    enabled: apiEnabled,
  });
  const apiCorrsQuery = useQuery({
    queryKey: apiEnabled
      ? queryKeys.attendanceCorrections(activeOrgId!, user!.id)
      : ["att-modal-corrs", "none"],
    queryFn: () => fetchAttendanceCorrections(activeOrgId!),
    enabled: apiEnabled,
  });
  const apiShiftsQuery = useQuery({
    queryKey: apiEnabled
      ? queryKeys.shifts(activeOrgId!, user!.id)
      : ["att-modal-shifts", "none"],
    queryFn: () => fetchShifts(activeOrgId!),
    enabled: apiEnabled,
  });

  // Resolve target employee whether opened with an existing record or with record === null
  const targetEmployee = React.useMemo(() => {
    if (record) {
      return {
        id: record.id,
        name: record.name,
        role: record.role,
        subRole: record.subRole || record.dept,
        dept: record.dept,
        model: record.model || "Hybrid",
        avatar: record.avatar || fallbackAvatar,
      };
    }

    if (isApiMode) {
      const me = myProfileQuery.data;
      return {
        id: me?.employee_number || "SELF",
        name: me?.full_name || user?.name || "Employee",
        role: me?.job_title || user?.roleLabel || "Employee",
        subRole: me?.primary_team_name || me?.department_name || "Operations",
        dept: me?.department_name || me?.primary_team_name || "Operations",
        model:
          me?.work_model === "remote"
            ? "Remote"
            : me?.work_model === "onsite"
              ? "On-Site"
              : "Hybrid",
        avatar: fallbackAvatar,
      };
    }

    const storedEmployees = getCollection<Employee[]>("db_employees", []);
    const allEmployees =
      storedEmployees.length > 0 ? storedEmployees : initialEmployees;

    const roleId = user?.roleId || "employee";
    const identity = ROLE_IDENTITY[roleId];
    const matched = allEmployees.find(
      (e) =>
        (identity.employeeId && e.id === identity.employeeId) ||
        e.name.toLowerCase() === identity.employeeName.toLowerCase()
    );

    return {
      id: matched?.id || identity.employeeId || "EMP-0178",
      name: matched?.name || identity.employeeName,
      role: matched?.role || user?.title || user?.roleLabel || "Employee",
      subRole: matched?.dept || identity.deptHint || "Operations",
      dept: matched?.dept || identity.deptHint || "Operations",
      model: matched?.model || "Hybrid",
      avatar:
        matched?.avatar ||
        fallbackAvatar,
    };
  }, [record, user, isApiMode, myProfileQuery.data, fallbackAvatar]);

  const defaultSelectedDate = React.useMemo(
    () =>
      record?.date ||
      (isApiMode ? isoDateToDisplay(new Date().toISOString().slice(0, 10)) : "20 Jun 2035"),
    [record?.date, isApiMode]
  );
  const [selectedDate, setSelectedDate] = React.useState<string>(defaultSelectedDate);
  const [isDatePopoverOpen, setIsDatePopoverOpen] = React.useState(false);
  const dateTriggerRef = React.useRef<HTMLButtonElement>(null);
  const [selectedModel, setSelectedModel] = React.useState<string>(
    record?.model || targetEmployee.model || "Hybrid"
  );

  // Dynamically resolve any existing attendance record for targetEmployee + selectedDate
  const matchedRecord = React.useMemo<AttendanceRecord | null>(() => {
    if (!isOpen) return null;
    if (record && record.date === selectedDate) {
      return record;
    }
    if (isApiMode) {
      const isoTarget = displayDateToIso(selectedDate);
      const day = (apiDaysQuery.data?.items ?? []).find(
        (d) => d.is_self && d.work_date === isoTarget
      );
      if (!day) return null;
      const corr = (apiCorrsQuery.data?.items ?? []).find(
        (c) => c.attendance_day_id === day.id || (c.is_self && c.work_date === day.work_date)
      );
      return mapApiAttendanceToUi(day, corr);
    }
    let allLogs: AttendanceRecord[] = initialAttendance;
    try {
      const raw = localStorage.getItem("db_attendance");
      if (raw !== null) {
        allLogs = JSON.parse(raw) as AttendanceRecord[];
      }
    } catch {
      allLogs = initialAttendance;
    }
    const found = allLogs.find(
      (r) =>
        (r.id === targetEmployee.id ||
          r.name.toLowerCase() === targetEmployee.name.toLowerCase()) &&
        r.date === selectedDate
    );
    return found || null;
  }, [
    isOpen,
    record,
    selectedDate,
    targetEmployee.id,
    targetEmployee.name,
    isApiMode,
    apiDaysQuery.data?.items,
    apiCorrsQuery.data?.items,
  ]);

  const punchMode = React.useMemo<"2-punch" | "4-punch">(() => {
    if (
      matchedRecord?.breakOut ||
      matchedRecord?.breakIn ||
      matchedRecord?.requestedBreakOut ||
      matchedRecord?.requestedBreakIn
    ) {
      return "4-punch";
    }
    if (isApiMode) {
      const shiftPattern = apiShiftsQuery.data?.items?.[0]?.punch_pattern;
      return shiftPattern === "four_punch" ? "4-punch" : "2-punch";
    }
    const savedConfig = localStorage.getItem("hrms_punch_system");
    return (savedConfig as "2-punch" | "4-punch") || "2-punch";
  }, [matchedRecord, isApiMode, apiShiftsQuery.data?.items]);

  const [reqInInput, setReqInInput] = React.useState("09:00 AM");
  const [reqOutInput, setReqOutInput] = React.useState("05:00 PM");
  const [reqBreakOutInput, setReqBreakOutInput] = React.useState("01:00 PM");
  const [reqBreakInInput, setReqBreakInInput] = React.useState("01:45 PM");
  const [reasonCategoryInput, setReasonCategoryInput] = React.useState<string>("");
  const [isCategoryOpen, setIsCategoryOpen] = React.useState<boolean>(false);
  const [categoryPos, setCategoryPos] = React.useState<{
    top: number;
    left: number;
    width: number;
  }>({ top: 0, left: 0, width: 320 });
  const categoryBtnRef = React.useRef<HTMLButtonElement>(null);
  const [reasonExplanationInput, setReasonExplanationInput] = React.useState("");

  // Per-field validation errors & subtle shake animation triggers
  const [fieldErrors, setFieldErrors] = React.useState<{
    checkOut?: string;
    breakIn?: string;
    category?: string;
    reason?: string;
  }>({});
  const [shakingFields, setShakingFields] = React.useState<{
    checkOut?: boolean;
    breakIn?: boolean;
    category?: boolean;
    reason?: boolean;
  }>({});
  const shakeTimeoutRef = React.useRef<number | null>(null);

  // In-modal animated confirmation state
  const [submittedSummary, setSubmittedSummary] = React.useState<{
    date: string;
    category: string;
    changes: string[];
    supervisorName: string;
    supervisorRole: string;
    supervisorAvatar: string;
    isNewDateRequest: boolean;
  } | null>(null);
  const [countdownSec, setCountdownSec] = React.useState(4);

  const triggerShake = React.useCallback(
    (fields: {
      checkOut?: boolean;
      breakIn?: boolean;
      category?: boolean;
      reason?: boolean;
    }) => {
      if (shakeTimeoutRef.current) {
        window.clearTimeout(shakeTimeoutRef.current);
      }
      setShakingFields({});
      window.requestAnimationFrame(() => {
        setShakingFields(fields);
        shakeTimeoutRef.current = window.setTimeout(() => {
          setShakingFields({});
        }, 420);
      });
    },
    []
  );

  React.useEffect(() => {
    return () => {
      if (shakeTimeoutRef.current) window.clearTimeout(shakeTimeoutRef.current);
    };
  }, []);

  const wasOpenRef = React.useRef(false);

  // Reset modal session only when transitioning from closed -> open
  React.useEffect(() => {
    if (!isOpen) {
      wasOpenRef.current = false;
      return;
    }
    if (!wasOpenRef.current) {
      wasOpenRef.current = true;
      setSelectedDate(defaultSelectedDate);
      setIsDatePopoverOpen(false);
      setSubmittedSummary(null);
      setCountdownSec(4);
    }
  }, [isOpen, defaultSelectedDate]);

  // Sync form inputs whenever the matchedRecord for selectedDate changes
  React.useEffect(() => {
    if (!isOpen) return;
    setFieldErrors({});
    setShakingFields({});
    setIsCategoryOpen(false);

    if (matchedRecord) {
      setSelectedModel(matchedRecord.model || targetEmployee.model || "Hybrid");
      setReqInInput(
        matchedRecord.requestedIn ||
          (matchedRecord.in &&
          matchedRecord.in !== "–" &&
          matchedRecord.in !== "—"
            ? matchedRecord.in
            : "09:00 AM")
      );
      setReqOutInput(
        matchedRecord.requestedOut ||
          (matchedRecord.out &&
          matchedRecord.out !== "—" &&
          matchedRecord.out !== "–"
            ? matchedRecord.out
            : "05:00 PM")
      );
      setReqBreakOutInput(
        matchedRecord.requestedBreakOut || matchedRecord.breakOut || "01:00 PM"
      );
      setReqBreakInInput(
        matchedRecord.requestedBreakIn || matchedRecord.breakIn || "01:45 PM"
      );
      setReasonCategoryInput(matchedRecord.reasonCategory || "");
      setReasonExplanationInput(matchedRecord.comment || "");
    } else {
      setSelectedModel(targetEmployee.model || "Hybrid");
      setReqInInput("09:00 AM");
      setReqOutInput("05:00 PM");
      setReqBreakOutInput("01:00 PM");
      setReqBreakInInput("01:45 PM");
      setReasonCategoryInput("Missed Punch");
      setReasonExplanationInput("");
    }
  }, [isOpen, matchedRecord, selectedDate, targetEmployee.model]);

  React.useEffect(() => {
    if (!isOpen || !submittedSummary) return;
    setCountdownSec(Math.ceil(AUTO_CLOSE_MS / 1000));

    const intervalId = window.setInterval(() => {
      setCountdownSec((prev) => Math.max(1, prev - 1));
    }, 1000);

    const closeTimer = window.setTimeout(() => {
      onClose();
    }, AUTO_CLOSE_MS);

    return () => {
      window.clearInterval(intervalId);
      window.clearTimeout(closeTimer);
    };
  }, [isOpen, submittedSummary, onClose]);

  const openCategoryMenu = () => {
    if (categoryBtnRef.current) {
      const rect = categoryBtnRef.current.getBoundingClientRect();
      const menuH = 196;
      const spaceBelow = window.innerHeight - rect.bottom;
      const top =
        spaceBelow >= menuH + 8
          ? rect.bottom + 6
          : Math.max(12, rect.top - menuH - 6);
      setCategoryPos({
        top,
        left: rect.left,
        width: rect.width,
      });
    }
    setIsCategoryOpen((v) => !v);
  };

  const supervisorInfo = React.useMemo(() => {
    const storedEmployees = getCollection<Employee[]>("db_employees", []);
    const allEmployees =
      storedEmployees.length > 0 ? storedEmployees : initialEmployees;

    const findByName = (name: string) =>
      allEmployees.find((e) => e.name.toLowerCase() === name.toLowerCase());

    const explicitName =
      matchedRecord?.supervisorName || matchedRecord?.forwardedTo;
    if (explicitName && explicitName.trim() !== "") {
      const matched = findByName(explicitName);
      if (
        matched &&
        matched.name.toLowerCase() !== targetEmployee.name.toLowerCase()
      ) {
        return {
          name: matched.name,
          role: matchedRecord?.supervisorRole || matched.role || "Team Lead",
          avatar: matched.avatar,
        };
      }
      const leadFallback =
        findByName(ROLE_IDENTITY.team_lead.employeeName) || allEmployees[0];
      return {
        name: explicitName,
        role: matchedRecord?.supervisorRole || "Reporting Supervisor",
        avatar:
          matched?.avatar ||
          leadFallback?.avatar ||
          "https://images.unsplash.com/photo-1554151228-14d9def656e4?auto=format&fit=facearea&facepad=2&w=100&h=100&q=80",
      };
    }

    const deptManager = allEmployees.find(
      (e) =>
        e.name.toLowerCase() !== targetEmployee.name.toLowerCase() &&
        e.dept?.toLowerCase() === targetEmployee.dept?.toLowerCase() &&
        (e.role?.toLowerCase().includes("lead") ||
          e.role?.toLowerCase().includes("manager") ||
          e.role?.toLowerCase().includes("supervisor") ||
          e.role?.toLowerCase().includes("director") ||
          e.role?.toLowerCase().includes("head"))
    );
    if (deptManager) {
      return {
        name: deptManager.name,
        role: deptManager.role,
        avatar: deptManager.avatar,
      };
    }

    const teamLeadEmp = findByName(ROLE_IDENTITY.team_lead.employeeName);
    if (
      teamLeadEmp &&
      teamLeadEmp.name.toLowerCase() !== targetEmployee.name.toLowerCase()
    ) {
      return {
        name: teamLeadEmp.name,
        role: "Team Lead",
        avatar: teamLeadEmp.avatar,
      };
    }

    const hrLead =
      findByName(ROLE_IDENTITY.hr_manager.employeeName) || allEmployees[0];
    return {
      name: hrLead?.name || "Olivia Mason",
      role: hrLead?.role || "HR Manager",
      avatar:
        hrLead?.avatar ||
        "https://images.unsplash.com/photo-1544005313-94ddf0286df2?auto=format&fit=facearea&facepad=2&w=100&h=100&q=80",
    };
  }, [matchedRecord, targetEmployee.name, targetEmployee.dept]);

  if (!isOpen) return null;

  const isMissingDate = !matchedRecord;

  const displayOriginalIn =
    matchedRecord?.in && matchedRecord.in !== "–" && matchedRecord.in !== "—"
      ? matchedRecord.in
      : "Not recorded";
  const displayOriginalOut =
    matchedRecord?.out &&
    matchedRecord.out !== "–" &&
    matchedRecord.out !== "—"
      ? matchedRecord.out
      : "Not recorded";
  const displayOriginalBreakOut =
    matchedRecord?.breakOut || (punchMode === "4-punch" ? "01:10 PM" : null);
  const displayOriginalBreakIn =
    matchedRecord?.breakIn || (punchMode === "4-punch" ? "01:50 PM" : null);

  const inDelta = formatTimeDelta(displayOriginalIn, reqInInput);
  const outDelta = formatTimeDelta(displayOriginalOut, reqOutInput);
  const breakOutDelta =
    punchMode === "4-punch"
      ? formatTimeDelta(displayOriginalBreakOut, reqBreakOutInput)
      : null;
  const breakInDelta =
    punchMode === "4-punch"
      ? formatTimeDelta(displayOriginalBreakIn, reqBreakInInput)
      : null;

  const isInModified =
    displayOriginalIn !== "Not recorded" &&
    reqInInput.trim().toUpperCase() !== displayOriginalIn.trim().toUpperCase();
  const isOutModified =
    displayOriginalOut !== "Not recorded" &&
    reqOutInput.trim().toUpperCase() !== displayOriginalOut.trim().toUpperCase();
  const isBreakOutModified =
    punchMode === "4-punch" &&
    Boolean(displayOriginalBreakOut) &&
    reqBreakOutInput.trim().toUpperCase() !==
      String(displayOriginalBreakOut).trim().toUpperCase();
  const isBreakInModified =
    punchMode === "4-punch" &&
    Boolean(displayOriginalBreakIn) &&
    reqBreakInInput.trim().toUpperCase() !==
      String(displayOriginalBreakIn).trim().toUpperCase();

  const selectedCategoryObj = REASON_CATEGORIES.find(
    (c) => c.id === reasonCategoryInput
  );
  const activePlaceholder =
    selectedCategoryObj?.placeholder ||
    "Describe why your recorded punch time needs an adjustment...";

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();

    const nextErrors: {
      checkOut?: string;
      breakIn?: string;
      category?: string;
      reason?: string;
    } = {};
    const nextShake: {
      checkOut?: boolean;
      breakIn?: boolean;
      category?: boolean;
      reason?: boolean;
    } = {};

    const inMin = toMinutes24(reqInInput);
    const outMin = toMinutes24(reqOutInput);
    if (inMin !== null && outMin !== null && outMin <= inMin) {
      nextErrors.checkOut = "Check-Out must be later than Check-In.";
      nextShake.checkOut = true;
    }

    if (punchMode === "4-punch") {
      const bOutMin = toMinutes24(reqBreakOutInput);
      const bInMin = toMinutes24(reqBreakInInput);
      if (bOutMin !== null && bInMin !== null && bInMin <= bOutMin) {
        nextErrors.breakIn = "Break-In must be later than Break-Out.";
        nextShake.breakIn = true;
      }
    }

    if (!reasonCategoryInput) {
      nextErrors.category = "Select a reason category.";
      nextShake.category = true;
    }

    if (!reasonExplanationInput.trim()) {
      nextErrors.reason = "Please enter an explanation for this request.";
      nextShake.reason = true;
    }

    if (Object.keys(nextErrors).length > 0) {
      setFieldErrors(nextErrors);
      triggerShake(nextShake);
      return;
    }

    setFieldErrors({});
    setShakingFields({});

    const changes: string[] = [];
    if (isInModified || displayOriginalIn === "Not recorded") {
      changes.push(
        displayOriginalIn === "Not recorded"
          ? `Check-In → ${reqInInput}`
          : `Check-In ${displayOriginalIn} → ${reqInInput}`
      );
    }
    if (isOutModified || displayOriginalOut === "Not recorded") {
      changes.push(
        displayOriginalOut === "Not recorded"
          ? `Check-Out → ${reqOutInput}`
          : `Check-Out ${displayOriginalOut} → ${reqOutInput}`
      );
    }
    if (punchMode === "4-punch") {
      if (isBreakOutModified) {
        changes.push(`Break-Out ${displayOriginalBreakOut} → ${reqBreakOutInput}`);
      }
      if (isBreakInModified) {
        changes.push(`Break-In ${displayOriginalBreakIn} → ${reqBreakInInput}`);
      }
    }
    if (changes.length === 0) {
      changes.push(`Check-In ${reqInInput} · Check-Out ${reqOutInput}`);
    }

    const updatedRecord: AttendanceRecord = matchedRecord
      ? {
          ...matchedRecord,
          date: selectedDate,
          model: matchedRecord.model || selectedModel,
          requestedIn: reqInInput.trim() || matchedRecord.in,
          requestedOut: reqOutInput.trim() || matchedRecord.out,
          ...(punchMode === "4-punch"
            ? {
                requestedBreakOut:
                  reqBreakOutInput.trim() || matchedRecord.breakOut,
                requestedBreakIn:
                  reqBreakInInput.trim() || matchedRecord.breakIn,
              }
            : {}),
          reasonCategory: reasonCategoryInput,
          comment: reasonExplanationInput.trim(),
          forwardedTo: supervisorInfo.name,
          forwardedStatus: "Pending",
          hrApprovalStatus: "Pending",
          supervisorName: supervisorInfo.name,
          supervisorRole: supervisorInfo.role,
          correctionRequestsThisMonth:
            (matchedRecord.correctionRequestsThisMonth || 0) + 1,
        }
      : {
          id: targetEmployee.id,
          name: targetEmployee.name,
          role: targetEmployee.role,
          subRole: targetEmployee.subRole,
          dept: targetEmployee.dept,
          date: selectedDate,
          model: selectedModel,
          in: "—",
          out: "—",
          duration: "Pending",
          overtime: "–",
          status: "Absent",
          avatar: targetEmployee.avatar,
          correctionRequestsThisMonth: 1,
          comment: reasonExplanationInput.trim(),
          reasonCategory: reasonCategoryInput,
          requestedIn: reqInInput.trim(),
          requestedOut: reqOutInput.trim(),
          ...(punchMode === "4-punch"
            ? {
                requestedBreakOut: reqBreakOutInput.trim(),
                requestedBreakIn: reqBreakInInput.trim(),
              }
            : {}),
          forwardedTo: supervisorInfo.name,
          forwardedStatus: "Pending",
          hrApprovalStatus: "Pending",
          supervisorName: supervisorInfo.name,
          supervisorRole: supervisorInfo.role,
        };

    if (isApiMode && activeOrgId) {
      const workIsoDate = displayDateToIso(selectedDate);
      const apiDayId = (matchedRecord as (AttendanceRecord & { apiDayId?: string }) | null)
        ?.apiDayId;
      try {
        await submitAttendanceCorrection(activeOrgId, {
          attendance_day_id: apiDayId || null,
          work_date: workIsoDate,
          requested_check_in_at: time12ToIsoTimestamp(workIsoDate, reqInInput),
          requested_check_out_at: time12ToIsoTimestamp(workIsoDate, reqOutInput),
          reason: `${reasonCategoryInput}: ${reasonExplanationInput.trim()}`,
        });
        if (user?.id) {
          await queryClient.invalidateQueries({
            queryKey: queryKeys.orgScope(activeOrgId, user.id),
          });
        }
      } catch (err) {
        const msg =
          err instanceof ApiError ? err.message : "Could not submit correction request.";
        setFieldErrors({ reason: msg });
        triggerShake({ reason: true });
        return;
      }
    }

    if (onUpdateRecord) {
      onUpdateRecord(updatedRecord);
    }

    setSubmittedSummary({
      date: selectedDate,
      category: reasonCategoryInput,
      changes,
      supervisorName: supervisorInfo.name,
      supervisorRole: supervisorInfo.role,
      supervisorAvatar: supervisorInfo.avatar,
      isNewDateRequest: isMissingDate,
    });
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="emp-attendance-request-title"
      className="fixed inset-0 z-[1000] bg-black/40 backdrop-blur-xs flex items-end sm:items-center justify-center p-0 sm:p-4 animate-in fade-in duration-150"
      onClick={onClose}
    >
      <div
        className="bg-white rounded-t-2xl sm:rounded-2xl w-full max-w-xl max-h-[92dvh] sm:max-h-[90vh] border border-slate-200/80 shadow-2xl overflow-hidden flex flex-col text-left animate-in zoom-in-95 duration-150"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Mobile Bottom-Sheet Drag Handle */}
        <div className="sm:hidden flex justify-center pt-2 pb-0.5 bg-white shrink-0">
          <div className="h-1 w-9 rounded-full bg-slate-200" />
        </div>

        {/* Header */}
        <div className="px-3.5 sm:px-5 py-2.5 sm:py-3.5 border-b border-[#EBECEB] flex items-center justify-between gap-2 bg-white shrink-0">
          <div className="min-w-0">
            <h2
              id="emp-attendance-request-title"
              className="font-display text-[15px] sm:text-[17px] font-bold text-[#203430] tracking-[-0.02em] truncate"
            >
              {submittedSummary
                ? submittedSummary.isNewDateRequest
                  ? "Attendance Request Sent"
                  : "Correction Request Sent"
                : isMissingDate
                ? "Apply / Request Attendance"
                : "Request Attendance Correction"}
            </h2>
            <p className="text-[10.5px] sm:text-[11px] text-[#63716E] mt-0.5 truncate">
              {submittedSummary
                ? "Queued for Team Lead & HR approval"
                : isMissingDate
                ? "Submit punches for a date with no recorded log"
                : "Adjust punch times or pick another date for review"}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close modal"
            className="p-1.5 rounded-lg text-[#63716E] hover:text-[#203430] hover:bg-[#F7F7F7] transition-colors cursor-pointer border-none bg-transparent shrink-0"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* IN-MODAL CONFIRMATION VIEW */}
        {submittedSummary ? (
          <div
            key="attendance-submitted-state"
            className="flex flex-col flex-1 min-h-0 animate-in fade-in slide-in-from-bottom-2 duration-300"
          >
            <div className="px-3.5 sm:px-5 py-4 sm:py-6 flex-1 flex flex-col justify-center space-y-4 overflow-y-auto overflow-x-hidden">
              <div className="text-center space-y-1.5">
                <div className="mx-auto h-11 w-11 sm:h-12 sm:w-12 rounded-2xl bg-[#E4F2D3] border border-[#35BFA3]/30 flex items-center justify-center animate-in zoom-in-75 duration-300">
                  <CheckCircle2 className="h-6 w-6 text-[#0E4D41]" />
                </div>
                <h3 className="font-display text-[15px] sm:text-[16px] font-bold text-[#203430] tracking-[-0.01em]">
                  Submitted to {submittedSummary.supervisorName}
                </h3>
                <p className="text-[11.5px] sm:text-[12px] text-[#63716E] max-w-sm mx-auto">
                  {submittedSummary.isNewDateRequest
                    ? `Your attendance request for ${submittedSummary.date} has been logged for approval.`
                    : "Your attendance correction has been logged and your supervisor has been notified."}
                </p>
              </div>

              <div className="p-3 sm:p-4 rounded-2xl bg-[#F7F7F7] border border-[#EBECEB] space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2 min-w-0">
                    <img
                      src={targetEmployee.avatar}
                      alt={targetEmployee.name}
                      className="h-8 w-8 sm:h-9 sm:w-9 rounded-full object-cover shrink-0 border border-[#EBECEB]"
                      referrerPolicy="no-referrer"
                    />
                    <div className="min-w-0">
                      <p className="text-[9.5px] font-semibold uppercase tracking-wider text-[#63716E]">
                        From
                      </p>
                      <p className="text-[12px] font-bold text-[#203430] truncate">
                        {targetEmployee.name}
                      </p>
                    </div>
                  </div>

                  <div className="flex items-center gap-1 px-1 shrink-0">
                    <div className="h-px w-4 sm:w-8 border-t border-dashed border-[#35BFA3]" />
                    <div className="h-5 w-5 sm:h-6 sm:w-6 rounded-full bg-[#E4F2D3] text-[#0E4D41] flex items-center justify-center">
                      <ArrowRight className="h-3 w-3" />
                    </div>
                    <div className="h-px w-4 sm:w-8 border-t border-dashed border-[#35BFA3]" />
                  </div>

                  <div className="flex items-center gap-2 min-w-0 justify-end text-right">
                    <div className="min-w-0">
                      <p className="text-[9.5px] font-semibold uppercase tracking-wider text-[#63716E]">
                        Reviewer
                      </p>
                      <p className="text-[12px] font-bold text-[#203430] truncate">
                        {submittedSummary.supervisorName}
                      </p>
                    </div>
                    <img
                      src={submittedSummary.supervisorAvatar}
                      alt={submittedSummary.supervisorName}
                      className="h-8 w-8 sm:h-9 sm:w-9 rounded-full object-cover shrink-0 border-2 border-[#35BFA3]"
                      referrerPolicy="no-referrer"
                    />
                  </div>
                </div>

                <div className="pt-2.5 border-t border-[#EBECEB] grid grid-cols-2 gap-2.5 text-[11px]">
                  <div>
                    <span className="text-[9.5px] font-semibold uppercase tracking-wider text-[#63716E] block">
                      Shift Date
                    </span>
                    <span className="font-semibold text-[#203430] tabular-nums">
                      {submittedSummary.date}
                    </span>
                  </div>
                  <div>
                    <span className="text-[9.5px] font-semibold uppercase tracking-wider text-[#63716E] block">
                      Reason Category
                    </span>
                    <span className="font-semibold text-[#0E4D41]">
                      {submittedSummary.category}
                    </span>
                  </div>
                  <div className="col-span-2">
                    <span className="text-[9.5px] font-semibold uppercase tracking-wider text-[#63716E] block mb-1">
                      Submitted Punches
                    </span>
                    <div className="flex flex-wrap gap-1.5">
                      {submittedSummary.changes.map((chg) => (
                        <span
                          key={chg}
                          className="text-[10.5px] font-semibold text-[#203430] bg-white border border-[#EBECEB] px-2 py-0.5 rounded-lg tabular-nums whitespace-nowrap"
                        >
                          {chg}
                        </span>
                      ))}
                    </div>
                  </div>
                </div>
              </div>
            </div>

            <div className="px-3.5 sm:px-5 py-2.5 sm:py-3 border-t border-[#EBECEB] bg-white flex items-center justify-between gap-3 shrink-0">
              <span className="text-[11px] text-[#63716E]">
                Auto-closing in {countdownSec}s
              </span>
              <button
                type="button"
                onClick={onClose}
                className="h-9 px-4 rounded-xl bg-[#0E4D41] hover:bg-[#175f51] text-white font-semibold text-[12px] border-none cursor-pointer transition-colors"
              >
                Done
              </button>
            </div>
          </div>
        ) : (
          <form
            onSubmit={handleSubmit}
            noValidate
            className="flex flex-col flex-1 min-h-0"
          >
            {/* Scrollable Body */}
            <div className="px-3.5 sm:px-5 py-2.5 sm:py-3.5 overflow-y-auto overflow-x-hidden space-y-2.5 sm:space-y-3.5 flex-1 min-h-0">
              {/* 1. Compact Employee Identity + Interactive Shift Date Picker */}
              <div className="space-y-1.5">
                <div className="p-2 sm:p-2.5 bg-[#F7F7F7] rounded-xl border border-[#EBECEB] flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2 min-w-0">
                    <img
                      src={targetEmployee.avatar}
                      alt={targetEmployee.name}
                      className="h-7 w-7 sm:h-8 sm:w-8 rounded-full object-cover shrink-0 border border-[#35BFA3]/30"
                      referrerPolicy="no-referrer"
                    />
                    <div className="min-w-0">
                      <div className="flex items-center gap-1.5">
                        <span className="text-[12.5px] sm:text-[13px] font-bold text-[#203430] truncate">
                          {targetEmployee.name}
                        </span>
                        <span className="text-[9.5px] sm:text-[10px] font-bold text-[#0E4D41] bg-[#E4F2D3] px-1.5 py-0.5 rounded whitespace-nowrap shrink-0">
                          {targetEmployee.id}
                        </span>
                      </div>
                      <p className="text-[10.5px] text-[#63716E] truncate">
                        {targetEmployee.dept} • {selectedModel}
                      </p>
                    </div>
                  </div>
                  <span
                    className={cn(
                      "inline-flex items-center px-2 py-0.5 rounded-lg text-[10px] font-bold shrink-0 whitespace-nowrap",
                      isMissingDate
                        ? "bg-white border border-[#DCE2E0] text-[#475569]"
                        : matchedRecord?.status === "On-Time"
                        ? "bg-[#E4F2D3] text-[#0E4D41]"
                        : matchedRecord?.status === "Late"
                        ? "bg-amber-100 text-amber-800"
                        : matchedRecord?.status === "On Leave"
                        ? "bg-slate-100 text-slate-700"
                        : "bg-[#0E4D41] text-white"
                    )}
                  >
                    {isMissingDate ? "No Log" : matchedRecord?.status}
                  </span>
                </div>

                {/* Attendance Date Selector + Optional Work Model when Missing Date */}
                <div
                  className={cn(
                    "grid gap-2",
                    isMissingDate ? "grid-cols-1 sm:grid-cols-2" : "grid-cols-1"
                  )}
                >
                  <div>
                    <label className="text-[10px] sm:text-[11px] font-bold text-[#63716E] uppercase tracking-wider block mb-1">
                      Attendance Date <span className="text-[#0E4D41]">*</span>
                    </label>
                    <button
                      ref={dateTriggerRef}
                      type="button"
                      onClick={() => setIsDatePopoverOpen((v) => !v)}
                      className={cn(
                        "w-full px-2.5 py-1.5 rounded-xl border bg-[#F7F7F7] hover:bg-slate-100 flex items-center justify-between gap-2 text-[12px] font-semibold text-[#203430] cursor-pointer transition-all",
                        isDatePopoverOpen
                          ? "border-[#0E4D41] bg-white ring-2 ring-[#0E4D41]/10"
                          : "border-[#EBECEB]"
                      )}
                    >
                      <span className="inline-flex items-center gap-1.5 min-w-0 truncate">
                        <CalendarIcon className="h-3.5 w-3.5 text-[#0E4D41] shrink-0" />
                        <span className="tabular-nums truncate">{selectedDate}</span>
                      </span>
                      <ChevronDown
                        className={cn(
                          "h-3.5 w-3.5 text-[#63716E] shrink-0 transition-transform",
                          isDatePopoverOpen && "rotate-180"
                        )}
                      />
                    </button>
                    <TeamHubCalendarPopover
                      isOpen={isDatePopoverOpen}
                      onClose={() => setIsDatePopoverOpen(false)}
                      selectedDate={selectedDate}
                      onSelectDate={(newDate) => setSelectedDate(newDate)}
                      triggerRef={dateTriggerRef}
                    />
                  </div>

                  {isMissingDate && (
                    <div>
                      <label className="text-[10px] sm:text-[11px] font-bold text-[#63716E] uppercase tracking-wider block mb-1">
                        Work Model
                      </label>
                      <div className="grid grid-cols-3 gap-1 p-1 rounded-xl bg-[#F2F4F3]">
                        {WORK_MODELS.map((m) => {
                          const active = selectedModel === m;
                          return (
                            <button
                              key={m}
                              type="button"
                              onClick={() => setSelectedModel(m)}
                              className={cn(
                                "py-1 rounded-lg text-[11px] transition-all cursor-pointer border-none whitespace-nowrap",
                                active
                                  ? "bg-white text-[#0E4D41] font-bold shadow-xs"
                                  : "bg-transparent text-[#63716E] font-medium hover:text-[#203430]"
                              )}
                            >
                              {m}
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  )}
                </div>

                {isMissingDate ? (
                  <div className="px-2.5 py-1.5 rounded-xl bg-[#E4F2D3]/45 border border-[#35BFA3]/25 flex items-center gap-2">
                    <AlertCircle className="h-3.5 w-3.5 text-[#0E4D41] shrink-0" />
                    <span className="text-[10.5px] sm:text-[11px] font-medium text-[#0E4D41]">
                      No log found for <strong>{selectedDate}</strong> — enter punches to apply attendance.
                    </span>
                  </div>
                ) : matchedRecord?.forwardedStatus === "Pending" ? (
                  <div className="px-2.5 py-1.5 rounded-xl bg-amber-50 border border-amber-200 flex items-center justify-between gap-2">
                    <span className="text-[10.5px] sm:text-[11px] font-medium text-amber-900">
                      Pending with {supervisorInfo.name}. Update or withdraw below.
                    </span>
                    {onWithdraw && matchedRecord && (
                      <button
                        type="button"
                        onClick={() => {
                          onWithdraw(matchedRecord);
                          onClose();
                        }}
                        className="text-[10.5px] font-semibold text-[#475569] hover:text-[#203430] bg-white border border-[#DCE2E0] hover:bg-[#F7F7F7] px-2 py-0.5 rounded-lg cursor-pointer transition-colors shrink-0 whitespace-nowrap"
                      >
                        Withdraw
                      </button>
                    )}
                  </div>
                ) : null}
              </div>

              {/* 2. Punch Times Grid (2 columns even on compact mobile screens) */}
              <div className="grid grid-cols-2 gap-2 sm:gap-3">
                {/* Check-In */}
                <div className="space-y-1 min-w-0">
                  <div className="flex items-center justify-between gap-1">
                    <label className="text-[10px] sm:text-[11px] font-bold text-[#63716E] uppercase tracking-wider truncate">
                      Check-In <span className="text-[#0E4D41]">*</span>
                    </label>
                    <span className="text-[9.5px] sm:text-[10px] font-semibold text-[#203430] bg-[#F7F7F7] border border-[#EBECEB] px-1 sm:px-1.5 py-0.5 rounded tabular-nums whitespace-nowrap shrink-0">
                      <span className="sm:hidden">
                        {displayOriginalIn === "Not recorded"
                          ? "Rec: —"
                          : displayOriginalIn}
                      </span>
                      <span className="hidden sm:inline">
                        Recorded: {displayOriginalIn}
                      </span>
                    </span>
                  </div>

                  <TimeWheelPicker
                    label="Check-In Time"
                    value={reqInInput}
                    recordedTime={displayOriginalIn}
                    onChange={(val) => {
                      setReqInInput(val);
                      if (fieldErrors.checkOut) {
                        setFieldErrors((prev) => ({
                          ...prev,
                          checkOut: undefined,
                        }));
                      }
                    }}
                  />

                  <div className="flex items-center justify-between gap-1 text-[10px] min-h-[15px]">
                    {isInModified ? (
                      <>
                        <span className="inline-flex items-center gap-1 font-semibold text-[#0E4D41] tabular-nums whitespace-nowrap truncate">
                          <span className="h-1.5 w-1.5 rounded-full bg-[#35BFA3] shrink-0" />
                          <span>Adj</span>
                          {inDelta && (
                            <span className="bg-[#E4F2D3] text-[#0E4D41] px-1 rounded text-[9.5px] font-bold">
                              {inDelta}
                            </span>
                          )}
                        </span>
                        <button
                          type="button"
                          onClick={() => setReqInInput(displayOriginalIn)}
                          className="inline-flex items-center gap-0.5 text-[#63716E] hover:text-[#0E4D41] font-medium bg-transparent border-none cursor-pointer p-0 whitespace-nowrap shrink-0"
                        >
                          <RotateCcw className="h-2.5 w-2.5" />
                          Reset
                        </button>
                      </>
                    ) : (
                      <span className="text-[#63716E] truncate">
                        {displayOriginalIn === "Not recorded"
                          ? "Requested check-in"
                          : "Matches log"}
                      </span>
                    )}
                  </div>
                </div>

                {/* Check-Out */}
                <div
                  className={cn(
                    "space-y-1 min-w-0",
                    shakingFields.checkOut && "animate-field-shake"
                  )}
                >
                  <div className="flex items-center justify-between gap-1">
                    <label className="text-[10px] sm:text-[11px] font-bold text-[#63716E] uppercase tracking-wider truncate">
                      Check-Out <span className="text-[#0E4D41]">*</span>
                    </label>
                    <span className="text-[9.5px] sm:text-[10px] font-semibold text-[#203430] bg-[#F7F7F7] border border-[#EBECEB] px-1 sm:px-1.5 py-0.5 rounded tabular-nums whitespace-nowrap shrink-0">
                      <span className="sm:hidden">
                        {displayOriginalOut === "Not recorded"
                          ? "Rec: —"
                          : displayOriginalOut}
                      </span>
                      <span className="hidden sm:inline">
                        Recorded: {displayOriginalOut}
                      </span>
                    </span>
                  </div>

                  <TimeWheelPicker
                    label="Check-Out Time"
                    value={reqOutInput}
                    recordedTime={displayOriginalOut}
                    onChange={(val) => {
                      setReqOutInput(val);
                      if (fieldErrors.checkOut) {
                        setFieldErrors((prev) => ({
                          ...prev,
                          checkOut: undefined,
                        }));
                      }
                    }}
                    className={
                      fieldErrors.checkOut
                        ? "border-amber-300 bg-amber-50/40"
                        : undefined
                    }
                  />

                  {fieldErrors.checkOut ? (
                    <p className="text-[10px] font-medium text-amber-700 flex items-center gap-1 min-h-[15px]">
                      <AlertCircle className="h-3 w-3 shrink-0" />
                      <span className="truncate">{fieldErrors.checkOut}</span>
                    </p>
                  ) : (
                    <div className="flex items-center justify-between gap-1 text-[10px] min-h-[15px]">
                      {isOutModified ? (
                        <>
                          <span className="inline-flex items-center gap-1 font-semibold text-[#0E4D41] tabular-nums whitespace-nowrap truncate">
                            <span className="h-1.5 w-1.5 rounded-full bg-[#35BFA3] shrink-0" />
                            <span>Adj</span>
                            {outDelta && (
                              <span className="bg-[#E4F2D3] text-[#0E4D41] px-1 rounded text-[9.5px] font-bold">
                                {outDelta}
                              </span>
                            )}
                          </span>
                          <button
                            type="button"
                            onClick={() => setReqOutInput(displayOriginalOut)}
                            className="inline-flex items-center gap-0.5 text-[#63716E] hover:text-[#0E4D41] font-medium bg-transparent border-none cursor-pointer p-0 whitespace-nowrap shrink-0"
                          >
                            <RotateCcw className="h-2.5 w-2.5" />
                            Reset
                          </button>
                        </>
                      ) : (
                        <span className="text-[#63716E] truncate">
                          {displayOriginalOut === "Not recorded"
                            ? "Requested check-out"
                            : "Matches log"}
                        </span>
                      )}
                    </div>
                  )}
                </div>

                {/* 4-Punch Break Fields */}
                {punchMode === "4-punch" && (
                  <>
                    <div className="space-y-1 min-w-0">
                      <div className="flex items-center justify-between gap-1">
                        <label className="text-[10px] sm:text-[11px] font-bold text-[#63716E] uppercase tracking-wider truncate">
                          Break-Out
                        </label>
                        <span className="text-[9.5px] sm:text-[10px] font-semibold text-[#203430] bg-[#F7F7F7] border border-[#EBECEB] px-1 sm:px-1.5 py-0.5 rounded tabular-nums whitespace-nowrap shrink-0">
                          <span className="sm:hidden">
                            {displayOriginalBreakOut || "—"}
                          </span>
                          <span className="hidden sm:inline">
                            Rec: {displayOriginalBreakOut || "–"}
                          </span>
                        </span>
                      </div>
                      <TimeWheelPicker
                        label="Break-Out Time"
                        value={reqBreakOutInput}
                        recordedTime={displayOriginalBreakOut}
                        onChange={(val) => {
                          setReqBreakOutInput(val);
                          if (fieldErrors.breakIn) {
                            setFieldErrors((prev) => ({
                              ...prev,
                              breakIn: undefined,
                            }));
                          }
                        }}
                      />
                      <p className="text-[10px] text-[#63716E] min-h-[15px] truncate">
                        {isBreakOutModified && breakOutDelta
                          ? `Adjusted ${breakOutDelta}`
                          : "Unchanged"}
                      </p>
                    </div>

                    <div
                      className={cn(
                        "space-y-1 min-w-0",
                        shakingFields.breakIn && "animate-field-shake"
                      )}
                    >
                      <div className="flex items-center justify-between gap-1">
                        <label className="text-[10px] sm:text-[11px] font-bold text-[#63716E] uppercase tracking-wider truncate">
                          Break-In
                        </label>
                        <span className="text-[9.5px] sm:text-[10px] font-semibold text-[#203430] bg-[#F7F7F7] border border-[#EBECEB] px-1 sm:px-1.5 py-0.5 rounded tabular-nums whitespace-nowrap shrink-0">
                          <span className="sm:hidden">
                            {displayOriginalBreakIn || "—"}
                          </span>
                          <span className="hidden sm:inline">
                            Rec: {displayOriginalBreakIn || "–"}
                          </span>
                        </span>
                      </div>
                      <TimeWheelPicker
                        label="Break-In Time"
                        value={reqBreakInInput}
                        recordedTime={displayOriginalBreakIn}
                        onChange={(val) => {
                          setReqBreakInInput(val);
                          if (fieldErrors.breakIn) {
                            setFieldErrors((prev) => ({
                              ...prev,
                              breakIn: undefined,
                            }));
                          }
                        }}
                        className={
                          fieldErrors.breakIn
                            ? "border-amber-300 bg-amber-50/40"
                            : undefined
                        }
                      />
                      {fieldErrors.breakIn ? (
                        <p className="text-[10px] font-medium text-amber-700 flex items-center gap-1 min-h-[15px]">
                          <AlertCircle className="h-3 w-3 shrink-0" />
                          <span className="truncate">{fieldErrors.breakIn}</span>
                        </p>
                      ) : (
                        <p className="text-[10px] text-[#63716E] min-h-[15px] truncate">
                          {isBreakInModified && breakInDelta
                            ? `Adjusted ${breakInDelta}`
                            : "Unchanged"}
                        </p>
                      )}
                    </div>
                  </>
                )}
              </div>

              {/* 3. Reason Category Dropdown */}
              <div
                className={cn(
                  "space-y-1",
                  shakingFields.category && "animate-field-shake"
                )}
              >
                <div className="flex items-center justify-between gap-2">
                  <label className="text-[10px] sm:text-[11px] font-bold text-[#63716E] uppercase tracking-wider block">
                    Reason Category <span className="text-[#0E4D41]">*</span>
                  </label>
                  {fieldErrors.category && (
                    <span className="text-[10px] font-medium text-amber-700 flex items-center gap-1">
                      <AlertCircle className="h-3 w-3 shrink-0" />
                      {fieldErrors.category}
                    </span>
                  )}
                </div>

                <button
                  ref={categoryBtnRef}
                  type="button"
                  onClick={openCategoryMenu}
                  className={cn(
                    "w-full text-left px-2.5 sm:px-3 py-1.5 sm:py-2 rounded-xl border flex items-center justify-between gap-2 transition-all cursor-pointer outline-none",
                    fieldErrors.category
                      ? "bg-amber-50/35 border-amber-300"
                      : isCategoryOpen
                      ? "bg-white border-[#0E4D41] ring-2 ring-[#0E4D41]/10"
                      : "bg-[#F7F7F7] hover:bg-slate-100 border-[#EBECEB]"
                  )}
                >
                  {selectedCategoryObj ? (
                    <div className="flex items-center gap-2 min-w-0">
                      <selectedCategoryObj.Icon className="h-3.5 w-3.5 text-[#0E4D41] shrink-0" />
                      <span className="text-[12px] sm:text-[12.5px] font-semibold text-[#203430] truncate">
                        {selectedCategoryObj.label}
                      </span>
                    </div>
                  ) : (
                    <span className="text-[12px] sm:text-[12.5px] font-medium text-[#63716E]">
                      Select a reason category...
                    </span>
                  )}
                  <ChevronDown
                    className={cn(
                      "h-3.5 w-3.5 sm:h-4 sm:w-4 text-[#0E4D41] shrink-0 transition-transform",
                      isCategoryOpen && "rotate-180"
                    )}
                  />
                </button>

                {isCategoryOpen &&
                  typeof document !== "undefined" &&
                  createPortal(
                    <div className="fixed inset-0 z-[1200]">
                      <div
                        className="fixed inset-0"
                        onClick={() => setIsCategoryOpen(false)}
                      />
                      <div
                        style={{
                          top: categoryPos.top,
                          left: categoryPos.left,
                          width: categoryPos.width,
                        }}
                        className="fixed z-[1201] bg-white rounded-xl shadow-xl border border-[#EBECEB] p-1.5 space-y-0.5 animate-in fade-in duration-100"
                      >
                        {REASON_CATEGORIES.map((cat) => {
                          const Icon = cat.Icon;
                          const isSelected = reasonCategoryInput === cat.id;
                          return (
                            <button
                              key={cat.id}
                              type="button"
                              onClick={() => {
                                setReasonCategoryInput(cat.id);
                                setIsCategoryOpen(false);
                                if (fieldErrors.category) {
                                  setFieldErrors((prev) => ({
                                    ...prev,
                                    category: undefined,
                                  }));
                                }
                              }}
                              className={cn(
                                "w-full text-left px-2.5 py-1.5 rounded-lg text-[12px] flex items-center justify-between gap-2 cursor-pointer border-none transition-colors",
                                isSelected
                                  ? "bg-[#F2F6F4] text-[#0E4D41] font-bold"
                                  : "bg-transparent text-[#203430] hover:bg-[#F7F7F7] font-medium"
                              )}
                            >
                              <div className="flex items-center gap-2 min-w-0">
                                <Icon
                                  className={cn(
                                    "h-3.5 w-3.5 shrink-0",
                                    isSelected ? "text-[#0E4D41]" : "text-[#63716E]"
                                  )}
                                />
                                <span className="truncate">{cat.label}</span>
                              </div>
                              {isSelected && (
                                <Check className="h-3.5 w-3.5 text-[#0E4D41] shrink-0" />
                              )}
                            </button>
                          );
                        })}
                      </div>
                    </div>,
                    document.body
                  )}
              </div>

              {/* 4. Reason / Notes Input */}
              <div
                className={cn(
                  "space-y-1",
                  shakingFields.reason && "animate-field-shake"
                )}
              >
                <div className="flex items-center justify-between">
                  <label className="text-[10px] sm:text-[11px] font-bold text-[#63716E] uppercase tracking-wider block">
                    Reason / Notes for Team Lead{" "}
                    <span className="text-[#0E4D41]">*</span>
                  </label>
                  <span className="text-[10px] text-[#63716E] tabular-nums">
                    {reasonExplanationInput.trim().length} chars
                  </span>
                </div>
                <textarea
                  rows={2}
                  value={reasonExplanationInput}
                  onChange={(e) => {
                    setReasonExplanationInput(e.target.value);
                    if (fieldErrors.reason) {
                      setFieldErrors((prev) => ({ ...prev, reason: undefined }));
                    }
                  }}
                  placeholder={activePlaceholder}
                  className={cn(
                    "w-full min-h-[60px] sm:min-h-[84px] text-[12px] sm:text-[12.5px] text-[#203430] rounded-xl border p-2.5 sm:p-3 focus:outline-none resize-none transition-all leading-relaxed",
                    fieldErrors.reason
                      ? "border-amber-300 bg-amber-50/30 focus:border-amber-400 focus:ring-2 focus:ring-amber-200/50"
                      : "bg-[#F7F7F7] border-[#EBECEB] focus:bg-white focus:border-[#0E4D41] focus:ring-2 focus:ring-[#0E4D41]/10"
                  )}
                />
                {fieldErrors.reason && (
                  <p className="text-[10.5px] font-medium text-amber-700 flex items-center gap-1">
                    <AlertCircle className="h-3.5 w-3.5 shrink-0" />
                    {fieldErrors.reason}
                  </p>
                )}
              </div>
            </div>

            {/* Pinned Modal Footer */}
            <div className="px-3.5 sm:px-5 py-2.5 sm:py-3 border-t border-[#EBECEB] bg-white flex flex-col-reverse sm:flex-row sm:items-center justify-between gap-2 sm:gap-3 shrink-0">
              <div className="flex items-center gap-1.5 min-w-0 justify-center sm:justify-start">
                <img
                  src={supervisorInfo.avatar}
                  alt={supervisorInfo.name}
                  className="h-5 w-5 sm:h-6 sm:w-6 rounded-full object-cover shrink-0 border border-[#EBECEB]"
                  referrerPolicy="no-referrer"
                />
                <span className="text-[10.5px] sm:text-[11px] text-[#63716E] truncate">
                  Routes to{" "}
                  <strong className="text-[#203430] font-semibold">
                    {supervisorInfo.name}
                  </strong>
                </span>
              </div>

              <div className="grid grid-cols-2 sm:flex items-center gap-2 shrink-0 w-full sm:w-auto">
                <button
                  type="button"
                  onClick={onClose}
                  className="h-9 px-3.5 border border-[#DCE2E0] bg-white hover:bg-[#F7F9F8] text-[#203430] font-semibold text-[11.5px] sm:text-[12px] rounded-xl cursor-pointer transition-colors"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="h-9 px-3.5 sm:px-4 bg-[#0E4D41] hover:bg-[#0B3C32] text-white font-bold text-[11.5px] sm:text-[12px] rounded-xl cursor-pointer shadow-sm transition-colors flex items-center justify-center gap-1.5 border-none whitespace-nowrap"
                >
                  <CheckCircle className="h-3.5 w-3.5 sm:h-4 sm:w-4 shrink-0" />
                  <span>
                    {isMissingDate
                      ? "Request Attendance"
                      : matchedRecord?.forwardedStatus === "Pending"
                      ? "Update Request"
                      : "Submit Correction"}
                  </span>
                </button>
              </div>
            </div>
          </form>
        )}
      </div>
    </div>
  );
}
