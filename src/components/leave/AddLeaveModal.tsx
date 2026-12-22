import * as React from "react";
import {
  X,
  Search,
  CheckCircle,
  CheckCircle2,
  AlertCircle,
  Upload,
  ChevronDown,
  Check,
  ArrowRight,
  Users,
  Sparkles,
  CheckCircle2 as CheckTiny,
} from "lucide-react";
import { cn } from "@/src/lib/utils";
import {
  LeaveActivityItem,
  Employee,
  getCollection,
  saveCollection,
  initialEmployees,
} from "../../lib/db";
import { useAuth } from "../../context/AuthContext";
import { ROLE_IDENTITY } from "../../lib/roleScope";
import { TeamHubDatePicker } from "../ui/DatePicker";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { queryKeys } from "../../api/queryKeys";
import { fetchDirectory, fetchMyProfile } from "../../api/people";
import {
  createLeaveRequest,
  fetchHolidays,
  fetchLeaveBalances,
  fetchLeaveRequests,
} from "../../api/timeCollab";
import { ApiError } from "../../api/client";
import {
  UI_LEAVE_TYPE_TO_API,
  mapApiLeaveRequestToUi,
} from "../../lib/timeCollabMappers";

function parseYMD(ymd: string): { year: number; month: number; day: number } {
  const parts = ymd.split("-").map(Number);
  if (parts.length === 3 && !parts.some(isNaN)) {
    return { year: parts[0], month: parts[1] - 1, day: parts[2] };
  }
  return { year: 2035, month: 5, day: 25 };
}

function formatYMD(year: number, month: number, day: number): string {
  const m = String(month + 1).padStart(2, "0");
  const d = String(day).padStart(2, "0");
  return `${year}-${m}-${d}`;
}

export interface AddLeaveModalProps {
  isOpen: boolean;
  onClose: () => void;
  onLeaveAdded?: (record: LeaveActivityItem) => void;
  lockedEmployeeId?: string;
  selfServiceMode?: boolean;
}

const LEAVE_TYPES = [
  { id: "Annual Leave", name: "Annual Leave", maxQuota: 20 },
  { id: "Sick Leave", name: "Sick Leave", maxQuota: 10 },
  { id: "Casual Leave", name: "Casual Leave", maxQuota: 5 },
  { id: "Other Leave", name: "Other Leave", maxQuota: 5 },
];

const AUTO_CLOSE_MS = 3500;

const COMPANY_PUBLIC_HOLIDAYS: Record<string, string> = {
  "2035-06-28": "Founders Day",
  "2035-07-04": "Independence Day",
  "2035-09-01": "Labor Day",
  "2035-12-25": "Christmas Day",
};

function enumerateYMD(startYmd: string, endYmd: string): string[] {
  const sParts = parseYMD(startYmd);
  const eParts = parseYMD(endYmd);
  const start = new Date(sParts.year, sParts.month, sParts.day);
  const end = new Date(eParts.year, eParts.month, eParts.day);
  if (end < start) return [];

  const dates: string[] = [];
  const current = new Date(start);
  let safety = 0;
  while (current <= end && safety < 180) {
    dates.push(formatYMD(current.getFullYear(), current.getMonth(), current.getDate()));
    current.setDate(current.getDate() + 1);
    safety++;
  }
  return dates;
}

export function AddLeaveModal({
  isOpen,
  onClose,
  onLeaveAdded,
  lockedEmployeeId,
  selfServiceMode,
}: AddLeaveModalProps) {
  const { user, canManage, isApiMode, activeOrgId } = useAuth();
  const queryClient = useQueryClient();
  const identity = ROLE_IDENTITY[user?.roleId ?? "employee"];
  // Only HR Manager (full leave management) can directly allocate leave for others;
  // all other roles (employee, senior, team_lead, finance_manager) submit self-service requests.
  const canDirectManageLeave = canManage("leave");
  const isSelfMode = selfServiceMode ?? !canDirectManageLeave;
  const fallbackAvatar =
    user?.avatar ||
    "https://images.unsplash.com/photo-1507003211169-0a1dd7228f2d?auto=format&fit=facearea&facepad=2&w=100&h=100&q=80";

  const apiEnabled = Boolean(isApiMode && isOpen && activeOrgId && user?.id);
  const myProfileQuery = useQuery({
    queryKey: apiEnabled
      ? queryKeys.myProfile(activeOrgId!, user!.id)
      : ["modal-my-profile", "none"],
    queryFn: () => fetchMyProfile(activeOrgId!),
    enabled: apiEnabled,
  });

  const directoryQuery = useQuery({
    queryKey: apiEnabled
      ? queryKeys.employees(activeOrgId!, user!.id, { limit: 100 } as never)
      : ["modal-emp-dir", "none"],
    queryFn: () => fetchDirectory(activeOrgId!, { limit: 100 }),
    enabled: Boolean(apiEnabled && !isSelfMode),
  });

  const holidaysQuery = useQuery({
    queryKey: apiEnabled
      ? queryKeys.holidays(activeOrgId!, user!.id)
      : ["modal-holidays", "none"],
    queryFn: () => fetchHolidays(activeOrgId!),
    enabled: apiEnabled,
  });

  const apiLeaveRequestsQuery = useQuery({
    queryKey: apiEnabled
      ? queryKeys.leaveRequests(activeOrgId!, user!.id, {})
      : ["modal-leave-reqs", "none"],
    queryFn: () => fetchLeaveRequests(activeOrgId!),
    enabled: apiEnabled,
  });

  const apiEmployeeList = React.useMemo(() => {
    if (!isApiMode) return [] as (Employee & { apiUuid: string })[];
    const list: (Employee & { apiUuid: string })[] = [];
    const seen = new Set<string>();
    const me = myProfileQuery.data;
    if (me) {
      seen.add(me.id);
      list.push({
        id: me.employee_number || me.id,
        apiUuid: me.id,
        name: me.full_name,
        role: me.job_title || user?.roleLabel || "Employee",
        dept: me.department_name || me.primary_team_name || "Organization",
        email: me.work_email,
        avatar: fallbackAvatar,
        type: "Full-Time",
        model: "Hybrid",
        location: me.location || "Remote",
        status: "Active",
        joinDate: me.hire_date || "",
        joined: me.hire_date,
      } as Employee & { apiUuid: string });
    }
    for (const item of directoryQuery.data?.items ?? []) {
      if (seen.has(item.id)) continue;
      seen.add(item.id);
      list.push({
        id: item.employee_number || item.id,
        apiUuid: item.id,
        name: item.full_name,
        role: item.job_title || "Employee",
        dept: item.department_name || item.primary_team_name || "Organization",
        email: item.work_email,
        avatar: fallbackAvatar,
        type: "Full-Time",
        model: "Hybrid",
        location: item.location || "Remote",
        status: "Active",
        joinDate: item.hire_date || "",
        joined: item.hire_date || "",
      } as Employee & { apiUuid: string });
    }
    if (list.length === 0 && user) {
      list.push({
        id: "SELF",
        apiUuid: "",
        name: user.name,
        role: user.roleLabel || "Employee",
        dept: "TeamHub",
        email: user.email,
        avatar: fallbackAvatar,
        type: "Full-Time",
        model: "Hybrid",
        location: "Remote",
        status: "Active",
        joinDate: "",
        joined: "",
      } as Employee & { apiUuid: string });
    }
    return list;
  }, [isApiMode, myProfileQuery.data, directoryQuery.data?.items, user, fallbackAvatar]);

  const effectiveLockedId =
    lockedEmployeeId ||
    (isSelfMode
      ? isApiMode
        ? apiEmployeeList[0]?.id || "SELF"
        : identity.employeeId
      : undefined);

  const employees = React.useMemo(() => {
    if (isApiMode) return apiEmployeeList;
    const stored = getCollection<Employee[]>("db_employees", []);
    return stored.length > 0 ? stored : initialEmployees;
  }, [isApiMode, apiEmployeeList, isOpen]);

  // Form State
  const defaultDateStr = React.useMemo(
    () => (isApiMode ? new Date().toISOString().slice(0, 10) : "2035-06-25"),
    [isApiMode]
  );
  const [selectedEmpId, setSelectedEmpId] = React.useState<string>("");
  const [empSearchQuery, setEmpSearchQuery] = React.useState<string>("");
  const [isEmpDropdownOpen, setIsEmpDropdownOpen] = React.useState<boolean>(false);
  const [leaveType, setLeaveType] = React.useState<string>("Annual Leave");
  const [isCategoryDropdownOpen, setIsCategoryDropdownOpen] =
    React.useState<boolean>(false);
  const [startDate, setStartDate] = React.useState<string>(defaultDateStr);
  const [endDate, setEndDate] = React.useState<string>(
    isApiMode ? defaultDateStr : "2035-06-27"
  );
  const [durationMode, setDurationMode] = React.useState<"Full Day" | "Half Day">(
    "Full Day"
  );
  const [reason, setReason] = React.useState<string>("");
  const [attachmentName, setAttachmentName] = React.useState<string>("");
  const [isSubmitting, setIsSubmitting] = React.useState<boolean>(false);

  // Per-field validation + shake feedback
  const [fieldErrors, setFieldErrors] = React.useState<{
    dates?: string;
    reason?: string;
  }>({});
  const [shakingFields, setShakingFields] = React.useState<{
    dates?: boolean;
    reason?: boolean;
  }>({});
  const shakeTimeoutRef = React.useRef<number | null>(null);

  // In-modal animated confirmation state (self-service mode)
  const [submittedSummary, setSubmittedSummary] = React.useState<{
    leaveType: string;
    period: string;
    duration: string;
    paidType: string;
    supervisorName: string;
    supervisorRole: string;
    supervisorAvatar: string;
  } | null>(null);
  const [countdownSec, setCountdownSec] = React.useState(4);

  const triggerShake = React.useCallback(
    (fields: { dates?: boolean; reason?: boolean }) => {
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

  // Initialize or reset only when transitioning from closed -> open (avoid wiping submittedSummary on query refetches)
  React.useEffect(() => {
    if (!isOpen) {
      wasOpenRef.current = false;
      return;
    }
    if (!wasOpenRef.current) {
      wasOpenRef.current = true;
      if (effectiveLockedId) {
        setSelectedEmpId(effectiveLockedId);
      } else if (employees.length > 0 && !selectedEmpId) {
        setSelectedEmpId(employees[0].id);
      }
      setEmpSearchQuery("");
      setIsEmpDropdownOpen(false);
      setIsCategoryDropdownOpen(false);
      setLeaveType("Annual Leave");
      setStartDate(isApiMode ? defaultDateStr : "2035-06-25");
      setEndDate(isApiMode ? defaultDateStr : "2035-06-27");
      setDurationMode("Full Day");
      setReason("");
      setAttachmentName("");
      setFieldErrors({});
      setShakingFields({});
      setSubmittedSummary(null);
      setCountdownSec(4);
      setIsSubmitting(false);
    }
  }, [isOpen, employees, effectiveLockedId, isApiMode, defaultDateStr]);

  React.useEffect(() => {
    if (!isOpen || submittedSummary) return;
    if (effectiveLockedId) {
      setSelectedEmpId(effectiveLockedId);
    } else if (employees.length > 0 && !selectedEmpId) {
      setSelectedEmpId(employees[0].id);
    }
  }, [isOpen, submittedSummary, effectiveLockedId, employees, selectedEmpId]);

  // Auto-close timer when confirmation view is active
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

  const supervisorInfo = React.useMemo(() => {
    const teamLeadEmp = employees.find(
      (e) =>
        e.name.toLowerCase() === ROLE_IDENTITY.team_lead.employeeName.toLowerCase()
    );
    return {
      name: teamLeadEmp?.name || "Sara Kim",
      role: "Team Lead",
      avatar:
        teamLeadEmp?.avatar ||
        "https://images.unsplash.com/photo-1554151228-14d9def656e4?auto=format&fit=facearea&facepad=2&w=100&h=100&q=80",
    };
  }, [employees]);

  const selectedEmployee =
    employees.find((e) => e.id === selectedEmpId) || employees[0];
  const selectedApiUuid =
    isApiMode && selectedEmployee && "apiUuid" in selectedEmployee
      ? (selectedEmployee as Employee & { apiUuid?: string }).apiUuid
      : undefined;

  const balancesQuery = useQuery({
    queryKey: apiEnabled
      ? queryKeys.leaveBalances(activeOrgId!, user!.id, selectedApiUuid || null)
      : ["modal-balances", "none"],
    queryFn: () => fetchLeaveBalances(activeOrgId!, selectedApiUuid || undefined),
    enabled: Boolean(apiEnabled && (!isSelfMode ? Boolean(selectedApiUuid) : true)),
  });

  const holidayMap = React.useMemo(() => {
    if (!isApiMode) return COMPANY_PUBLIC_HOLIDAYS;
    const map: Record<string, string> = {};
    for (const h of holidaysQuery.data?.items ?? []) {
      map[h.holiday_date] = h.name;
    }
    return map;
  }, [isApiMode, holidaysQuery.data?.items]);

  const allLeaves = React.useMemo(() => {
    if (isApiMode) {
      return (apiLeaveRequestsQuery.data?.items ?? []).map((r) =>
        mapApiLeaveRequestToUi(r, balancesQuery.data?.balances)
      );
    }
    return getCollection<LeaveActivityItem[]>("db_leaves", []);
  }, [isApiMode, apiLeaveRequestsQuery.data?.items, balancesQuery.data?.balances]);

  // Calculate public holidays inside selected window
  const holidayMatches = React.useMemo(() => {
    const daysInWindow = enumerateYMD(startDate, endDate);
    return daysInWindow
      .filter((ymd) => Boolean(holidayMap[ymd]))
      .map((ymd) => ({ date: ymd, name: holidayMap[ymd] }));
  }, [startDate, endDate, holidayMap]);

  // Proactive schedule conflicts for selected dates
  const conflictSummary = React.useMemo(() => {
    if (!startDate || !endDate || endDate < startDate) {
      return { ownOverlaps: [] as LeaveActivityItem[], teamOverlaps: [] as LeaveActivityItem[] };
    }
    const activeLeaves = allLeaves.filter(
      (l) =>
        (l.status === "Pending" || l.status === "Approved") &&
        Boolean(l.startDate) &&
        Boolean(l.endDate) &&
        l.startDate! <= endDate &&
        startDate <= l.endDate!
    );

    const ownOverlaps = activeLeaves.filter((l) => l.id === selectedEmployee?.id);
    const teamOverlaps = activeLeaves
      .filter((l) => l.id !== selectedEmployee?.id)
      .sort((a, b) => {
        const aSameDept = a.dept === selectedEmployee?.dept ? 0 : 1;
        const bSameDept = b.dept === selectedEmployee?.dept ? 0 : 1;
        return aSameDept - bSameDept;
      });

    return { ownOverlaps, teamOverlaps };
  }, [allLeaves, startDate, endDate, selectedEmployee?.id, selectedEmployee?.dept]);

  if (!isOpen) return null;

  const filteredEmployees = employees.filter(
    (e) =>
      e.name.toLowerCase().includes(empSearchQuery.toLowerCase()) ||
      e.id.toLowerCase().includes(empSearchQuery.toLowerCase()) ||
      e.dept.toLowerCase().includes(empSearchQuery.toLowerCase())
  );

  // Calculate working days between startDate and endDate (excludes weekends & public holidays)
  const calculateDays = () => {
    if (!startDate || !endDate) return 1;
    const sParts = parseYMD(startDate);
    const eParts = parseYMD(endDate);
    const start = new Date(sParts.year, sParts.month, sParts.day);
    const end = new Date(eParts.year, eParts.month, eParts.day);
    if (end < start) return 0;

    let count = 0;
    const current = new Date(start);
    while (current <= end) {
      const day = current.getDay();
      const ymd = formatYMD(current.getFullYear(), current.getMonth(), current.getDate());
      const isWeekend = day === 0 || day === 6;
      const isHoliday = Boolean(holidayMap[ymd]);
      if (!isWeekend && !isHoliday) {
        count++;
      }
      current.setDate(current.getDate() + 1);
    }
    if (durationMode === "Half Day") return count === 0 ? 0 : 0.5;
    return count;
  };

  const calculatedDays = calculateDays();

  const getUsedForType = (typeId: string) =>
    allLeaves
      .filter(
        (l) =>
          l.id === selectedEmployee?.id &&
          l.status === "Approved" &&
          l.type === typeId
      )
      .reduce((acc, l) => acc + (parseFloat(l.duration) || 1), 0);

  const usedDays = getUsedForType(leaveType);
  const matchedTypeConfig =
    LEAVE_TYPES.find((t) => t.id === leaveType) || LEAVE_TYPES[0];
  const getQuotaForType = (typeId: string) => {
    if (isApiMode) {
      const apiType = UI_LEAVE_TYPE_TO_API[typeId];
      const bal = balancesQuery.data?.balances?.find((b) => b.leave_type === apiType);
      if (bal) {
        return {
          maxQuota: Number(bal.annual_allowance_days),
          available: Number(bal.available_days),
          used: Number(bal.used_days) + Number(bal.reserved_days),
        };
      }
    }
    const cfg = LEAVE_TYPES.find((t) => t.id === typeId) || LEAVE_TYPES[0];
    const used = getUsedForType(typeId);
    return {
      maxQuota: cfg.maxQuota,
      available: Math.max(0, cfg.maxQuota - used),
      used,
    };
  };
  const currentQuota = getQuotaForType(leaveType);
  const maxQuota = currentQuota.maxQuota;
  const availableBalance = currentQuota.available;
  const projectedRemaining = availableBalance - calculatedDays;
  const isInsufficient = projectedRemaining < 0 && leaveType !== "Other Leave";

  // Format display period
  const formatPeriodDisplay = () => {
    const sParts = parseYMD(startDate);
    const eParts = parseYMD(endDate);
    const s = new Date(sParts.year, sParts.month, sParts.day);
    const e = new Date(eParts.year, eParts.month, eParts.day);
    const sStr = s.toLocaleDateString("en-GB", {
      day: "2-digit",
      month: "short",
      year: "numeric",
    });
    if (startDate === endDate) return sStr;
    return `${s.getDate()}–${e.getDate()} ${e.toLocaleDateString("en-GB", {
      month: "long",
      year: "numeric",
    })}`;
  };

  const startParts = parseYMD(startDate);
  const endParts = parseYMD(endDate);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isSubmitting) return;

    const nextErrors: { dates?: string; reason?: string } = {};
    const nextShake: { dates?: boolean; reason?: boolean } = {};

    if (endDate < startDate) {
      nextErrors.dates = "End date cannot be earlier than start date.";
      nextShake.dates = true;
    } else if (calculatedDays <= 0) {
      nextErrors.dates =
        "Selected dates only fall on weekends or company public holidays.";
      nextShake.dates = true;
    }
    if (!reason.trim()) {
      nextErrors.reason = "Please describe the reason for your leave request.";
      nextShake.reason = true;
    }

    if (Object.keys(nextErrors).length > 0) {
      setFieldErrors(nextErrors);
      triggerShake(nextShake);
      return;
    }

    if (!selectedEmployee) return;

    setIsSubmitting(true);
    const durationLabel =
      durationMode === "Half Day"
        ? "0.5 Day"
        : `${calculatedDays} ${calculatedDays === 1 ? "Day" : "Days"}`;
    const periodLabel = formatPeriodDisplay();
    const paidType =
      leaveType === "Casual Leave" || leaveType === "Other Leave" ? "Unpaid" : "Paid";

    if (isApiMode && activeOrgId) {
      try {
        await createLeaveRequest(activeOrgId, {
          employee_id: isSelfMode ? null : selectedApiUuid || null,
          leave_type: UI_LEAVE_TYPE_TO_API[leaveType] || "annual",
          start_date: startDate,
          end_date: endDate,
          portion: durationMode === "Half Day" ? "half_day_am" : "full_day",
          reason: reason.trim(),
        });
        if (user?.id) {
          await queryClient.invalidateQueries({
            queryKey: queryKeys.orgScope(activeOrgId, user.id),
          });
        }
        const syntheticRec: LeaveActivityItem = {
          id: selectedEmployee.id,
          name: selectedEmployee.name,
          role: selectedEmployee.role,
          dept: selectedEmployee.dept,
          type: leaveType,
          submit: new Date().toLocaleDateString("en-GB", {
            day: "2-digit",
            month: "short",
            year: "numeric",
          }),
          period: periodLabel,
          duration: durationLabel,
          reason: reason.trim(),
          status: "Pending",
          avatar: selectedEmployee.avatar,
          remainingQuota: availableBalance,
          totalQuota: maxQuota,
          sickLeavesRemaining: getQuotaForType("Sick Leave").available,
          casualLeavesRemaining: getQuotaForType("Casual Leave").available,
          annualLeavesRemaining: getQuotaForType("Annual Leave").available,
          otherLeavesRemaining: getQuotaForType("Other Leave").available,
          startDate,
          endDate,
          forwardedTo: supervisorInfo.name,
          forwardedStatus: "Pending",
          comment: reason.trim(),
          supervisorName: supervisorInfo.name,
          supervisorRole: supervisorInfo.role,
          supervisorStatus: "Pending",
          isHalfDay: durationMode === "Half Day",
          paidType,
        };
        onLeaveAdded?.(syntheticRec);
        setIsSubmitting(false);
        if (isSelfMode) {
          setSubmittedSummary({
            leaveType,
            period: periodLabel,
            duration: durationLabel,
            paidType,
            supervisorName: supervisorInfo.name,
            supervisorRole: supervisorInfo.role,
            supervisorAvatar: supervisorInfo.avatar,
          });
        } else {
          onClose();
        }
      } catch (err) {
        setIsSubmitting(false);
        const msg =
          err instanceof ApiError ? err.message : "Could not submit leave request.";
        setFieldErrors({ dates: msg });
        triggerShake({ dates: true });
      }
      return;
    }

    const newRecord: LeaveActivityItem = isSelfMode
      ? {
          id: selectedEmployee.id,
          name: selectedEmployee.name,
          role: selectedEmployee.role,
          dept: selectedEmployee.dept,
          type: leaveType,
          submit: new Date().toLocaleDateString("en-GB", {
            day: "2-digit",
            month: "short",
            year: "numeric",
          }),
          period: periodLabel,
          duration: durationLabel,
          reason: reason.trim(),
          status: "Pending",
          avatar: selectedEmployee.avatar,
          remainingQuota: availableBalance,
          totalQuota: maxQuota,
          sickLeavesRemaining:
            leaveType === "Sick Leave" ? Math.max(0, availableBalance) : 5,
          casualLeavesRemaining:
            leaveType === "Casual Leave" ? Math.max(0, availableBalance) : 2,
          annualLeavesRemaining:
            leaveType === "Annual Leave" ? Math.max(0, availableBalance) : 7,
          otherLeavesRemaining:
            leaveType === "Other Leave" ? Math.max(0, availableBalance) : 2,
          startDate: startDate,
          endDate: endDate,
          forwardedTo: supervisorInfo.name,
          forwardedStatus: "Pending",
          comment: reason.trim(),
          supervisorName: supervisorInfo.name,
          supervisorRole: supervisorInfo.role,
          supervisorStatus: "Pending",
          attachmentName: attachmentName || undefined,
          isHalfDay: durationMode === "Half Day",
          paidType,
        }
      : {
          id: selectedEmployee.id,
          name: selectedEmployee.name,
          role: selectedEmployee.role,
          dept: selectedEmployee.dept,
          type: leaveType,
          submit: new Date().toLocaleDateString("en-GB", {
            day: "2-digit",
            month: "short",
            year: "numeric",
          }),
          period: periodLabel,
          duration: durationLabel,
          reason: reason.trim(),
          status: "Approved",
          avatar: selectedEmployee.avatar,
          remainingQuota: Math.max(0, projectedRemaining),
          totalQuota: maxQuota,
          sickLeavesRemaining:
            leaveType === "Sick Leave" ? Math.max(0, projectedRemaining) : 5,
          casualLeavesRemaining:
            leaveType === "Casual Leave" ? Math.max(0, projectedRemaining) : 3,
          annualLeavesRemaining:
            leaveType === "Annual Leave" ? Math.max(0, projectedRemaining) : 10,
          otherLeavesRemaining:
            leaveType === "Other Leave" ? Math.max(0, projectedRemaining) : 2,
          startDate: startDate,
          endDate: endDate,
          forwardedTo: "HR Administrator (Direct Entry)",
          forwardedStatus: "Approved",
          comment: "Direct administrative leave allocation.",
          adminComment: "Directly entered and authorized by HR Administrator.",
          adminTimestamp: new Date().toLocaleDateString("en-GB", {
            day: "2-digit",
            month: "short",
            year: "numeric",
          }),
          attachmentName: attachmentName || undefined,
          isHalfDay: durationMode === "Half Day",
          paidType,
        };

    const currentList = getCollection<LeaveActivityItem[]>("db_leaves", []);
    const updatedList = [newRecord, ...currentList];
    saveCollection("db_leaves", updatedList);

    if (onLeaveAdded) {
      onLeaveAdded(newRecord);
    }

    setIsSubmitting(false);

    if (isSelfMode) {
      setSubmittedSummary({
        leaveType,
        period: periodLabel,
        duration: durationLabel,
        paidType,
        supervisorName: supervisorInfo.name,
        supervisorRole: supervisorInfo.role,
        supervisorAvatar: supervisorInfo.avatar,
      });
    } else {
      onClose();
    }
  };

  return (
    <div
      className="fixed inset-0 z-[1000] bg-black/40 flex items-end sm:items-center justify-center p-0 sm:p-4 backdrop-blur-xs animate-in fade-in duration-150"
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
            <h2 className="font-display text-[15px] sm:text-[17px] font-bold text-[#203430] tracking-[-0.02em] leading-tight">
              {submittedSummary
                ? "Leave Request Sent"
                : isSelfMode
                ? "Apply for Leave"
                : "Add Leave"}
            </h2>
            <p className="text-[10.5px] sm:text-[11px] text-[#63716E] truncate mt-0.5">
              {submittedSummary
                ? "Your leave request has been queued for approval"
                : isSelfMode
                ? "Submit a personal leave request for Team Lead & HR review"
                : "Direct administrative employee leave recording and schedule booking"}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg text-[#63716E] hover:text-[#203430] hover:bg-[#F7F7F7] transition-colors cursor-pointer border-none bg-transparent shrink-0"
            aria-label="Close modal"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* REIMAGINED IN-MODAL CONFIRMATION VIEW (Clean Handoff + Receipt, No Clunky Progress Bar) */}
        {submittedSummary ? (
          <div
            key="leave-submitted-state"
            className="flex flex-col flex-1 min-h-0 animate-in fade-in slide-in-from-bottom-2 duration-300"
          >
            <div className="px-3.5 sm:px-5 py-4 sm:py-6 flex-1 flex flex-col justify-center space-y-4 sm:space-y-5 overflow-y-auto overflow-x-hidden">
              {/* Centered Hero Check */}
              <div className="text-center space-y-2">
                <div className="mx-auto h-13 w-13 rounded-2xl bg-[#E4F2D3] border border-[#35BFA3]/30 flex items-center justify-center animate-in zoom-in-75 duration-300">
                  <CheckCircle2 className="h-7 w-7 text-[#0E4D41]" />
                </div>
                <h3 className="font-display text-[16px] font-bold text-[#203430] tracking-[-0.01em]">
                  Submitted to {submittedSummary.supervisorName}
                </h3>
                <p className="text-[12px] text-[#63716E] max-w-sm mx-auto">
                  Your leave request has been logged and your supervisor has been notified.
                </p>
              </div>

              {/* Clean Visual Handoff Card (You -> Supervisor) */}
              <div className="p-4 rounded-2xl bg-[#F7F7F7] border border-[#EBECEB] space-y-4">
                <div className="flex items-center justify-between gap-2">
                  {/* Sender */}
                  <div className="flex items-center gap-2.5 min-w-0">
                    <img
                      src={selectedEmployee?.avatar}
                      alt={selectedEmployee?.name}
                      className="h-10 w-10 rounded-full object-cover shrink-0 border border-[#EBECEB]"
                      referrerPolicy="no-referrer"
                    />
                    <div className="min-w-0">
                      <p className="text-[10px] font-semibold uppercase tracking-wider text-[#63716E]">
                        From
                      </p>
                      <p className="text-[12.5px] font-bold text-[#203430] truncate">
                        {selectedEmployee?.name}
                      </p>
                      <p className="text-[10.5px] font-medium text-[#0E4D41]">
                        Submitted
                      </p>
                    </div>
                  </div>

                  {/* Connector */}
                  <div className="flex items-center gap-1.5 px-2 shrink-0">
                    <div className="h-px w-6 sm:w-10 border-t border-dashed border-[#35BFA3]" />
                    <div className="h-6 w-6 rounded-full bg-[#E4F2D3] text-[#0E4D41] flex items-center justify-center">
                      <ArrowRight className="h-3.5 w-3.5" />
                    </div>
                    <div className="h-px w-6 sm:w-10 border-t border-dashed border-[#35BFA3]" />
                  </div>

                  {/* Supervisor Reviewer */}
                  <div className="flex items-center gap-2.5 min-w-0 justify-end text-right">
                    <div className="min-w-0">
                      <p className="text-[10px] font-semibold uppercase tracking-wider text-[#63716E]">
                        Reviewer
                      </p>
                      <p className="text-[12.5px] font-bold text-[#203430] truncate">
                        {submittedSummary.supervisorName}
                      </p>
                      <p className="text-[10.5px] font-medium text-[#63716E] truncate">
                        {submittedSummary.supervisorRole}
                      </p>
                    </div>
                    <img
                      src={submittedSummary.supervisorAvatar}
                      alt={submittedSummary.supervisorName}
                      className="h-10 w-10 rounded-full object-cover shrink-0 border-2 border-[#35BFA3]"
                      referrerPolicy="no-referrer"
                    />
                  </div>
                </div>

                {/* Receipt Summary */}
                <div className="pt-3 border-t border-[#EBECEB] grid grid-cols-3 gap-3 text-[11.5px]">
                  <div>
                    <span className="text-[10px] font-semibold uppercase tracking-wider text-[#63716E] block">
                      Category
                    </span>
                    <span className="font-semibold text-[#0E4D41]">
                      {submittedSummary.leaveType}
                    </span>
                  </div>
                  <div>
                    <span className="text-[10px] font-semibold uppercase tracking-wider text-[#63716E] block">
                      Period
                    </span>
                    <span className="font-semibold text-[#203430] tabular-nums">
                      {submittedSummary.period}
                    </span>
                  </div>
                  <div>
                    <span className="text-[10px] font-semibold uppercase tracking-wider text-[#63716E] block">
                      Duration
                    </span>
                    <span className="font-semibold text-[#203430] tabular-nums">
                      {submittedSummary.duration} ({submittedSummary.paidType})
                    </span>
                  </div>
                </div>
              </div>
            </div>

            {/* Clean Footer without clunky bar */}
            <div className="px-5 py-3 border-t border-[#EBECEB] bg-white flex items-center justify-between gap-3 shrink-0">
              <span className="text-[11.5px] text-[#63716E]">
                Auto-closing in {countdownSec}s
              </span>
              <button
                type="button"
                onClick={onClose}
                className="px-4 py-2 rounded-xl bg-[#0E4D41] hover:bg-[#175f51] text-white font-semibold text-[12px] border-none cursor-pointer transition-colors"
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
            {/* Scrollable Body (fits cleanly without scrollbar on normal desktop & compact on mobile) */}
            <div className="px-3.5 sm:px-5 py-2.5 sm:py-3.5 overflow-y-auto overflow-x-hidden space-y-2.5 sm:space-y-3.5 flex-1 min-h-0">
              {/* 1. Compact Employee Identity */}
              <div className="space-y-1 relative">
                <label className="text-[10px] sm:text-[11px] font-bold text-[#63716E] uppercase tracking-wider block">
                  Employee <span className="text-amber-700">*</span>
                </label>

                <div
                  onClick={() => {
                    if (!effectiveLockedId) setIsEmpDropdownOpen(!isEmpDropdownOpen);
                  }}
                  className={cn(
                    "p-2 sm:p-2.5 bg-[#F7F7F7] rounded-xl border border-[#EBECEB] flex items-center justify-between transition-colors",
                    effectiveLockedId
                      ? "cursor-default"
                      : "hover:bg-slate-100/70 cursor-pointer"
                  )}
                >
                  <div className="flex items-center gap-2 sm:gap-2.5 min-w-0">
                    <img
                      src={selectedEmployee?.avatar}
                      alt={selectedEmployee?.name}
                      className="h-7 w-7 sm:h-8 sm:w-8 rounded-full object-cover shrink-0 border border-[#35BFA3]/30"
                    />
                    <div className="min-w-0">
                      <div className="flex items-center gap-1.5 min-w-0">
                        <span className="text-[12.5px] sm:text-[13px] font-bold text-[#203430] truncate">
                          {selectedEmployee?.name}
                        </span>
                        <span className="text-[9.5px] sm:text-[10px] font-bold text-[#0E4D41] bg-[#E4F2D3] px-1.5 py-0.5 rounded whitespace-nowrap shrink-0">
                          {selectedEmployee?.id}
                        </span>
                        {effectiveLockedId && (
                          <span className="text-[9.5px] font-semibold text-[#63716E] bg-white px-1.5 py-0.5 rounded border border-[#EBECEB] hidden sm:inline-block whitespace-nowrap">
                            Own Profile
                          </span>
                        )}
                      </div>
                      <p className="text-[10.5px] sm:text-[11px] text-[#63716E] truncate">
                        {selectedEmployee?.role} • {selectedEmployee?.dept}
                      </p>
                    </div>
                  </div>
                  {!effectiveLockedId && (
                    <ChevronDown
                      className={cn(
                        "h-4 w-4 text-[#63716E] transition-transform",
                        isEmpDropdownOpen && "rotate-180"
                      )}
                    />
                  )}
                </div>

                {!effectiveLockedId && isEmpDropdownOpen && (
                  <div className="absolute left-0 right-0 top-full mt-1 bg-white rounded-xl shadow-xl border border-[#EBECEB] p-2 z-30 max-h-52 overflow-y-auto">
                    <div className="relative mb-2">
                      <Search className="absolute left-2.5 top-2.5 h-3.5 w-3.5 text-[#63716E]" />
                      <input
                        type="text"
                        value={empSearchQuery}
                        onChange={(e) => setEmpSearchQuery(e.target.value)}
                        placeholder="Search by name, ID, or department..."
                        className="w-full pl-8 pr-3 py-1.5 text-[11px] bg-[#F7F7F7] rounded-lg border border-[#EBECEB] focus:outline-none focus:ring-1 focus:ring-[#35BFA3]"
                        autoFocus
                      />
                    </div>
                    <div className="space-y-1">
                      {filteredEmployees.map((emp) => (
                        <button
                          key={emp.id}
                          type="button"
                          onClick={() => {
                            setSelectedEmpId(emp.id);
                            setIsEmpDropdownOpen(false);
                            setEmpSearchQuery("");
                          }}
                          className={cn(
                            "w-full text-left p-2 rounded-lg text-[11px] flex items-center justify-between hover:bg-[#F7F9F8] transition-colors cursor-pointer",
                            selectedEmpId === emp.id &&
                              "bg-[#F2F6F4] font-bold text-[#0E4D41]"
                          )}
                        >
                          <div className="flex items-center gap-2 truncate">
                            <img
                              src={emp.avatar}
                              alt={emp.name}
                              className="h-6 w-6 rounded-full object-cover shrink-0"
                            />
                            <span className="truncate">{emp.name}</span>
                            <span className="text-[#63716E] text-[10px]">
                              ({emp.id})
                            </span>
                          </div>
                          <span className="text-[10px] text-[#63716E] shrink-0">
                            {emp.dept}
                          </span>
                        </button>
                      ))}
                      {filteredEmployees.length === 0 && (
                        <p className="text-center text-[11px] text-[#63716E] py-3">
                          No matching employees found
                        </p>
                      )}
                    </div>
                  </div>
                )}
              </div>

              {/* 2. Custom TeamHub Leave Category Dropdown & Working Day Scope */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 sm:gap-3">
                <div className="space-y-1 relative">
                  <label className="text-[10px] sm:text-[11px] font-bold text-[#63716E] uppercase tracking-wider block">
                    Leave Category <span className="text-amber-700">*</span>
                  </label>
                  <button
                    type="button"
                    onClick={() => setIsCategoryDropdownOpen((v) => !v)}
                    className={cn(
                      "w-full text-left px-2.5 sm:px-3 py-1.5 sm:py-2 rounded-xl border flex items-center justify-between gap-2 transition-all cursor-pointer outline-none",
                      isCategoryDropdownOpen
                        ? "bg-white border-[#0E4D41] ring-2 ring-[#0E4D41]/10"
                        : "bg-[#F7F7F7] hover:bg-slate-100 border-[#EBECEB]"
                    )}
                  >
                    <div className="flex items-center gap-1.5 sm:gap-2 min-w-0">
                      <span className="text-[12px] sm:text-[12.5px] font-semibold text-[#203430] truncate">
                        {matchedTypeConfig.name}
                      </span>
                      <span className="text-[9.5px] sm:text-[10px] font-bold text-[#0E4D41] bg-[#E4F2D3] px-1.5 py-0.5 rounded shrink-0 tabular-nums">
                        {availableBalance}d left
                      </span>
                    </div>
                    <ChevronDown
                      className={cn(
                        "h-4 w-4 text-[#0E4D41] shrink-0 transition-transform",
                        isCategoryDropdownOpen && "rotate-180"
                      )}
                    />
                  </button>

                  {isCategoryDropdownOpen && (
                    <>
                      <div
                        className="fixed inset-0 z-20"
                        onClick={() => setIsCategoryDropdownOpen(false)}
                      />
                      <div className="absolute left-0 right-0 top-full mt-1.5 bg-white rounded-xl shadow-xl border border-[#EBECEB] p-1.5 z-30 space-y-0.5 animate-in fade-in duration-100">
                        {LEAVE_TYPES.map((t) => {
                          const qInfo = getQuotaForType(t.id);
                          const rem = qInfo.available;
                          const isSelected = leaveType === t.id;
                          return (
                            <button
                              key={t.id}
                              type="button"
                              onClick={() => {
                                setLeaveType(t.id);
                                setIsCategoryDropdownOpen(false);
                              }}
                              className={cn(
                                "w-full text-left px-2.5 py-1.5 sm:py-2 rounded-lg text-[11.5px] sm:text-[12px] flex items-center justify-between gap-2 cursor-pointer border-none transition-colors",
                                isSelected
                                  ? "bg-[#F2F6F4] text-[#0E4D41] font-bold"
                                  : "bg-transparent text-[#203430] hover:bg-[#F7F7F7] font-medium"
                              )}
                            >
                              <div className="flex items-center gap-2 min-w-0">
                                <span className="truncate">{t.name}</span>
                                <span
                                  className={cn(
                                    "text-[10px] px-1.5 py-0.5 rounded tabular-nums",
                                    isSelected
                                      ? "bg-white/80 text-[#0E4D41] font-bold"
                                      : "bg-[#F7F7F7] text-[#63716E]"
                                  )}
                                >
                                  {rem}/{qInfo.maxQuota}d
                                </span>
                              </div>
                              {isSelected && (
                                <Check className="h-3.5 w-3.5 text-[#0E4D41] shrink-0" />
                              )}
                            </button>
                          );
                        })}
                      </div>
                    </>
                  )}
                </div>

                <div className="space-y-1">
                  <label className="text-[10px] sm:text-[11px] font-bold text-[#63716E] uppercase tracking-wider block">
                    Working Day Scope <span className="text-amber-700">*</span>
                  </label>
                  <div className="grid grid-cols-2 gap-1 p-1 rounded-xl bg-[#F2F4F3]">
                    <button
                      type="button"
                      onClick={() => setDurationMode("Full Day")}
                      className={cn(
                        "py-1.5 px-2.5 sm:px-3 rounded-lg text-[11.5px] sm:text-[12px] transition-all cursor-pointer text-center border-none",
                        durationMode === "Full Day"
                          ? "bg-white text-[#0E4D41] font-bold shadow-xs"
                          : "bg-transparent text-[#63716E] font-medium hover:text-[#203430]"
                      )}
                    >
                      Full Day
                    </button>
                    <button
                      type="button"
                      onClick={() => setDurationMode("Half Day")}
                      className={cn(
                        "py-1.5 px-2.5 sm:px-3 rounded-lg text-[11.5px] sm:text-[12px] transition-all cursor-pointer text-center border-none",
                        durationMode === "Half Day"
                          ? "bg-white text-[#0E4D41] font-bold shadow-xs"
                          : "bg-transparent text-[#63716E] font-medium hover:text-[#203430]"
                      )}
                    >
                      Half Day
                    </button>
                  </div>
                </div>
              </div>

              {/* 3. Dates (Side-by-side 2-col Start Date & End Date using global TeamHubDatePicker) */}
              <div
                className={cn(
                  "space-y-1",
                  shakingFields.dates && "animate-field-shake"
                )}
              >
                <div className="grid grid-cols-2 gap-2 sm:gap-3">
                  <div className="space-y-1 min-w-0">
                    <label className="text-[10px] sm:text-[11px] font-bold text-[#63716E] uppercase tracking-wider block">
                      Start Date <span className="text-amber-700">*</span>
                    </label>
                    <div className="w-full [&>div]:w-full">
                      <TeamHubDatePicker
                        mode="date"
                        align="left"
                        year={startParts.year}
                        month={startParts.month}
                        day={startParts.day}
                        buttonClassName="w-full justify-between px-2.5 sm:px-3 py-1.5 sm:py-2 text-[11px] sm:text-[12px] font-semibold text-[#203430] bg-[#F7F7F7] hover:bg-slate-100 border border-[#EBECEB] rounded-xl"
                        onChange={({ year, month, day }) => {
                          const nextStart = formatYMD(year, month, day);
                          setStartDate(nextStart);
                          if (nextStart > endDate) {
                            setEndDate(nextStart);
                          }
                          if (fieldErrors.dates) {
                            setFieldErrors((prev) => ({ ...prev, dates: undefined }));
                          }
                        }}
                      />
                    </div>
                  </div>

                  <div className="space-y-1 min-w-0">
                    <label className="text-[10px] sm:text-[11px] font-bold text-[#63716E] uppercase tracking-wider block">
                      End Date <span className="text-amber-700">*</span>
                    </label>
                    <div className="w-full [&>div]:w-full">
                      <TeamHubDatePicker
                        mode="date"
                        align="right"
                        year={endParts.year}
                        month={endParts.month}
                        day={endParts.day}
                        buttonClassName={cn(
                          "w-full justify-between px-2.5 sm:px-3 py-1.5 sm:py-2 text-[11px] sm:text-[12px] font-semibold text-[#203430] bg-[#F7F7F7] hover:bg-slate-100 border rounded-xl",
                          fieldErrors.dates ? "border-amber-400 bg-amber-50/40" : "border-[#EBECEB]"
                        )}
                        onChange={({ year, month, day }) => {
                          const nextEnd = formatYMD(year, month, day);
                          setEndDate(nextEnd);
                          if (fieldErrors.dates) {
                            setFieldErrors((prev) => ({ ...prev, dates: undefined }));
                          }
                        }}
                      />
                    </div>
                  </div>
                </div>
                {fieldErrors.dates && (
                  <p className="text-[11px] font-medium text-amber-700 flex items-center gap-1">
                    <AlertCircle className="h-3.5 w-3.5 shrink-0" />
                    {fieldErrors.dates}
                  </p>
                )}

                {/* Proactive Guidance: Team PTO, Own Overlaps & Public Holidays */}
                {endDate >= startDate && (
                  <div className="space-y-1.5 pt-1">
                    {conflictSummary.ownOverlaps.length > 0 && (
                      <div className="px-3 py-2 rounded-xl bg-amber-50 border border-amber-200 flex items-start gap-2 text-[11px] text-amber-900">
                        <AlertCircle className="h-3.5 w-3.5 text-amber-600 shrink-0 mt-0.5" />
                        <div className="min-w-0">
                          <span className="font-bold">Overlapping personal request:</span>{" "}
                          You already have a {conflictSummary.ownOverlaps[0].status.toLowerCase()}{" "}
                          {conflictSummary.ownOverlaps[0].type} ({conflictSummary.ownOverlaps[0].period}).
                        </div>
                      </div>
                    )}

                    {holidayMatches.length > 0 && (
                      <div className="px-3 py-2 rounded-xl bg-[#E4F2D3]/65 border border-[#35BFA3]/30 flex items-start gap-2 text-[11px] text-[#0E4D41]">
                        <Sparkles className="h-3.5 w-3.5 text-[#0E4D41] shrink-0 mt-0.5" />
                        <div className="min-w-0">
                          <span className="font-bold">Public holiday excluded:</span>{" "}
                          {holidayMatches
                            .map((h) => {
                              const p = parseYMD(h.date);
                              const dLabel = new Date(p.year, p.month, p.day).toLocaleDateString(
                                "en-GB",
                                { day: "2-digit", month: "short" }
                              );
                              return `${h.name} (${dLabel})`;
                            })
                            .join(", ")}{" "}
                          — not deducted from your leave quota.
                        </div>
                      </div>
                    )}

                    {conflictSummary.teamOverlaps.length > 0 ? (
                      <div className="px-3 py-2 rounded-xl bg-[#F7F7F7] border border-[#EBECEB] flex items-start gap-2 text-[11px] text-[#203430]">
                        <Users className="h-3.5 w-3.5 text-[#35BFA3] shrink-0 mt-0.5" />
                        <div className="min-w-0 flex-1">
                          <div className="flex items-center justify-between gap-2">
                            <span className="font-bold text-[#203430]">
                              Team PTO Overlap ({conflictSummary.teamOverlaps.length}{" "}
                              {conflictSummary.teamOverlaps.length === 1 ? "teammate" : "teammates"})
                            </span>
                            <span className="text-[10px] text-[#63716E]">Plan handoff</span>
                          </div>
                          <div className="flex flex-wrap gap-1.5 mt-1">
                            {conflictSummary.teamOverlaps.slice(0, 3).map((mate, idx) => (
                              <span
                                key={`${mate.id}-${idx}`}
                                className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-white border border-[#EBECEB] text-[10.5px] font-medium text-[#203430]"
                              >
                                <span className="font-semibold">{mate.name}</span>
                                <span className="text-[#63716E]">
                                  ({mate.dept} · {mate.period})
                                </span>
                                <span
                                  className={cn(
                                    "text-[9.5px] font-bold px-1 rounded",
                                    mate.status === "Approved"
                                      ? "bg-[#E4F2D3] text-[#0E4D41]"
                                      : "bg-amber-100 text-amber-800"
                                  )}
                                >
                                  {mate.status}
                                </span>
                              </span>
                            ))}
                            {conflictSummary.teamOverlaps.length > 3 && (
                              <span className="text-[10px] text-[#63716E] self-center">
                                +{conflictSummary.teamOverlaps.length - 3} more
                              </span>
                            )}
                          </div>
                        </div>
                      </div>
                    ) : (
                      conflictSummary.ownOverlaps.length === 0 && (
                        <div className="px-3 py-1.5 rounded-xl bg-[#F7F7F7]/80 border border-[#EBECEB] flex items-center gap-1.5 text-[11px] text-[#63716E]">
                          <CheckTiny className="h-3.5 w-3.5 text-[#35BFA3] shrink-0" />
                          <span>Dates clear — no teammate PTO conflicts in this window.</span>
                        </div>
                      )
                    )}
                  </div>
                )}
              </div>

              {/* 4. Compact Leave Balance Breakdown */}
              <div className="p-2 sm:p-2.5 bg-white rounded-xl border border-[#EBECEB] space-y-1.5">
                <div className="flex items-center justify-between gap-2 text-[9.5px] sm:text-[10.5px]">
                  <span className="font-bold text-[#203430] uppercase tracking-wider whitespace-nowrap">
                    Balance Assessment
                  </span>
                  <span className="text-[#63716E] truncate">
                    <span className="sm:hidden">Excl. wknds &amp; holidays</span>
                    <span className="hidden sm:inline">Excludes weekends &amp; public holidays</span>
                  </span>
                </div>

                <div className="grid grid-cols-3 gap-1.5 sm:gap-2 text-center pt-1.5 border-t border-[#EBECEB]">
                  <div className="py-1 px-1 sm:px-1.5 bg-[#F7F7F7] rounded-lg">
                    <span className="text-[9.5px] sm:text-[10px] text-[#63716E] block">Available</span>
                    <span className="text-[12px] sm:text-[13px] font-bold text-[#203430] tabular-nums">
                      {availableBalance} Days
                    </span>
                  </div>
                  <div className="py-1 px-1 sm:px-1.5 bg-[#F2F6F4] rounded-lg">
                    <span className="text-[9.5px] sm:text-[10px] text-[#0E4D41] block">Requested</span>
                    <span className="text-[12px] sm:text-[13px] font-bold text-[#0E4D41] tabular-nums">
                      {calculatedDays} Days
                    </span>
                  </div>
                  <div
                    className={cn(
                      "py-1 px-1 sm:px-1.5 rounded-lg",
                      isInsufficient
                        ? "bg-amber-50 text-amber-800"
                        : "bg-[#F7F7F7] text-[#35BFA3]"
                    )}
                  >
                    <span className="text-[9.5px] sm:text-[10px] text-[#63716E] block">Remaining</span>
                    <span className="text-[12px] sm:text-[13px] font-bold tabular-nums">
                      {projectedRemaining} Days
                    </span>
                  </div>
                </div>

                {isInsufficient && (
                  <p className="text-[10px] font-bold text-amber-700 flex items-center gap-1 pt-0.5">
                    <AlertCircle className="h-3.5 w-3.5 shrink-0" />
                    Requested leave duration exceeds remaining quota for{" "}
                    {selectedEmployee?.name}.
                  </p>
                )}
              </div>

              {/* 5. Expanded Written Justification Reason */}
              <div
                className={cn(
                  "space-y-1",
                  shakingFields.reason && "animate-field-shake"
                )}
              >
                <div className="flex items-center justify-between">
                  <label className="text-[10px] sm:text-[11px] font-bold text-[#63716E] uppercase tracking-wider block">
                    {isSelfMode
                      ? "Reason / Notes for Team Lead"
                      : "Reason / Administrative Notes"}{" "}
                    <span className="text-amber-700">*</span>
                  </label>
                  <span className="text-[10px] text-[#63716E] tabular-nums">
                    {reason.trim().length} chars
                  </span>
                </div>
                <textarea
                  value={reason}
                  onChange={(e) => {
                    setReason(e.target.value);
                    if (fieldErrors.reason) {
                      setFieldErrors((prev) => ({ ...prev, reason: undefined }));
                    }
                  }}
                  rows={2}
                  placeholder={
                    isSelfMode
                      ? "Describe the reason and coverage plan for your leave request..."
                      : "Record the official reason for logging this leave on the employee's behalf..."
                  }
                  className={cn(
                    "w-full min-h-[60px] sm:min-h-[84px] text-[12px] text-[#203430] rounded-xl border p-2.5 sm:p-3 focus:outline-none resize-none transition-all leading-relaxed",
                    fieldErrors.reason
                      ? "border-amber-400 bg-amber-50/30 focus:border-amber-500 focus:ring-2 focus:ring-amber-200/50"
                      : "bg-[#F7F7F7] border-[#EBECEB] focus:bg-white focus:border-[#0E4D41] focus:ring-2 focus:ring-[#0E4D41]/10"
                  )}
                />
                {fieldErrors.reason && (
                  <p className="text-[10.5px] sm:text-[11px] font-medium text-amber-700 flex items-center gap-1">
                    <AlertCircle className="h-3.5 w-3.5 shrink-0" />
                    {fieldErrors.reason}
                  </p>
                )}
              </div>

              {/* 6. Compact Supporting Document Attachment (Optional) */}
              <div className="flex items-center gap-2">
                <label className="flex-1 border border-dashed border-[#DCE2E0] hover:border-[#0E4D41]/50 bg-[#F7F7F7] rounded-xl px-2.5 sm:px-3 py-1.5 sm:py-2 flex items-center justify-between cursor-pointer transition-colors min-w-0">
                  <div className="flex items-center gap-2 min-w-0">
                    <Upload className="h-3.5 w-3.5 text-[#0E4D41] shrink-0" />
                    <span className="text-[10.5px] sm:text-[11px] text-[#63716E] truncate">
                      {attachmentName
                        ? attachmentName
                        : "Attach document (optional: PDF, PNG)..."}
                    </span>
                  </div>
                  <span className="text-[10px] font-semibold text-[#203430] bg-white border border-[#DCE2E0] px-2 py-0.5 rounded shrink-0 ml-2">
                    Browse
                  </span>
                  <input
                    type="file"
                    className="hidden"
                    onChange={(e) => {
                      const file = e.target.files?.[0];
                      if (file) setAttachmentName(file.name);
                    }}
                  />
                </label>
                {attachmentName && (
                  <button
                    type="button"
                    onClick={() => setAttachmentName("")}
                    className="p-1.5 text-[#63716E] hover:text-[#203430] rounded-lg hover:bg-slate-200/70 border-none bg-transparent cursor-pointer shrink-0"
                    title="Remove attachment"
                  >
                    <X className="h-4 w-4" />
                  </button>
                )}
              </div>
            </div>

            {/* Pinned Compact Modal Footer */}
            <div className="px-3.5 sm:px-5 py-2.5 sm:py-3 border-t border-[#EBECEB] bg-white flex flex-col-reverse sm:flex-row sm:items-center justify-between gap-2 sm:gap-3 shrink-0">
              {isSelfMode ? (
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
              ) : (
                <span className="text-[10.5px] sm:text-[11px] text-[#63716E] text-center sm:text-left">
                  Direct HR authorization
                </span>
              )}

              <div className="grid grid-cols-2 sm:flex items-center gap-2 shrink-0 w-full sm:w-auto">
                <button
                  type="button"
                  onClick={onClose}
                  className="h-9 px-3 sm:px-4 border border-[#DCE2E0] bg-white hover:bg-[#F7F9F8] text-[#203430] font-semibold text-[11.5px] sm:text-[12px] rounded-xl cursor-pointer transition-colors"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={isSubmitting}
                  className="h-9 px-3 sm:px-4 bg-[#0E4D41] hover:bg-[#0B3C32] text-white font-bold text-[11.5px] sm:text-[12px] rounded-xl cursor-pointer shadow-sm transition-colors flex items-center justify-center gap-1.5 border-none whitespace-nowrap"
                >
                  <CheckCircle className="h-3.5 w-3.5 sm:h-4 sm:w-4 shrink-0" />
                  <span>
                    {isSubmitting
                      ? "Submitting..."
                      : isSelfMode
                      ? "Submit Leave"
                      : "Add Leave"}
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
