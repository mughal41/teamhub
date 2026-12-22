import * as React from "react";
import { useNavigate } from "react-router-dom";
import { AppLayout } from "../components/layout/AppLayout";
import {
  ChevronLeft,
  ChevronRight,
  ChevronDown,
  Filter,
  Search,
  Check,
  X,
  Clock,
  ArrowUpDown,
  Plus,
  MessageSquare,
  CornerUpRight,
  ShieldCheck,
  AlertCircle,
  Instagram,
  Linkedin,
  SlidersHorizontal,
} from "lucide-react";
import { cn } from "@/src/lib/utils";
import {
  getCollection,
  saveCollection,
  initialAttendance,
  initialLeaves,
  AttendanceRecord,
  LeaveActivityItem,
} from "../lib/db";
import { AttendanceCorrectionModal } from "../components/attendance/AttendanceCorrectionModal";
import {
  AttendanceOverviewChart,
  ChartFilterSelection,
} from "../components/attendance/AttendanceOverviewChart";
import { useAuth } from "../context/AuthContext";
import { useGlobalModals } from "../context/GlobalModalsContext";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { queryKeys } from "../api/queryKeys";
import {
  decideAttendanceCorrection,
  fetchAttendanceCorrections,
  fetchAttendanceDays,
  fetchLeaveRequests,
} from "../api/timeCollab";
import {
  isoDateToDisplay,
  mapApiAttendanceToUi,
  mapApiLeaveRequestToUi,
} from "../lib/timeCollabMappers";
import { ApiError } from "../api/client";
import { filterByRoleScope, ROLE_IDENTITY } from "../lib/roleScope";
import { RoleScopeBanner } from "../components/auth/RoleScopeBanner";
import { MobileQuickActionBar, MobileQuickAction } from "../components/layout/MobileQuickActionBar";
import {
  MobileEmployeeCard,
  MobileCardStatusTone,
  MobileCardHighlightTone,
  MobileEmployeeCardChip,
} from "../components/ui/MobileEmployeeCard";

function isBlankPunch(val?: string) {
  const v = (val || "").trim().toLowerCase();
  return (
    !v ||
    v === "–" ||
    v === "-" ||
    v === "—" ||
    v === "---" ||
    v === "– – –" ||
    v === "not recorded"
  );
}

// Social media icon for X
function XLogo({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" fill="currentColor" className={className}>
      <path d="M18.244 2.25h3.308l-7.227 8.26 8.502 11.24H16.17l-5.214-6.817L4.99 21.75H1.68l7.73-8.835L1.254 2.25H8.08l4.713 6.231zm-1.161 17.52h1.833L7.084 4.126H5.117z" />
    </svg>
  );
}

const managersList = [
  { name: "Marcus Brody", role: "Marketing & Sales Manager" },
  { name: "Sophia Chen", role: "Lead UI/UX Architect" },
  { name: "Zara Patel", role: "Operations Director" },
  { name: "Leila Vance", role: "HR Senior Supervisor" },
  { name: "David Vance", role: "Customer Support Head" },
];

export default function AttendancePage() {
  const navigate = useNavigate();
  const { canView, canApprove, canManage, isOwnOnly, user, isApiMode, activeOrgId } = useAuth();
  const queryClient = useQueryClient();
  const canManageAttendance = canManage("attendance");
  const canApproveAttendance = canApprove("attendance");
  const canRequestOwnFix = canView("attendance");
  const attendanceOwnOnly = isOwnOnly("attendance");
  const selfIdentity = ROLE_IDENTITY[user?.roleId ?? "employee"];
  const isOwnRecord = React.useCallback(
    (rec: { id?: string; name?: string; isSelf?: boolean }) =>
      isApiMode
        ? Boolean(rec.isSelf)
        : rec.id === selfIdentity.employeeId ||
          (rec.name || "").trim().toLowerCase() === selfIdentity.employeeName.toLowerCase(),
    [isApiMode, selfIdentity.employeeId, selfIdentity.employeeName]
  );

  const apiEnabled = Boolean(isApiMode && activeOrgId && user?.id);
  const apiDaysQuery = useQuery({
    queryKey: apiEnabled
      ? queryKeys.attendanceDays(activeOrgId!, user!.id, {})
      : ["att-page-days", "none"],
    queryFn: () => fetchAttendanceDays(activeOrgId!),
    enabled: apiEnabled,
  });
  const apiCorrsQuery = useQuery({
    queryKey: apiEnabled
      ? queryKeys.attendanceCorrections(activeOrgId!, user!.id)
      : ["att-page-corrs", "none"],
    queryFn: () => fetchAttendanceCorrections(activeOrgId!),
    enabled: apiEnabled,
  });
  const apiLeavesQuery = useQuery({
    queryKey: apiEnabled
      ? queryKeys.leaveRequests(activeOrgId!, user!.id, {})
      : ["att-page-leaves", "none"],
    queryFn: () => fetchLeaveRequests(activeOrgId!),
    enabled: Boolean(apiEnabled && canView("leave")),
  });

  // Load records from db_attendance, defaulting to initialAttendance from Figma design
  const [recordsRaw, setRecordsState] = React.useState<AttendanceRecord[]>(() => {
    if (isApiMode) return [];
    const stored = getCollection<AttendanceRecord[]>("db_attendance", []);
    return stored.length > 0 ? stored : initialAttendance;
  });

  React.useEffect(() => {
    if (!isApiMode || !apiDaysQuery.data) return;
    const corrs = apiCorrsQuery.data?.items ?? [];
    const byDayId = new Map<string, (typeof corrs)[number]>();
    const matchedCorrIds = new Set<string>();
    for (const c of corrs) {
      byDayId.set(c.attendance_day_id, c);
    }
    const mapped = apiDaysQuery.data.items.map((day) => {
      const corr = byDayId.get(day.id);
      if (corr) matchedCorrIds.add(corr.id);
      return mapApiAttendanceToUi(day, corr);
    });
    for (const c of corrs) {
      if (matchedCorrIds.has(c.id)) continue;
      mapped.push(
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
    setRecordsState(mapped);
  }, [isApiMode, apiDaysQuery.data, apiCorrsQuery.data]);

  // Role-scoped attendance rows (own / team / company)
  const records = React.useMemo(
    () =>
      isApiMode
        ? recordsRaw
        : user
          ? filterByRoleScope(recordsRaw, user.roleId, "attendance")
          : recordsRaw,
    [isApiMode, recordsRaw, user]
  );

  const setRecords = (
    update: AttendanceRecord[] | ((prev: AttendanceRecord[]) => AttendanceRecord[])
  ) => {
    if (typeof update === "function") {
      setRecordsState((prev) => {
        const next = update(prev);
        if (!isApiMode) saveCollection("db_attendance", next);
        return next;
      });
    } else {
      setRecordsState(update);
      if (!isApiMode) saveCollection("db_attendance", update);
    }
  };

  React.useEffect(() => {
    if (isApiMode) return;
    const handleDbUpdate = () => {
      const stored = getCollection<AttendanceRecord[]>("db_attendance", []);
      setRecordsState(stored.length > 0 ? stored : initialAttendance);
    };
    window.addEventListener("db_updated", handleDbUpdate);
    window.addEventListener("storage", handleDbUpdate);
    return () => {
      window.removeEventListener("db_updated", handleDbUpdate);
      window.removeEventListener("storage", handleDbUpdate);
    };
  }, [isApiMode]);

  // Toast feedback (with optional Undo action)
  const [toastState, setToastState] = React.useState<{
    message: string;
    onUndo?: () => void;
  } | null>(null);
  const toastTimerRef = React.useRef<number | null>(null);
  const setToastMessage = React.useCallback((message: string | null, onUndo?: () => void) => {
    if (toastTimerRef.current) window.clearTimeout(toastTimerRef.current);
    if (!message) {
      setToastState(null);
      return;
    }
    setToastState({ message, onUndo });
    toastTimerRef.current = window.setTimeout(() => {
      setToastState(null);
      toastTimerRef.current = null;
    }, onUndo ? 6000 : 3200);
  }, []);
  React.useEffect(() => {
    return () => {
      if (toastTimerRef.current) window.clearTimeout(toastTimerRef.current);
    };
  }, []);

  // Controls state
  const [searchQuery, setSearchQuery] = React.useState("");
  const [filterStatus, setFilterStatus] = React.useState<string>("All");
  const [filterModel, setFilterModel] = React.useState<string>("All");
  const [isFilterOpen, setIsFilterOpen] = React.useState(false);
  const [sortBy, setSortBy] = React.useState<string>("Name");
  const [isSortOpen, setIsSortOpen] = React.useState(false);
  const [sortOrder, setSortOrder] = React.useState<"asc" | "desc">("asc");

  // Chart-derived table filter state
  const [chartFilter, setChartFilter] = React.useState<ChartFilterSelection | null>(null);

  // Pagination state
  const [currentPage, setCurrentPage] = React.useState(1);
  const [pageSize, setPageSize] = React.useState(10);
  const [isPageSizeOpen, setIsPageSizeOpen] = React.useState(false);

  const { openFixPunch } = useGlobalModals();

  // Modal State (Own Fix Punch uses GlobalModalsContext; Team 2-stage review uses AttendanceCorrectionModal)
  const [selectedRequest, setSelectedRequest] = React.useState<AttendanceRecord | null>(null);
  const [isDetailModalOpen, setIsDetailModalOpen] = React.useState(false);
  const [commentText, setCommentText] = React.useState("");
  const [forwardTo, setForwardTo] = React.useState("");
  const [editIn, setEditIn] = React.useState("");
  const [editOut, setEditOut] = React.useState("");

  // Active daily date scope for KPI cards
  const activeDailyDate = React.useMemo(() => {
    return (
      records[0]?.date ||
      (isApiMode ? isoDateToDisplay(new Date().toISOString().slice(0, 10)) : "19 Jun 2035")
    );
  }, [records, isApiMode]);

  // Yesterday date calculation (e.g. "19 Jun 2035" -> "18 Jun 2035")
  const yesterdayDateStr = React.useMemo(() => {
    const match = activeDailyDate.match(/^(\d{1,2})\s+([A-Za-z]+)\s+(\d{4})$/);
    if (match) {
      const d = parseInt(match[1], 10);
      const mStr = match[2];
      const y = parseInt(match[3], 10);
      const monthNames = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
      const mIdx = monthNames.findIndex((m) => mStr.toLowerCase().startsWith(m.toLowerCase()));
      if (mIdx >= 0) {
        const dateObj = new Date(y, mIdx, d);
        dateObj.setDate(dateObj.getDate() - 1);
        return dateObj.toLocaleDateString("en-GB", { day: "2-digit", month: "short", year: "numeric" });
      }
    }
    return "18 Jun 2035";
  }, [activeDailyDate]);

  // Read leaves collection from API in API mode, or db_leaves in demo mode
  const leaves = React.useMemo(() => {
    if (isApiMode) {
      return (apiLeavesQuery.data?.items ?? []).map((r) => mapApiLeaveRequestToUi(r));
    }
    const stored = getCollection<LeaveActivityItem[]>("db_leaves", []);
    return stored.length > 0 ? stored : initialLeaves;
  }, [isApiMode, apiLeavesQuery.data?.items]);

  // Filter records for active date & yesterday
  const recordsToday = React.useMemo(() => {
    return records.filter((r) => r.date === activeDailyDate);
  }, [records, activeDailyDate]);

  const recordsYesterday = React.useMemo(() => {
    return records.filter((r) => r.date === yesterdayDateStr);
  }, [records, yesterdayDateStr]);

  // 1. DATA-DRIVEN PRESENT CARD METRICS
  const presentMetrics = React.useMemo(() => {
    const onTimeSet = new Set<string>();
    const lateSet = new Set<string>();

    recordsToday.forEach((r) => {
      if (r.status === "On-Time") {
        onTimeSet.add(r.id);
      } else if (r.status === "Late" && !onTimeSet.has(r.id)) {
        lateSet.add(r.id);
      }
    });

    const onTimeCount = onTimeSet.size;
    const lateCount = lateSet.size;
    const presentCount = onTimeCount + lateCount;

    // Yesterday comparison from actual historical records
    let vsYesterday: { diff: number; label: string; isPositive: boolean; isNeutral: boolean } | null = null;
    if (recordsYesterday.length > 0) {
      const yOnTimeSet = new Set<string>();
      const yLateSet = new Set<string>();
      recordsYesterday.forEach((r) => {
        if (r.status === "On-Time") yOnTimeSet.add(r.id);
        else if (r.status === "Late" && !yOnTimeSet.has(r.id)) yLateSet.add(r.id);
      });
      const yPresentCount = yOnTimeSet.size + yLateSet.size;
      const diff = presentCount - yPresentCount;
      vsYesterday = {
        diff,
        label: diff > 0 ? `+${diff}` : `${diff}`,
        isPositive: diff > 0,
        isNeutral: diff === 0,
      };
    }

    return { onTimeCount, lateCount, presentCount, vsYesterday };
  }, [recordsToday, recordsYesterday]);

  // 2. DATA-DRIVEN ON LEAVE CARD METRICS
  const onLeaveMetrics = React.useMemo(() => {
    const annualSet = new Set<string>();
    const sickSet = new Set<string>();
    const othersSet = new Set<string>();

    // Check attendance records with status === "On Leave"
    recordsToday.forEach((r) => {
      if (r.status === "On Leave") {
        const comment = (r.comment || "").toLowerCase();
        if (comment.includes("sick")) {
          sickSet.add(r.id);
        } else if (comment.includes("annual")) {
          annualSet.add(r.id);
        } else {
          othersSet.add(r.id);
        }
      }
    });

    // Check leaves collection with approved status covering active date
    leaves.forEach((l) => {
      if (l.status === "Approved") {
        const matchesDate =
          (l.startDate && l.endDate && "2035-06-19" >= l.startDate && "2035-06-19" <= l.endDate) ||
          (l.period && l.period.includes("19 Jun")) ||
          (l.period && l.period.includes("17-21 June 2035"));

        if (matchesDate) {
          const lType = (l.type || "").toLowerCase();
          if (lType.includes("annual")) {
            annualSet.add(l.id);
          } else if (lType.includes("sick")) {
            sickSet.add(l.id);
          } else {
            othersSet.add(l.id);
          }
        }
      }
    });

    const annualCount = annualSet.size;
    const sickCount = sickSet.size;
    const othersCount = othersSet.size;
    const onLeaveCount = annualCount + sickCount + othersCount;

    // Yesterday comparison from actual historical records
    let vsYesterday: { diff: number; label: string; isPositive: boolean; isNeutral: boolean } | null = null;
    if (recordsYesterday.length > 0) {
      const yLeaveSet = new Set<string>();
      recordsYesterday.forEach((r) => {
        if (r.status === "On Leave") yLeaveSet.add(r.id);
      });
      const diff = onLeaveCount - yLeaveSet.size;
      vsYesterday = {
        diff,
        label: diff > 0 ? `+${diff}` : `${diff}`,
        isPositive: diff > 0,
        isNeutral: diff === 0,
      };
    }

    return { annualCount, sickCount, othersCount, onLeaveCount, vsYesterday };
  }, [recordsToday, recordsYesterday, leaves]);

  // 3. DATA-DRIVEN ABSENT CARD METRICS
  const absentMetrics = React.useMemo(() => {
    const absentSet = new Set<string>();
    recordsToday.forEach((r) => {
      if (r.status === "Absent") {
        absentSet.add(r.id);
      }
    });

    const absentCount = absentSet.size;

    // Yesterday comparison from actual historical records
    let vsYesterday: { diff: number; label: string; isPositive: boolean; isNeutral: boolean } | null = null;
    if (recordsYesterday.length > 0) {
      const yAbsentSet = new Set<string>();
      recordsYesterday.forEach((r) => {
        if (r.status === "Absent") yAbsentSet.add(r.id);
      });
      const diff = absentCount - yAbsentSet.size;
      vsYesterday = {
        diff,
        label: diff > 0 ? `+${diff}` : `${diff}`,
        isPositive: diff < 0, // Fewer absences is positive
        isNeutral: diff === 0,
      };
    }

    return { absentCount, vsYesterday };
  }, [recordsToday, recordsYesterday]);

  // Close popovers on click outside
  React.useEffect(() => {
    function handleClickOutside(e: MouseEvent) {
      const target = e.target as HTMLElement;
      if (!target.closest("[data-dropdown-container]")) {
        setIsFilterOpen(false);
        setIsSortOpen(false);
        setIsPageSizeOpen(false);
      }
    }
    document.addEventListener("mousedown", handleClickOutside);
    return () => document.removeEventListener("mousedown", handleClickOutside);
  }, []);

  // Filter & Sort Logic with Chart-to-Table synchronization
  const filteredRecords = React.useMemo(() => {
    return records.filter((rec) => {
      const q = searchQuery.toLowerCase();
      const matchesSearch =
        String(rec.name || "").toLowerCase().includes(q) ||
        String(rec.id || "").toLowerCase().includes(q) ||
        String(rec.role || "").toLowerCase().includes(q) ||
        String(rec.dept || "").toLowerCase().includes(q);

      const matchesStatus =
        filterStatus === "All"
          ? true
          : filterStatus === "Pending Review"
            ? rec.forwardedStatus === "Pending" ||
              (rec.forwardedStatus === "Approved" && rec.hrApprovalStatus === "Pending")
            : filterStatus === "Missing Punch"
              ? rec.status !== "On Leave" &&
                (isBlankPunch(rec.in) || isBlankPunch(rec.out) || rec.status === "Absent")
              : rec.status?.toLowerCase() === filterStatus.toLowerCase();

      const matchesModel =
        filterModel === "All" || rec.model?.toLowerCase() === filterModel.toLowerCase();

      // Chart-derived synchronization filter
      let matchesChart = true;
      if (chartFilter) {
        if (chartFilter.status && chartFilter.status !== "All") {
          if (chartFilter.status === "Present") {
            matchesChart = rec.status === "On-Time" || rec.status === "Late";
          } else {
            matchesChart = rec.status?.toLowerCase() === chartFilter.status.toLowerCase();
          }
        }
        if (matchesChart && chartFilter.startDate && chartFilter.endDate) {
          const matchDate = rec.date?.match(/^(\d{1,2})\s+([A-Za-z]+)\s+(\d{4})$/);
          if (matchDate) {
            const day = parseInt(matchDate[1], 10);
            const mStr = matchDate[2].toLowerCase();
            const year = parseInt(matchDate[3], 10);
            const monthNames = ["jan", "feb", "mar", "apr", "may", "jun", "jul", "aug", "sep", "oct", "nov", "dec"];
            const mIdx = monthNames.findIndex((m) => mStr.startsWith(m));
            if (mIdx >= 0) {
              const recD = new Date(year, mIdx, day);
              const sD = new Date(chartFilter.startDate);
              const eD = new Date(chartFilter.endDate);
              matchesChart = recD >= sD && recD <= eD;
            }
          }
        }
      }

      return matchesSearch && matchesStatus && matchesModel && matchesChart;
    });
  }, [records, searchQuery, filterStatus, filterModel, chartFilter]);

  const sortedRecords = React.useMemo(() => {
    return [...filteredRecords].sort((a, b) => {
      let result = 0;
      if (sortBy === "Name") {
        result = String(a.name || "").localeCompare(String(b.name || ""));
      } else if (sortBy === "Job Title") {
        result = String(a.role || "").localeCompare(String(b.role || ""));
      } else if (sortBy === "Date") {
        result = String(a.date || "").localeCompare(String(b.date || ""));
      } else if (sortBy === "Work Model") {
        result = String(a.model || "").localeCompare(String(b.model || ""));
      } else if (sortBy === "Check In - Out") {
        result = String(a.in || "").localeCompare(String(b.in || ""));
      } else if (sortBy === "Duration") {
        result = String(a.duration || "").localeCompare(String(b.duration || ""));
      } else if (sortBy === "Overtime") {
        result = String(a.overtime || "").localeCompare(String(b.overtime || ""));
      } else if (sortBy === "Status") {
        result = String(a.status || "").localeCompare(String(b.status || ""));
      }
      return sortOrder === "asc" ? result : -result;
    });
  }, [filteredRecords, sortBy, sortOrder]);

  const pendingReviewCount = React.useMemo(
    () =>
      records.filter(
        (r) =>
          r.forwardedStatus === "Pending" ||
          (r.forwardedStatus === "Approved" && r.hrApprovalStatus === "Pending")
      ).length,
    [records]
  );

  const missingPunchCount = React.useMemo(
    () =>
      records.filter(
        (r) =>
          r.status !== "On Leave" &&
          (isBlankPunch(r.in) || isBlankPunch(r.out) || r.status === "Absent")
      ).length,
    [records]
  );

  // Paginated records
  const totalPages = Math.max(1, Math.ceil(sortedRecords.length / pageSize));
  const paginatedRecords = React.useMemo(() => {
    const start = (currentPage - 1) * pageSize;
    return sortedRecords.slice(start, start + pageSize);
  }, [sortedRecords, currentPage, pageSize]);

  // Handle column header sort click
  const handleSortClick = (columnName: string) => {
    if (sortBy === columnName) {
      setSortOrder(sortOrder === "asc" ? "desc" : "asc");
    } else {
      setSortBy(columnName);
      setSortOrder("asc");
    }
  };

  const handleWithdrawOwnFix = React.useCallback(
    (rec: AttendanceRecord) => {
      const snapshot = { ...rec };
      const cleared: AttendanceRecord = {
        ...rec,
        forwardedStatus: "None",
        hrApprovalStatus: "Approved",
        requestedIn: undefined,
        requestedOut: undefined,
        requestedBreakOut: undefined,
        requestedBreakIn: undefined,
        reasonCategory: undefined,
        comment: "",
        forwardedTo: "",
      };
      const updated = recordsRaw.map((r) =>
        r.id === rec.id && r.date === rec.date ? cleared : r
      );
      setRecords(updated);
      setSelectedRequest(cleared);
      setToastMessage(`Punch fix for ${rec.date} withdrawn`, () => {
        const latest = getCollection<AttendanceRecord[]>("db_attendance", initialAttendance);
        const restored = latest.map((r) =>
          r.id === snapshot.id && r.date === snapshot.date ? snapshot : r
        );
        setRecords(restored);
        setToastMessage(`Restored punch fix for ${snapshot.date}`);
      });
    },
    [recordsRaw, setToastMessage]
  );

  // Modal open
  const handleOpenDetails = (record: AttendanceRecord) => {
    if (attendanceOwnOnly || isOwnRecord(record)) {
      openFixPunch({
        record,
        onWithdraw: handleWithdrawOwnFix,
      });
      return;
    }
    setSelectedRequest(record);
    setCommentText(record.comment || "");
    setForwardTo(record.forwardedTo || "");
    setEditIn(record.in || "09:00 AM");
    setEditOut(record.out || "05:00 PM");
    setIsDetailModalOpen(true);
  };

  const handleOpenOwnCorrection = React.useCallback(() => {
    const ownRec = recordsRaw.find((r) => isOwnRecord(r)) ?? null;
    openFixPunch({
      record: ownRec,
      onWithdraw: handleWithdrawOwnFix,
    });
  }, [recordsRaw, isOwnRecord, openFixPunch, handleWithdrawOwnFix]);

  // Handle save edited record in modal
  const handleSaveModal = (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedRequest) return;
    const updated = recordsRaw.map((r) =>
      r.id === selectedRequest.id && r.date === selectedRequest.date
        ? {
            ...r,
            in: editIn,
            out: editOut,
            comment: commentText,
            forwardedTo: forwardTo,
          }
        : r
    );
    setRecords(updated);
    setIsDetailModalOpen(false);
    setToastMessage("Attendance record updated successfully!");
  };

  const handleUpdateStatus = (newStatus: "Approved" | "Rejected") => {
    if (!selectedRequest) return;
    const updated = recordsRaw.map((r) =>
      r.id === selectedRequest.id && r.date === selectedRequest.date
        ? { ...r, hrApprovalStatus: newStatus }
        : r
    );
    setRecords(updated);
    setSelectedRequest((prev) => (prev ? { ...prev, hrApprovalStatus: newStatus } : null));
    setToastMessage(`Attendance correction marked as ${newStatus}!`);
  };

  return (
    <AppLayout
      title="Attendance"
      breadcrumbs={[{ label: "Dashboard", href: "/" }, { label: "Attendance" }]}
    >
      <div className="space-y-3.5">
        <RoleScopeBanner module="attendance" className="py-1.5" />
        {/* Toast Notification */}
        {toastState && (
          <div className="fixed bottom-16 sm:bottom-6 right-4 sm:right-6 left-4 sm:left-auto z-50 bg-[#0E4D41] text-white text-xs font-semibold px-4 py-2.5 rounded-xl shadow-xl flex items-center justify-between gap-3 animate-in fade-in slide-in-from-bottom-2">
            <div className="flex items-center gap-2 min-w-0">
              <Check className="h-4 w-4 text-[#35BFA3] shrink-0" />
              <span className="truncate">{toastState.message}</span>
            </div>
            {toastState.onUndo && (
              <button
                type="button"
                onClick={() => {
                  const undoFn = toastState.onUndo;
                  setToastMessage(null);
                  undoFn?.();
                }}
                className="px-2.5 py-1 rounded-lg bg-white hover:bg-[#F2F4F3] text-[#0E4D41] text-[11px] font-bold border-none cursor-pointer shrink-0 transition-colors"
              >
                Undo
              </button>
            )}
          </div>
        )}

        {/* =========================================================================
            TOP SECTION: SINGLE-ROW FIGMA COMPOSITION (PRESENT | ON LEAVE | ABSENT | OVERVIEW)
            ========================================================================= */}
        <div className="grid grid-cols-1 md:grid-cols-[minmax(140px,1.55fr)_minmax(225px,2.45fr)_minmax(118px,1.2fr)] lg:grid-cols-[minmax(142px,1.5fr)_minmax(238px,2.5fr)_minmax(122px,1.25fr)_minmax(340px,4.4fr)] gap-3 xl:gap-4 items-stretch">
          {/* 1. PRESENT KPI CARD */}
          <div
            role="button"
            tabIndex={0}
            aria-pressed={filterStatus === "On-Time"}
            onClick={() => {
              setFilterStatus(filterStatus === "On-Time" ? "All" : "On-Time");
              setCurrentPage(1);
            }}
            onKeyDown={(e) => {
              if (e.key === "Enter" || e.key === " ") {
                e.preventDefault();
                setFilterStatus(filterStatus === "On-Time" ? "All" : "On-Time");
                setCurrentPage(1);
              }
            }}
            className={cn(
              "bg-white rounded-[16px] border overflow-hidden shadow-2xs flex flex-col justify-between transition-all cursor-pointer select-none",
              filterStatus === "On-Time"
                ? "border-[#0E4D41] ring-2 ring-[#0E4D41]/20"
                : "border-[#EBECEB] hover:border-[#C6D9B2]"
            )}
            title="Click to filter On-Time employees"
          >
            <div className="bg-[#E4F2D3] px-3.5 xl:px-4 py-2.5 sm:py-3 flex items-center justify-between">
              <span className="font-display text-[13.5px] font-bold text-[#203430] leading-tight">
                Present
              </span>
            </div>

            <div className="p-3 xl:p-4 flex-1 flex flex-col justify-between gap-3">
              <div className="flex items-end justify-between gap-2">
                <div>
                  <div className="font-display text-[32px] xl:text-[36px] font-bold text-[#0E4D41] leading-none tabular-nums tracking-tight">
                    {presentMetrics.presentCount}
                  </div>
                  <div className="text-[11px] font-medium text-[#63716E] mt-1.5 leading-none">
                    Employees
                  </div>
                </div>

                {presentMetrics.vsYesterday && (
                  <div className="flex flex-col items-end">
                    <span
                      className={cn(
                        "inline-flex items-center px-2 py-0.5 rounded-md text-[11px] font-bold tabular-nums",
                        presentMetrics.vsYesterday.isPositive
                          ? "bg-[#E4F2D3] text-[#0E4D41]"
                          : presentMetrics.vsYesterday.isNeutral
                            ? "bg-[#F4F6F5] text-[#63716E]"
                            : "bg-[#FEE4E2] text-[#B42318]"
                      )}
                    >
                      {presentMetrics.vsYesterday.label}
                    </span>
                    <span className="text-[10.5px] font-medium text-[#63716E] mt-1 whitespace-nowrap">
                      vs yesterday
                    </span>
                  </div>
                )}
              </div>

              <div className="bg-[#F4F6F5] rounded-[10px] px-2.5 py-2 flex items-center justify-between gap-2 text-[10px] xl:text-[11px]">
                <span className="inline-flex items-baseline gap-1 whitespace-nowrap">
                  <strong className="font-bold text-[#0E4D41] tabular-nums">
                    {presentMetrics.onTimeCount}
                  </strong>
                  <span className="text-[#63716E] font-medium">On-Time</span>
                </span>
                <span className="inline-flex items-baseline gap-1 whitespace-nowrap">
                  <strong className="font-bold text-[#0E4D41] tabular-nums">
                    {presentMetrics.lateCount}
                  </strong>
                  <span className="text-[#63716E] font-medium">Late</span>
                </span>
              </div>
            </div>
          </div>

          {/* 2. ON LEAVE KPI CARD (WIDEST KPI CARD) */}
          <div
            role="button"
            tabIndex={0}
            aria-pressed={filterStatus === "On Leave"}
            onClick={() => {
              setFilterStatus(filterStatus === "On Leave" ? "All" : "On Leave");
              setCurrentPage(1);
            }}
            onKeyDown={(e) => {
              if (e.key === "Enter" || e.key === " ") {
                e.preventDefault();
                setFilterStatus(filterStatus === "On Leave" ? "All" : "On Leave");
                setCurrentPage(1);
              }
            }}
            className={cn(
              "bg-white rounded-[16px] border overflow-hidden shadow-2xs flex flex-col justify-between transition-all cursor-pointer select-none",
              filterStatus === "On Leave"
                ? "border-[#30B99E] ring-2 ring-[#30B99E]/25"
                : "border-[#EBECEB] hover:border-[#30B99E]/60"
            )}
            title="Click to filter employees On Leave"
          >
            <div className="bg-[#30B99E] px-3.5 xl:px-4 py-2.5 sm:py-3 flex items-center justify-between">
              <span className="font-display text-[13.5px] font-bold text-white leading-tight">
                On Leave
              </span>
            </div>

            <div className="p-3 xl:p-4 flex-1 flex flex-col justify-between gap-3">
              <div className="flex items-end justify-between gap-2">
                <div>
                  <div className="font-display text-[32px] xl:text-[36px] font-bold text-[#0E4D41] leading-none tabular-nums tracking-tight">
                    {onLeaveMetrics.onLeaveCount}
                  </div>
                  <div className="text-[11px] font-medium text-[#63716E] mt-1.5 leading-none">
                    Employees
                  </div>
                </div>

                {onLeaveMetrics.vsYesterday && (
                  <div className="flex flex-col items-end">
                    <span
                      className={cn(
                        "inline-flex items-center px-2 py-0.5 rounded-md text-[11px] font-bold tabular-nums",
                        onLeaveMetrics.vsYesterday.isNeutral
                          ? "bg-[#F4F6F5] text-[#63716E]"
                          : "bg-[#E4F2D3] text-[#0E4D41]"
                      )}
                    >
                      {onLeaveMetrics.vsYesterday.label}
                    </span>
                    <span className="text-[10.5px] font-medium text-[#63716E] mt-1 whitespace-nowrap">
                      vs yesterday
                    </span>
                  </div>
                )}
              </div>

              <div className="bg-[#F4F6F5] rounded-[10px] px-2 xl:px-2.5 py-2 flex items-center justify-between gap-1 xl:gap-2 text-[9.5px] xl:text-[10.5px]">
                <span className="inline-flex items-baseline gap-0.5 xl:gap-1 whitespace-nowrap">
                  <strong className="font-bold text-[#0E4D41] tabular-nums shrink-0">
                    {onLeaveMetrics.annualCount}
                  </strong>
                  <span className="text-[#63716E] font-medium">Annual Leave</span>
                </span>
                <span className="inline-flex items-baseline gap-0.5 xl:gap-1 whitespace-nowrap">
                  <strong className="font-bold text-[#0E4D41] tabular-nums shrink-0">
                    {onLeaveMetrics.sickCount}
                  </strong>
                  <span className="text-[#63716E] font-medium">Sick Leave</span>
                </span>
                <span className="inline-flex items-baseline gap-0.5 xl:gap-1 whitespace-nowrap">
                  <strong className="font-bold text-[#0E4D41] tabular-nums shrink-0">
                    {onLeaveMetrics.othersCount}
                  </strong>
                  <span className="text-[#63716E] font-medium">Others</span>
                </span>
              </div>
            </div>
          </div>

          {/* 3. ABSENT KPI CARD (NARROWEST KPI CARD) */}
          <div
            role="button"
            tabIndex={0}
            aria-pressed={filterStatus === "Absent"}
            onClick={() => {
              setFilterStatus(filterStatus === "Absent" ? "All" : "Absent");
              setCurrentPage(1);
            }}
            onKeyDown={(e) => {
              if (e.key === "Enter" || e.key === " ") {
                e.preventDefault();
                setFilterStatus(filterStatus === "Absent" ? "All" : "Absent");
                setCurrentPage(1);
              }
            }}
            className={cn(
              "bg-white rounded-[16px] border overflow-hidden shadow-2xs flex flex-col justify-between transition-all cursor-pointer select-none",
              filterStatus === "Absent"
                ? "border-[#0E4D41] ring-2 ring-[#0E4D41]/25"
                : "border-[#EBECEB] hover:border-[#0E4D41]/50"
            )}
            title="Click to filter Absent employees"
          >
            <div className="bg-[#0E4D41] px-3.5 xl:px-4 py-2.5 sm:py-3 flex items-center justify-between">
              <span className="font-display text-[13.5px] font-bold text-white leading-tight">
                Absent
              </span>
            </div>

            <div className="p-3 xl:p-4 flex-1 flex flex-col justify-between gap-3">
              <div>
                <div className="font-display text-[32px] xl:text-[36px] font-bold text-[#0E4D41] leading-none tabular-nums tracking-tight">
                  {absentMetrics.absentCount}
                </div>
                <div className="text-[11px] font-medium text-[#63716E] mt-1.5 leading-none">
                  Employees
                </div>
              </div>

              {absentMetrics.vsYesterday ? (
                <div className="flex items-center gap-1.5 flex-wrap">
                  <span
                    className={cn(
                      "inline-flex items-center px-2 py-0.5 rounded-md text-[11px] font-bold tabular-nums",
                      absentMetrics.vsYesterday.diff > 0
                        ? "bg-[#FEE4E2] text-[#B42318]"
                        : absentMetrics.vsYesterday.isPositive
                          ? "bg-[#E4F2D3] text-[#0E4D41]"
                          : "bg-[#F4F6F5] text-[#63716E]"
                    )}
                  >
                    {absentMetrics.vsYesterday.label}
                  </span>
                  <span className="text-[10.5px] font-medium text-[#63716E] leading-tight">
                    vs yesterday
                  </span>
                </div>
              ) : (
                <div className="bg-[#F4F6F5] rounded-[10px] px-2 xl:px-2.5 py-2 text-[10px] xl:text-[10.5px] font-medium text-[#63716E] whitespace-nowrap text-center sm:text-left">
                  Unscheduled
                </div>
              )}
            </div>
          </div>

          {/* 4. ATTENDANCE OVERVIEW CHART */}
          <div className="md:col-span-3 lg:col-span-1 flex">
            <AttendanceOverviewChart
              records={records}
              activeFilter={chartFilter}
              onSelectFilter={(f) => {
                setChartFilter(f);
                setCurrentPage(1);
              }}
            />
          </div>
        </div>

        {/* =========================================================================
            EMPLOYEE ATTENDANCE TABLE SECTION
            ========================================================================= */}
        <div className="bg-white rounded-[16px] shadow-2xs border border-[#EBECEB] overflow-hidden p-0 flex flex-col sm:min-h-[580px]">
          {/* Table Header Controls */}
          <div className="p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-3 sm:gap-4 border-b border-[#EBECEB]" data-dropdown-container>
            <div className="flex items-center gap-2.5 flex-wrap">
              <h2 className="text-[16px] font-semibold text-[#203430] tracking-[-0.04em] leading-[120%]">
                Employee Attendance
              </h2>

              {chartFilter && (
                <div className="flex items-center gap-1.5 px-2.5 py-0.5 rounded-lg bg-[#E4F2D3] border border-[#35BFA3]/40 text-[#0E4D41] text-[11px] font-medium animate-in fade-in">
                  <span>
                    Filtered by Chart: {chartFilter.periodLabel}
                    {chartFilter.status && chartFilter.status !== "All" && ` • ${chartFilter.status}`}
                  </span>
                  <button
                    type="button"
                    onClick={() => {
                      setChartFilter(null);
                      setCurrentPage(1);
                    }}
                    className="p-0.5 rounded hover:bg-black/10 cursor-pointer ml-0.5 text-[#0E4D41]"
                    title="Clear chart filter"
                  >
                    <X className="h-3 w-3" />
                  </button>
                </div>
              )}
            </div>

            <div className="flex flex-wrap items-center gap-2 sm:gap-2.5">
              {/* Search input */}
              <div className="relative w-full sm:w-auto">
                <Search className="absolute left-3 top-2.5 h-4 w-4 text-[#63716E]" />
                <input
                  type="text"
                  placeholder="Search employee"
                  value={searchQuery}
                  onChange={(e) => {
                    setSearchQuery(e.target.value);
                    setCurrentPage(1);
                  }}
                  className="pl-9 pr-3 h-[34px] w-full sm:w-60 bg-[#F7F7F7] text-[#203430] placeholder:text-[#63716E] rounded-[8px] text-[12px] outline-none border border-transparent focus:border-[#35BFA3]"
                />
              </div>

              {/* Filter Button (Crisp Neutral Secondary) */}
              <div className="relative">
                {(() => {
                  const activeFilterCount =
                    (filterStatus !== "All" ? 1 : 0) +
                    (filterModel !== "All" ? 1 : 0);
                  return (
                    <button
                      type="button"
                      onClick={() => setIsFilterOpen(!isFilterOpen)}
                      className={cn(
                        "h-[34px] px-3 rounded-[8px] border text-[12px] font-semibold flex items-center gap-1.5 transition-colors cursor-pointer",
                        isFilterOpen || activeFilterCount > 0
                          ? "bg-[#d8e8c5] border-[#0E4D41]/40 text-[#0E4D41]"
                          : "bg-[#E4F2D3] border-[#D4E6BE] text-[#0E4D41] hover:bg-[#d8e8c5]"
                      )}
                    >
                      <Filter className="h-3.5 w-3.5 text-[#0E4D41]" />
                      <span>Filter</span>
                      {activeFilterCount > 0 && (
                        <span className="h-4 min-w-[16px] px-1 rounded-full bg-[#0E4D41] text-white text-[10px] font-bold inline-flex items-center justify-center tabular-nums">
                          {activeFilterCount}
                        </span>
                      )}
                      <ChevronDown
                        className={cn(
                          "h-3.5 w-3.5 text-[#0E4D41] transition-transform",
                          isFilterOpen && "rotate-180"
                        )}
                      />
                    </button>
                  );
                })()}

                {isFilterOpen && (
                  <div className="absolute left-0 sm:left-auto sm:right-0 top-full mt-2 w-[288px] sm:w-[308px] max-w-[calc(100vw-32px)] bg-white rounded-2xl shadow-xl shadow-[#203430]/12 border border-[#DCE2E0] p-4 z-50 text-left space-y-3.5 animate-in fade-in zoom-in-95 duration-150">
                    {/* Popover Header */}
                    <div className="flex items-center justify-between pb-2.5 border-b border-[#F0F2F1]">
                      <div className="flex items-center gap-2">
                        <span className="w-6 h-6 rounded-lg bg-[#F7F9F8] border border-[#DCE2E0] flex items-center justify-center text-[#0E4D41]">
                          <SlidersHorizontal className="h-3.5 w-3.5" />
                        </span>
                        <span className="text-[12.5px] font-bold text-[#203430]">
                          Filter Attendance
                        </span>
                      </div>
                      <button
                        type="button"
                        onClick={() => setIsFilterOpen(false)}
                        className="h-6 w-6 rounded-md flex items-center justify-center text-[#63716E] hover:text-[#203430] hover:bg-[#F7F9F8] cursor-pointer"
                        aria-label="Close filter menu"
                      >
                        <X className="h-3.5 w-3.5" />
                      </button>
                    </div>

                    {/* Attendance Status Chip Group */}
                    <div className="space-y-1.5">
                      <label className="text-[10.5px] font-bold text-[#5E706C] uppercase tracking-wider block">
                        Status
                      </label>
                      <div className="flex flex-wrap gap-1.5">
                        {[
                          { value: "All", label: "All Statuses" },
                          { value: "Pending Review", label: "Pending Review" },
                          { value: "Missing Punch", label: "Missing Punch" },
                          { value: "On-Time", label: "On-Time", dot: "bg-[#35BFA3]" },
                          { value: "Late", label: "Late", dot: "bg-[#A8D878]" },
                          { value: "On Leave", label: "On Leave", dot: "bg-[#94A3B8]" },
                          { value: "Absent", label: "Absent", dot: "bg-[#0E4D41]" },
                        ].map((opt) => {
                          const isSelected = filterStatus === opt.value;
                          return (
                            <button
                              key={opt.value}
                              type="button"
                              onClick={() => {
                                setFilterStatus(opt.value);
                                setCurrentPage(1);
                              }}
                              className={cn(
                                "h-8 px-2.5 text-[11.5px] rounded-lg border transition-all cursor-pointer inline-flex items-center gap-1.5",
                                isSelected
                                  ? "bg-[#EFF6EA] border-[#0E4D41] text-[#0E4D41] font-semibold"
                                  : "bg-white border-[#DCE2E0] text-[#4B5855] hover:bg-[#F7F9F8] hover:text-[#203430]"
                              )}
                            >
                              {opt.dot && (
                                <span className={cn("h-2 w-2 rounded-full shrink-0", opt.dot)} />
                              )}
                              <span>{opt.label}</span>
                            </button>
                          );
                        })}
                      </div>
                    </div>

                    {/* Work Model Segmented Control */}
                    <div className="space-y-1.5">
                      <label className="text-[10.5px] font-bold text-[#5E706C] uppercase tracking-wider block">
                        Work Model
                      </label>
                      <div className="bg-[#F4F6F5] p-1 rounded-xl grid grid-cols-4 gap-1">
                        {["All", "Hybrid", "Remote", "On-Site"].map((m) => {
                          const isSelected = filterModel === m;
                          return (
                            <button
                              key={m}
                              type="button"
                              onClick={() => {
                                setFilterModel(m);
                                setCurrentPage(1);
                              }}
                              className={cn(
                                "py-1.5 px-1.5 text-[11px] rounded-lg transition-all cursor-pointer text-center truncate",
                                isSelected
                                  ? "bg-white text-[#0E4D41] font-bold shadow-2xs"
                                  : "text-[#5E706C] font-medium hover:text-[#203430]"
                              )}
                            >
                              {m}
                            </button>
                          );
                        })}
                      </div>
                    </div>

                    {/* Footer Actions */}
                    <div className="pt-3 border-t border-[#F0F2F1] flex justify-between items-center">
                      <button
                        type="button"
                        disabled={filterStatus === "All" && filterModel === "All"}
                        onClick={() => {
                          setFilterStatus("All");
                          setFilterModel("All");
                          setCurrentPage(1);
                          setToastMessage("Filters cleared.");
                        }}
                        className="text-[11.5px] font-semibold text-[#5E706C] hover:text-[#203430] disabled:opacity-40 cursor-pointer disabled:cursor-not-allowed"
                      >
                        Reset All
                      </button>
                      <button
                        type="button"
                        onClick={() => setIsFilterOpen(false)}
                        className="h-8 px-3.5 text-[11.5px] font-semibold bg-[#0E4D41] hover:bg-[#0B3C32] text-white rounded-lg cursor-pointer transition-colors"
                      >
                        Apply
                      </button>
                    </div>
                  </div>
                )}
              </div>

              {/* Sort By Section (Crisp Neutral Secondary) */}
              <div className="flex items-center gap-1.5 relative">
                <span className="text-[11px] text-[#6E6F78]">Sort by:</span>
                <button
                  type="button"
                  onClick={() => setIsSortOpen(!isSortOpen)}
                  className={cn(
                    "h-[34px] px-3 rounded-[8px] border text-[12px] font-semibold flex items-center gap-1.5 transition-colors cursor-pointer",
                    isSortOpen
                      ? "bg-[#d8e8c5] border-[#0E4D41]/40 text-[#0E4D41]"
                      : "bg-[#E4F2D3] border-[#D4E6BE] text-[#0E4D41] hover:bg-[#d8e8c5]"
                  )}
                >
                  <span>{sortBy}</span>
                  <ChevronDown
                    className={cn(
                      "h-3.5 w-3.5 text-[#0E4D41] transition-transform",
                      isSortOpen && "rotate-180"
                    )}
                  />
                </button>

                {isSortOpen && (
                  <div className="absolute left-0 sm:left-auto sm:right-0 top-full mt-1.5 w-40 bg-white rounded-xl shadow-xl border border-slate-100 p-1 z-50 animate-in fade-in">
                    {[
                      "Name",
                      "Job Title",
                      "Date",
                      "Work Model",
                      "Check In - Out",
                      "Duration",
                      "Overtime",
                      "Status",
                    ].map((col) => (
                      <button
                        key={col}
                        type="button"
                        onClick={() => {
                          setSortBy(col);
                          setIsSortOpen(false);
                        }}
                        className={cn(
                          "w-full text-left px-2.5 py-1.5 rounded-lg text-xs font-medium cursor-pointer",
                          sortBy === col
                            ? "bg-[#F4F6F5] text-[#0E4D41] font-bold"
                            : "text-[#203430] hover:bg-slate-50"
                        )}
                      >
                        {col}
                      </button>
                    ))}
                  </div>
                )}
              </div>

              {/* Mark Attendance CTA opening Fix My Punch modal (hidden on mobile; handled cleanly by MobileQuickActionBar) */}
              {canRequestOwnFix && (
                <button
                  type="button"
                  onClick={handleOpenOwnCorrection}
                  className="hidden sm:inline-flex h-[34px] px-3.5 rounded-[8px] bg-[#0E4D41] text-white text-[12px] font-semibold hover:bg-[#0B3C32] items-center gap-1.5 transition-colors cursor-pointer shadow-xs whitespace-nowrap"
                  title="Open attendance request and punch correction modal"
                >
                  <Plus className="h-3.5 w-3.5" />
                  <span>Mark Attendance</span>
                </button>
              )}
            </div>
          </div>

          {/* Mobile Structured Attendance Cards (< sm) */}
          <div className="sm:hidden p-3 space-y-3 bg-[#F8FAF9]" id="attendance-list-section">
            {!attendanceOwnOnly && (pendingReviewCount > 0 || missingPunchCount > 0) && (
              <div className="flex items-center gap-1.5 overflow-x-auto pb-0.5 no-scrollbar">
                <button
                  type="button"
                  onClick={() => {
                    setFilterStatus("All");
                    setCurrentPage(1);
                  }}
                  className={cn(
                    "h-8 px-2.5 rounded-xl border text-[11px] font-semibold whitespace-nowrap transition-colors cursor-pointer",
                    filterStatus === "All"
                      ? "bg-[#0E4D41] border-[#0E4D41] text-white"
                      : "bg-[#F7F9F8] border-[#DCE2E0] text-[#203430]"
                  )}
                >
                  All ({records.length})
                </button>
                {pendingReviewCount > 0 && (
                  <button
                    type="button"
                    onClick={() => {
                      setFilterStatus(filterStatus === "Pending Review" ? "All" : "Pending Review");
                      setCurrentPage(1);
                    }}
                    className={cn(
                      "h-8 px-2.5 rounded-xl border text-[11px] font-semibold whitespace-nowrap inline-flex items-center gap-1.5 transition-colors cursor-pointer",
                      filterStatus === "Pending Review"
                        ? "bg-[#0E4D41] border-[#0E4D41] text-white"
                        : "bg-[#EFF6EA] border-[#CFE5C6] text-[#0E4D41]"
                    )}
                  >
                    <span
                      className={cn(
                        "h-1.5 w-1.5 rounded-full shrink-0",
                        filterStatus === "Pending Review" ? "bg-white" : "bg-[#0E4D41]"
                      )}
                    />
                    <span>Pending Review ({pendingReviewCount})</span>
                  </button>
                )}
                {missingPunchCount > 0 && (
                  <button
                    type="button"
                    onClick={() => {
                      setFilterStatus(filterStatus === "Missing Punch" ? "All" : "Missing Punch");
                      setCurrentPage(1);
                    }}
                    className={cn(
                      "h-8 px-2.5 rounded-xl border text-[11px] font-semibold whitespace-nowrap inline-flex items-center gap-1.5 transition-colors cursor-pointer",
                      filterStatus === "Missing Punch"
                        ? "bg-[#203430] border-[#203430] text-white"
                        : "bg-[#F4F6F5] border-[#DCE2E0] text-[#203430]"
                    )}
                  >
                    <span
                      className={cn(
                        "h-1.5 w-1.5 rounded-full shrink-0",
                        filterStatus === "Missing Punch" ? "bg-white" : "bg-[#203430]"
                      )}
                    />
                    <span>Missing / Absent ({missingPunchCount})</span>
                  </button>
                )}
              </div>
            )}

            {paginatedRecords.length === 0 ? (
              <div className="py-10 px-4 text-center rounded-2xl border border-dashed border-[#DCE2E0] bg-[#F7F9F8] space-y-2.5">
                <div className="h-10 w-10 rounded-full bg-white border border-[#EBECEB] flex items-center justify-center text-[#63716E] mx-auto">
                  <Clock className="h-5 w-5" />
                </div>
                <div>
                  <p className="text-[13px] font-bold text-[#203430]">
                    No attendance records found
                  </p>
                  <p className="text-[11px] text-[#63716E] mt-0.5">
                    Try adjusting your search or filter, or log a new request.
                  </p>
                </div>
                <div className="flex items-center justify-center gap-2 pt-1">
                  {(searchQuery || filterStatus !== "All" || filterModel !== "All" || chartFilter) && (
                    <button
                      type="button"
                      onClick={() => {
                        setSearchQuery("");
                        setFilterStatus("All");
                        setFilterModel("All");
                        setChartFilter(null);
                        setCurrentPage(1);
                      }}
                      className="inline-flex items-center gap-1.5 h-8 px-3 rounded-lg bg-white border border-[#DCE2E0] text-[#203430] text-[11px] font-semibold cursor-pointer"
                    >
                      Reset Filters
                    </button>
                  )}
                  {canRequestOwnFix && (
                    <button
                      type="button"
                      onClick={handleOpenOwnCorrection}
                      className="inline-flex items-center gap-1.5 h-8 px-3 rounded-lg bg-[#0E4D41] text-white text-[11px] font-semibold border-none cursor-pointer"
                    >
                      <Plus className="h-3.5 w-3.5" />
                      Mark Attendance
                    </button>
                  )}
                </div>
              </div>
            ) : (
              paginatedRecords.map((r, i) => {
                const ownRec = isOwnRecord(r);
                const missingIn = r.status !== "On Leave" && isBlankPunch(r.in);
                const missingOut = r.status !== "On Leave" && isBlankPunch(r.out);
                const isAbsentRecord = r.status === "Absent";
                const hasPartialMissingPunch =
                  r.status !== "On Leave" && !isAbsentRecord && (missingIn || missingOut);
                const isAwaitingSupervisor = r.forwardedStatus === "Pending";
                const isAwaitingHrFinal =
                  r.forwardedStatus === "Approved" && r.hrApprovalStatus === "Pending";
                const isPendingReview = isAwaitingSupervisor || isAwaitingHrFinal;
                const isUnexcusedAbsent = isAbsentRecord && !isPendingReview;
                const isRejectedFix =
                  r.forwardedStatus === "Rejected" || r.hrApprovalStatus === "Rejected";

                let statusLabel: string = r.status;
                let statusTone: MobileCardStatusTone =
                  r.status === "On-Time"
                    ? "teal"
                    : r.status === "Late"
                      ? "sage"
                      : r.status === "On Leave"
                        ? "muted"
                        : "slate";
                let highlightTone: MobileCardHighlightTone = "none";

                if (isAwaitingHrFinal) {
                  statusLabel = ownRec ? `${r.status} · HR Review` : "HR Review Needed";
                  statusTone = "teal";
                  highlightTone = "teal";
                } else if (isAwaitingSupervisor) {
                  statusLabel = ownRec ? `${r.status} · Pending` : "Review Pending";
                  statusTone = "forest";
                  highlightTone = "sage";
                } else if (hasPartialMissingPunch) {
                  statusLabel =
                    missingOut && !missingIn
                      ? "Missing Out"
                      : missingIn && !missingOut
                        ? "Missing In"
                        : "Missing Punch";
                  statusTone = "slate";
                  highlightTone = "slate";
                } else if (isUnexcusedAbsent) {
                  statusLabel = "Absent · No Punch";
                  statusTone = "slate";
                  highlightTone = "slate";
                }

                const requestedInVal =
                  r.requestedIn || (r.status === "Late" ? "09:00 AM" : r.in);
                const requestedOutVal = r.requestedOut || r.out;
                const requestedWindow =
                  requestedInVal || requestedOutVal
                    ? `${requestedInVal || "—"} – ${requestedOutVal || "—"}`
                    : null;
                const leadName = r.supervisorName || r.forwardedTo;

                const cardChips: MobileEmployeeCardChip[] = [
                  ...(!attendanceOwnOnly ? [{ label: r.id, tone: "neutral" as const }] : []),
                  ...(hasPartialMissingPunch
                    ? [
                        {
                          label:
                            missingOut && !missingIn
                              ? "Missing Check-Out"
                              : missingIn && !missingOut
                                ? "Missing Check-In"
                                : "Missing Punches",
                          tone: "neutral" as const,
                        },
                      ]
                    : []),
                  ...(isAwaitingHrFinal
                    ? [{ label: "Supervisor Approved", tone: "sage" as const }]
                    : []),
                  ...(r.duration && r.duration !== "–" && r.duration !== "—"
                    ? [{ label: r.duration, tone: "sage" as const }]
                    : []),
                  ...(r.overtime &&
                  r.overtime !== "—" &&
                  r.overtime !== "–" &&
                  r.overtime !== "0h" &&
                  r.overtime !== "0m" &&
                  r.overtime !== "0h 00m"
                    ? [{ label: `OT ${r.overtime}`, tone: "teal" as const }]
                    : []),
                ];

                const metaLineNode = (
                  <div className="space-y-0.5">
                    {!attendanceOwnOnly && (
                      <div className="text-[11px] font-medium text-[#5E706C]">{r.date}</div>
                    )}
                    {r.status === "On Leave" ? (
                      <div className="text-[11.5px] font-medium text-[#4B5855]">
                        Approved Leave · No punch required
                      </div>
                    ) : (
                      <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[11.5px]">
                        <span>
                          <span className="text-[#5E706C]">In: </span>
                          {missingIn ? (
                            <span className="font-bold text-[#203430]">Not logged</span>
                          ) : (
                            <span className="font-semibold text-[#1F312E]">{r.in}</span>
                          )}
                        </span>
                        <span className="text-[#B8C2BF]" aria-hidden="true">
                          ·
                        </span>
                        <span>
                          <span className="text-[#5E706C]">Out: </span>
                          {missingOut ? (
                            <span className="font-bold text-[#203430]">Not logged</span>
                          ) : (
                            <span className="font-semibold text-[#1F312E]">{r.out}</span>
                          )}
                        </span>
                      </div>
                    )}
                  </div>
                );

                const calloutSlot = isAwaitingHrFinal ? (
                  <div className="rounded-xl border border-[#CBE7DE] bg-[#F2FBF8] p-3 space-y-2">
                    <div className="flex flex-wrap items-center justify-between gap-x-2 gap-y-0.5">
                      <div className="inline-flex items-center gap-1.5 text-[11.5px] font-bold text-[#0E4D41]">
                        <ShieldCheck className="h-3.5 w-3.5 text-[#0E4D41] shrink-0" />
                        <span>
                          {ownRec ? "Approved by Lead · Awaiting HR" : "Action: HR Final Approval"}
                        </span>
                      </div>
                      {leadName && (
                        <span className="text-[10.5px] font-medium text-[#5E706C]">
                          Lead: {leadName}
                        </span>
                      )}
                    </div>
                    <div className="text-[11px] text-[#203430] leading-snug space-y-1">
                      {requestedWindow && (
                        <p className="font-medium tabular-nums">
                          Requested: <span className="font-bold text-[#0E4D41]">{requestedWindow}</span>
                          {r.reasonCategory ? ` · ${r.reasonCategory}` : ""}
                        </p>
                      )}
                      {r.supervisorRemark && (
                        <p className="text-[#4B5855] line-clamp-2">
                          Lead note: &ldquo;{r.supervisorRemark}&rdquo;
                        </p>
                      )}
                    </div>
                    {!ownRec && (canManageAttendance || canApproveAttendance) && (
                      <div className="flex justify-end">
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            handleOpenDetails(r);
                          }}
                          className="h-8 px-3.5 rounded-lg bg-[#0E4D41] hover:bg-[#0B3C32] text-white text-[11px] font-semibold cursor-pointer whitespace-nowrap"
                        >
                          Review &amp; Approve
                        </button>
                      </div>
                    )}
                  </div>
                ) : isAwaitingSupervisor ? (
                  <div className="rounded-xl border border-[#D4E6D8] bg-[#F6FAF5] p-3 space-y-2">
                    <div className="flex flex-wrap items-center justify-between gap-x-2 gap-y-0.5">
                      <div className="inline-flex items-center gap-1.5 text-[11.5px] font-bold text-[#0E4D41]">
                        <Clock className="h-3.5 w-3.5 text-[#0E4D41] shrink-0" />
                        <span>
                          {ownRec
                            ? "Your Fix Request Pending"
                            : canManageAttendance
                              ? "Pending Attendance Review"
                              : "Awaiting Your Review"}
                        </span>
                      </div>
                      {leadName && (
                        <span className="text-[10.5px] font-medium text-[#5E706C]">
                          Lead: {leadName}
                        </span>
                      )}
                    </div>
                    <div className="text-[11px] text-[#203430] leading-snug space-y-1">
                      {requestedWindow && (
                        <p className="font-medium tabular-nums">
                          Requested: <span className="font-bold text-[#0E4D41]">{requestedWindow}</span>
                          {r.reasonCategory ? ` · ${r.reasonCategory}` : ""}
                        </p>
                      )}
                      {r.comment && (
                        <p className="text-[#4B5855] line-clamp-2">
                          &ldquo;{r.comment}&rdquo;
                        </p>
                      )}
                    </div>
                    <div className="flex items-center justify-end gap-1.5">
                      {ownRec ? (
                        <>
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              handleWithdrawOwnFix(r);
                            }}
                            className="h-8 px-2.5 rounded-lg bg-white hover:bg-[#F7F9F8] text-[#4B5855] border border-[#DCE2E0] text-[11px] font-semibold cursor-pointer whitespace-nowrap"
                          >
                            Withdraw
                          </button>
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              handleOpenDetails(r);
                            }}
                            className="h-8 px-3 rounded-lg bg-[#0E4D41] hover:bg-[#0B3C32] text-white text-[11px] font-semibold cursor-pointer whitespace-nowrap"
                          >
                            Update Fix
                          </button>
                        </>
                      ) : (
                        (canApproveAttendance || canManageAttendance) && (
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              handleOpenDetails(r);
                            }}
                            className="h-8 px-3.5 rounded-lg bg-[#0E4D41] hover:bg-[#0B3C32] text-white text-[11px] font-semibold cursor-pointer whitespace-nowrap"
                          >
                            Review Fix
                          </button>
                        )
                      )}
                    </div>
                  </div>
                ) : hasPartialMissingPunch ? (
                  <div className="rounded-xl border border-[#DCE2E0] bg-[#F7F9F8] p-3 space-y-2">
                    <div className="flex items-center gap-1.5 text-[11.5px] font-bold text-[#203430]">
                      <AlertCircle className="h-3.5 w-3.5 text-[#0E4D41] shrink-0" />
                      <span>
                        {missingOut && !missingIn
                          ? "Missing Check-Out Punch"
                          : missingIn && !missingOut
                            ? "Missing Check-In Punch"
                            : "Missing Shift Punches"}
                      </span>
                    </div>
                    <p className="text-[11px] text-[#5E706C] leading-snug">
                      {ownRec
                        ? "Incomplete punch detected. Submit a punch fix so hours stay accurate."
                        : "Incomplete shift log. Verify punch timing or request correction."}
                    </p>
                    <div className="flex justify-end">
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          handleOpenDetails(r);
                        }}
                        className="h-8 px-3.5 rounded-lg bg-[#0E4D41] hover:bg-[#0B3C32] text-white text-[11px] font-semibold cursor-pointer whitespace-nowrap"
                      >
                        {ownRec
                          ? "Fix Punch"
                          : canManageAttendance || canApproveAttendance
                            ? "Verify / Fix Punch"
                            : "Inspect"}
                      </button>
                    </div>
                  </div>
                ) : isUnexcusedAbsent ? (
                  <div className="rounded-xl border border-[#DCE2E0] bg-[#F7F9F8] p-3 space-y-2">
                    <div className="flex items-center gap-1.5 text-[11.5px] font-bold text-[#203430]">
                      <AlertCircle className="h-3.5 w-3.5 text-[#203430] shrink-0" />
                      <span>Unexcused Absence · No Punches Logged</span>
                    </div>
                    <p className="text-[11px] text-[#5E706C] leading-snug">
                      {r.comment ||
                        "No check-in/out or approved leave on file. Needs HR follow-up."}
                    </p>
                    {!ownRec && (canManageAttendance || canApproveAttendance) && (
                      <div className="flex justify-end">
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            handleOpenDetails(r);
                          }}
                          className="h-8 px-3.5 rounded-lg bg-white hover:bg-[#EFF6EA] text-[#0E4D41] border border-[#0E4D41]/30 text-[11px] font-semibold cursor-pointer whitespace-nowrap"
                        >
                          Review Absence
                        </button>
                      </div>
                    )}
                  </div>
                ) : isRejectedFix ? (
                  <div className="rounded-xl border border-[#DCE2E0] bg-[#F7F9F8] px-2.5 py-2 text-[11px] text-[#4B5855] leading-snug">
                    <span className="font-semibold text-[#203430]">
                      Correction Rejected
                    </span>
                    {r.adminRemark || r.supervisorRemark
                      ? ` · "${r.adminRemark || r.supervisorRemark}"`
                      : "."}
                  </div>
                ) : undefined;

                return (
                  <MobileEmployeeCard
                    key={`mob-att-${r.id}-${r.date}-${i}`}
                    eyebrow={attendanceOwnOnly ? r.model || "Workday" : r.role || r.subRole || "Staff"}
                    status={{
                      label: statusLabel,
                      tone: statusTone,
                    }}
                    highlightTone={highlightTone}
                    title={attendanceOwnOnly ? r.date : r.name}
                    subtitle={
                      attendanceOwnOnly
                        ? [r.role, r.dept].filter(Boolean).join(" · ")
                        : [r.dept, r.model].filter(Boolean).join(" · ")
                    }
                    metaLine={metaLineNode}
                    chips={cardChips}
                    calloutSlot={calloutSlot}
                    avatarSrc={r.avatar}
                    avatarAlt={r.name}
                    avatarFallback={r.name}
                    onCardClick={() => handleOpenDetails(r)}
                    expandAriaLabel={`Show details for ${r.name}`}
                    specs={[
                      {
                        label: "Check In",
                        value: missingIn ? (
                          <span className="text-[#203430]">Not logged</span>
                        ) : (
                          r.in || "—"
                        ),
                      },
                      {
                        label: "Check Out",
                        value: missingOut ? (
                          <span className="text-[#203430]">Not logged</span>
                        ) : (
                          r.out || "—"
                        ),
                      },
                      { label: "Duration", value: r.duration || "—" },
                      { label: "Overtime", value: r.overtime || "—" },
                      ...(requestedWindow && isPendingReview
                        ? [{ label: "Requested Shift", value: requestedWindow, fullWidth: true }]
                        : []),
                      ...(r.reasonCategory
                        ? [{ label: "Reason Category", value: r.reasonCategory }]
                        : []),
                      ...(isPendingReview || r.forwardedStatus !== "None"
                        ? [
                            {
                              label: "Supervisor Stage",
                              value: leadName
                                ? `${r.forwardedStatus} (${leadName})`
                                : r.forwardedStatus,
                            },
                            {
                              label: "HR Approval",
                              value: r.hrApprovalStatus || "None",
                            },
                          ]
                        : []),
                      { label: "Work Model", value: r.model || "—" },
                      ...(!attendanceOwnOnly
                        ? [{ label: "Role & Dept", value: `${r.role} (${r.dept})` }]
                        : [{ label: "Date", value: r.date }]),
                    ]}
                    note={
                      !calloutSlot && r.comment ? r.comment : undefined
                    }
                    actionsSlot={
                      <>
                        {ownRec && (
                          <>
                            {isPendingReview && (
                              <button
                                type="button"
                                onClick={() => handleWithdrawOwnFix(r)}
                                className="h-9 px-3 rounded-xl bg-white hover:bg-[#F7F9F8] text-[#63716E] hover:text-[#203430] border border-[#DCE2E0] text-xs font-semibold cursor-pointer whitespace-nowrap"
                              >
                                Withdraw
                              </button>
                            )}
                            <button
                              type="button"
                              onClick={() => handleOpenDetails(r)}
                              className="h-9 px-3.5 rounded-xl bg-[#0E4D41] hover:bg-[#0B3C32] text-white text-xs font-semibold cursor-pointer whitespace-nowrap"
                            >
                              {isPendingReview ? "Update Fix" : "Fix Punch"}
                            </button>
                          </>
                        )}
                        {!ownRec && (canApproveAttendance || canManageAttendance) && isPendingReview && (
                          <button
                            type="button"
                            onClick={() => handleOpenDetails(r)}
                            className="h-9 px-3.5 rounded-xl bg-[#0E4D41] hover:bg-[#0B3C32] text-white text-xs font-semibold cursor-pointer whitespace-nowrap"
                          >
                            {isAwaitingHrFinal ? "Review & Approve" : "Review Fix"}
                          </button>
                        )}
                        {!ownRec && !isPendingReview && (
                          <button
                            type="button"
                            onClick={() => handleOpenDetails(r)}
                            className="h-9 px-3.5 rounded-xl bg-white border border-[#DCE2E0] hover:bg-[#F7F9F8] text-[#203430] text-xs font-semibold cursor-pointer whitespace-nowrap"
                          >
                            {hasPartialMissingPunch
                              ? "Verify Punch"
                              : isUnexcusedAbsent
                                ? "Review Absence"
                                : "Inspect Shift"}
                          </button>
                        )}
                      </>
                    }
                  />
                );
              })
            )}
          </div>

          {/* Desktop Table Container with Bounded Horizontal Scrolling */}
          <div className="hidden sm:block flex-1 overflow-x-auto min-h-0">
            <table className="w-full border-collapse text-left min-w-[950px]">
              <thead>
                <tr className="bg-[#F7F7F7] border-b border-[#EBECEB] text-[10px] font-medium text-[#63716E]">
                  <th
                    onClick={() => handleSortClick("Name")}
                    className="py-3 px-4 sm:px-5 cursor-pointer select-none hover:text-[#203430]"
                  >
                    <div className="flex items-center gap-1">
                      <span>Name</span>
                      <ArrowUpDown className="h-3 w-3" />
                    </div>
                  </th>
                  <th
                    onClick={() => handleSortClick("Job Title")}
                    className="py-3 px-3 cursor-pointer select-none hover:text-[#203430]"
                  >
                    <div className="flex items-center gap-1">
                      <span>Job Title</span>
                      <ArrowUpDown className="h-3 w-3" />
                    </div>
                  </th>
                  <th
                    onClick={() => handleSortClick("Date")}
                    className="py-3 px-3 cursor-pointer select-none hover:text-[#203430]"
                  >
                    <div className="flex items-center gap-1">
                      <span>Date</span>
                      <ArrowUpDown className="h-3 w-3" />
                    </div>
                  </th>
                  <th
                    onClick={() => handleSortClick("Work Model")}
                    className="py-3 px-3 cursor-pointer select-none hover:text-[#203430]"
                  >
                    <div className="flex items-center gap-1">
                      <span>Work Model</span>
                      <ArrowUpDown className="h-3 w-3" />
                    </div>
                  </th>
                  <th
                    onClick={() => handleSortClick("Check In - Out")}
                    className="py-3 px-3 cursor-pointer select-none hover:text-[#203430]"
                  >
                    <div className="flex items-center gap-1">
                      <span>Check In - Out</span>
                      <ArrowUpDown className="h-3 w-3" />
                    </div>
                  </th>
                  <th
                    onClick={() => handleSortClick("Duration")}
                    className="py-3 px-3 cursor-pointer select-none hover:text-[#203430]"
                  >
                    <div className="flex items-center gap-1">
                      <span>Duration</span>
                      <ArrowUpDown className="h-3 w-3" />
                    </div>
                  </th>
                  <th
                    onClick={() => handleSortClick("Overtime")}
                    className="py-3 px-3 cursor-pointer select-none hover:text-[#203430]"
                  >
                    <div className="flex items-center gap-1">
                      <span>Overtime</span>
                      <ArrowUpDown className="h-3 w-3" />
                    </div>
                  </th>
                  <th
                    onClick={() => handleSortClick("Status")}
                    className="py-3 px-4 sm:px-5 text-left cursor-pointer select-none hover:text-[#203430]"
                  >
                    <div className="flex items-center gap-1">
                      <span>Status</span>
                      <ArrowUpDown className="h-3 w-3" />
                    </div>
                  </th>
                </tr>
              </thead>

              <tbody className="divide-y divide-[#EBECEB] text-[11px] text-[#203430]">
                {paginatedRecords.length === 0 ? (
                  <tr>
                    <td colSpan={8} className="py-12 text-center text-[#63716E]">
                      <Clock className="h-8 w-8 mx-auto text-[#A4ACAB] mb-2" />
                      <p className="text-[13px] font-bold text-[#203430]">
                        No attendance records found
                      </p>
                      <p className="text-[11px] mt-0.5">
                        No logs match your current search or filter settings.
                      </p>
                      {(searchQuery || filterStatus !== "All" || filterModel !== "All" || chartFilter) && (
                        <button
                          type="button"
                          onClick={() => {
                            setSearchQuery("");
                            setFilterStatus("All");
                            setFilterModel("All");
                            setChartFilter(null);
                            setCurrentPage(1);
                          }}
                          className="mt-3 h-8 px-3 rounded-lg bg-white border border-[#DCE2E0] hover:bg-[#F7F9F8] text-[#203430] text-[11px] font-semibold cursor-pointer"
                        >
                          Reset Filters
                        </button>
                      )}
                    </td>
                  </tr>
                ) : (
                  paginatedRecords.map((r, i) => (
                    <tr
                      key={`${r.id}-${r.date}-${i}`}
                      onClick={() => handleOpenDetails(r)}
                      className="hover:bg-[#F8FCF3]/70 transition-colors cursor-pointer"
                      title="Click to view and edit attendance record"
                    >
                      {/* Name & ID */}
                      <td className="py-3 px-4 sm:px-5">
                        <div className="flex items-center gap-2.5">
                          <img
                            src={r.avatar}
                            alt={r.name}
                            className="h-7 w-7 rounded-full object-cover shrink-0 border border-[#35BFA3]/20"
                            referrerPolicy="no-referrer"
                          />
                          <div className="min-w-0">
                            <p className="font-bold text-[#203430] leading-[130%]">
                              {r.name}
                            </p>
                            <p className="text-[10px] text-[#63716E]">
                              {r.id}
                            </p>
                          </div>
                        </div>
                      </td>

                      {/* Job Title & Dept */}
                      <td className="py-3 px-3">
                        <div className="min-w-0">
                          <p className="font-medium text-[#203430]">
                            {r.role}
                          </p>
                          <p className="text-[10px] text-[#63716E]">
                            {r.subRole || r.dept}
                          </p>
                        </div>
                      </td>

                      {/* Date */}
                      <td className="py-3 px-3 text-[#63716E]">
                        {r.date}
                      </td>

                      {/* Work Model with colored dot */}
                      <td className="py-3 px-3 font-medium">
                        <div className="flex items-center gap-1.5">
                          <div
                            className={cn(
                              "h-1.5 w-1.5 rounded-full shrink-0",
                              r.model === "Hybrid"
                                ? "bg-[#35BFA3]"
                                : r.model === "Remote"
                                ? "bg-[#0E4D41]"
                                : "bg-[#35BFA3]"
                            )}
                          />
                          <span>
                            {r.model}
                          </span>
                        </div>
                      </td>

                      {/* Check In - Out */}
                      <td className="py-3 px-3 font-medium">
                        {r.in && r.out ? `${r.in} – ${r.out}` : r.in || "—"}
                      </td>

                      {/* Duration */}
                      <td className="py-3 px-3 font-bold text-[#0E4D41]">
                        {r.duration && r.duration !== "–" ? r.duration : "—"}
                      </td>

                      {/* Overtime */}
                      <td className="py-3 px-3 font-medium text-[#203430]">
                        {r.overtime && r.overtime !== "–" ? r.overtime : "—"}
                      </td>

                      {/* Normalized Status Badges matching Leave Activity table */}
                      <td className="py-3 px-4 sm:px-5 text-left">
                        <span
                          className={cn(
                            "h-[22px] px-2.5 rounded-full text-[10.5px] font-semibold leading-none inline-flex items-center justify-center whitespace-nowrap",
                            r.status === "On-Time" && "bg-[#35BFA3] text-white",
                            r.status === "Late" && "bg-[#E4F2D3] text-[#0E4D41]",
                            r.status === "On Leave" && "bg-[#F1F5F9] text-[#475569] border border-[#DCE2E0]",
                            r.status === "Absent" && "bg-[#0E4D41] text-white"
                          )}
                        >
                          {r.forwardedStatus === "Pending"
                            ? `${r.status} · Fix Pending`
                            : r.status}
                        </span>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>

          {/* Table Footer: Show Results & Pagination */}
          <div className="p-4 border-t border-[#EBECEB] flex flex-col sm:flex-row items-center justify-between gap-3 text-xs text-[#757575] bg-white">
            {/* Left: Show results */}
            <div className="flex items-center gap-2" data-dropdown-container>
              <span>Show</span>
              <div className="relative">
                <button
                  type="button"
                  onClick={() => setIsPageSizeOpen(!isPageSizeOpen)}
                  className="h-7 px-2.5 bg-[#F7F7F7] border border-[#EBECEB] text-[#203430] font-medium text-xs rounded-[8px] flex items-center gap-1.5 hover:bg-[#EFEFEF] transition-colors cursor-pointer"
                >
                  <span>{pageSize}</span>
                  <ChevronDown className="h-3 w-3 text-[#203430]" />
                </button>

                {isPageSizeOpen && (
                  <div className="absolute left-0 bottom-full mb-1 w-20 bg-white rounded-xl shadow-xl border border-slate-100 p-1 z-50 animate-in fade-in">
                    {[10, 20, 50].map((sz) => (
                      <button
                        key={sz}
                        type="button"
                        onClick={() => {
                          setPageSize(sz);
                          setCurrentPage(1);
                          setIsPageSizeOpen(false);
                        }}
                        className={cn(
                          "w-full text-center px-2 py-1 rounded-lg text-xs font-medium cursor-pointer",
                          pageSize === sz
                            ? "bg-[#E4F2D3] text-[#0E4D41] font-bold"
                            : "text-[#203430] hover:bg-slate-50"
                        )}
                      >
                        {sz}
                      </button>
                    ))}
                  </div>
                )}
              </div>
              <span>of {sortedRecords.length} results</span>
            </div>

            {/* Right: Pagination buttons */}
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={() => setCurrentPage((p) => Math.max(1, p - 1))}
                disabled={currentPage === 1}
                className="h-7 w-7 rounded-[8px] bg-[#F5F5F5] hover:bg-[#E5E6E6] text-[#203430] flex items-center justify-center disabled:opacity-40 disabled:cursor-not-allowed transition-colors cursor-pointer"
                title="Previous page"
              >
                <ChevronLeft className="h-4 w-4" />
              </button>

              {/* Dynamic Page Buttons */}
              {Array.from({ length: totalPages }, (_, i) => i + 1).map((pg) => (
                <button
                  key={pg}
                  type="button"
                  onClick={() => setCurrentPage(pg)}
                  className={cn(
                    "h-7 w-7 rounded-[8px] text-xs font-medium flex items-center justify-center transition-colors cursor-pointer",
                    currentPage === pg
                      ? "bg-[#0E4D41] text-white font-bold"
                      : "bg-[#F7F7F7] text-[#203430] hover:bg-[#E5E6E6]"
                  )}
                >
                  {pg}
                </button>
              ))}

              <button
                type="button"
                onClick={() => setCurrentPage((p) => Math.min(totalPages, p + 1))}
                disabled={currentPage >= totalPages}
                className="h-7 w-7 rounded-[8px] bg-[#F7F7F7] hover:bg-[#E5E6E6] text-[#203430] flex items-center justify-center disabled:opacity-40 disabled:cursor-not-allowed transition-colors cursor-pointer"
                title="Next page"
              >
                <ChevronRight className="h-4 w-4" />
              </button>
            </div>
          </div>
        </div>

        {/* =========================================================================
            BOTTOM PAGE FOOTER (Matching Figma Specs)
            ========================================================================= */}
        <div className="pt-6 border-t border-[#EBECEB] flex flex-col sm:flex-row items-center justify-between gap-3 text-xs text-[#63716E]">
          <div className="flex items-center gap-4">
            <span className="font-bold text-[#203430]">
              Copyright © 2025 Peterdraw
            </span>
            <span
              onClick={() => setToastMessage("Privacy Policy opened.")}
              className="hover:text-[#203430] cursor-pointer"
            >
              Privacy Policy
            </span>
            <span
              onClick={() => setToastMessage("Terms & Conditions opened.")}
              className="hover:text-[#203430] cursor-pointer"
            >
              Term and conditions
            </span>
            <span
              onClick={() => setToastMessage("Contact support: support@teamhub.io")}
              className="hover:text-[#203430] cursor-pointer"
            >
              Contact
            </span>
          </div>

          <div className="flex items-center gap-3 text-[#63716E]">
            <span
              onClick={() => setToastMessage("Facebook link copied.")}
              className="h-6 w-6 rounded-full hover:text-[#203430] flex items-center justify-center cursor-pointer font-bold"
            >
              f
            </span>
            <span
              onClick={() => setToastMessage("X handle copied.")}
              className="hover:text-[#203430] cursor-pointer"
            >
              <XLogo className="h-3 w-3" />
            </span>
            <span
              onClick={() => setToastMessage("Instagram link copied.")}
              className="hover:text-[#203430] cursor-pointer"
            >
              <Instagram className="h-3.5 w-3.5" />
            </span>
            <span
              onClick={() => setToastMessage("YouTube channel copied.")}
              className="hover:text-[#203430] cursor-pointer font-bold text-[10px]"
            >
              yt
            </span>
            <span
              onClick={() => setToastMessage("LinkedIn page copied.")}
              className="hover:text-[#203430] cursor-pointer"
            >
              <Linkedin className="h-3.5 w-3.5" />
            </span>
          </div>
        </div>

        {/* =========================================================================
            2-STAGE TEAM REVIEW MODAL (LEAD / HR) — Self Fix uses GlobalModalsContext
            ========================================================================= */}
        <AttendanceCorrectionModal
          isOpen={isDetailModalOpen}
          onClose={() => setIsDetailModalOpen(false)}
          record={selectedRequest}
          onApproveBySupervisor={async (recordId, remark) => {
            if (isApiMode && activeOrgId) {
              const meta = selectedRequest as (AttendanceRecord & {
                apiCorrId?: string;
                apiCorrVersion?: number;
              }) | null;
              if (meta?.apiCorrId && meta.apiCorrVersion !== undefined) {
                try {
                  await decideAttendanceCorrection(
                    activeOrgId,
                    meta.apiCorrId,
                    meta.apiCorrVersion,
                    { stage: "lead", decision: "approve", note: remark }
                  );
                  if (user?.id) {
                    await queryClient.invalidateQueries({
                      queryKey: queryKeys.orgScope(activeOrgId, user.id),
                    });
                  }
                  setToastMessage("Supervisor approval recorded with remarks.");
                } catch (err) {
                  setToastMessage(
                    err instanceof ApiError ? err.message : "Could not approve correction."
                  );
                }
                return;
              }
            }
            const timestamp =
              new Date().toLocaleDateString("en-GB", {
                day: "2-digit",
                month: "short",
                year: "numeric",
              }) +
              ", " +
              new Date().toLocaleTimeString([], {
                hour: "2-digit",
                minute: "2-digit",
              });
            const updated = recordsRaw.map((r) =>
              r.id === recordId && (!selectedRequest?.date || r.date === selectedRequest.date)
                ? {
                    ...r,
                    forwardedStatus: "Approved",
                    supervisorRemark: remark,
                    supervisorReviewedAt: timestamp,
                  }
                : r
            );
            setRecords(updated);
            setSelectedRequest((prev) =>
              prev && prev.id === recordId
                ? {
                    ...prev,
                    forwardedStatus: "Approved",
                    supervisorRemark: remark,
                    supervisorReviewedAt: timestamp,
                  }
                : prev
            );
            setToastMessage("Supervisor approval recorded with remarks.");
          }}
          onRejectBySupervisor={async (recordId, remark) => {
            if (isApiMode && activeOrgId) {
              const meta = selectedRequest as (AttendanceRecord & {
                apiCorrId?: string;
                apiCorrVersion?: number;
              }) | null;
              if (meta?.apiCorrId && meta.apiCorrVersion !== undefined) {
                try {
                  await decideAttendanceCorrection(
                    activeOrgId,
                    meta.apiCorrId,
                    meta.apiCorrVersion,
                    { stage: "lead", decision: "reject", note: remark }
                  );
                  if (user?.id) {
                    await queryClient.invalidateQueries({
                      queryKey: queryKeys.orgScope(activeOrgId, user.id),
                    });
                  }
                  setToastMessage("Supervisor rejection recorded with remarks.");
                } catch (err) {
                  setToastMessage(
                    err instanceof ApiError ? err.message : "Could not reject correction."
                  );
                }
                return;
              }
            }
            const timestamp =
              new Date().toLocaleDateString("en-GB", {
                day: "2-digit",
                month: "short",
                year: "numeric",
              }) +
              ", " +
              new Date().toLocaleTimeString([], {
                hour: "2-digit",
                minute: "2-digit",
              });
            const updated = recordsRaw.map((r) =>
              r.id === recordId && (!selectedRequest?.date || r.date === selectedRequest.date)
                ? {
                    ...r,
                    forwardedStatus: "Rejected",
                    supervisorRemark: remark,
                    supervisorReviewedAt: timestamp,
                  }
                : r
            );
            setRecords(updated);
            setSelectedRequest((prev) =>
              prev && prev.id === recordId
                ? {
                    ...prev,
                    forwardedStatus: "Rejected",
                    supervisorRemark: remark,
                    supervisorReviewedAt: timestamp,
                  }
                : prev
            );
            setToastMessage("Supervisor rejection recorded with remarks.");
          }}
          onFinalApproveByAdmin={async (recordId, adminRemark) => {
            if (isApiMode && activeOrgId) {
              const meta = selectedRequest as (AttendanceRecord & {
                apiCorrId?: string;
                apiCorrVersion?: number;
              }) | null;
              if (meta?.apiCorrId && meta.apiCorrVersion !== undefined) {
                try {
                  await decideAttendanceCorrection(
                    activeOrgId,
                    meta.apiCorrId,
                    meta.apiCorrVersion,
                    { stage: "hr", decision: "approve", note: adminRemark || "HR approved" }
                  );
                  if (user?.id) {
                    await queryClient.invalidateQueries({
                      queryKey: queryKeys.orgScope(activeOrgId, user.id),
                    });
                  }
                  setToastMessage("Final HR/Admin approval granted! Timesheet reconciled.");
                } catch (err) {
                  setToastMessage(
                    err instanceof ApiError ? err.message : "Could not approve correction."
                  );
                }
                return;
              }
            }
            const timestamp =
              new Date().toLocaleDateString("en-GB", {
                day: "2-digit",
                month: "short",
                year: "numeric",
              }) +
              ", " +
              new Date().toLocaleTimeString([], {
                hour: "2-digit",
                minute: "2-digit",
              });
            const updated = recordsRaw.map((r) =>
              r.id === recordId && (!selectedRequest?.date || r.date === selectedRequest.date)
                ? {
                    ...r,
                    hrApprovalStatus: "Approved",
                    status: "On-Time",
                    in: r.requestedIn || (r.status === "Late" ? "09:00 AM" : r.in),
                    out: r.requestedOut || r.out,
                    adminRemark: adminRemark || r.adminRemark,
                    hrReviewedAt: timestamp,
                  }
                : r
            );
            setRecords(updated);
            setSelectedRequest((prev) =>
              prev && prev.id === recordId
                ? {
                    ...prev,
                    hrApprovalStatus: "Approved",
                    status: "On-Time",
                    in: prev.requestedIn || (prev.status === "Late" ? "09:00 AM" : prev.in),
                    out: prev.requestedOut || prev.out,
                    adminRemark: adminRemark || prev.adminRemark,
                    hrReviewedAt: timestamp,
                  }
                : prev
            );
            setToastMessage("Final HR/Admin approval granted! Timesheet reconciled.");
          }}
          onFinalRejectByAdmin={async (recordId, adminRemark) => {
            if (isApiMode && activeOrgId) {
              const meta = selectedRequest as (AttendanceRecord & {
                apiCorrId?: string;
                apiCorrVersion?: number;
              }) | null;
              if (meta?.apiCorrId && meta.apiCorrVersion !== undefined) {
                try {
                  await decideAttendanceCorrection(
                    activeOrgId,
                    meta.apiCorrId,
                    meta.apiCorrVersion,
                    { stage: "hr", decision: "reject", note: adminRemark || "HR rejected" }
                  );
                  if (user?.id) {
                    await queryClient.invalidateQueries({
                      queryKey: queryKeys.orgScope(activeOrgId, user.id),
                    });
                  }
                  setToastMessage("Attendance correction final rejected by HR/Admin.");
                } catch (err) {
                  setToastMessage(
                    err instanceof ApiError ? err.message : "Could not reject correction."
                  );
                }
                return;
              }
            }
            const timestamp =
              new Date().toLocaleDateString("en-GB", {
                day: "2-digit",
                month: "short",
                year: "numeric",
              }) +
              ", " +
              new Date().toLocaleTimeString([], {
                hour: "2-digit",
                minute: "2-digit",
              });
            const updated = recordsRaw.map((r) =>
              r.id === recordId && (!selectedRequest?.date || r.date === selectedRequest.date)
                ? {
                    ...r,
                    hrApprovalStatus: "Rejected",
                    adminRemark: adminRemark || r.adminRemark,
                    hrReviewedAt: timestamp,
                  }
                : r
            );
            setRecords(updated);
            setSelectedRequest((prev) =>
              prev && prev.id === recordId
                ? {
                    ...prev,
                    hrApprovalStatus: "Rejected",
                    adminRemark: adminRemark || prev.adminRemark,
                    hrReviewedAt: timestamp,
                  }
                : prev
            );
            setToastMessage("Attendance correction final rejected by HR/Admin.");
          }}
          onUpdateRecord={(updatedRecord) => {
            const updated = recordsRaw.map((r) =>
              r.id === updatedRecord.id && r.date === updatedRecord.date ? updatedRecord : r
            );
            setRecords(updated);
            setSelectedRequest(updatedRecord);
            setToastMessage("Attendance verification state updated.");
          }}
        />
      </div>

      {/* Slim Anchored Mobile Quick Action Bar */}
      {canRequestOwnFix && (
        <MobileQuickActionBar
          actions={(() => {
            if (canManageAttendance) {
              const hrActions: MobileQuickAction[] = [
                {
                  id: "mark-att",
                  label: "Mark Attendance",
                  icon: <Plus className="h-3.5 w-3.5" />,
                  onClick: handleOpenOwnCorrection,
                  variant: "forest",
                },
                {
                  id: "late-filter",
                  label: filterStatus === "Late" ? "All Logs" : "Late Only",
                  icon: <Filter className="h-3.5 w-3.5" />,
                  onClick: () => {
                    setFilterStatus((prev) => (prev === "Late" ? "All" : "Late"));
                    setCurrentPage(1);
                  },
                  variant: "neutral",
                },
              ];
              return hrActions;
            }
            if (canApproveAttendance) {
              const pendingTeam = records.filter(
                (r) => r.forwardedStatus === "Pending" && !isOwnRecord(r)
              );
              const leadActions: MobileQuickAction[] = [
                {
                  id: "mark-att",
                  label: "Mark Attendance",
                  icon: <Plus className="h-3.5 w-3.5" />,
                  onClick: handleOpenOwnCorrection,
                  variant: "mint",
                },
                {
                  id: "review-next",
                  label: "Approvals",
                  icon: <ShieldCheck className="h-3.5 w-3.5" />,
                  badge: pendingTeam.length,
                  onClick: () => {
                    if (pendingTeam[0]) {
                      handleOpenDetails(pendingTeam[0]);
                    } else {
                      document
                        .getElementById("attendance-list-section")
                        ?.scrollIntoView({ behavior: "smooth" });
                    }
                  },
                  variant: "forest",
                },
              ];
              return leadActions;
            }
            const selfActions: MobileQuickAction[] = [
              {
                id: "mark-att",
                label: "Mark Attendance",
                icon: <Plus className="h-3.5 w-3.5" />,
                onClick: handleOpenOwnCorrection,
                variant: "forest",
              },
              {
                id: "late-filter",
                label: filterStatus === "Late" ? "All Logs" : "Late Only",
                icon: <Filter className="h-3.5 w-3.5" />,
                onClick: () => {
                  setFilterStatus((prev) => (prev === "Late" ? "All" : "Late"));
                  setCurrentPage(1);
                },
                variant: "neutral",
              },
            ];
            return selfActions;
          })()}
        />
      )}
    </AppLayout>
  );
}
