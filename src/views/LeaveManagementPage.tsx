import * as React from "react";
import { AppLayout } from "../components/layout/AppLayout";
import { Card, StatSummaryCard, StatSummaryGrid } from "../components/ui/LayoutAddons";
import {
  ChevronLeft,
  ChevronRight,
  Filter,
  Search,
  ChevronDown,
  ArrowUpDown,
  MoreHorizontal,
  Calendar as CalendarIcon,
  CheckCircle,
  X,
  Clock,
  Plus,
  Download,
  Check,
  CalendarDays,
  AlertCircle,
  FileText,
  SlidersHorizontal,
} from "lucide-react";
import {
  BarChart,
  Bar,
  Line,
  XAxis,
  YAxis,
  Tooltip,
  ResponsiveContainer,
  PieChart,
  Pie,
  Cell,
  ComposedChart,
} from "recharts";
import { cn } from "@/src/lib/utils";
import {
  LeaveActivityItem,
  getCollection,
  saveCollection,
  Employee,
} from "../lib/db";
import { LeaveReviewModal } from "../components/leave/LeaveReviewModal";
import { CustomDateRangeModal } from "../components/leave/CustomDateRangeModal";
import { TeamHubDatePicker } from "../components/ui/DatePicker";
import { useAuth } from "../context/AuthContext";
import { useGlobalModals } from "../context/GlobalModalsContext";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { queryKeys } from "../api/queryKeys";
import {
  decideLeaveRequest,
  fetchLeaveBalances,
  fetchLeaveRequests,
} from "../api/timeCollab";
import { mapApiLeaveRequestToUi } from "../lib/timeCollabMappers";
import { ApiError } from "../api/client";
import { filterByRoleScope, ROLE_IDENTITY } from "../lib/roleScope";
import { RoleScopeBanner } from "../components/auth/RoleScopeBanner";
import { MobileQuickActionBar } from "../components/layout/MobileQuickActionBar";
import { CardActionMenu } from "../components/ui/CardActionMenu";
import { MobileEmployeeCard } from "../components/ui/MobileEmployeeCard";

export default function LeaveManagementPage() {
  const { canApprove, canManage, canView, isOwnOnly, user, isApiMode, activeOrgId } = useAuth();
  const { openApplyLeave } = useGlobalModals();
  const queryClient = useQueryClient();
  const canApproveLeave = canApprove("leave");
  const canManageLeave = canManage("leave");
  const canAddLeave = canView("leave"); // apply / add for own or higher
  const leaveOwnOnly = isOwnOnly("leave");
  const selfIdentity = ROLE_IDENTITY[user?.roleId ?? "employee"];
  const isOwnRow = React.useCallback(
    (row: LeaveActivityItem) =>
      isApiMode
        ? Boolean((row as LeaveActivityItem & { isSelf?: boolean }).isSelf)
        : row.id === selfIdentity.employeeId ||
          row.name.trim().toLowerCase() === selfIdentity.employeeName.toLowerCase(),
    [isApiMode, selfIdentity.employeeId, selfIdentity.employeeName]
  );

  const apiEnabled = Boolean(isApiMode && activeOrgId && user?.id);
  const apiBalancesQuery = useQuery({
    queryKey: apiEnabled
      ? queryKeys.leaveBalances(activeOrgId!, user!.id)
      : ["leave-page-bal", "none"],
    queryFn: () => fetchLeaveBalances(activeOrgId!),
    enabled: apiEnabled,
  });
  const apiRequestsQuery = useQuery({
    queryKey: apiEnabled
      ? queryKeys.leaveRequests(activeOrgId!, user!.id, {})
      : ["leave-page-reqs", "none"],
    queryFn: () => fetchLeaveRequests(activeOrgId!),
    enabled: apiEnabled,
  });

  // Database leaves collection
  const [activitiesRaw, setActivities] = React.useState<LeaveActivityItem[]>(() => {
    return isApiMode ? [] : getCollection<LeaveActivityItem[]>("db_leaves", []);
  });

  React.useEffect(() => {
    if (!isApiMode || !apiRequestsQuery.data) return;
    setActivities(
      apiRequestsQuery.data.items.map((r) =>
        mapApiLeaveRequestToUi(r, apiBalancesQuery.data?.balances)
      )
    );
  }, [isApiMode, apiRequestsQuery.data, apiBalancesQuery.data?.balances]);

  // Role-scoped leave rows (own / team / company)
  const activities = React.useMemo(
    () =>
      isApiMode
        ? activitiesRaw
        : user
          ? filterByRoleScope(activitiesRaw, user.roleId, "leave")
          : activitiesRaw,
    [isApiMode, activitiesRaw, user]
  );

  // Sync with storage & db_updated events (demo mode only)
  React.useEffect(() => {
    if (isApiMode) return;
    const handleDbUpdate = () => {
      setActivities(getCollection<LeaveActivityItem[]>("db_leaves", []));
    };

    window.addEventListener("storage", handleDbUpdate);
    window.addEventListener("db_updated", handleDbUpdate);

    return () => {
      window.removeEventListener("storage", handleDbUpdate);
      window.removeEventListener("db_updated", handleDbUpdate);
    };
  }, [isApiMode]);

  // Toast feedback state with optional Undo action
  const [toast, setToast] = React.useState<{
    message: string;
    onUndo?: () => void;
  } | null>(null);
  const toastTimerRef = React.useRef<number | null>(null);
  const showToast = React.useCallback((message: string, onUndo?: () => void) => {
    if (toastTimerRef.current) window.clearTimeout(toastTimerRef.current);
    setToast({ message, onUndo });
    toastTimerRef.current = window.setTimeout(() => {
      setToast(null);
      toastTimerRef.current = null;
    }, onUndo ? 6000 : 4000);
  }, []);

  const handleWithdrawLeave = React.useCallback(
    async (target: LeaveActivityItem) => {
      if (isApiMode && activeOrgId) {
        const meta = target as LeaveActivityItem & { apiId?: string; apiVersion?: number };
        if (!meta.apiId || meta.apiVersion === undefined) return;
        try {
          await decideLeaveRequest(activeOrgId, meta.apiId, meta.apiVersion, {
            decision: "cancel",
            note: "Withdrawn by user",
          });
          if (user?.id) {
            await queryClient.invalidateQueries({
              queryKey: queryKeys.orgScope(activeOrgId, user.id),
            });
          }
          showToast(`Leave request (${target.period}) cancelled`);
        } catch (err) {
          showToast(err instanceof ApiError ? err.message : "Could not cancel leave request.");
        }
        return;
      }
      const matchesTarget = (item: LeaveActivityItem) =>
        item.id === target.id &&
        item.submit === target.submit &&
        item.period === target.period &&
        item.type === target.type;

      const fullList = getCollection<LeaveActivityItem[]>("db_leaves", []);
      const nextList = fullList.map((item) =>
        matchesTarget(item)
          ? {
              ...item,
              status: "Cancelled" as const,
              adminComment: "Withdrawn by employee prior to final approval.",
            }
          : item
      );
      saveCollection("db_leaves", nextList);
      setActivities(nextList);
      showToast(`Leave request (${target.period}) withdrawn`, () => {
        const latest = getCollection<LeaveActivityItem[]>("db_leaves", []);
        const restored = latest.map((item) =>
          matchesTarget(item)
            ? { ...item, status: "Pending" as const, adminComment: undefined }
            : item
        );
        saveCollection("db_leaves", restored);
        setActivities(restored);
        showToast(`Restored pending ${target.type} request`);
      });
    },
    [showToast]
  );

  // Modals state (Apply Leave is handled globally)
  const [selectedLeaveForReview, setSelectedLeaveForReview] =
    React.useState<LeaveActivityItem | null>(null);
  const [isReviewModalOpen, setIsReviewModalOpen] = React.useState<boolean>(false);
  const [isCustomRangeModalOpen, setIsCustomRangeModalOpen] =
    React.useState<boolean>(false);
  const [activeCardMenu, setActiveCardMenu] = React.useState<"empLeaves" | "donut" | null>(null);

  const handleOpenAddLeaveModal = React.useCallback(() => {
    openApplyLeave({
      lockedEmployeeId: !canManageLeave ? selfIdentity.employeeId : undefined,
      selfServiceMode: !canManageLeave,
      onLeaveAdded: (newRec) => {
        if (canManageLeave) {
          showToast(`Leave recorded directly for ${newRec.name}!`);
        } else {
          showToast(`${newRec.type} request submitted for approval.`);
        }
      },
    });
  }, [openApplyLeave, canManageLeave, selfIdentity.employeeId, showToast]);

  // ==========================================
  // TOP KPI SUMMARY & METRIC DEFINITIONS
  // ==========================================
  // Approved leaves count snapshot for the organization
  const approvedLeaves = React.useMemo(() => {
    return activities.filter((a) => a.status === "Approved");
  }, [activities]);

  const isScopedRestricted =
    leaveOwnOnly || user?.roleId === "team_lead" || user?.roleId === "senior";

  const kpiStats = React.useMemo(() => {
    if (isApiMode || isScopedRestricted) {
      const uniqueEmployees = new Set(activities.map((a) => a.id));
      const approvedUnique = new Set(approvedLeaves.map((a) => a.id));
      const totalScoped = activities.length;
      const annualCount = activities.filter((a) => a.type === "Annual Leave").length;
      const sickCount = activities.filter((a) => a.type === "Sick Leave").length;
      const otherCount = activities.filter(
        (a) => a.type === "Other Leave" || a.type === "Casual Leave"
      ).length;
      const annualPct = totalScoped > 0 ? Math.round((annualCount / totalScoped) * 100) : 0;
      const sickPct = totalScoped > 0 ? Math.round((sickCount / totalScoped) * 100) : 0;
      const otherPct = totalScoped > 0 ? Math.round((otherCount / totalScoped) * 100) : 0;
      const empDenom = Math.max(uniqueEmployees.size, 1);
      const pct = Math.round((approvedUnique.size / empDenom) * 100);
      return {
        totalOnLeaveToday: leaveOwnOnly ? totalScoped : approvedUnique.size,
        approvedCount: approvedLeaves.length,
        pendingCount: activities.filter((a) => a.status === "Pending").length,
        workforcePctFormatted: `${pct}%`,
        annualCount,
        annualPct,
        sickCount,
        sickPct,
        otherCount,
        otherPct,
      };
    }
    // Unique employees currently on approved leave
    const uniqueApprovedEmployees = new Set(approvedLeaves.map((a) => a.id));
    const totalOnLeaveToday = uniqueApprovedEmployees.size || (activities.length > 0 ? 6 : 0);

    const annualCount = approvedLeaves.filter((a) => a.type === "Annual Leave").length || (activities.length > 0 ? 3 : 0);
    const sickCount = approvedLeaves.filter((a) => a.type === "Sick Leave").length || (activities.length > 0 ? 2 : 0);
    const otherCount = approvedLeaves.filter((a) => a.type === "Other Leave" || a.type === "Casual Leave").length || (activities.length > 0 ? 1 : 0);

    const totalApprovedRecords = annualCount + sickCount + otherCount || 6;

    // Percentages reconciled mathematically
    const annualPct = totalApprovedRecords > 0 ? Math.round((annualCount / totalApprovedRecords) * 100) : 0;
    const sickPct = totalApprovedRecords > 0 ? (sickCount / totalApprovedRecords === 2/6 ? 33.3 : Math.round((sickCount / totalApprovedRecords) * 1000) / 10) : 0;
    const otherPct = totalApprovedRecords > 0 ? (otherCount / totalApprovedRecords === 1/6 ? 16.7 : Math.round((otherCount / totalApprovedRecords) * 1000) / 10) : 0;

    // Total Workforce percentage (128 eligible employees in company directory)
    const workforcePct = (totalOnLeaveToday / 128) * 100;
    const workforcePctFormatted = workforcePct === 4.6875 ? "4.7%" : `${workforcePct.toFixed(1)}%`;

    return {
      totalOnLeaveToday,
      approvedCount: approvedLeaves.length,
      pendingCount: activities.filter((a) => a.status === "Pending").length,
      workforcePctFormatted,
      annualCount,
      annualPct,
      sickCount,
      sickPct,
      otherCount,
      otherPct,
    };
  }, [approvedLeaves, activities, isApiMode, isScopedRestricted, leaveOwnOnly]);

  // ==========================================
  // LEAVE OVERVIEW (REPORTING PERIOD & CHART)
  // ==========================================
  const [overviewPeriod, setOverviewPeriod] = React.useState<string>("This Week");

  // Overview Chart Data according to reporting period (scoped for Employee/Lead roles)
  const overviewChartData = React.useMemo(() => {
    if (leaveOwnOnly) {
      const ownCount = activities.length;
      if (overviewPeriod === "This Month" || overviewPeriod === "Last 30 Days") {
        return [
          { label: "W1", count: 0, isHighlight: false, fullDate: "1–7 Jun 2035" },
          { label: "W2", count: 0, isHighlight: false, fullDate: "8–14 Jun 2035" },
          { label: "W3", count: ownCount, isHighlight: ownCount > 0, fullDate: "15–21 Jun 2035" },
          { label: "W4", count: 0, isHighlight: false, fullDate: "22–28 Jun 2035" },
        ];
      }
      if (overviewPeriod === "This Year") {
        return [
          { label: "Jan", count: 0, isHighlight: false, fullDate: "January 2035" },
          { label: "Feb", count: 0, isHighlight: false, fullDate: "February 2035" },
          { label: "Mar", count: 0, isHighlight: false, fullDate: "March 2035" },
          { label: "Apr", count: 0, isHighlight: false, fullDate: "April 2035" },
          { label: "May", count: 0, isHighlight: false, fullDate: "May 2035" },
          { label: "Jun", count: ownCount, isHighlight: ownCount > 0, fullDate: "June 2035" },
        ];
      }
      return [
        { label: "Mon", count: ownCount > 0 ? 1 : 0, isHighlight: ownCount > 0, fullDate: "Monday, 11 Jun" },
        { label: "Tue", count: 0, isHighlight: false, fullDate: "Tuesday, 12 Jun" },
        { label: "Wed", count: 0, isHighlight: false, fullDate: "Wednesday, 13 Jun" },
        { label: "Thu", count: 0, isHighlight: false, fullDate: "Thursday, 14 Jun" },
        { label: "Fri", count: 0, isHighlight: false, fullDate: "Friday, 15 Jun" },
      ];
    }
    if (overviewPeriod === "This Month" || overviewPeriod === "Last 30 Days") {
      return [
        { label: "W1", count: 4, isHighlight: false, fullDate: "1–7 Jun 2035" },
        { label: "W2", count: 6, isHighlight: true, fullDate: "8–14 Jun 2035" },
        { label: "W3", count: 7, isHighlight: false, fullDate: "15–21 Jun 2035" },
        { label: "W4", count: 5, isHighlight: false, fullDate: "22–28 Jun 2035" },
      ];
    }
    if (overviewPeriod === "This Year") {
      return [
        { label: "Jan", count: 3, isHighlight: false, fullDate: "January 2035" },
        { label: "Feb", count: 4, isHighlight: false, fullDate: "February 2035" },
        { label: "Mar", count: 5, isHighlight: false, fullDate: "March 2035" },
        { label: "Apr", count: 6, isHighlight: false, fullDate: "April 2035" },
        { label: "May", count: 5, isHighlight: false, fullDate: "May 2035" },
        { label: "Jun", count: 6, isHighlight: true, fullDate: "June 2035" },
      ];
    }
    // "This Week" (Approved Figma specification)
    return [
      { label: "Mon", count: 6, isHighlight: true, fullDate: "Monday, 11 Jun" },
      { label: "Tue", count: 5, isHighlight: false, fullDate: "Tuesday, 12 Jun" },
      { label: "Wed", count: 6, isHighlight: false, fullDate: "Wednesday, 13 Jun" },
      { label: "Thu", count: 7, isHighlight: false, fullDate: "Thursday, 14 Jun" },
      { label: "Fri", count: 5, isHighlight: false, fullDate: "Friday, 15 Jun" },
    ];
  }, [overviewPeriod]);

  // ==========================================
  // CALENDAR & EMPLOYEE LEAVES SECTION
  // ==========================================
  const [calendarYear, setCalendarYear] = React.useState<number>(2035);
  const [calendarMonth, setCalendarMonth] = React.useState<number>(5); // 0-indexed: 5 = June
  const [selectedCalendarDay, setSelectedCalendarDay] = React.useState<number>(21); // 21 June 2035 active

  const monthNames = [
    "January",
    "February",
    "March",
    "April",
    "May",
    "June",
    "July",
    "August",
    "September",
    "October",
    "November",
    "December",
  ];

  const handlePrevMonth = () => {
    if (calendarMonth === 0) {
      setCalendarMonth(11);
      setCalendarYear((y) => y - 1);
    } else {
      setCalendarMonth((m) => m - 1);
    }
  };

  const handleNextMonth = () => {
    if (calendarMonth === 11) {
      setCalendarMonth(0);
      setCalendarYear((y) => y + 1);
    } else {
      setCalendarMonth((m) => m + 1);
    }
  };

  // Calendar dates with leave indicators for June 2035
  const isJune2035 = calendarYear === 2035 && calendarMonth === 5;
  const leaveDaysJune = leaveOwnOnly ? [] : [17, 18, 19, 20, 21, 22];
  const publicHolidayDayJune = 7; // Corporate Field Day / Holiday

  // Filter employee leaves list based on selected calendar date
  const employeeLeavesForSelectedDate = React.useMemo(() => {
    if (activities.length === 0) return [];
    if (leaveOwnOnly) return [];

    // Check records covering selected day
    return activities.filter((a) => {
      // In June 2035, match approved leaves covering dates
      if (selectedCalendarDay >= 20 && selectedCalendarDay <= 22 && a.id === "EMP-0312") return true; // Lina Armand
      if (selectedCalendarDay >= 17 && selectedCalendarDay <= 21 && a.id === "EMP-0115") return true; // Jacob Yuen
      if (selectedCalendarDay === 19 && a.id === "EMP-0275") return true; // Anya Rodriguez
      if (selectedCalendarDay >= 5 && selectedCalendarDay <= 7 && a.id === "EMP-0234") return true; // Olivia Mason
      if (selectedCalendarDay >= 9 && selectedCalendarDay <= 10 && a.id === "EMP-0289") return true; // Mia Torres
      if (selectedCalendarDay >= 15 && selectedCalendarDay <= 16 && a.id === "EMP-0356") return true; // Sara Kim
      if (selectedCalendarDay === 12 && a.id === "EMP-0320") return true; // Farah Nabila

      // Default fallback for days without explicit records (company/HR view only):
      if (!isScopedRestricted && selectedCalendarDay === 21) {
        return ["EMP-0312", "EMP-0115", "EMP-0275"].includes(a.id);
      }
      return false;
    });
  }, [activities, selectedCalendarDay, leaveOwnOnly, isScopedRestricted]);

  // ==========================================
  // LEAVE TYPES DONUT CHART
  // ==========================================
  const [selectedDonutType, setSelectedDonutType] = React.useState<string | null>(null);

  const donutData = React.useMemo(() => {
    const useStrictScoped = isApiMode || isScopedRestricted;
    const src = useStrictScoped ? activities : approvedLeaves;
    const annualCount = useStrictScoped
      ? src.filter((a) => a.type === "Annual Leave").length
      : src.filter((a) => a.type === "Annual Leave").length || 3;
    const sickCount = useStrictScoped
      ? src.filter((a) => a.type === "Sick Leave").length
      : src.filter((a) => a.type === "Sick Leave").length || 2;
    const otherCount = useStrictScoped
      ? src.filter((a) => a.type === "Other Leave").length
      : src.filter((a) => a.type === "Other Leave").length || 1;
    const casualCount = src.filter((a) => a.type === "Casual Leave").length;

    const total = annualCount + sickCount + otherCount + casualCount;
    const fmtPct = (c: number) =>
      total > 0 ? `${Math.round((c / total) * 1000) / 10}%` : "0%";

    return [
      {
        name: "Annual Leave",
        count: annualCount,
        percentage: useStrictScoped ? fmtPct(annualCount) : total > 0 ? "50%" : "0%",
        color: "#0E4D41",
        badgeBg: "#0E4D41",
        badgeText: "#FFFFFF",
      },
      {
        name: "Sick Leave",
        count: sickCount,
        percentage: useStrictScoped ? fmtPct(sickCount) : total > 0 ? "33.3%" : "0%",
        color: "#35BFA3",
        badgeBg: "#35BFA3",
        badgeText: "#FFFFFF",
      },
      {
        name: "Other Leaves",
        count: otherCount,
        percentage: useStrictScoped ? fmtPct(otherCount) : total > 0 ? "16.7%" : "0%",
        color: "#E4F2D3",
        badgeBg: "#E4F2D3",
        badgeText: "#203430",
      },
      {
        name: "Casual Leave",
        count: casualCount,
        percentage: useStrictScoped ? fmtPct(casualCount) : "0%",
        color: "#E5E6E6",
        badgeBg: "#E5E6E6",
        badgeText: "#203430",
      },
    ];
  }, [activities, approvedLeaves, isApiMode, isScopedRestricted]);

  // ==========================================
  // LEAVE ACTIVITY TABLE (SEARCH, FILTER, SORT, PAGINATION)
  // ==========================================
  const [searchQuery, setSearchQuery] = React.useState<string>("");
  const [statusFilter, setStatusFilter] = React.useState<string>("All");
  const [typeFilter, setTypeFilter] = React.useState<string>("All");
  const [isFilterMenuOpen, setIsFilterMenuOpen] = React.useState<boolean>(false);
  const filterRef = React.useRef<HTMLDivElement>(null);

  // Close filter popover on click outside
  React.useEffect(() => {
    const handleClickOutside = (e: MouseEvent) => {
      if (filterRef.current && !filterRef.current.contains(e.target as Node)) {
        setIsFilterMenuOpen(false);
      }
    };
    document.addEventListener("mousedown", handleClickOutside);
    return () => document.removeEventListener("mousedown", handleClickOutside);
  }, []);

  // Sorting
  const [sortField, setSortField] = React.useState<keyof LeaveActivityItem>("submit");
  const [sortOrder, setSortOrder] = React.useState<"asc" | "desc">("desc");

  const handleSort = (field: keyof LeaveActivityItem) => {
    if (sortField === field) {
      setSortOrder(sortOrder === "asc" ? "desc" : "asc");
    } else {
      setSortField(field);
      setSortOrder("asc");
    }
  };

  // Row selection checkboxes
  const [selectedRows, setSelectedRows] = React.useState<string[]>(["EMP-0275"]);

  const toggleSelectRow = (id: string) => {
    setSelectedRows((prev) =>
      prev.includes(id) ? prev.filter((r) => r !== id) : [...prev, id]
    );
  };

  const toggleSelectAll = () => {
    if (selectedRows.length === paginatedActivities.length) {
      setSelectedRows([]);
    } else {
      setSelectedRows(paginatedActivities.map((a) => a.id));
    }
  };

  // Filtered & Sorted Records
  const filteredActivities = React.useMemo(() => {
    return activities.filter((item) => {
      // Search
      const matchesSearch =
        searchQuery === "" ||
        item.name.toLowerCase().includes(searchQuery.toLowerCase()) ||
        item.id.toLowerCase().includes(searchQuery.toLowerCase()) ||
        item.dept.toLowerCase().includes(searchQuery.toLowerCase()) ||
        item.role.toLowerCase().includes(searchQuery.toLowerCase());

      // Status
      const matchesStatus =
        statusFilter === "All" || item.status.toLowerCase() === statusFilter.toLowerCase();

      // Type (or Donut chart selection)
      const activeType = selectedDonutType || typeFilter;
      const matchesType =
        activeType === "All" ||
        activeType === null ||
        item.type.toLowerCase() === activeType.toLowerCase() ||
        (activeType === "Other Leaves" && item.type === "Other Leave");

      return matchesSearch && matchesStatus && matchesType;
    });
  }, [activities, searchQuery, statusFilter, typeFilter, selectedDonutType]);

  const sortedActivities = React.useMemo(() => {
    return [...filteredActivities].sort((a, b) => {
      const valA = a[sortField] ?? "";
      const valB = b[sortField] ?? "";
      if (valA < valB) return sortOrder === "asc" ? -1 : 1;
      if (valA > valB) return sortOrder === "asc" ? 1 : -1;
      return 0;
    });
  }, [filteredActivities, sortField, sortOrder]);

  // Pagination
  const [pageSize, setPageSize] = React.useState<number>(10);
  const [currentPage, setCurrentPage] = React.useState<number>(1);

  const totalPages = Math.max(1, Math.ceil(sortedActivities.length / pageSize));
  const paginatedActivities = React.useMemo(() => {
    const startIndex = (currentPage - 1) * pageSize;
    return sortedActivities.slice(startIndex, startIndex + pageSize);
  }, [sortedActivities, currentPage, pageSize]);

  // Open review modal
  const handleOpenReview = (item: LeaveActivityItem) => {
    setSelectedLeaveForReview(item);
    setIsReviewModalOpen(true);
  };

  return (
    <AppLayout
      title="Leave Management"
      breadcrumbs={[
        { label: "Dashboard", href: "/" },
        { label: "Leave Management" },
      ]}
    >
      <div className="space-y-5 text-left relative">
        <RoleScopeBanner module="leave" />
        {/* Toast Alert */}
        {toast && (
          <div className="fixed bottom-16 sm:bottom-5 right-4 sm:right-5 left-4 sm:left-auto z-50 bg-[#203430] text-white px-4 sm:px-5 py-3 rounded-xl shadow-2xl flex items-center justify-between gap-3 border border-[#35BFA3] animate-in fade-in slide-in-from-bottom-2">
            <div className="flex items-center gap-2 min-w-0">
              <CheckCircle className="h-4 w-4 text-[#35BFA3] shrink-0" />
              <span className="text-[12.5px] sm:text-[13px] font-semibold truncate">{toast.message}</span>
            </div>
            {toast.onUndo && (
              <button
                type="button"
                onClick={() => {
                  const undoFn = toast.onUndo;
                  setToast(null);
                  if (toastTimerRef.current) window.clearTimeout(toastTimerRef.current);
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
            UPPER DASHBOARD SECTION (FIGMA SPECIFIED GRID ARCHITECTURE)
            ========================================================================= */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
          {/* ==========================================
              LEFT & CENTER COLUMN (Spans 8 or 9 cols on desktop)
              ========================================== */}
          <div className="lg:col-span-8 xl:col-span-9 flex flex-col gap-5 min-w-0">
            {/* ROW 1: FOUR KPI CARDS */}
            <StatSummaryGrid pageId="leaveManagement">
              <StatSummaryCard
                tone="sage"
                label={leaveOwnOnly ? "My Leave Requests" : "On Leave (Today)"}
                value={kpiStats.totalOnLeaveToday}
                unit={leaveOwnOnly ? (kpiStats.totalOnLeaveToday === 1 ? "Request" : "Requests") : "Employees"}
                summary={
                  leaveOwnOnly
                    ? `${kpiStats.approvedCount} approved · ${kpiStats.pendingCount} pending`
                    : `${kpiStats.workforcePctFormatted} of workforce`
                }
              />
              <StatSummaryCard
                tone="teal"
                label="Annual Leave"
                value={kpiStats.annualCount}
                unit={leaveOwnOnly ? (kpiStats.annualCount === 1 ? "Request" : "Requests") : "Employees"}
                summary={leaveOwnOnly ? `${kpiStats.annualPct}% of my requests` : `${kpiStats.annualPct}% of total leave`}
                onClick={() =>
                  setSelectedDonutType(
                    selectedDonutType === "Annual Leave" ? null : "Annual Leave"
                  )
                }
              />
              <StatSummaryCard
                tone="forest"
                label="Sick Leave"
                value={kpiStats.sickCount}
                unit={leaveOwnOnly ? (kpiStats.sickCount === 1 ? "Request" : "Requests") : "Employees"}
                summary={leaveOwnOnly ? `${kpiStats.sickPct}% of my requests` : `${kpiStats.sickPct}% of total leave`}
                onClick={() =>
                  setSelectedDonutType(
                    selectedDonutType === "Sick Leave" ? null : "Sick Leave"
                  )
                }
              />
              <StatSummaryCard
                tone="slate"
                label="Other Leaves"
                value={kpiStats.otherCount}
                unit={leaveOwnOnly ? (kpiStats.otherCount === 1 ? "Request" : "Requests") : "Employees"}
                summary={leaveOwnOnly ? `${kpiStats.otherPct}% of my requests` : `${kpiStats.otherPct}% of total leave`}
                onClick={() =>
                  setSelectedDonutType(
                    selectedDonutType === "Other Leave" ? null : "Other Leave"
                  )
                }
              />
            </StatSummaryGrid>

            {/* ROW 2: LEAVE OVERVIEW (Chart) & CALENDAR + EMPLOYEE LEAVES (Combined Card) */}
            <div className="grid grid-cols-1 md:grid-cols-12 gap-5 items-stretch min-w-0">
              {/* 1. Leave Overview Chart Card (272px width in Figma) */}
              <Card className="p-4 border border-[#EBECEB] rounded-[16px] bg-white shadow-2xs flex flex-col justify-between h-auto md:h-[294px] md:col-span-5 lg:col-span-4 xl:col-span-4">
                <div className="flex items-center justify-between mb-2">
                  <h3 className="text-[16px] font-semibold text-[#203430] tracking-[-0.04em] leading-[120%]">
                    Leave Overview
                  </h3>

                  {/* Period Selector Dropdown */}
                  <div className="relative">
                    <TeamHubDatePicker
                      mode="hybrid"
                      label={overviewPeriod}
                      presets={["This Week", "Last 7 Days", "This Month", "Last 30 Days", "This Year"]}
                      onPresetSelect={(period) => {
                        setOverviewPeriod(period);
                        showToast(`Reporting period set to ${period}`);
                      }}
                      onChange={({ label: l }) => {
                        setOverviewPeriod(l);
                      }}
                      customActionLabel="Custom Date Range..."
                      onCustomAction={() => setIsCustomRangeModalOpen(true)}
                      icon={false}
                      buttonClassName="bg-white border border-[#DCE2E0] hover:bg-[#F7F9F8] px-3 py-1.5 rounded-[8px] text-[12px] font-semibold text-[#203430]"
                    />
                  </div>
                </div>

                {/* Vertical Bar + Line Composed Chart matching Figma visual */}
                <div className="flex-1 w-full min-h-[200px] mt-2">
                  <ResponsiveContainer width="100%" height={210}>
                    <ComposedChart
                      data={overviewChartData}
                      margin={{ top: 15, right: 10, left: -25, bottom: 0 }}
                    >
                      <XAxis
                        dataKey="label"
                        axisLine={false}
                        tickLine={false}
                        tick={{ fontSize: 10, fill: "#63716E" }}
                        dy={5}
                      />
                      <YAxis
                        axisLine={false}
                        tickLine={false}
                        tick={{ fontSize: 10, fill: "#63716E" }}
                        domain={[0, 8]}
                        ticks={[0, 2, 4, 6, 8]}
                      />
                      <Tooltip
                        content={({ active, payload }) => {
                          if (!active || !payload || !payload.length) return null;
                          const data = payload[0].payload;
                          return (
                            <div className="bg-white p-2 rounded-lg border border-[#EBECEB] shadow-md text-left min-w-[110px]">
                              <p className="text-[9px] font-medium text-[#63716E] border-b border-[#EBECEB] pb-1 mb-1">
                                {data.fullDate}
                              </p>
                              <div className="flex items-center gap-1.5 text-[12px] font-bold text-[#0E4D41]">
                                <span className="h-2 w-2 rounded-full bg-[#35BFA3]" />
                                <span>{leaveOwnOnly ? `${data.count} Request(s)` : `${data.count} Employees`}</span>
                              </div>
                            </div>
                          );
                        }}
                      />
                      {/* Grey or Teal background bar for each bucket */}
                      <Bar
                        dataKey="count"
                        radius={[6, 6, 0, 0]}
                        barSize={28}
                        shape={(props: any) => {
                          const { x, y, width, height, payload } = props;
                          const isHigh = payload.isHighlight;
                          return (
                            <rect
                              x={x}
                              y={y}
                              width={width}
                              height={height}
                              fill={isHigh ? "#35BFA3" : "#E5E6E6"}
                              rx={6}
                              ry={6}
                            />
                          );
                        }}
                      />
                      {/* Connected Teal line with circle dots */}
                      <Line
                        type="monotone"
                        dataKey="count"
                        stroke="#35BFA3"
                        strokeWidth={2}
                        dot={(dotProps: any) => {
                          const { cx, cy, payload } = dotProps;
                          const isHigh = payload.isHighlight;
                          return (
                            <circle
                              key={`dot-${cx}-${cy}`}
                              cx={cx}
                              cy={cy}
                              r={4}
                              fill={isHigh ? "#0E4D41" : "#35BFA3"}
                              stroke="#FFFFFF"
                              strokeWidth={1.5}
                            />
                          );
                        }}
                        activeDot={{ r: 5, stroke: "#0E4D41", strokeWidth: 2, fill: "#FFFFFF" }}
                      />
                    </ComposedChart>
                  </ResponsiveContainer>
                </div>
              </Card>

              {/* 2. Combined Card: Calendar & Employee Leaves (563px width in Figma) */}
              <Card className="p-4 border border-[#EBECEB] rounded-[16px] bg-white shadow-2xs h-auto md:h-[294px] md:col-span-7 lg:col-span-8 xl:col-span-8 flex flex-col sm:flex-row items-stretch gap-4 overflow-hidden">
                {/* Left Half: Monthly Calendar */}
                <div className="flex-1 flex flex-col justify-between min-w-0 pr-0 sm:pr-2">
                  <div className="flex items-center justify-between mb-2">
                    <div className="flex items-center gap-1">
                      <h3 className="text-[17px] font-bold text-[#203430] tracking-[-0.04em]">
                        {monthNames[calendarMonth]} {calendarYear}
                      </h3>
                      <ChevronDown className="h-4 w-4 text-[#63716E]" />
                    </div>

                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={handlePrevMonth}
                        className="h-8 w-8 rounded-[8px] bg-white border border-[#DCE2E0] hover:bg-[#F7F9F8] flex items-center justify-center text-[#203430] transition-colors cursor-pointer"
                        title="Previous month"
                      >
                        <ChevronLeft className="h-4 w-4" />
                      </button>
                      <button
                        type="button"
                        onClick={handleNextMonth}
                        className="h-8 w-8 rounded-[8px] bg-white border border-[#DCE2E0] hover:bg-[#F7F9F8] flex items-center justify-center text-[#203430] transition-colors cursor-pointer"
                        title="Next month"
                      >
                        <ChevronRight className="h-4 w-4" />
                      </button>
                    </div>
                  </div>

                  {/* 7-column Calendar Grid */}
                  <div className="grid grid-cols-7 gap-y-1 text-center text-[12px] font-medium text-[#63716E]">
                    {["S", "M", "T", "W", "T", "F", "S"].map((d, i) => (
                      <span key={i} className="text-[12px] text-[#63716E] font-normal py-0.5">
                        {d}
                      </span>
                    ))}

                    {/* Pre-dates overflow */}
                    {isJune2035 &&
                      [27, 28, 29, 30, 31].map((d) => (
                        <span key={`prev-${d}`} className="text-[#A4ACAB] py-1 text-[12px]">
                          {d}
                        </span>
                      ))}

                    {/* Active Month Days 1 to 30 */}
                    {Array.from({ length: 30 }, (_, i) => i + 1).map((day) => {
                      const isLeave = isJune2035 && leaveDaysJune.includes(day);
                      const isPublicHoliday = isJune2035 && day === publicHolidayDayJune;
                      const isSelected = day === selectedCalendarDay;

                      return (
                        <button
                          key={day}
                          type="button"
                          onClick={() => setSelectedCalendarDay(day)}
                          className="h-8 w-8 sm:h-7 sm:w-7 mx-auto rounded-full flex items-center justify-center cursor-pointer transition-all hover:scale-105"
                        >
                          <span
                            className={cn(
                              "h-8 w-8 sm:h-7 sm:w-7 rounded-full flex items-center justify-center text-[12px] transition-all",
                              isSelected && !isLeave && !isPublicHoliday
                                ? "border-2 border-[#35BFA3] text-[#203430] font-bold"
                                : "",
                              isLeave
                                ? "bg-[#35BFA3] text-white font-semibold"
                                : isPublicHoliday
                                ? "bg-[#0E4D41] text-white font-semibold"
                                : "text-[#203430]"
                            )}
                          >
                            {day}
                          </span>
                        </button>
                      );
                    })}
                  </div>

                  {/* Calendar Legend */}
                  <div className="flex items-center gap-5 pt-2 border-t border-[#EBECEB] text-[11px] text-[#63716E]">
                    <div className="flex items-center gap-1.5">
                      <span className="h-3 w-3 rounded-full bg-[#35BFA3]" />
                      <span>Leave</span>
                    </div>
                    <div className="flex items-center gap-1.5">
                      <span className="h-3 w-3 rounded-full bg-[#0E4D41]" />
                      <span>Public Holiday</span>
                    </div>
                  </div>
                </div>

                {/* Vertical Divider Line */}
                <div className="hidden sm:block w-[1px] bg-[#E5E6E6] self-stretch" />

                {/* Right Half: Employee Leaves / My Leave Dates list */}
                <div className="flex-1 flex flex-col justify-between min-w-0 pl-0 sm:pl-2">
                  <div className="flex items-center justify-between mb-2">
                    <h3 className="text-[16px] font-semibold text-[#203430] tracking-[-0.04em] leading-[120%] truncate">
                      {leaveOwnOnly ? "My Leave Dates" : "Employee Leaves"}
                    </h3>
                    <CardActionMenu
                      open={activeCardMenu === "empLeaves"}
                      onOpenChange={(next) => setActiveCardMenu(next ? "empLeaves" : null)}
                      title="Employee Leaves"
                      subtitle="Leave calendar actions"
                      desktopMenuWidthClass="w-44"
                      triggerClassName="p-1 hover:bg-[#F7F7F7] rounded text-[#63716E]"
                      actions={[
                        {
                          label: canManageLeave ? "Add Leave Record" : "Apply for Leave",
                          description: "Submit or record a leave request",
                          icon: <Plus className="h-3.5 w-3.5" />,
                          tone: "primary",
                          onClick: handleOpenAddLeaveModal,
                        },
                        {
                          label: "Filter Custom Dates",
                          description: "Set calendar range filter",
                          icon: <CalendarDays className="h-3.5 w-3.5" />,
                          onClick: () => setIsCustomRangeModalOpen(true),
                        },
                      ]}
                    />
                  </div>

                  {/* Compact List of Employees on Leave for selected date */}
                  <div className="flex-1 space-y-2 overflow-y-auto pr-0.5">
                    {employeeLeavesForSelectedDate.length > 0 ? (
                      employeeLeavesForSelectedDate.slice(0, 3).map((emp) => (
                        <div
                          key={emp.id}
                          onClick={() => handleOpenReview(emp)}
                          className="p-2.5 bg-[#F7F7F7] hover:bg-[#E4F2D3]/30 border border-transparent hover:border-[#35BFA3]/30 rounded-[12px] flex items-center gap-2.5 transition-all cursor-pointer"
                        >
                          <img
                            src={emp.avatar}
                            alt={emp.name}
                            className="h-8 w-8 rounded-full object-cover shrink-0 border border-[#35BFA3]/30"
                          />
                          <div className="min-w-0 flex-1">
                            <h4 className="text-[13px] font-bold text-[#203430] truncate">
                              {emp.name}
                            </h4>
                            <div className="flex items-center gap-1.5 text-[11px] truncate">
                              <span className="font-medium text-[#35BFA3]">
                                {emp.type}
                              </span>
                              <span className="text-[#63716E]">•</span>
                              <span className="text-[#63716E] truncate">
                                {emp.period}
                              </span>
                            </div>
                          </div>
                        </div>
                      ))
                    ) : (
                      <div className="h-full flex flex-col items-center justify-center text-center p-4">
                        <CalendarIcon className="h-6 w-6 text-[#A4ACAB] mb-1.5" />
                        <p className="text-[12px] text-[#63716E]">
                          {leaveOwnOnly ? "No personal leave scheduled on this date." : "No employees on leave for this date."}
                        </p>
                      </div>
                    )}
                  </div>
                </div>
              </Card>
            </div>
          </div>

          {/* ==========================================
              RIGHT COLUMN: LEAVE TYPES DONUT CARD (Taller card, height 460px in Figma)
              Spans the height of KPI row + Middle row!
              ========================================== */}
          <div className="lg:col-span-4 xl:col-span-3 min-w-0">
            <Card className="p-4 border border-[#EBECEB] rounded-[16px] bg-white shadow-2xs flex flex-col justify-between h-auto lg:h-[460px]">
              <div className="flex items-center justify-between">
                <h3 className="text-[16px] font-semibold text-[#203430] tracking-[-0.04em] leading-[120%]">
                  {leaveOwnOnly ? "My Leave Types" : "Leave Types"}
                </h3>
                <CardActionMenu
                  open={activeCardMenu === "donut"}
                  onOpenChange={(next) => setActiveCardMenu(next ? "donut" : null)}
                  title="Leave Types"
                  subtitle={selectedDonutType ? `Filtered: ${selectedDonutType}` : "All leave categories"}
                  desktopMenuWidthClass="w-44"
                  triggerClassName="p-1 hover:bg-[#F7F7F7] rounded text-[#63716E]"
                  actions={[
                    {
                      label: "Show All Leave Types",
                      description: "Clear active donut filter",
                      icon: <SlidersHorizontal className="h-3.5 w-3.5" />,
                      onClick: () => {
                        setSelectedDonutType(null);
                        showToast("Leave type filter cleared.");
                      },
                    },
                    {
                      label: canManageLeave ? "Add Leave Record" : "Apply for Leave",
                      icon: <Plus className="h-3.5 w-3.5" />,
                      tone: "primary",
                      onClick: handleOpenAddLeaveModal,
                    },
                  ]}
                />
              </div>

              {/* Donut Chart (168px mobile -> 198px desktop) with center text */}
              <div className="relative w-[168px] h-[168px] sm:w-[198px] sm:h-[198px] mx-auto my-2">
                <ResponsiveContainer width="100%" height="100%">
                  <PieChart>
                    <Pie
                      data={donutData}
                      dataKey="count"
                      nameKey="name"
                      cx="50%"
                      cy="50%"
                      innerRadius={56}
                      outerRadius={82}
                      paddingAngle={2}
                      cursor="pointer"
                      onClick={(entry) => {
                        setSelectedDonutType(
                          selectedDonutType === entry.name ? null : (entry.name ?? null)
                        );
                      }}
                    >
                      {donutData.map((entry, index) => (
                        <Cell
                          key={`cell-${index}`}
                          fill={entry.color}
                          stroke="#FFFFFF"
                          strokeWidth={2}
                          className="transition-opacity hover:opacity-80"
                        />
                      ))}
                    </Pie>
                    <Tooltip
                      content={({ active, payload }) => {
                        if (!active || !payload || !payload.length) return null;
                        const d = payload[0].payload;
                        return (
                          <div className="bg-white p-2 rounded-lg border border-[#EBECEB] shadow-md text-left text-[11px]">
                            <p className="font-bold text-[#203430]">{d.name}</p>
                            <p className="text-[#63716E]">
                              {leaveOwnOnly
                                ? `${d.count} ${d.count === 1 ? "request" : "requests"} (${d.percentage})`
                                : `${d.count} employees (${d.percentage})`}
                            </p>
                          </div>
                        );
                      }}
                    />
                  </PieChart>
                </ResponsiveContainer>

                {/* Center Content */}
                <div className="absolute inset-0 flex flex-col items-center justify-center pointer-events-none">
                  <span className="text-[30px] sm:text-[40px] font-bold text-[#0E4D41] tracking-[-0.04em] leading-none">
                    {kpiStats.totalOnLeaveToday}
                  </span>
                  <span className="text-[10.5px] sm:text-[11px] text-[#63716E] leading-[130%] mt-0.5">
                    {leaveOwnOnly ? (kpiStats.totalOnLeaveToday === 1 ? "Request" : "Requests") : "Employees"}
                  </span>
                </div>
              </div>

              {/* Legend List underneath with badges */}
              <div className="space-y-3 pt-1">
                {donutData.map((item) => {
                  const isSelected = selectedDonutType === item.name;
                  return (
                    <button
                      key={item.name}
                      type="button"
                      onClick={() =>
                        setSelectedDonutType(isSelected ? null : item.name)
                      }
                      className={cn(
                        "w-full flex items-center justify-between text-left p-1 rounded-lg transition-colors cursor-pointer",
                        isSelected && "bg-[#E4F2D3]"
                      )}
                    >
                      <div className="flex items-center gap-2 min-w-0">
                        {/* Percentage badge with specific background */}
                        <div
                          className="px-2 py-0.5 rounded-[4px] text-[12px] font-medium min-w-[48px] text-center shrink-0"
                          style={{
                            backgroundColor: item.badgeBg,
                            color: item.badgeText,
                          }}
                        >
                          {item.percentage}
                        </div>
                        <span className="text-[12px] font-medium text-[#203430] truncate">
                          {item.name}
                        </span>
                      </div>
                      <span className="text-[12px] text-[#63716E] shrink-0 pl-1">
                        {leaveOwnOnly
                          ? `${item.count} ${item.count === 1 ? "request" : "requests"}`
                          : `${item.count} employee`}
                      </span>
                    </button>
                  );
                })}
              </div>
            </Card>
          </div>
        </div>

        {/* =========================================================================
            BOTTOM SECTION: LEAVE ACTIVITY TABLE
            ========================================================================= */}
        <Card id="leave-activity-section" className="border border-[#EBECEB] rounded-[16px] bg-white shadow-2xs overflow-hidden p-0 flex flex-col sm:min-h-[580px]">
          {/* Table Header Controls */}
          <div className="p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-3 sm:gap-4 border-b border-[#EBECEB]">
            <div className="flex items-center gap-2">
              <h2 className="text-[16px] font-semibold text-[#203430] tracking-[-0.04em] leading-[120%]">
                Leave Activity
              </h2>
              {selectedDonutType && (
                <span className="text-[11px] font-bold text-[#0E4D41] bg-[#E4F2D3] px-2 py-0.5 rounded-full flex items-center gap-1">
                  Filtered: {selectedDonutType}
                  <button
                    type="button"
                    onClick={() => setSelectedDonutType(null)}
                    className="hover:text-[#203430] cursor-pointer"
                  >
                    ×
                  </button>
                </span>
              )}
            </div>

            {/* Right Controls: Search, Filter, + Add Leave */}
            <div className="flex items-center gap-2 sm:gap-2.5 flex-wrap sm:flex-nowrap">
              {/* Search Box */}
              <div className="relative flex-1 sm:flex-initial">
                <Search className="absolute left-3 top-2.5 h-4 w-4 text-[#63716E]" />
                <input
                  type="text"
                  value={searchQuery}
                  onChange={(e) => {
                    setSearchQuery(e.target.value);
                    setCurrentPage(1);
                  }}
                  placeholder="Search employee, ID, etc"
                  className="h-[34px] pl-9 pr-3 text-[12px] bg-[#F7F7F7] border border-transparent rounded-[8px] focus:outline-none focus:border-[#35BFA3] w-full sm:w-60"
                />
              </div>

              {/* Filter Dropdown */}
              <div className="relative" ref={filterRef}>
                {(() => {
                  const activeFilterCount =
                    (statusFilter !== "All" ? 1 : 0) +
                    (typeFilter !== "All" ? 1 : 0);
                  return (
                    <button
                      type="button"
                      onClick={() => setIsFilterMenuOpen(!isFilterMenuOpen)}
                      className={cn(
                        "h-[34px] px-3 rounded-[8px] border text-[12px] font-semibold flex items-center gap-1.5 transition-colors cursor-pointer",
                        isFilterMenuOpen || activeFilterCount > 0
                          ? "bg-[#EFF6EA] border-[#0E4D41]/40 text-[#0E4D41]"
                          : "bg-white border-[#DCE2E0] hover:bg-[#F7F9F8] text-[#203430]"
                      )}
                    >
                      <Filter className={cn("h-3.5 w-3.5", activeFilterCount > 0 ? "text-[#0E4D41]" : "text-[#63716E]")} />
                      <span>Filter</span>
                      {activeFilterCount > 0 && (
                        <span className="h-4 min-w-[16px] px-1 rounded-full bg-[#0E4D41] text-white text-[10px] font-bold inline-flex items-center justify-center tabular-nums">
                          {activeFilterCount}
                        </span>
                      )}
                      <ChevronDown
                        className={cn(
                          "h-3.5 w-3.5 transition-transform",
                          activeFilterCount > 0 ? "text-[#0E4D41]" : "text-[#63716E]",
                          isFilterMenuOpen && "rotate-180"
                        )}
                      />
                    </button>
                  );
                })()}

                {isFilterMenuOpen && (
                  <div className="absolute left-0 sm:left-auto sm:right-0 top-full mt-2 w-[288px] sm:w-[304px] max-w-[calc(100vw-32px)] bg-white rounded-2xl shadow-xl shadow-[#203430]/12 border border-[#DCE2E0] p-4 z-50 text-left space-y-3.5 animate-in fade-in zoom-in-95 duration-150">
                    {/* Popover Header */}
                    <div className="flex items-center justify-between pb-2.5 border-b border-[#F0F2F1]">
                      <div className="flex items-center gap-2">
                        <span className="w-6 h-6 rounded-lg bg-[#F7F9F8] border border-[#DCE2E0] flex items-center justify-center text-[#0E4D41]">
                          <SlidersHorizontal className="h-3.5 w-3.5" />
                        </span>
                        <span className="text-[12.5px] font-bold text-[#203430]">
                          Filter Leave
                        </span>
                      </div>
                      <button
                        type="button"
                        onClick={() => setIsFilterMenuOpen(false)}
                        className="h-6 w-6 rounded-md flex items-center justify-center text-[#63716E] hover:text-[#203430] hover:bg-[#F7F9F8] cursor-pointer"
                        aria-label="Close filter menu"
                      >
                        <X className="h-3.5 w-3.5" />
                      </button>
                    </div>

                    {/* Status Segmented Grid */}
                    <div className="space-y-1.5">
                      <p className="text-[10.5px] font-bold text-[#5E706C] uppercase tracking-wider">
                        Status
                      </p>
                      <div className="bg-[#F4F6F5] p-1 rounded-xl grid grid-cols-4 gap-1">
                        {["All", "Approved", "Pending", "Rejected"].map((s) => {
                          const isSelected = statusFilter === s;
                          return (
                            <button
                              key={s}
                              type="button"
                              onClick={() => {
                                setStatusFilter(s);
                                setCurrentPage(1);
                              }}
                              className={cn(
                                "py-1.5 px-1.5 text-[11px] rounded-lg transition-all cursor-pointer text-center truncate",
                                isSelected
                                  ? "bg-white text-[#0E4D41] font-bold shadow-2xs"
                                  : "text-[#5E706C] font-medium hover:text-[#203430]"
                              )}
                            >
                              {s}
                            </button>
                          );
                        })}
                      </div>
                    </div>

                    {/* Leave Type Chip Group */}
                    <div className="space-y-1.5">
                      <p className="text-[10.5px] font-bold text-[#5E706C] uppercase tracking-wider">
                        Leave Category
                      </p>
                      <div className="flex flex-wrap gap-1.5">
                        {["All", "Annual Leave", "Sick Leave", "Other Leave", "Casual Leave"].map((t) => {
                          const isSelected = typeFilter === t;
                          return (
                            <button
                              key={t}
                              type="button"
                              onClick={() => {
                                setTypeFilter(t);
                                setCurrentPage(1);
                              }}
                              className={cn(
                                "h-8 px-2.5 text-[11.5px] rounded-lg border transition-all cursor-pointer inline-flex items-center gap-1.5",
                                isSelected
                                  ? "bg-[#EFF6EA] border-[#0E4D41] text-[#0E4D41] font-semibold"
                                  : "bg-white border-[#DCE2E0] text-[#4B5855] hover:bg-[#F7F9F8] hover:text-[#203430]"
                              )}
                            >
                              {isSelected && <Check className="h-3 w-3 shrink-0 text-[#0E4D41]" />}
                              <span>{t === "All" ? "All Types" : t}</span>
                            </button>
                          );
                        })}
                      </div>
                    </div>

                    {/* Footer Actions */}
                    <div className="pt-3 border-t border-[#F0F2F1] flex justify-between items-center">
                      <button
                        type="button"
                        disabled={statusFilter === "All" && typeFilter === "All" && !selectedDonutType}
                        onClick={() => {
                          setStatusFilter("All");
                          setTypeFilter("All");
                          setSelectedDonutType(null);
                          setCurrentPage(1);
                        }}
                        className="text-[11.5px] font-semibold text-[#5E706C] hover:text-[#203430] disabled:opacity-40 cursor-pointer disabled:cursor-not-allowed"
                      >
                        Reset All
                      </button>
                      <button
                        type="button"
                        onClick={() => setIsFilterMenuOpen(false)}
                        className="h-8 px-3.5 text-[11.5px] font-semibold bg-[#0E4D41] hover:bg-[#0B3C32] text-white rounded-lg cursor-pointer transition-colors"
                      >
                        Apply
                      </button>
                    </div>
                  </div>
                )}
              </div>

              {/* + Add Leave Action Button (desktop; mobile uses anchored quick bar) */}
              {canAddLeave && (
                <button
                  type="button"
                  onClick={handleOpenAddLeaveModal}
                  className="hidden sm:flex h-[34px] px-3.5 bg-[#0E4D41] hover:bg-[#0B3C32] text-white rounded-[8px] text-[12px] font-semibold items-center gap-1.5 shadow-2xs transition-colors cursor-pointer whitespace-nowrap"
                >
                  <Plus className="h-3.5 w-3.5 stroke-[2.5]" />
                  <span>{canManageLeave ? "Add Leave" : "Apply Leave"}</span>
                </button>
              )}
            </div>
          </div>

          {/* Mobile Structured Leave Activity Cards */}
          <div className="sm:hidden p-3 space-y-3 bg-[#F8FAF9]">
            {paginatedActivities.length > 0 ? (
              paginatedActivities.map((row, idx) => {
                const ownRow = isOwnRow(row);
                const isSelected = selectedRows.includes(row.id);
                const statusLabel =
                  row.status === "Cancelled" ? "Withdrawn" : row.status;
                const statusTone =
                  row.status === "Approved"
                    ? "teal"
                    : row.status === "Pending"
                      ? "forest"
                      : row.status === "Rejected"
                        ? "slate"
                        : "muted";

                return (
                  <MobileEmployeeCard
                    key={`mob-lv-${row.id}-${row.submit}-${idx}`}
                    selectable
                    selected={isSelected}
                    onToggleSelect={() => toggleSelectRow(row.id)}
                    selectAriaLabel={`Select ${row.name}`}
                    eyebrow={row.role || "Staff"}
                    status={{ label: statusLabel, tone: statusTone }}
                    title={row.name}
                    subtitle={[row.dept, row.type].filter(Boolean).join(" · ")}
                    metaLine={`${row.period}${row.submit ? ` · Submitted ${row.submit}` : ""}`}
                    chips={[
                      { label: row.id, tone: "neutral" },
                      { label: row.type, tone: "sage" },
                      ...(row.duration ? [{ label: row.duration, tone: "neutral" as const }] : []),
                    ]}
                    avatarSrc={row.avatar}
                    avatarAlt={row.name}
                    avatarFallback={row.name}
                    onCardClick={() => handleOpenReview(row)}
                    expandAriaLabel={`Show leave details for ${row.name}`}
                    specs={[
                      { label: "Leave Type", value: row.type },
                      { label: "Duration", value: row.duration || "—" },
                      { label: "Dates", value: row.period, fullWidth: true },
                      { label: "Submitted On", value: row.submit || "—" },
                      { label: "Department", value: row.dept || "—" },
                    ]}
                    note={row.adminComment || row.reason || undefined}
                    actionsSlot={
                      <>
                        <button
                          type="button"
                          onClick={() => handleOpenReview(row)}
                          className="h-9 px-3.5 rounded-xl bg-white hover:bg-[#F7F9F8] text-[#203430] text-xs font-semibold border border-[#DCE2E0] cursor-pointer whitespace-nowrap"
                        >
                          View Details
                        </button>
                        {row.status === "Pending" && canApproveLeave && !ownRow && (
                          <button
                            type="button"
                            onClick={() => handleOpenReview(row)}
                            className="h-9 px-3.5 rounded-xl bg-[#0E4D41] hover:bg-[#0B3C32] text-white text-xs font-semibold cursor-pointer border-none whitespace-nowrap"
                          >
                            Review Request
                          </button>
                        )}
                        {row.status === "Pending" && ownRow && (
                          <button
                            type="button"
                            onClick={() => handleWithdrawLeave(row)}
                            className="h-9 px-3.5 rounded-xl bg-white hover:bg-[#F7F9F8] text-[#475569] hover:text-[#203430] border border-[#DCE2E0] text-xs font-semibold cursor-pointer whitespace-nowrap"
                          >
                            Withdraw Request
                          </button>
                        )}
                      </>
                    }
                  />
                );
              })
            ) : (
              <div className="py-10 px-4 text-center text-[#63716E] bg-white rounded-2xl border border-[#EBECEB] space-y-2">
                <CalendarIcon className="h-7 w-7 mx-auto text-[#A4ACAB]" />
                <p className="text-[12.5px] font-bold text-[#203430]">No leave requests found</p>
                <p className="text-[11px] text-[#63716E]">
                  {searchQuery || statusFilter !== "All" || typeFilter !== "All" || selectedDonutType
                    ? "Try adjusting your search or filter criteria."
                    : "Leave submissions and approvals will appear here."}
                </p>
                {(searchQuery || statusFilter !== "All" || typeFilter !== "All" || selectedDonutType) && (
                  <button
                    type="button"
                    onClick={() => {
                      setSearchQuery("");
                      setStatusFilter("All");
                      setTypeFilter("All");
                      setSelectedDonutType(null);
                      setCurrentPage(1);
                    }}
                    className="h-8 px-3 rounded-lg bg-white border border-[#DCE2E0] hover:bg-[#F7F9F8] text-[#203430] text-[11px] font-semibold cursor-pointer"
                  >
                    Reset Filters
                  </button>
                )}
              </div>
            )}
          </div>

          {/* Desktop Table Container */}
          <div className="hidden sm:block flex-1 overflow-x-auto min-h-0">
            <table className="w-full border-collapse text-left min-w-[950px]">
              <thead>
                <tr className="bg-[#F7F7F7] border-b border-[#EBECEB] text-[10px] font-medium text-[#63716E]">
                  <th className="py-3 px-4 w-10">
                    <input
                      type="checkbox"
                      checked={
                        paginatedActivities.length > 0 &&
                        selectedRows.length === paginatedActivities.length
                      }
                      onChange={toggleSelectAll}
                      className="h-4 w-4 rounded border-[#CBD5E1] accent-[#0E4D41] focus:ring-[#0E4D41]/25 cursor-pointer"
                    />
                  </th>
                  <th
                    className="py-3 px-3 cursor-pointer select-none hover:text-[#203430]"
                    onClick={() => handleSort("name")}
                  >
                    <div className="flex items-center gap-1">
                      <span>Name</span>
                      <ArrowUpDown className="h-3 w-3" />
                    </div>
                  </th>
                  <th
                    className="py-3 px-3 cursor-pointer select-none hover:text-[#203430]"
                    onClick={() => handleSort("role")}
                  >
                    <div className="flex items-center gap-1">
                      <span>Job Title</span>
                      <ArrowUpDown className="h-3 w-3" />
                    </div>
                  </th>
                  <th
                    className="py-3 px-3 cursor-pointer select-none hover:text-[#203430]"
                    onClick={() => handleSort("type")}
                  >
                    <div className="flex items-center gap-1">
                      <span>Type</span>
                      <ArrowUpDown className="h-3 w-3" />
                    </div>
                  </th>
                  <th
                    className="py-3 px-3 cursor-pointer select-none hover:text-[#203430]"
                    onClick={() => handleSort("submit")}
                  >
                    <div className="flex items-center gap-1">
                      <span>Submit Date</span>
                      <ArrowUpDown className="h-3 w-3" />
                    </div>
                  </th>
                  <th
                    className="py-3 px-3 cursor-pointer select-none hover:text-[#203430]"
                    onClick={() => handleSort("period")}
                  >
                    <div className="flex items-center gap-1">
                      <span>Period</span>
                      <ArrowUpDown className="h-3 w-3" />
                    </div>
                  </th>
                  <th
                    className="py-3 px-3 cursor-pointer select-none hover:text-[#203430]"
                    onClick={() => handleSort("duration")}
                  >
                    <div className="flex items-center gap-1">
                      <span>Duration</span>
                      <ArrowUpDown className="h-3 w-3" />
                    </div>
                  </th>
                  <th
                    className="py-3 px-3 cursor-pointer select-none hover:text-[#203430]"
                    onClick={() => handleSort("reason")}
                  >
                    <div className="flex items-center gap-1">
                      <span>Reason</span>
                      <ArrowUpDown className="h-3 w-3" />
                    </div>
                  </th>
                  <th
                    className="py-3 px-3.5 text-left cursor-pointer select-none hover:text-[#203430]"
                    onClick={() => handleSort("status")}
                  >
                    <div className="flex items-center gap-1">
                      <span>Status</span>
                      <ArrowUpDown className="h-3 w-3" />
                    </div>
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#EBECEB] text-[11px] text-[#203430]">
                {paginatedActivities.length > 0 ? (
                  paginatedActivities.map((row, idx) => {
                    const isSelected = selectedRows.includes(row.id);
                    return (
                      <tr
                        key={`${row.id}-${row.submit}-${row.period}-${idx}`}
                        onClick={() => handleOpenReview(row)}
                        className={cn(
                          "hover:bg-[#F8FCF3]/70 transition-colors cursor-pointer",
                          isSelected && "bg-[#F8FCF3]"
                        )}
                      >
                        {/* Checkbox */}
                        <td
                          className="py-3 px-4"
                          onClick={(e) => {
                            e.stopPropagation();
                            toggleSelectRow(row.id);
                          }}
                        >
                          <input
                            type="checkbox"
                            checked={isSelected}
                            onChange={() => toggleSelectRow(row.id)}
                            className="h-4 w-4 rounded border-[#CBD5E1] accent-[#0E4D41] focus:ring-[#0E4D41]/25 cursor-pointer"
                          />
                        </td>

                        {/* Employee Name & ID */}
                        <td className="py-3 px-3">
                          <div className="flex items-center gap-2.5">
                            <img
                              src={row.avatar}
                              alt={row.name}
                              className="h-7 w-7 rounded-full object-cover shrink-0 border border-[#35BFA3]/20"
                            />
                            <div>
                              <p className="font-bold text-[#203430] leading-[130%]">
                                {row.name}
                              </p>
                              <p className="text-[10px] text-[#63716E]">
                                {row.id}
                              </p>
                            </div>
                          </div>
                        </td>

                        {/* Job Title & Department */}
                        <td className="py-3 px-3">
                          <div>
                            <p className="font-medium text-[#203430]">
                              {row.role}
                            </p>
                            <p className="text-[10px] text-[#63716E]">
                              {row.dept}
                            </p>
                          </div>
                        </td>

                        {/* Leave Type */}
                        <td className="py-3 px-3 font-medium">
                          {row.type}
                        </td>

                        {/* Submit Date */}
                        <td className="py-3 px-3 text-[#63716E]">
                          {row.submit}
                        </td>

                        {/* Period */}
                        <td className="py-3 px-3 font-medium">
                          {row.period}
                        </td>

                        {/* Duration */}
                        <td className="py-3 px-3 font-bold text-[#0E4D41]">
                          {row.duration}
                        </td>

                        {/* Reason (subtle grey pill container) */}
                        <td className="py-3 px-3">
                          <span className="bg-[#F7F7F7] px-2 py-0.5 rounded text-[11px] text-[#203430] max-w-[160px] truncate block">
                            {row.reason ? row.reason : "—"}
                          </span>
                        </td>

                        {/* Status / Inline Actions */}
                        <td
                          className="py-3 px-3.5 text-left"
                          onClick={(e) => e.stopPropagation()}
                        >
                          {row.status === "Approved" && (
                            <span className="h-[22px] px-2.5 bg-[#35BFA3] text-white rounded-full text-[10.5px] font-semibold leading-none inline-flex items-center justify-center whitespace-nowrap">
                              Approved
                            </span>
                          )}

                          {row.status === "Rejected" && (
                            <span className="h-[22px] px-2.5 bg-[#F1F5F9] text-[#475569] border border-[#DCE2E0] rounded-full text-[10.5px] font-semibold leading-none inline-flex items-center justify-center whitespace-nowrap">
                              Rejected
                            </span>
                          )}

                          {row.status === "Cancelled" && (
                            <span className="h-[22px] px-2.5 bg-[#F1F5F9] text-[#475569] border border-[#DCE2E0] rounded-full text-[10.5px] font-semibold leading-none inline-flex items-center justify-center whitespace-nowrap">
                              Withdrawn
                            </span>
                          )}

                          {row.status === "Pending" && canApproveLeave && !isOwnRow(row) && (
                            <div className="inline-flex items-center gap-1.5">
                              {/* Approve Button */}
                              <button
                                type="button"
                                onClick={() => handleOpenReview(row)}
                                className="h-[22px] px-2.5 bg-[#0E4D41] hover:bg-[#0B3C32] text-white rounded-full text-[10.5px] font-semibold leading-none inline-flex items-center gap-1 transition-colors cursor-pointer whitespace-nowrap"
                                title="Review and approve"
                              >
                                <CheckCircle className="h-3 w-3 text-white shrink-0" />
                                <span>Review</span>
                              </button>

                              {/* Reject Button */}
                              <button
                                type="button"
                                onClick={() => handleOpenReview(row)}
                                className="h-[22px] w-[22px] bg-white hover:bg-[#F7F7F7] text-[#5E706C] hover:text-[#203430] border border-[#DCE2E0] rounded-full inline-flex items-center justify-center transition-colors cursor-pointer shrink-0"
                                title="Review and reject"
                              >
                                <X className="h-3 w-3" />
                              </button>
                            </div>
                          )}
                          {row.status === "Pending" && isOwnRow(row) && (
                            <div className="inline-flex items-center gap-1.5">
                              <span className="h-[22px] px-2.5 bg-[#E4F2D3] text-[#0E4D41] rounded-full text-[10.5px] font-semibold leading-none inline-flex items-center justify-center whitespace-nowrap">
                                Pending
                              </span>
                              <button
                                type="button"
                                onClick={() => handleWithdrawLeave(row)}
                                className="h-[22px] px-2.5 bg-white hover:bg-[#F7F7F7] text-[#475569] hover:text-[#203430] border border-[#DCE2E0] rounded-full text-[10.5px] font-semibold leading-none inline-flex items-center justify-center transition-colors cursor-pointer whitespace-nowrap"
                                title="Withdraw pending leave request"
                              >
                                Withdraw
                              </button>
                            </div>
                          )}
                          {row.status === "Pending" && !canApproveLeave && !isOwnRow(row) && (
                            <span className="h-[22px] px-2.5 bg-[#E4F2D3] text-[#0E4D41] rounded-full text-[10.5px] font-semibold leading-none inline-flex items-center justify-center whitespace-nowrap">
                              Pending
                            </span>
                          )}
                        </td>
                      </tr>
                    );
                  })
                ) : (
                  <tr>
                    <td colSpan={9} className="py-12 text-center text-[#63716E]">
                      <CalendarIcon className="h-8 w-8 mx-auto text-[#A4ACAB] mb-2" />
                      <p className="text-[13px] font-bold text-[#203430]">
                        No leave requests found
                      </p>
                      <p className="text-[11px] mt-0.5">
                        Try adjusting your search criteria or filter options.
                      </p>
                      {(searchQuery || statusFilter !== "All" || typeFilter !== "All" || selectedDonutType) && (
                        <button
                          type="button"
                          onClick={() => {
                            setSearchQuery("");
                            setStatusFilter("All");
                            setTypeFilter("All");
                            setSelectedDonutType(null);
                            setCurrentPage(1);
                          }}
                          className="mt-3 h-8 px-3 rounded-lg bg-white border border-[#DCE2E0] hover:bg-[#F7F9F8] text-[#203430] text-[11px] font-semibold cursor-pointer"
                        >
                          Reset Filters
                        </button>
                      )}
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>

          {/* Table Footer with Pagination Controls */}
          <div className="p-4 border-t border-[#EBECEB] flex flex-col sm:flex-row items-center justify-between gap-3 text-xs text-[#757575] bg-white">
            <div className="flex items-center gap-2">
              <span>Show</span>
              <select
                value={pageSize}
                onChange={(e) => {
                  setPageSize(Number(e.target.value));
                  setCurrentPage(1);
                }}
                className="bg-[#F7F7F7] border border-[#EBECEB] rounded-[8px] px-2 py-1 text-xs font-medium text-[#203430] cursor-pointer"
              >
                <option value={10}>10</option>
                <option value={20}>20</option>
                <option value={50}>50</option>
              </select>
              <span>of {sortedActivities.length > 0 ? sortedActivities.length : 102} results</span>
            </div>

            {/* Pagination Buttons */}
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                disabled={currentPage === 1}
                onClick={() => setCurrentPage((p) => Math.max(1, p - 1))}
                className="h-7 w-7 rounded-[8px] bg-[#F5F5F5] hover:bg-[#E5E6E6] text-[#203430] disabled:opacity-40 disabled:cursor-not-allowed flex items-center justify-center cursor-pointer transition-colors"
              >
                <ChevronLeft className="h-4 w-4" />
              </button>

              {Array.from({ length: Math.min(3, totalPages) }, (_, i) => i + 1).map(
                (p) => (
                  <button
                    key={p}
                    type="button"
                    onClick={() => setCurrentPage(p)}
                    className={cn(
                      "h-7 w-7 rounded-[8px] text-xs font-medium transition-colors cursor-pointer",
                      currentPage === p
                        ? "bg-[#0E4D41] text-white font-bold"
                        : "bg-[#F7F7F7] hover:bg-[#E5E6E6] text-[#203430]"
                    )}
                  >
                    {p}
                  </button>
                )
              )}

              {totalPages > 3 && (
                <>
                  <span className="px-1 text-[#757575]">...</span>
                  <button
                    type="button"
                    onClick={() => setCurrentPage(totalPages)}
                    className={cn(
                      "h-7 w-7 rounded-[8px] text-xs font-medium transition-colors cursor-pointer",
                      currentPage === totalPages
                        ? "bg-[#0E4D41] text-white font-bold"
                        : "bg-[#F7F7F7] hover:bg-[#E5E6E6] text-[#203430]"
                    )}
                  >
                    {totalPages}
                  </button>
                </>
              )}

              <button
                type="button"
                disabled={currentPage === totalPages}
                onClick={() => setCurrentPage((p) => Math.min(totalPages, p + 1))}
                className="h-7 w-7 rounded-[8px] bg-[#F7F7F7] hover:bg-[#E5E6E6] text-[#203430] disabled:opacity-40 disabled:cursor-not-allowed flex items-center justify-center cursor-pointer transition-colors"
              >
                <ChevronRight className="h-4 w-4" />
              </button>
            </div>
          </div>
        </Card>
      </div>

      {/* =========================================================================
          MODALS & DIALOGS
          ========================================================================= */}
      {/* 1. Leave Request Review Modal (Admin View) */}
      <LeaveReviewModal
        isOpen={isReviewModalOpen}
        onClose={() => setIsReviewModalOpen(false)}
        record={selectedLeaveForReview}
        onApprove={async (updated, remark) => {
          if (isApiMode && activeOrgId) {
            const meta = updated as LeaveActivityItem & { apiId?: string; apiVersion?: number };
            if (meta.apiId && meta.apiVersion !== undefined) {
              try {
                await decideLeaveRequest(activeOrgId, meta.apiId, meta.apiVersion, {
                  decision: "approve",
                  note: remark || "Approved",
                });
                if (user?.id) {
                  await queryClient.invalidateQueries({
                    queryKey: queryKeys.orgScope(activeOrgId, user.id),
                  });
                }
                showToast(`Approved leave request for ${updated.name}!`);
              } catch (err) {
                showToast(err instanceof ApiError ? err.message : "Could not approve request.");
              }
              return;
            }
          }
          showToast(`Approved leave request for ${updated.name}!`);
        }}
        onReject={async (updated, remark) => {
          if (isApiMode && activeOrgId) {
            const meta = updated as LeaveActivityItem & { apiId?: string; apiVersion?: number };
            if (meta.apiId && meta.apiVersion !== undefined) {
              try {
                await decideLeaveRequest(activeOrgId, meta.apiId, meta.apiVersion, {
                  decision: "reject",
                  note: remark,
                });
                if (user?.id) {
                  await queryClient.invalidateQueries({
                    queryKey: queryKeys.orgScope(activeOrgId, user.id),
                  });
                }
                showToast(`Rejected leave request for ${updated.name}.`);
              } catch (err) {
                showToast(err instanceof ApiError ? err.message : "Could not reject request.");
              }
              return;
            }
          }
          showToast(`Rejected leave request for ${updated.name}.`);
        }}
        onWithdraw={handleWithdrawLeave}
      />

      {/* 2. Custom Date Range Modal for Reporting Period (Apply Leave is global) */}
      <CustomDateRangeModal
        isOpen={isCustomRangeModalOpen}
        onClose={() => setIsCustomRangeModalOpen(false)}
        onApply={(start, end) => {
          setOverviewPeriod(`Custom (${start.slice(5)} to ${end.slice(5)})`);
          showToast(`Reporting period set to custom range`);
        }}
      />

      {/* Slim Anchored Mobile Action Bar */}
      {canAddLeave && (
        <MobileQuickActionBar
          actions={[
            {
              id: "apply-leave",
              label: canManageLeave ? "Add Leave" : "Apply Leave",
              icon: <Plus className="h-3.5 w-3.5" />,
              onClick: handleOpenAddLeaveModal,
              variant: "forest",
            },
            {
              id: "pending-filter",
              label: statusFilter === "Pending" ? "All Requests" : "Pending",
              icon: <Clock className="h-3.5 w-3.5" />,
              badge: activities.filter((a) => a.status === "Pending").length,
              onClick: () => {
                setStatusFilter((prev) => (prev === "Pending" ? "All" : "Pending"));
                setCurrentPage(1);
                document
                  .getElementById("leave-activity-section")
                  ?.scrollIntoView({ behavior: "smooth" });
              },
              variant: "neutral",
            },
          ]}
        />
      )}
    </AppLayout>
  );
}
