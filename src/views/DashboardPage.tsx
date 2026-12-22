import * as React from "react";
import { AppLayout } from "../components/layout/AppLayout";
import { getCollection, saveCollection, initialEmployees } from "../lib/db";
import { getExpiringContracts } from "../lib/policyRules";
import { Card, StatSummaryCard, StatSummaryGrid } from "../components/ui/LayoutAddons";
import { TOP_STAT_TONE_SEQUENCE } from "../lib/topStatConfig";
import { CardActionMenu } from "../components/ui/CardActionMenu";
import {
  MobileEmployeeCard,
  MobileCardStatusTone,
  MobileCardHighlightTone,
} from "../components/ui/MobileEmployeeCard";
import {
  Calendar as CalendarIcon,
  MoreHorizontal,
  ChevronLeft,
  ChevronRight,
  ChevronDown,
  Clock,
  ArrowUpRight,
  Star,
  ArrowUpDown,
  Plus,
  CheckCircle2,
  AlertCircle,
  Users,
  FileText,
  RefreshCw,
  X,
  Check,
  LogIn,
  LogOut,
  RotateCcw,
  ShieldCheck,
  Wallet,
  CalendarPlus,
  Cake,
  Globe,
  Sparkles,
  CalendarDays,
} from "lucide-react";
import {
  AreaChart,
  Area,
  XAxis,
  YAxis,
  ResponsiveContainer,
} from "recharts";
import { cn } from "../lib/utils";
import { useNavigate } from "react-router-dom";
import { TeamHubDatePicker } from "../components/ui/DatePicker";
import { useAuth } from "../context/AuthContext";
import { useGlobalModals } from "../context/GlobalModalsContext";
import { useLiveTimeCollabData } from "../hooks/useLiveTimeCollabData";
import { filterByRoleScope, ROLE_IDENTITY } from "../lib/roleScope";
import { RoleScopeBanner } from "../components/auth/RoleScopeBanner";
import {
  AttendanceRecord,
  LeaveActivityItem,
  initialAttendance,
  initialLeaves,
} from "../lib/db";
import { LeaveReviewModal } from "../components/leave/LeaveReviewModal";
import { AttendanceCorrectionModal } from "../components/attendance/AttendanceCorrectionModal";
import { MobileQuickActionBar, MobileQuickAction } from "../components/layout/MobileQuickActionBar";
import {
  ScheduleEventItem,
  getCompanyUpcomingMilestones,
  sortUpcomingScheduleEvents,
} from "../lib/scheduleMilestones";

// Days of week for Heatmap
const heatmapDays = ["Mon", "Tue", "Wed", "Thu", "Fri"];

const satisfactionSub = [
  { label: "Compensation & Benefits", score: "4.5/5", percentage: 78 },
  { label: "Work Culture", score: "4.3/5", percentage: 74 },
  { label: "Work-Life Balance", score: "4.1/5", percentage: 71 },
  { label: "Career Growth Opportunities", score: "3.9/5", percentage: 68 },
];

// Heatmap Matrix Generator based on timeframe filter
const getAttendanceHeatmap = (timeframe: string) => {
  if (timeframe === "This Week") {
    return [
      { time: "8:00 AM", cells: ["#0E4D41", "#35BFA3", "#0E4D41", "#35BFA3", "#0E4D41"] },
      { time: "8:30 AM", cells: ["#35BFA3", "#35BFA3", "#E4F2D3", "#0E4D41", "#35BFA3"] },
      { time: "9:00 AM", cells: ["#E4F2D3", "#35BFA3", "#E4F2D3", "#35BFA3", "#E4F2D3"] },
      { time: "9:30 AM", cells: ["#E4F2D3", "#E4F2D3", "#F7F7F7", "#E4F2D3", "#F7F7F7"] },
      { time: "10:00 AM", cells: ["#F7F7F7", "#E4F2D3", "#F7F7F7", "#F7F7F7", "#F7F7F7"] },
      { time: "10:30 AM", cells: ["#F7F7F7", "#F7F7F7", "#F7F7F7", "#F7F7F7", "#F7F7F7"] },
    ];
  }
  if (timeframe === "Last Month") {
    return [
      { time: "8:00 AM", cells: ["#0E4D41", "#0E4D41", "#35BFA3", "#0E4D41", "#0E4D41"] },
      { time: "8:30 AM", cells: ["#0E4D41", "#35BFA3", "#35BFA3", "#35BFA3", "#0E4D41"] },
      { time: "9:00 AM", cells: ["#35BFA3", "#35BFA3", "#35BFA3", "#35BFA3", "#35BFA3"] },
      { time: "9:30 AM", cells: ["#E4F2D3", "#E4F2D3", "#E4F2D3", "#E4F2D3", "#E4F2D3"] },
      { time: "10:00 AM", cells: ["#E4F2D3", "#F7F7F7", "#E4F2D3", "#F7F7F7", "#E4F2D3"] },
      { time: "10:30 AM", cells: ["#F7F7F7", "#F7F7F7", "#F7F7F7", "#F7F7F7", "#F7F7F7"] },
    ];
  }
  // Default: This Month
  return [
    { time: "8:00 AM", cells: ["#0E4D41", "#0E4D41", "#0E4D41", "#0E4D41", "#0E4D41"] },
    { time: "8:30 AM", cells: ["#E4F2D3", "#35BFA3", "#0E4D41", "#0E4D41", "#0E4D41"] },
    { time: "9:00 AM", cells: ["#E4F2D3", "#35BFA3", "#0E4D41", "#35BFA3", "#35BFA3"] },
    { time: "9:30 AM", cells: ["#E4F2D3", "#E4F2D3", "#35BFA3", "#E4F2D3", "#E4F2D3"] },
    { time: "10:00 AM", cells: ["#F7F7F7", "#E4F2D3", "#E4F2D3", "#E4F2D3", "#F7F7F7"] },
    { time: "10:30 AM", cells: ["#F7F7F7", "#F7F7F7", "#E4F2D3", "#F7F7F7", "#F7F7F7"] },
  ];
};

// Team performance datasets per timeframe selector
const getTeamPerfData = (timeframe: string) => {
  if (timeframe === "This Year") {
    return [
      { name: "Q1", value: 68 },
      { name: "Q2", value: 82 },
      { name: "Q3", value: 91.5 },
      { name: "Q4", value: 88 },
    ];
  }
  if (timeframe === "Last 30 Days") {
    return [
      { name: "W1", value: 75 },
      { name: "W2", value: 82 },
      { name: "W3", value: 88 },
      { name: "W4", value: 95.2 },
    ];
  }
  // Default: Last 6 Months
  return [
    { name: "Jan", value: 50 },
    { name: "Feb", value: 60 },
    { name: "Mar", value: 65 },
    { name: "Apr", value: 85 },
    { name: "May", value: 95.2 },
    { name: "Jun", value: 78 },
  ];
};

export default function DashboardPage() {
  const navigate = useNavigate();
  const { user, canAccessNav, canView, canManage, canApprove } = useAuth();
  const { openApplyLeave, openFixPunch, openAddTask } = useGlobalModals();
  const liveData = useLiveTimeCollabData();
  const roleId = user?.roleId ?? "hr_manager";
  const selfIdentity = ROLE_IDENTITY[roleId];
  const selfId = selfIdentity.employeeId || "EMP-0234";
  const selfName = user?.name || selfIdentity.employeeName;

  const [toastState, setToastState] = React.useState<{
    message: string;
    onUndo?: () => void;
  } | null>(null);
  const toastTimerRef = React.useRef<number | null>(null);
  const showToast = React.useCallback((message: string, onUndo?: () => void) => {
    if (toastTimerRef.current) window.clearTimeout(toastTimerRef.current);
    setToastState({ message, onUndo });
    toastTimerRef.current = window.setTimeout(() => {
      setToastState(null);
      toastTimerRef.current = null;
    }, onUndo ? 6000 : 3500);
  }, []);
  React.useEffect(() => {
    return () => {
      if (toastTimerRef.current) window.clearTimeout(toastTimerRef.current);
    };
  }, []);

  // Self-service live clock-in state & modals (for roles with attendance/leave access)
  const punchStorageKey = `db_live_punch_${selfId}`;
  const [livePunch, setLivePunch] = React.useState<{
    isClockedIn: boolean;
    clockInTime: string | null;
    clockOutTime: string | null;
  }>(() => {
    try {
      const raw = localStorage.getItem(punchStorageKey);
      if (raw) return JSON.parse(raw);
    } catch {
      // ignore
    }
    return { isClockedIn: false, clockInTime: null, clockOutTime: null };
  });

  React.useEffect(() => {
    try {
      const raw = localStorage.getItem(punchStorageKey);
      if (raw) {
        setLivePunch(JSON.parse(raw));
      } else {
        setLivePunch({ isClockedIn: false, clockInTime: null, clockOutTime: null });
      }
    } catch {
      setLivePunch({ isClockedIn: false, clockInTime: null, clockOutTime: null });
    }
  }, [punchStorageKey]);

  const [selectedLeaveReview, setSelectedLeaveReview] = React.useState<LeaveActivityItem | null>(null);
  const [isLeaveReviewOpen, setIsLeaveReviewOpen] = React.useState(false);
  const [selectedTeamFixRecord, setSelectedTeamFixRecord] = React.useState<AttendanceRecord | null>(null);
  const [isTeamFixOpen, setIsTeamFixOpen] = React.useState(false);

  // Active Popovers for '...' buttons
  const [activeMenu, setActiveMenu] = React.useState<string | null>(null);

  // Timeframe Selectors
  const [attendanceTimeframe, setAttendanceTimeframe] = React.useState("This Month");
  const [showAttendanceTimeframeMenu, setShowAttendanceTimeframeMenu] = React.useState(false);

  const [teamPerfTimeframe, setTeamPerfTimeframe] = React.useState("Last 6 Months");
  const [showTeamPerfTimeframeMenu, setShowTeamPerfTimeframeMenu] = React.useState(false);

  const [empAttendanceTimeframe, setEmpAttendanceTimeframe] = React.useState("This Month");
  const [showEmpAttendanceMenu, setShowEmpAttendanceMenu] = React.useState(false);

  // Calendar & Schedule Month & Day Selection
  const nowDate = React.useMemo(() => new Date(), []);
  const [calendarYear, setCalendarYear] = React.useState(
    import.meta.env.VITE_DEMO_MODE === "false" ? nowDate.getFullYear() : 2035
  );
  const [calendarMonth, setCalendarMonth] = React.useState(
    import.meta.env.VITE_DEMO_MODE === "false" ? nowDate.getMonth() : 5
  ); // 0 = Jan, 5 = June
  const [showMonthMenu, setShowMonthMenu] = React.useState(false);
  const [selectedDay, setSelectedDay] = React.useState(
    import.meta.env.VITE_DEMO_MODE === "false" ? nowDate.getDate() : 20
  );
  const [scheduleTab, setScheduleTab] = React.useState<"schedule" | "upcoming">("schedule");

  const MONTH_NAMES = [
    "January", "February", "March", "April", "May", "June",
    "July", "August", "September", "October", "November", "December"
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

  // DB State collections (raw) — then role-scoped below
  const [schedulesList, setSchedulesList] = React.useState<any[]>([]);
  const [employeesRaw, setEmployeesList] = React.useState<any[]>([]);
  const [attendanceRaw, setAttendance] = React.useState<any[]>([]);
  const [leavesRaw, setLeavesList] = React.useState<any[]>([]);
  const [applicantsList, setApplicantsList] = React.useState<any[]>([]);
  const [tasks, setTasks] = React.useState<any[]>([]);
  const [activities, setActivities] = React.useState<any[]>([]);
  const [satisfactionData, setSatisfactionData] = React.useState<any[]>([]);

  const employeesList = React.useMemo(
    () =>
      liveData.isApiMode
        ? employeesRaw
        : user && canView("employees")
          ? filterByRoleScope(employeesRaw, user.roleId, "employees")
          : user
            ? []
            : employeesRaw,
    [liveData.isApiMode, employeesRaw, user, canView]
  );
  const attendance = React.useMemo(
    () =>
      liveData.isApiMode
        ? attendanceRaw
        : user && canView("attendance")
          ? filterByRoleScope(attendanceRaw, user.roleId, "attendance")
          : user
            ? []
            : attendanceRaw,
    [liveData.isApiMode, attendanceRaw, user, canView]
  );
  const leavesList = React.useMemo(
    () =>
      liveData.isApiMode
        ? leavesRaw
        : user && canView("leave")
          ? filterByRoleScope(leavesRaw, user.roleId, "leave")
          : user
            ? []
            : leavesRaw,
    [liveData.isApiMode, leavesRaw, user, canView]
  );

  // Add event form modal inside card
  const [showAddEvent, setShowAddEvent] = React.useState(false);
  const [newEventTitle, setNewEventTitle] = React.useState("");
  const [newEventCategory, setNewEventCategory] = React.useState("Employee Development");
  const [newEventLocation, setNewEventLocation] = React.useState("Remote / Zoom");
  const [newEventTime, setNewEventTime] = React.useState("11:00 AM");

  // Table Pagination State for Employee Attendance
  const [attendancePage, setAttendancePage] = React.useState(1);
  const pageSize = 5;

  // Load real data from DB
  const loadDashboardData = React.useCallback(() => {
    if (liveData.isApiMode) return;
    const emps = getCollection<any[]>("db_employees", []);
    const atts = getCollection<any[]>("db_attendance", initialAttendance);
    const leaves = getCollection<any[]>("db_leaves", initialLeaves);
    const schedulesFromDb = getCollection<any[]>("db_schedules", []);
    const tasksFromDb = getCollection<any[]>("db_tasks", []);
    const activitiesFromDb = getCollection<any[]>("db_activities", []);
    const applicantsFromDb = getCollection<any[]>("db_applicants", []);
    const satisfactionFromDb = getCollection<any[]>("db_satisfaction", []);

    setEmployeesList(emps);
    setAttendance(atts);
    setLeavesList(leaves);
    setApplicantsList(applicantsFromDb);
    setSchedulesList(schedulesFromDb);
    setTasks(tasksFromDb);
    setActivities(activitiesFromDb);
    setSatisfactionData(satisfactionFromDb);
  }, [liveData.isApiMode]);

  React.useEffect(() => {
    if (!liveData.isApiMode) return;
    setEmployeesList(liveData.employees);
    setAttendance(liveData.attendance);
    setLeavesList(liveData.leaves);
    setSchedulesList(liveData.schedules);
    setTasks(liveData.tasks);
    setApplicantsList([]);
    setActivities([]);
    setSatisfactionData([]);
  }, [liveData.isApiMode, liveData.employees, liveData.attendance, liveData.leaves, liveData.schedules, liveData.tasks]);

  React.useEffect(() => {
    loadDashboardData();
    window.addEventListener("db_updated", loadDashboardData);
    window.addEventListener("storage", loadDashboardData);
    return () => {
      window.removeEventListener("db_updated", loadDashboardData);
      window.removeEventListener("storage", loadDashboardData);
    };
  }, [loadDashboardData]);

  // Derived Real Statistics
  const employeesCount = employeesList.length;

  const onTimeOrLateCount = attendance.filter(
    (a) => a.status === "On-Time" || a.status === "Late"
  ).length;
  const overallAttendanceVal = attendance.length
    ? Math.round((onTimeOrLateCount / attendance.length) * 100)
    : 0;

  const pendingLeavesCount = leavesList.filter((l) => l.status === "Pending").length;
  const applicantsCount = applicantsList.length;

  // Self-service & review queues
  const isOwnRecord = React.useCallback(
    (rec: { id?: string; name?: string; isSelf?: boolean }) =>
      liveData.isApiMode
        ? Boolean(rec.isSelf)
        : rec.id === selfId ||
          (rec.name || "").trim().toLowerCase() === selfName.toLowerCase(),
    [liveData.isApiMode, selfId, selfName]
  );

  const myOwnAttendance = React.useMemo(
    () => attendanceRaw.filter((a) => isOwnRecord(a)),
    [attendanceRaw, isOwnRecord]
  );

  const myPendingLeaves = React.useMemo(
    () => leavesRaw.filter((l) => l.status === "Pending" && isOwnRecord(l)),
    [leavesRaw, isOwnRecord]
  );

  const myPendingFixes = React.useMemo(
    () => attendanceRaw.filter((a) => a.forwardedStatus === "Pending" && isOwnRecord(a)),
    [attendanceRaw, isOwnRecord]
  );

  const teamPendingLeaves = React.useMemo(
    () =>
      canApprove("leave")
        ? leavesList.filter((l) => l.status === "Pending" && !isOwnRecord(l))
        : [],
    [canApprove, leavesList, isOwnRecord]
  );

  const teamPendingFixes = React.useMemo(
    () =>
      canApprove("attendance")
        ? attendance.filter((a) => a.forwardedStatus === "Pending" && !isOwnRecord(a))
        : [],
    [canApprove, attendance, isOwnRecord]
  );

  const totalPendingApprovalsCount = teamPendingLeaves.length + teamPendingFixes.length;

  const handleTogglePunch = React.useCallback(() => {
    const nowTime = new Date().toLocaleTimeString([], {
      hour: "2-digit",
      minute: "2-digit",
    });
    if (liveData.isApiMode) {
      const nextKind = !livePunch.isClockedIn ? "check_in" : "check_out";
      liveData
        .recordLivePunch(nextKind)
        .then(() => {
          const nextPunch = !livePunch.isClockedIn
            ? { isClockedIn: true, clockInTime: nowTime, clockOutTime: null }
            : { isClockedIn: false, clockInTime: livePunch.clockInTime, clockOutTime: nowTime };
          setLivePunch(nextPunch);
          showToast(
            !livePunch.isClockedIn ? `Clocked in at ${nowTime}` : `Clocked out at ${nowTime}`
          );
        })
        .catch(() => showToast("Failed to record punch"));
      return;
    }
    const todayStr = "20 Jun 2035";
    const fullAtt = getCollection<AttendanceRecord[]>("db_attendance", initialAttendance);

    if (!livePunch.isClockedIn) {
      const nextPunch = {
        isClockedIn: true,
        clockInTime: nowTime,
        clockOutTime: null,
      };
      setLivePunch(nextPunch);
      localStorage.setItem(punchStorageKey, JSON.stringify(nextPunch));

      const existingIdx = fullAtt.findIndex(
        (r) => isOwnRecord(r) && r.date === todayStr
      );
      let updatedAtt: AttendanceRecord[];
      if (existingIdx >= 0) {
        updatedAtt = fullAtt.map((r, idx) =>
          idx === existingIdx ? { ...r, in: nowTime, status: "On-Time" } : r
        );
      } else {
        const selfEmp = employeesRaw.find((e) => isOwnRecord(e));
        const newRec: AttendanceRecord = {
          id: selfId,
          name: selfName,
          role: selfEmp?.role || user?.roleLabel || "Team Member",
          subRole: selfEmp?.dept || selfIdentity.deptHint || "Operations",
          dept: selfEmp?.dept || selfIdentity.deptHint || "Operations",
          date: todayStr,
          model: selfEmp?.model || "Hybrid",
          in: nowTime,
          out: "—",
          duration: "Active shift",
          overtime: "—",
          status: "On-Time",
          avatar:
            selfEmp?.avatar ||
            user?.avatar ||
            "https://images.unsplash.com/photo-1544005313-94ddf0286df2?auto=format&fit=facearea&facepad=2&w=100&h=100&q=80",
          correctionRequestsThisMonth: 0,
          comment: "",
          forwardedTo: "",
          forwardedStatus: "None",
          hrApprovalStatus: "None",
        };
        updatedAtt = [newRec, ...fullAtt];
      }
      saveCollection("db_attendance", updatedAtt);
      setAttendance(updatedAtt);
      showToast(`Clocked in at ${nowTime}`);
    } else {
      const nextPunch = {
        isClockedIn: false,
        clockInTime: livePunch.clockInTime,
        clockOutTime: nowTime,
      };
      setLivePunch(nextPunch);
      localStorage.setItem(punchStorageKey, JSON.stringify(nextPunch));

      const updatedAtt = fullAtt.map((r) =>
        isOwnRecord(r) && r.date === todayStr
          ? { ...r, out: nowTime, duration: "8h 05m" }
          : r
      );
      saveCollection("db_attendance", updatedAtt);
      setAttendance(updatedAtt);
      showToast(`Clocked out at ${nowTime}`);
    }
  }, [
    livePunch,
    punchStorageKey,
    isOwnRecord,
    employeesRaw,
    selfId,
    selfName,
    user?.roleLabel,
    user?.avatar,
    selfIdentity.deptHint,
    showToast,
  ]);

  const handleWithdrawOwnLeave = React.useCallback(
    (target: LeaveActivityItem) => {
      if (liveData.isApiMode && (target as any).apiId) {
        liveData
          .decideLiveLeave(
            (target as any).apiId,
            (target as any).apiVersion ?? (target as any).version ?? 1,
            "cancel",
            "Withdrawn prior to approval."
          )
          .then(() => showToast(`Leave request (${target.period}) withdrawn`))
          .catch(() => showToast("Failed to withdraw leave request"));
        return;
      }
      const matches = (item: LeaveActivityItem) =>
        item.id === target.id &&
        item.submit === target.submit &&
        item.period === target.period &&
        item.type === target.type;
      const fullList = getCollection<LeaveActivityItem[]>("db_leaves", initialLeaves);
      const nextList = fullList.map((item) =>
        matches(item)
          ? {
              ...item,
              status: "Cancelled" as const,
              adminComment: "Withdrawn by employee prior to final approval.",
            }
          : item
      );
      saveCollection("db_leaves", nextList);
      setLeavesList(nextList);
      showToast(`Leave request (${target.period}) withdrawn`, () => {
        const latest = getCollection<LeaveActivityItem[]>("db_leaves", initialLeaves);
        const restored = latest.map((item) =>
          matches(item)
            ? { ...item, status: "Pending" as const, adminComment: undefined }
            : item
        );
        saveCollection("db_leaves", restored);
        setLeavesList(restored);
        showToast(`Restored pending ${target.type} request`);
      });
    },
    [showToast]
  );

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
      const fullAtt = getCollection<AttendanceRecord[]>("db_attendance", initialAttendance);
      const nextList = fullAtt.map((r) =>
        r.id === rec.id && r.date === rec.date ? cleared : r
      );
      saveCollection("db_attendance", nextList);
      setAttendance(nextList);
      showToast(`Punch fix for ${rec.date} withdrawn`, () => {
        const latest = getCollection<AttendanceRecord[]>("db_attendance", initialAttendance);
        const restored = latest.map((r) =>
          r.id === snapshot.id && r.date === snapshot.date ? snapshot : r
        );
        saveCollection("db_attendance", restored);
        setAttendance(restored);
        showToast(`Restored punch fix for ${snapshot.date}`);
      });
    },
    [showToast]
  );

  const handleOpenSelfLeaveModal = React.useCallback(() => {
    openApplyLeave({
      lockedEmployeeId: selfId,
      selfServiceMode: true,
      onLeaveAdded: (newRec) => {
        showToast(`${newRec.type} request submitted for approval.`);
      },
    });
  }, [openApplyLeave, selfId, showToast]);

  const handleOpenSelfPunchFix = React.useCallback(
    (targetRecord?: AttendanceRecord | null) => {
      const rec = targetRecord !== undefined ? targetRecord : (myOwnAttendance[0] ?? null);
      openFixPunch({
        record: rec,
        onUpdateRecord: (updatedRecord) => {
          showToast(
            updatedRecord.correctionRequestsThisMonth && updatedRecord.correctionRequestsThisMonth > 1
              ? "Punch correction request updated!"
              : `Punch / attendance request for ${updatedRecord.date} submitted!`
          );
        },
        onWithdraw: handleWithdrawOwnFix,
      });
    },
    [myOwnAttendance, openFixPunch, handleWithdrawOwnFix, showToast]
  );

  const handleOpenAddTaskModal = React.useCallback(() => {
    openAddTask({
      storageKey: "db_tasks",
      titleLabel: "Add Task",
      onTaskAdded: (task) => {
        showToast(`Task added to ${task.category}`);
      },
    });
  }, [openAddTask, showToast]);

  // Calculate Employment Status Breakdown from Real Employee DB
  const fullTimeCount = employeesList.filter((e) => e.type === "Full-Time" || !e.type).length;
  const partTimeCount = employeesList.filter((e) => e.type === "Part-Time").length;
  const freelanceCount = employeesList.filter((e) => e.type === "Freelance" || e.type === "Contractor").length;
  const internCount = employeesList.filter((e) => e.type === "Intern" || e.type === "Internship").length;

  const ftPct = employeesCount ? Math.round((fullTimeCount / employeesCount) * 100) : 0;
  const ptPct = employeesCount ? Math.round((partTimeCount / employeesCount) * 100) : 0;
  const flPct = employeesCount ? Math.round((freelanceCount / employeesCount) * 100) : 0;
  const inPct = employeesCount ? Math.max(0, 100 - (ftPct + ptPct + flPct)) : 0;

  // Handler to Seed Sample DB Data for Testing
  const handleSeedData = () => {
    saveCollection("db_employees", [
      { id: "EMP-0234", name: "Olivia Mason", job: "Marketing", dept: "Executive Marketing", type: "Full-Time", avatar: "https://images.unsplash.com/photo-1544005313-94ddf0286df2?auto=format&fit=facearea&facepad=2&w=100&h=100&q=80" },
      { id: "EMP-0178", name: "Ethan Ray", job: "UI Designer", dept: "Product Design", type: "Part-Time", avatar: "https://images.unsplash.com/photo-1506794778202-cad84cf45f1d?auto=format&fit=facearea&facepad=2&w=100&h=100&q=80" },
      { id: "EMP-0312", name: "Lina Armand", job: "Lab Analyst", dept: "R&D", type: "Freelance", avatar: "https://images.unsplash.com/photo-1438761681033-6461ffad8d80?auto=format&fit=facearea&facepad=2&w=100&h=100&q=80" },
      { id: "EMP-0115", name: "Jacob Yuen", job: "Site Supervisor", dept: "Operations", type: "Full-Time", avatar: "https://images.unsplash.com/photo-1500648767791-00dcc994a43e?auto=format&fit=facearea&facepad=2&w=100&h=100&q=80" },
      { id: "EMP-0289", name: "Mia Torres", job: "HR Officer", dept: "Human Resources", type: "Full-Time", avatar: "https://images.unsplash.com/photo-1494790108377-be9c29b29330?auto=format&fit=facearea&facepad=2&w=100&h=100&q=80" },
      { id: "EMP-0412", name: "Marcus Vance", job: "Lead Developer", dept: "Engineering", type: "Full-Time", avatar: "https://images.unsplash.com/photo-1472099645785-5658abf4ff4e?auto=format&fit=facearea&facepad=2&w=100&h=100&q=80" },
      { id: "EMP-0523", name: "Sophia Chen", job: "QA Engineer", dept: "Quality Assurance", type: "Part-Time", avatar: "https://images.unsplash.com/photo-1517841905240-472988babdf9?auto=format&fit=facearea&facepad=2&w=100&h=100&q=80" },
      { id: "EMP-0189", name: "David Miller", job: "Accountant", dept: "Finance", type: "Intern", avatar: "https://images.unsplash.com/photo-1519085360753-af0119f7cbe7?auto=format&fit=facearea&facepad=2&w=100&h=100&q=80" },
    ]);

    saveCollection("db_attendance", [
      { name: "Olivia Mason", id: "EMP-0234", job: "Marketing", dept: "Executive Marketing", date: "19 Jun 2035", in: "08:55 AM", out: "05:05 PM", status: "On-Time", avatar: "https://images.unsplash.com/photo-1544005313-94ddf0286df2?auto=format&fit=facearea&facepad=2&w=100&h=100&q=80" },
      { name: "Ethan Ray", id: "EMP-0178", job: "UI Designer", dept: "Product Design", date: "19 Jun 2035", in: "09:14 AM", out: "05:20 PM", status: "Late", avatar: "https://images.unsplash.com/photo-1506794778202-cad84cf45f1d?auto=format&fit=facearea&facepad=2&w=100&h=100&q=80" },
      { name: "Lina Armand", id: "EMP-0312", job: "Lab Analyst", dept: "R&D", date: "19 Jun 2035", in: "—", out: "—", status: "On Leave", avatar: "https://images.unsplash.com/photo-1438761681033-6461ffad8d80?auto=format&fit=facearea&facepad=2&w=100&h=100&q=80" },
      { name: "Jacob Yuen", id: "EMP-0115", job: "Site Supervisor", dept: "Operations", date: "19 Jun 2035", in: "—", out: "—", status: "Absent", avatar: "https://images.unsplash.com/photo-1500648767791-00dcc994a43e?auto=format&fit=facearea&facepad=2&w=100&h=100&q=80" },
      { name: "Mia Torres", id: "EMP-0289", job: "HR Officer", dept: "Human Resources", date: "19 Jun 2035", in: "08:59 AM", out: "05:10 PM", status: "On-Time", avatar: "https://images.unsplash.com/photo-1494790108377-be9c29b29330?auto=format&fit=facearea&facepad=2&w=100&h=100&q=80" },
      { name: "Marcus Vance", id: "EMP-0412", job: "Lead Developer", dept: "Engineering", date: "19 Jun 2035", in: "08:50 AM", out: "05:15 PM", status: "On-Time", avatar: "https://images.unsplash.com/photo-1472099645785-5658abf4ff4e?auto=format&fit=facearea&facepad=2&w=100&h=100&q=80" },
    ]);

    saveCollection("db_schedules", [
      { id: "sched-1", day: 21, month: 5, kind: "meeting", time: "09:00 AM", title: "Interview – Product Designer Candidate", category: "Talent Acquisition", location: "Meeting Room C", users: ["https://i.pravatar.cc/150?u=1", "https://i.pravatar.cc/150?u=2"], extra: "+3" },
      { id: "sched-2", day: 21, month: 5, kind: "meeting", time: "01:00 PM", title: "Mid-Year Performance Review – Design Dept", category: "Employee Development", location: "Notion Review Sheet", users: ["https://i.pravatar.cc/150?u=4", "https://i.pravatar.cc/150?u=5"], extra: "+21" },
      { id: "sched-3", day: 21, month: 5, kind: "meeting", time: "03:00 PM", title: "Quarterly Policy Review Meeting", category: "Workplace Engagement", location: "Conference Room 1A", users: ["https://i.pravatar.cc/150?u=7", "https://i.pravatar.cc/150?u=8"], extra: "+2" },
      { id: "sched-4", day: 20, month: 5, kind: "meeting", time: "10:00 AM", title: "Engineering Sync", category: "Employee Development", location: "Zoom", users: ["https://i.pravatar.cc/150?u=9"], extra: "" },
    ]);

    saveCollection("db_tasks", [
      { title: "Complete pre-session survey for Leadership Track session", category: "Employee Development", date: "28 June 2035", completed: false },
      { title: "Join Remote Work Compliance Briefing", category: "Workplace Engagement", date: "24 June 2035", completed: false },
      { title: "Prepare Q3 recruitment planning materials", category: "Talent Acquisition", date: "23 June 2035", completed: true },
    ]);

    saveCollection("db_activities", [
      { name: "Mia Torres", action: "approved 2 pending leave requests", time: "10:32 AM", avatar: "https://images.unsplash.com/photo-1494790108377-be9c29b29330?auto=format&fit=facearea&facepad=2&w=100&h=100&q=80" },
      { name: "Ethan Ray", action: "updated his emergency contact details", time: "09:45 AM", avatar: "https://images.unsplash.com/photo-1506794778202-cad84cf45f1d?auto=format&fit=facearea&facepad=2&w=100&h=100&q=80" },
      { name: "Jacob Yuen", action: "marked absent automatically due to no check-in", time: "09:15 AM", avatar: "https://images.unsplash.com/photo-1500648767791-00dcc994a43e?auto=format&fit=facearea&facepad=2&w=100&h=100&q=80" },
    ]);

    saveCollection("db_satisfaction", satisfactionSub);
    saveCollection("db_leaves", [
      {
        id: "LV-1",
        name: "Lina Armand",
        role: "Lab Analyst",
        dept: "R&D",
        type: "Annual Leave",
        submit: "18 Jun 2035",
        period: "23 Jun – 25 Jun 2035",
        duration: "3 Days",
        reason: "Scheduled family travel and annual personal break. Lab samples handed off to R&D shift lead.",
        status: "Pending",
        avatar: "https://images.unsplash.com/photo-1438761681033-6461ffad8d80?auto=format&fit=facearea&facepad=2&w=100&h=100&q=80",
        remainingQuota: 14,
        totalQuota: 20,
        sickLeavesRemaining: 8,
        casualLeavesRemaining: 5,
        annualLeavesRemaining: 14,
        otherLeavesRemaining: 4,
        startDate: "2035-06-23",
        endDate: "2035-06-25",
        forwardedTo: "Sara Kim",
        forwardedStatus: "Approved",
        supervisorName: "Sara Kim",
        supervisorRole: "Team Lead",
        supervisorStatus: "Approved",
        supervisorComment: "Lab shift handoff confirmed with backup analyst.",
        comment: "Verified annual leave quota.",
        paidType: "Paid",
      },
    ]);
    saveCollection("db_applicants", [{ id: "APP-1", name: "Candidate A" }]);

    window.dispatchEvent(new Event("db_updated"));
    showToast("Seeded sample database records!");
  };

  const handleClearData = () => {
    saveCollection("db_employees", []);
    saveCollection("db_attendance", []);
    saveCollection("db_schedules", []);
    saveCollection("db_tasks", []);
    saveCollection("db_activities", []);
    saveCollection("db_satisfaction", []);
    saveCollection("db_leaves", []);
    saveCollection("db_applicants", []);

    window.dispatchEvent(new Event("db_updated"));
    showToast("Cleared database. Showing empty states.");
  };

  const handleToggleTask = (index: number) => {
    const target = tasks[index];
    if (liveData.isApiMode) {
      if (target) {
        liveData
          .toggleLiveTask(target.id, target.version ?? 1, !target.completed)
          .catch(() => showToast("Failed to update task"));
      }
      return;
    }
    const updated = tasks.map((t, i) => (i === index ? { ...t, completed: !t.completed } : t));
    setTasks(updated);
    saveCollection("db_tasks", updated);
  };

  const handleAddScheduleEvent = (e: React.FormEvent) => {
    e.preventDefault();
    if (!newEventTitle.trim()) return;
    if (liveData.isApiMode) {
      const mm = String(calendarMonth + 1).padStart(2, "0");
      const dd = String(selectedDay).padStart(2, "0");
      const startIso = `${calendarYear}-${mm}-${dd}T09:00:00Z`;
      const endIso = `${calendarYear}-${mm}-${dd}T10:00:00Z`;
      liveData
        .addLiveEvent(newEventTitle.trim(), newEventLocation, startIso, endIso)
        .then(() => {
          setNewEventTitle("");
          setShowAddEvent(false);
          showToast(`Scheduled event for ${selectedDay} ${MONTH_NAMES[calendarMonth]}!`);
        })
        .catch(() => showToast("Failed to schedule event"));
      return;
    }
    const updated = [
      ...schedulesList,
      {
        id: `sched-${Date.now()}`,
        time: newEventTime,
        title: newEventTitle,
        category: newEventCategory,
        location: newEventLocation,
        type: "meeting",
        kind: "meeting",
        users: [
          "https://images.unsplash.com/photo-1534528741775-53994a69daeb?auto=format&fit=facearea&facepad=2&w=100&h=100&q=80",
        ],
        extra: "+1",
        day: selectedDay,
        month: calendarMonth,
      },
    ];
    setSchedulesList(updated);
    saveCollection("db_schedules", updated);
    setNewEventTitle("");
    setShowAddEvent(false);
    showToast(`Scheduled event for ${selectedDay} ${MONTH_NAMES[calendarMonth]}!`);
  };

  // Pagination for Employee Attendance
  const totalAttendancePages = Math.ceil(attendance.length / pageSize) || 1;
  const currentAttendanceRows = attendance.slice(
    (attendancePage - 1) * pageSize,
    attendancePage * pageSize
  );

  // Combined team/company schedules + birthdays, public holidays & international days
  const companyMilestones = React.useMemo(
    () => getCompanyUpcomingMilestones(selfName),
    [selfName]
  );

  const allCalendarEvents = React.useMemo<ScheduleEventItem[]>(() => {
    const normalizedDb = schedulesList.map((s, i) => ({
      id: s.id || `db-sched-${i}`,
      day: Number(s.day) || 1,
      month: s.month !== undefined ? Number(s.month) : 5,
      time: s.time || "All Day",
      title: s.title || "Scheduled Event",
      category: s.category || "Team Schedule",
      location: s.location || s.subtitle || "Office / Remote",
      users: Array.isArray(s.users) ? s.users : [],
      extra: s.extra,
      kind: (s.kind as ScheduleEventItem["kind"]) || "meeting",
    }));
    return [...normalizedDb, ...companyMilestones];
  }, [schedulesList, companyMilestones]);

  // Schedules for the selected month & date
  const selectedDaySchedules = React.useMemo(
    () =>
      allCalendarEvents.filter(
        (s) => Number(s.day) === Number(selectedDay) && Number(s.month ?? 5) === calendarMonth
      ),
    [allCalendarEvents, selectedDay, calendarMonth]
  );

  // Chronological upcoming events starting from current portal date (June 19 onwards)
  const upcomingEvents = React.useMemo(
    () => sortUpcomingScheduleEvents(allCalendarEvents),
    [allCalendarEvents]
  );

  return (
    <AppLayout title="Dashboard" breadcrumbs={[]}>
      <div className="space-y-5">
        {/* Greeting Header & Role-Appropriate Quick Actions */}
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
          <div>
            <p className="text-[13px] sm:text-[14px] text-[#63716E]">
              Hello {user?.name?.split(" ")[0] ?? "there"}!
            </p>
            <div className="flex items-center gap-2.5 flex-wrap">
              <h1 className="text-[20px] sm:text-[24px] font-bold text-[#203430] tracking-tight">
                Good Morning
              </h1>
              {canView("attendance") && livePunch.isClockedIn && (
                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-[#E4F2D3] text-[#0E4D41] text-[10.5px] font-semibold">
                  <span className="h-1.5 w-1.5 rounded-full bg-[#35BFA3] animate-pulse" />
                  In {livePunch.clockInTime}
                </span>
              )}
            </div>
            <p className="text-[11.5px] sm:text-[12px] text-slate-500 font-medium mt-0.5">
              Viewing as <span className="text-[#0E4D41] font-bold">{user?.roleLabel}</span>
            </p>
          </div>

          <div className="flex items-center gap-2 flex-wrap">
            {/* Self-service quick controls on sm+ (mobile uses slim anchored bottom bar) */}
            {(canView("attendance") || canView("leave")) && (
              <div className="hidden sm:flex items-center gap-2">
                {canView("attendance") && (
                  <button
                    type="button"
                    onClick={handleTogglePunch}
                    className="h-9 px-3.5 rounded-xl text-[12px] font-semibold flex items-center gap-1.5 cursor-pointer border-none bg-[#0E4D41] hover:bg-[#0B3C32] text-white transition-colors shadow-2xs whitespace-nowrap"
                  >
                    {livePunch.isClockedIn ? (
                      <>
                        <LogOut className="h-3.5 w-3.5" />
                        <span>Punch Out</span>
                      </>
                    ) : (
                      <>
                        <LogIn className="h-3.5 w-3.5" />
                        <span>Punch In</span>
                      </>
                    )}
                  </button>
                )}
                {canView("leave") && (
                  <button
                    type="button"
                    onClick={handleOpenSelfLeaveModal}
                    className="h-9 px-3.5 rounded-xl bg-white hover:bg-[#F7F9F8] text-[#203430] border border-[#DCE2E0] text-[12px] font-semibold flex items-center gap-1.5 cursor-pointer transition-colors whitespace-nowrap"
                  >
                    <Plus className="h-3.5 w-3.5 text-[#0E4D41]" />
                    <span>Apply Leave</span>
                  </button>
                )}
                {canView("attendance") && (
                  <button
                    type="button"
                    onClick={() => handleOpenSelfPunchFix()}
                    className="h-9 px-3 rounded-xl bg-white hover:bg-[#F7F9F8] text-[#203430] border border-[#DCE2E0] text-[12px] font-semibold flex items-center gap-1.5 cursor-pointer transition-colors whitespace-nowrap"
                  >
                    <Clock className="h-3.5 w-3.5 text-[#0E4D41]" />
                    <span>Fix Punch</span>
                  </button>
                )}
              </div>
            )}

            {canManage("roles") && !liveData.isApiMode && (
              <div className="flex items-center gap-2">
                <button
                  onClick={handleSeedData}
                  className="text-[11px] font-semibold bg-white border border-[#DCE2E0] text-[#203430] hover:bg-[#F7F9F8] px-3 py-1.5 rounded-lg cursor-pointer transition-colors whitespace-nowrap"
                >
                  Seed Sample Data
                </button>
                <button
                  onClick={handleClearData}
                  className="text-[11px] font-semibold bg-white border border-[#DCE2E0] text-[#475569] hover:bg-[#F7F9F8] px-3 py-1.5 rounded-lg cursor-pointer transition-colors whitespace-nowrap"
                >
                  Clear DB
                </button>
              </div>
            )}
          </div>
        </div>

        <RoleScopeBanner module={canView("employees") ? "employees" : canView("attendance") ? "attendance" : "profile"} />

        {/* Top Summary Row - KPI Cards filtered by role */}
        <StatSummaryGrid pageId="dashboard">
          {[
            canView("employees") && {
              id: "employees",
              label: "Total Employees",
              val: employeesCount.toString(),
              unit: employeesCount === 1 ? "Employee" : "Employees",
              sub: employeesCount > 0 ? "Growing active roster" : "No active employees registered.",
              actions: [
                ...(canManage("employees")
                  ? [{ label: "Register New Hire", act: () => navigate("/employees/new") }]
                  : []),
                { label: "View Personnel Directory", act: () => navigate("/employees") },
              ],
            },
            canView("attendance") && {
              id: "attendance",
              label: "Attendance",
              val: attendance.length > 0 ? `${overallAttendanceVal}%` : "0%",
              unit: attendance.length > 0 ? "Present" : "No logs",
              sub: attendance.length > 0 ? "Attendance logs reconciled" : "No attendance records available.",
              actions: [
                { label: "Launch Attendance Workspace", act: () => navigate("/attendance") },
              ],
            },
            canView("leave") && {
              id: "leaves",
              label: "Leave Requests",
              val: pendingLeavesCount.toString(),
              unit: canApprove("leave")
                ? pendingLeavesCount === 1
                  ? "Pending Review"
                  : "Pending"
                : "Pending",
              sub: canApprove("leave")
                ? pendingLeavesCount > 0
                  ? `${pendingLeavesCount} request(s) awaiting approval`
                  : "No pending leave requests."
                : "Self-service leave status",
              actions: [
                {
                  label: canApprove("leave") ? "Manage Leave Approvals" : "My Leave",
                  act: () => navigate("/leave"),
                },
              ],
            },
            canAccessNav("recruitment") && {
              id: "applicants",
              label: "Job Applicants",
              val: applicantsCount > 0 ? `+${applicantsCount}` : "0",
              unit: applicantsCount === 1 ? "Applicant" : "Applicants",
              sub: applicantsCount > 0 ? `${applicantsCount} candidates in pipeline` : "No job applicants recorded.",
              actions: [
                { label: "Launch Recruiting Pipeline", act: () => navigate("/recruitment") },
              ],
            },
            canManage("payroll") && {
              id: "payroll",
              label: "Payroll Cycle",
              val: "June '35",
              unit: "Cycle Active",
              sub: "Review & disburse monthly payroll",
              actions: [
                { label: "Open Payroll Ledger", act: () => navigate("/compensation/payroll") },
                { label: "Manage Pay Structures", act: () => navigate("/compensation/structures") },
              ],
            },
            canManage("roles") && {
              id: "roles",
              label: "Roles & Access",
              val: "12",
              unit: "Role Profiles",
              sub: "Privacy & access rules active",
              actions: [
                { label: "Roles & Teams", act: () => navigate("/settings/roles") },
                { label: "Company Info", act: () => navigate("/settings/organization") },
              ],
            },
            canManage("roles") && {
              id: "security",
              label: "System Security",
              val: "99.9%",
              unit: "Healthy",
              sub: "Audit & privacy policies active",
              actions: [
                { label: "Security & Privacy", act: () => navigate("/settings/security") },
                { label: "Billing & Plan", act: () => navigate("/settings/billing") },
              ],
            },
          ]
            .filter(Boolean)
            .map((stat: any, idx: number) => (
              <StatSummaryCard
                key={stat.label}
                tone={TOP_STAT_TONE_SEQUENCE[idx % TOP_STAT_TONE_SEQUENCE.length]}
                label={stat.label}
                value={stat.val}
                unit={stat.unit}
                summary={stat.sub}
                className="border-none shadow-sm"
                actionSlot={
                  <CardActionMenu
                    open={activeMenu === stat.id}
                    onOpenChange={(next) => setActiveMenu(next ? stat.id : null)}
                    title={stat.label}
                    subtitle={`${stat.val} ${stat.unit}`}
                    ariaLabel={`${stat.label} options`}
                    actions={stat.actions.map((act: { label: string; act: () => void }) => ({
                      label: act.label,
                      onClick: act.act,
                    }))}
                  />
                }
              />
            ))}
        </StatSummaryGrid>

        {/* Main Layout Grid matching exact Figma 1214px equal height columns */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
          {/* Left + Middle Column Group (8/12 cols ~758px) */}
          <div className="lg:col-span-8 flex flex-col gap-5">
            {/* Top Sub-row: 746px height on desktop */}
            <div className="grid grid-cols-1 md:grid-cols-2 gap-5 h-auto lg:h-[746px]">
              {/* Calendar & Schedules Combined Card */}
              <Card className="p-4 border-none rounded-[16px] bg-white shadow-sm flex flex-col justify-between h-auto lg:h-[746px]">
                {/* Top Section: Month Calendar View */}
                <div>
                  <div className="flex items-center justify-between mb-4">
                    <div className="relative">
                      <button
                        type="button"
                        onClick={() => setShowMonthMenu(!showMonthMenu)}
                        className="flex items-center gap-1.5 cursor-pointer hover:bg-[#F7F7F7] px-2 py-1 rounded-[8px] transition-colors border-none bg-transparent"
                      >
                        <span className="text-[18px] font-bold text-[#203430]">
                          {MONTH_NAMES[calendarMonth]} {calendarYear}
                        </span>
                        <ChevronDown className="h-4 w-4 text-[#63716E]" />
                      </button>

                      {showMonthMenu && (
                        <>
                          <div
                            className="fixed inset-0 z-[199]"
                            onClick={() => setShowMonthMenu(false)}
                          />
                          <div className="absolute left-0 top-9 z-[200] w-60 bg-white rounded-2xl shadow-xl border border-[#E5E6E6] p-3 text-left animate-in fade-in duration-100">
                            {/* Year Selector Bar */}
                            <div className="flex items-center justify-between pb-2 mb-2 border-b border-[#E5E6E6]">
                              <button
                                type="button"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  setCalendarYear((y) => y - 1);
                                }}
                                className="p-1 rounded-lg hover:bg-slate-100 text-[#203430] border-none bg-transparent cursor-pointer transition-colors"
                                title="Previous Year"
                              >
                                <ChevronLeft className="h-4 w-4" />
                              </button>
                              <span className="text-[13px] font-bold text-[#203430]">
                                {calendarYear}
                              </span>
                              <button
                                type="button"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  setCalendarYear((y) => y + 1);
                                }}
                                className="p-1 rounded-lg hover:bg-slate-100 text-[#203430] border-none bg-transparent cursor-pointer transition-colors"
                                title="Next Year"
                              >
                                <ChevronRight className="h-4 w-4" />
                              </button>
                            </div>

                            {/* 12 Months Grid */}
                            <div className="grid grid-cols-3 gap-1.5">
                              {MONTH_NAMES.map((mName, mIdx) => (
                                <button
                                  key={mName}
                                  type="button"
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    setCalendarMonth(mIdx);
                                    setShowMonthMenu(false);
                                  }}
                                  className={cn(
                                    "py-1.5 px-2 rounded-lg text-xs font-semibold cursor-pointer border-none transition-all text-center",
                                    calendarMonth === mIdx
                                      ? "bg-[#0E4D41] text-white font-bold shadow-xs"
                                      : "bg-[#F7F7F7] text-[#203430] hover:bg-slate-200"
                                  )}
                                >
                                  {mName.slice(0, 3)}
                                </button>
                              ))}
                            </div>
                          </div>
                        </>
                      )}
                    </div>
                    <div className="flex gap-1">
                      <button
                        onClick={handlePrevMonth}
                        className="p-1.5 rounded-lg bg-white border border-[#DCE2E0] hover:bg-[#F7F9F8] text-[#203430] cursor-pointer transition-colors"
                        title="Previous Month"
                      >
                        <ChevronLeft className="h-4 w-4" />
                      </button>
                      <button
                        onClick={handleNextMonth}
                        className="p-1.5 rounded-lg bg-white border border-[#DCE2E0] hover:bg-[#F7F9F8] text-[#203430] cursor-pointer transition-colors"
                        title="Next Month"
                      >
                        <ChevronRight className="h-4 w-4" />
                      </button>
                    </div>
                  </div>

                  <div className="grid grid-cols-7 gap-y-1.5 text-center">
                    {["S", "M", "T", "W", "T", "F", "S"].map((d, i) => (
                      <span
                        key={`${d}-${i}`}
                        className="text-[12px] font-normal text-[#63716E] py-1"
                      >
                        {d}
                      </span>
                    ))}
                    {Array.from({ length: 30 }, (_, i) => i + 1).map((day) => {
                      const dayEvents = allCalendarEvents.filter(
                        (s) => Number(s.day) === day && Number(s.month ?? 5) === calendarMonth
                      );
                      const hasEvent = dayEvents.length > 0;
                      const isSpecialDay = dayEvents.some(
                        (e) =>
                          e.kind === "birthday" ||
                          e.kind === "holiday" ||
                          e.kind === "international"
                      );
                      const isSelected = day === selectedDay;

                      return (
                        <div
                          key={day}
                          onClick={() => setSelectedDay(day)}
                          className="h-8 w-8 mx-auto flex items-center justify-center relative cursor-pointer"
                        >
                          <div
                            className={cn(
                              "h-7 w-7 rounded-full flex items-center justify-center text-[13px] font-medium transition-all tabular-nums relative",
                              isSelected
                                ? "bg-[#0E4D41] text-white font-bold ring-2 ring-[#0E4D41]/20"
                                : hasEvent
                                  ? "bg-[#F2F4F3] text-[#0E4D41] font-bold ring-1 ring-[#DCE2E0]"
                                  : "text-[#203430] hover:bg-[#F7F7F7]"
                            )}
                          >
                            {day}
                            {isSpecialDay && !isSelected && (
                              <span className="absolute -top-0.5 -right-0.5 h-2 w-2 rounded-full bg-[#F8C947] border border-white" />
                            )}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>

                {/* Single Card Separator Line */}
                <div className="border-t border-[#F7F7F7] my-2" />

                {/* Bottom Section: Toggleable Schedules | Upcoming Events, Birthdays & Holidays */}
                <div className="space-y-3 flex-1 flex flex-col justify-start overflow-y-auto pr-0.5">
                  <div className="flex items-center justify-between gap-2 shrink-0 flex-wrap">
                    <div className="flex items-center gap-1 bg-[#F2F4F3] p-1 rounded-[10px]">
                      <button
                        type="button"
                        onClick={() => setScheduleTab("schedule")}
                        className={cn(
                          "px-2.5 py-1 text-[11px] rounded-[8px] transition-colors cursor-pointer border-none whitespace-nowrap",
                          scheduleTab === "schedule"
                            ? "bg-white text-[#0E4D41] font-bold shadow-xs"
                            : "bg-transparent text-[#63716E] font-semibold hover:text-[#203430]"
                        )}
                      >
                        Schedules
                      </button>
                      <button
                        type="button"
                        onClick={() => setScheduleTab("upcoming")}
                        className={cn(
                          "px-2.5 py-1 text-[11px] rounded-[8px] transition-colors cursor-pointer border-none whitespace-nowrap",
                          scheduleTab === "upcoming"
                            ? "bg-white text-[#0E4D41] font-bold shadow-xs"
                            : "bg-transparent text-[#63716E] font-semibold hover:text-[#203430]"
                        )}
                      >
                        Upcoming ({upcomingEvents.length})
                      </button>
                    </div>

                    <div className="flex items-center gap-1.5 relative">
                      <button
                        type="button"
                        onClick={() => {
                          setScheduleTab("schedule");
                          setShowAddEvent(!showAddEvent);
                        }}
                        className="text-[11px] bg-white hover:bg-[#F7F9F8] text-[#203430] border border-[#DCE2E0] font-semibold px-2.5 py-1 rounded-[8px] cursor-pointer transition-colors whitespace-nowrap"
                      >
                        + Add Event
                      </button>

                      <TeamHubDatePicker
                        mode="date"
                        year={calendarYear}
                        month={calendarMonth}
                        day={selectedDay}
                        buttonClassName="px-2.5 py-1 text-[12px]"
                        onChange={({ year: y, month: m, day: d }) => {
                          setCalendarYear(y);
                          setCalendarMonth(m);
                          setSelectedDay(d);
                          setScheduleTab("schedule");
                        }}
                      />
                    </div>
                  </div>

                  {showAddEvent && scheduleTab === "schedule" && (
                    <form
                      onSubmit={handleAddScheduleEvent}
                      className="bg-[#F7F7F7] p-2.5 rounded-xl border border-[#E5E6E6] space-y-2 text-left shrink-0"
                    >
                      <input
                        type="text"
                        placeholder="Event Title..."
                        value={newEventTitle}
                        onChange={(e) => setNewEventTitle(e.target.value)}
                        className="w-full text-xs font-semibold p-2 bg-white rounded-lg border border-[#E5E6E6] outline-none"
                        required
                      />
                      <div className="flex gap-2">
                        <input
                          type="text"
                          placeholder="Time (e.g. 11:00 AM)"
                          value={newEventTime}
                          onChange={(e) => setNewEventTime(e.target.value)}
                          className="w-1/2 text-xs p-2 bg-white rounded-lg border border-[#E5E6E6]"
                        />
                        <input
                          type="text"
                          placeholder="Location"
                          value={newEventLocation}
                          onChange={(e) => setNewEventLocation(e.target.value)}
                          className="w-1/2 text-xs p-2 bg-white rounded-lg border border-[#E5E6E6]"
                        />
                      </div>
                      <div className="flex items-center justify-between pt-1">
                        <select
                          value={newEventCategory}
                          onChange={(e) => setNewEventCategory(e.target.value)}
                          className="text-[10px] bg-white border border-[#E5E6E6] p-1 rounded font-bold"
                        >
                          <option value="Employee Development">Development</option>
                          <option value="Talent Acquisition">Recruiting</option>
                          <option value="Workplace Engagement">Engagement</option>
                        </select>
                        <div className="flex gap-1">
                          <button
                            type="button"
                            onClick={() => setShowAddEvent(false)}
                            className="text-[10px] font-bold px-2 py-1 rounded hover:bg-slate-200 cursor-pointer border-none bg-transparent"
                          >
                            Cancel
                          </button>
                          <button
                            type="submit"
                            className="text-[10px] font-bold bg-[#0E4D41] text-white px-2.5 py-1 rounded hover:bg-[#0B3C32] cursor-pointer border-none"
                          >
                            Save
                          </button>
                        </div>
                      </div>
                    </form>
                  )}

                  {scheduleTab === "schedule" ? (
                    <div className="space-y-2.5 mt-1">
                      {selectedDaySchedules.length === 0 ? (
                        <div className="py-8 px-4 text-center border border-dashed border-[#E5E6E6] rounded-xl flex flex-col items-center justify-center space-y-2 bg-[#F7F7F7]/50">
                          <p className="text-[12px] font-bold text-[#63716E]">
                            No Schedules for {selectedDay} {MONTH_NAMES[calendarMonth]}
                          </p>
                          <button
                            type="button"
                            onClick={() => setShowAddEvent(true)}
                            className="text-[11px] bg-[#0E4D41] hover:bg-[#0B3C32] text-white font-semibold px-3 py-1.5 rounded-lg cursor-pointer border-none transition-colors"
                          >
                            + Add New Schedule
                          </button>
                        </div>
                      ) : (
                        selectedDaySchedules.map((s, idx) => (
                          <div key={s.id || idx} className="bg-[#F7F7F7] p-3 rounded-[10px] space-y-1.5">
                            <div className="flex items-center justify-between gap-2">
                              <p className="text-[10px] font-semibold text-[#35BFA3] flex items-center gap-1">
                                {s.kind === "birthday" ? (
                                  <Cake className="h-3 w-3 text-amber-500" />
                                ) : s.kind === "holiday" ? (
                                  <Sparkles className="h-3 w-3 text-[#0E4D41]" />
                                ) : s.kind === "international" ? (
                                  <Globe className="h-3 w-3 text-[#35BFA3]" />
                                ) : (
                                  <CalendarDays className="h-3 w-3 text-[#35BFA3]" />
                                )}
                                <span>{s.category}</span>
                              </p>
                              <span className="text-[11px] text-[#63716E] tabular-nums">{s.time}</span>
                            </div>
                            <h4 className="text-[13px] font-semibold text-[#203430] leading-snug">
                              {s.title}
                            </h4>
                            <div className="flex items-center justify-between pt-0.5">
                              <span className="bg-[#E4F2D3] text-[#0E4D41] text-[10px] font-medium px-2 py-0.5 rounded-[6px]">
                                {s.location}
                              </span>
                              {s.users.length > 0 && (
                                <div className="flex -space-x-1.5 items-center">
                                  {s.users.map((u, i) => (
                                    <img
                                      key={i}
                                      src={u}
                                      className="h-5 w-5 rounded-full border border-white shrink-0 object-cover"
                                      alt="Participant"
                                    />
                                  ))}
                                  {s.extra && (
                                    <div className="h-5 w-5 rounded-full bg-[#0E4D41] text-white border border-white flex items-center justify-center text-[8px] font-normal shrink-0">
                                      {s.extra}
                                    </div>
                                  )}
                                </div>
                              )}
                            </div>
                          </div>
                        ))
                      )}
                    </div>
                  ) : (
                    /* Upcoming Birthdays, Public Holidays, International Days & Team Schedules Tab */
                    <div className="space-y-1.5 mt-1">
                      {upcomingEvents.map((ev, idx) => (
                        <button
                          key={ev.id || idx}
                          type="button"
                          onClick={() => {
                            setCalendarMonth(ev.month);
                            setSelectedDay(ev.day);
                            setScheduleTab("schedule");
                          }}
                          className="w-full text-left bg-[#F7F7F7]/80 hover:bg-[#E4F2D3]/45 px-2.5 py-2 rounded-[10px] flex items-center justify-between gap-2 transition-colors border-none cursor-pointer"
                        >
                          <div className="flex items-center gap-2 min-w-0">
                            <div
                              className={cn(
                                "h-6 w-6 rounded-lg flex items-center justify-center shrink-0",
                                ev.kind === "birthday"
                                  ? "bg-amber-100 text-amber-700"
                                  : ev.kind === "holiday"
                                    ? "bg-[#0E4D41] text-white"
                                    : ev.kind === "international"
                                      ? "bg-[#E4F2D3] text-[#0E4D41]"
                                      : "bg-white text-[#35BFA3] border border-[#E5E6E6]"
                              )}
                            >
                              {ev.kind === "birthday" ? (
                                <Cake className="h-3.5 w-3.5" />
                              ) : ev.kind === "holiday" ? (
                                <Sparkles className="h-3.5 w-3.5" />
                              ) : ev.kind === "international" ? (
                                <Globe className="h-3.5 w-3.5" />
                              ) : (
                                <CalendarDays className="h-3.5 w-3.5" />
                              )}
                            </div>
                            <div className="min-w-0">
                              <p className="text-[11px] font-semibold text-[#203430] truncate">
                                {ev.title}
                              </p>
                              <p className="text-[10px] text-[#63716E] truncate">
                                {ev.category} · {ev.location}
                              </p>
                            </div>
                          </div>
                          <span className="text-[10px] font-bold text-[#0E4D41] bg-white px-2 py-0.5 rounded-[6px] border border-[#E5E6E6] shrink-0 tabular-nums">
                            {ev.day} {MONTH_NAMES[ev.month].slice(0, 3)}
                          </span>
                        </button>
                      ))}
                    </div>
                  )}
                </div>
              </Card>

              {/* Attendance Report + Employee Satisfaction Stack */}
              <div className="flex flex-col gap-5 h-auto lg:h-[746px]">
                {/* Attendance Report Heatmap Card */}
                <Card className="p-4 border-none rounded-[16px] bg-white shadow-sm flex flex-col justify-between h-auto lg:h-[300px]">
                  <div className="flex items-center justify-between mb-1">
                    <h3 className="text-[16px] font-semibold text-[#203430]">
                      Attendance Report
                    </h3>
                    <TeamHubDatePicker
                      mode="hybrid"
                      label={attendanceTimeframe}
                      presets={["This Week", "This Month", "Last Month"]}
                      onPresetSelect={(p) => setAttendanceTimeframe(p)}
                      onChange={({ label: l }) => setAttendanceTimeframe(l)}
                      icon={false}
                      buttonClassName="text-[12px] px-3 py-1 font-medium"
                    />
                  </div>

                  {attendance.length === 0 ? (
                    <div className="py-6 px-3 text-center border border-dashed border-[#E5E6E6] rounded-xl flex flex-col items-center justify-center space-y-1.5 bg-[#F7F7F7]/40 my-auto">
                      <Clock className="h-5 w-5 text-[#63716E]/70" />
                      <p className="text-[12px] font-bold text-[#203430]">
                        No Attendance Data Recorded
                      </p>
                      <p className="text-[10px] text-[#63716E] max-w-xs leading-relaxed">
                        Heatmap and timecard analytics will generate as employees log daily check-ins.
                      </p>
                      <button
                        type="button"
                        onClick={() => navigate("/attendance")}
                        className="text-[11px] bg-[#0E4D41] text-white font-semibold px-3 py-1.5 rounded-lg hover:bg-[#0B3C32] cursor-pointer border-none shadow-2xs"
                      >
                        Manage Attendance
                      </button>
                    </div>
                  ) : (
                    <>
                      <div>
                        <div className="flex items-center gap-2">
                          <span className="text-[24px] font-semibold text-[#203430]">
                            {overallAttendanceVal}%
                          </span>
                          <span className="bg-[#E4F2D3] text-[#0E4D41] text-[11px] font-medium px-1.5 py-0.5 rounded-[8px] flex items-center gap-0.5">
                            <ArrowUpRight className="h-3 w-3 text-[#35BFA3]" /> +1.54%
                          </span>
                        </div>
                        <p className="text-[11px] text-[#63716E]">
                          Attendance Rate ({attendanceTimeframe})
                        </p>
                      </div>

                      {/* Heatmap Chart Grid */}
                      <div className="space-y-1.5">
                        {getAttendanceHeatmap(attendanceTimeframe).map((row, rIdx) => (
                          <div key={rIdx} className="flex items-center gap-2">
                            <span className="w-12 text-right text-[10px] text-[#63716E] font-normal shrink-0">
                              {row.time}
                            </span>
                            <div className="grid grid-cols-5 gap-1.5 flex-1">
                              {row.cells.map((color, cIdx) => (
                                <div
                                  key={cIdx}
                                  className="h-[18px] rounded-[5px] transition-transform hover:scale-105 cursor-pointer"
                                  style={{ backgroundColor: color }}
                                  title={`${heatmapDays[cIdx]} ${row.time}`}
                                />
                              ))}
                            </div>
                          </div>
                        ))}
                        {/* Heatmap X-Axis Day Labels */}
                        <div className="flex items-center gap-2 pt-0.5">
                          <span className="w-12 shrink-0" />
                          <div className="grid grid-cols-5 gap-1.5 flex-1 text-center">
                            {heatmapDays.map((day) => (
                              <span key={day} className="text-[10px] text-[#63716E] font-normal">
                                {day}
                              </span>
                            ))}
                          </div>
                        </div>
                      </div>
                    </>
                  )}
                </Card>

                {/* Employee Satisfaction Card */}
                <Card className="p-4 border-none rounded-[16px] bg-white shadow-sm flex flex-col justify-between h-auto lg:h-[426px]">
                  <div className="flex items-center justify-between">
                    <h3 className="text-[16px] font-semibold text-[#203430]">
                      Employee Satisfaction
                    </h3>

                    {/* Fix Bug 4: Menu button ... in Employee Satisfaction */}
                    <CardActionMenu
                      open={activeMenu === "satisfaction"}
                      onOpenChange={(next) => setActiveMenu(next ? "satisfaction" : null)}
                      title="Employee Satisfaction"
                      subtitle="Pulse survey & feedback options"
                      desktopMenuWidthClass="w-48"
                      triggerClassName="text-[#363B3F] hover:bg-slate-100 p-1 rounded-lg"
                      iconClassName="h-5 w-5 text-[#363B3F]"
                      actions={[
                        {
                          label: "View All Feedback",
                          icon: <FileText className="h-4 w-4" />,
                          onClick: () => navigate("/performance"),
                        },
                        {
                          label: "Launch Survey",
                          icon: <Star className="h-4 w-4" />,
                          tone: "primary",
                          onClick: () => showToast("Launched Survey Form!"),
                        },
                      ]}
                    />
                  </div>

                  {/* Fix Bug 4: Real / Empty state for Employee Satisfaction */}
                  {satisfactionData.length === 0 ? (
                    <div className="py-8 px-4 text-center border border-dashed border-[#E5E6E6] rounded-xl flex flex-col items-center justify-center space-y-2 bg-[#F7F7F7]/40 my-auto">
                      <FileText className="h-6 w-6 text-[#63716E]/70" />
                      <p className="text-[13px] font-bold text-[#203430]">
                        No Pulse Survey Responses Recorded
                      </p>
                      <p className="text-[10px] text-[#63716E] max-w-xs leading-relaxed">
                        Quantitative satisfaction metrics will populate after launching an employee pulse survey.
                      </p>
                      {!liveData.isApiMode && (
                        <button
                          type="button"
                          onClick={handleSeedData}
                          className="text-[11px] bg-[#0E4D41] text-white font-semibold px-3.5 py-1.5 rounded-lg hover:bg-[#0B3C32] cursor-pointer border-none mt-1 shadow-2xs"
                        >
                          Launch Pulse Survey
                        </button>
                      )}
                    </div>
                  ) : (
                    <>
                      {/* Main Gauge Arc Display */}
                      {(() => {
                        const overallSatisfactionVal = satisfactionData.length
                          ? Math.round(
                              satisfactionData.reduce((acc: number, curr: any) => acc + (Number(curr.percentage) || 70), 0) /
                                satisfactionData.length
                            )
                          : 73;

                        const pct = Math.min(100, Math.max(0, overallSatisfactionVal));
                        const rad = Math.PI * (1 - pct / 100);
                        const cx = 80, cy = 80, r = 60;
                        const arcX = cx + r * Math.cos(rad);
                        const arcY = cy - r * Math.sin(rad);
                        const needleLen = 46;
                        const needleX = cx + needleLen * Math.cos(rad);
                        const needleY = cy - needleLen * Math.sin(rad);

                        return (
                          <>
                            <div className="flex items-center justify-center my-1">
                              <div className="relative w-44 h-22 flex items-end justify-center">
                                <svg className="w-44 h-22 overflow-visible" viewBox="0 0 160 90">
                                  {/* Background arc */}
                                  <path
                                    d="M 20 80 A 60 60 0 0 1 140 80"
                                    fill="none"
                                    stroke="#E4F2D3"
                                    strokeWidth="12"
                                    strokeLinecap="round"
                                  />
                                  {/* Active value arc */}
                                  {pct > 0 && (
                                    <path
                                      d={`M 20 80 A 60 60 0 0 1 ${arcX} ${arcY}`}
                                      fill="none"
                                      stroke="#35BFA3"
                                      strokeWidth="12"
                                      strokeLinecap="round"
                                    />
                                  )}
                                  {/* Needle line */}
                                  <line
                                    x1={cx}
                                    y1={cy}
                                    x2={needleX}
                                    y2={needleY}
                                    stroke="#0E4D41"
                                    strokeWidth="3.5"
                                    strokeLinecap="round"
                                  />
                                  <circle cx={cx} cy={cy} r="6" fill="#0E4D41" />
                                </svg>
                              </div>
                            </div>

                            <div className="text-center -mt-1 mb-2">
                              <div className="flex items-baseline justify-center gap-1">
                                <span className="text-[18px] font-bold text-[#203430]">
                                  {overallSatisfactionVal}%
                                </span>
                              </div>
                              <p className="text-[12px] text-[#63716E]">
                                Employee Satisfied
                              </p>
                              <div className="flex items-center justify-center gap-1 mt-0.5">
                                {Array.from({ length: 5 }).map((_, i) => (
                                  <Star
                                    key={i}
                                    className="h-3.5 w-3.5 fill-[#F8C947] text-[#F8C947]"
                                  />
                                ))}
                                <span className="text-[13px] font-semibold text-[#203430] ml-1">
                                  4.2/5
                                </span>
                              </div>
                            </div>
                          </>
                        );
                      })()}

                      {/* Satisfaction Comparison Banner */}
                      <div className="bg-[#F7F9F8] border border-[#EBECEB] p-2 rounded-[8px] text-center">
                        <p className="text-[11px] text-[#63716E]">
                          That's an{" "}
                          <span className="font-bold text-[#0E4D41]">
                            increase of 6%
                          </span>{" "}
                          from last month
                        </p>
                      </div>

                      {/* Sub-breakdown rows */}
                      <div className="space-y-2.5">
                        {satisfactionData.map((s) => (
                          <div
                            key={s.label}
                            className="flex items-center justify-between"
                          >
                            <div>
                              <p className="text-[12px] font-bold text-[#203430] leading-none">
                                {s.label}
                              </p>
                              <p className="text-[11px] text-[#63716E] mt-0.5">
                                {s.percentage}% Satisfaction
                              </p>
                            </div>
                            <div className="flex items-center gap-1.5">
                              <div className="flex items-center gap-0.5">
                                {Array.from({ length: 5 }).map((_, ratingIdx) => (
                                  <Star
                                    key={ratingIdx}
                                    className="h-3 w-3 fill-[#F8C947] text-[#F8C947]"
                                  />
                                ))}
                              </div>
                              <span className="text-[12px] font-bold text-[#203430]">
                                {s.score}
                              </span>
                            </div>
                          </div>
                        ))}
                      </div>
                    </>
                  )}
                </Card>
              </div>
            </div>

            {/* Bottom Sub-row: Employee Attendance Table Card */}
            <Card className="p-4 border-none rounded-[16px] bg-white shadow-sm flex flex-col justify-between h-auto lg:h-[448px]">
              <div className="flex items-center justify-between">
                <h3 className="text-[16px] font-semibold text-[#203430]">
                  Employee Attendance
                </h3>

                {/* Timeframe Selector & Menu button for Employee Attendance */}
                <div className="relative flex items-center gap-2">
                  <TeamHubDatePicker
                    mode="hybrid"
                    label={empAttendanceTimeframe}
                    presets={["This Week", "This Month", "Last Month", "All Time"]}
                    onPresetSelect={(p) => setEmpAttendanceTimeframe(p)}
                    onChange={({ label: l }) => setEmpAttendanceTimeframe(l)}
                    icon={false}
                    buttonClassName="text-[12px] px-3 py-1.5 font-medium"
                  />

                  <CardActionMenu
                    open={activeMenu === "attendanceTable"}
                    onOpenChange={(next) => setActiveMenu(next ? "attendanceTable" : null)}
                    title="Employee Attendance"
                    subtitle="Attendance table options"
                    desktopMenuWidthClass="w-48"
                    actions={[
                      {
                        label: "View Attendance Workspace",
                        icon: <Clock className="h-4 w-4" />,
                        tone: "primary",
                        onClick: () => navigate("/attendance"),
                      },
                      ...(!liveData.isApiMode
                        ? [
                            {
                              label: "Seed Records",
                              icon: <RefreshCw className="h-4 w-4" />,
                              onClick: handleSeedData,
                            },
                          ]
                        : []),
                    ]}
                  />
                </div>
              </div>

              {/* Numbers Summary Row with Dividers */}
              <div className="grid grid-cols-2 sm:flex sm:items-center gap-3 sm:gap-6 py-2 border-b border-[#E5E6E6] pb-3">
                <div className="flex items-center gap-2 sm:pr-6 sm:border-r sm:border-[#E5E6E6]">
                  <span className="text-[22px] sm:text-[28px] font-bold text-[#203430] tabular-nums">
                    {attendance.filter((a) => a.status === "On-Time").length}
                  </span>
                  <span className="text-[11px] text-[#63716E]">On-Time</span>
                </div>
                <div className="flex items-center gap-2 sm:pr-6 sm:border-r sm:border-[#E5E6E6]">
                  <span className="text-[22px] sm:text-[28px] font-bold text-[#203430] tabular-nums">
                    {attendance.filter((a) => a.status === "Late").length}
                  </span>
                  <span className="text-[11px] text-[#63716E]">Late</span>
                </div>
                <div className="flex items-center gap-2 sm:pr-6 sm:border-r sm:border-[#E5E6E6]">
                  <span className="text-[22px] sm:text-[28px] font-bold text-[#203430] tabular-nums">
                    {attendance.filter((a) => a.status === "On Leave").length}
                  </span>
                  <span className="text-[11px] text-[#63716E]">On Leave</span>
                </div>
                <div className="flex items-center gap-2">
                  <span className="text-[22px] sm:text-[28px] font-bold text-[#203430] tabular-nums">
                    {attendance.filter((a) => a.status === "Absent").length}
                  </span>
                  <span className="text-[11px] text-[#63716E]">Absent</span>
                </div>
              </div>

              {/* Real / Empty state for Employee Attendance */}
              {attendance.length === 0 ? (
                <div className="py-10 text-center border border-dashed border-[#E5E6E6] rounded-xl flex flex-col items-center justify-center space-y-2 bg-[#F7F7F7]/30 my-auto">
                  <AlertCircle className="h-8 w-8 text-[#A4ACAB]" />
                  <p className="text-[12px] font-bold text-[#203430]">
                    No attendance records available for this period
                  </p>
                  {canManage("roles") && !liveData.isApiMode && (
                    <button
                      type="button"
                      onClick={handleSeedData}
                      className="text-[11px] bg-[#0E4D41] text-white font-semibold px-3.5 py-1.5 rounded-lg hover:bg-[#0B3C32] cursor-pointer border-none mt-1"
                    >
                      Seed Attendance Records
                    </button>
                  )}
                </div>
              ) : (
                <>
                  {/* Mobile Structured Employee Cards */}
                  <div className="sm:hidden space-y-3 my-1">
                    {currentAttendanceRows.map((a, i) => {
                      const isBlank = (v?: string) => {
                        const s = (v || "").trim().toLowerCase();
                        return !s || s === "–" || s === "-" || s === "—" || s === "---" || s === "not recorded";
                      };
                      const missingIn = a.status !== "On Leave" && isBlank(a.in);
                      const missingOut = a.status !== "On Leave" && isBlank(a.out);
                      const hasPartialMissingPunch =
                        a.status !== "On Leave" && a.status !== "Absent" && (missingIn || missingOut);
                      const isAwaitingSupervisor = a.forwardedStatus === "Pending";
                      const isAwaitingHrFinal =
                        a.forwardedStatus === "Approved" && a.hrApprovalStatus === "Pending";
                      const isPendingReview = isAwaitingSupervisor || isAwaitingHrFinal;
                      const isUnexcusedAbsent = a.status === "Absent" && !isPendingReview;

                      let statusLabel: string = a.status;
                      let statusTone: MobileCardStatusTone =
                        a.status === "On-Time"
                          ? "teal"
                          : a.status === "Late"
                            ? "sage"
                            : a.status === "On Leave"
                              ? "muted"
                              : "slate";
                      let highlightTone: MobileCardHighlightTone = "none";

                      if (isAwaitingHrFinal) {
                        statusLabel = "HR Review Needed";
                        statusTone = "teal";
                        highlightTone = "teal";
                      } else if (isAwaitingSupervisor) {
                        statusLabel = "Review Pending";
                        statusTone = "forest";
                        highlightTone = "sage";
                      } else if (hasPartialMissingPunch) {
                        statusLabel = missingOut && !missingIn ? "Missing Out" : missingIn && !missingOut ? "Missing In" : "Missing Punch";
                        statusTone = "slate";
                        highlightTone = "slate";
                      } else if (isUnexcusedAbsent) {
                        statusLabel = "Absent · No Punch";
                        statusTone = "slate";
                        highlightTone = "slate";
                      }

                      const reqWindow =
                        a.requestedIn || a.requestedOut
                          ? `${a.requestedIn || a.in || "—"} – ${a.requestedOut || a.out || "—"}`
                          : a.status === "Late"
                            ? `09:00 AM – ${a.out || "—"}`
                            : null;

                      const calloutSlot = isAwaitingHrFinal ? (
                        <div className="rounded-xl border border-[#CBE7DE] bg-[#F2FBF8] p-3 space-y-2">
                          <div className="flex flex-wrap items-center justify-between gap-x-2 gap-y-0.5">
                            <span className="inline-flex items-center gap-1.5 text-[11.5px] font-bold text-[#0E4D41]">
                              <ShieldCheck className="h-3.5 w-3.5 shrink-0" />
                              <span>Action: HR Final Approval</span>
                            </span>
                            {(a.supervisorName || a.forwardedTo) && (
                              <span className="text-[10.5px] font-medium text-[#5E706C]">
                                Lead: {a.supervisorName || a.forwardedTo}
                              </span>
                            )}
                          </div>
                          {reqWindow && (
                            <p className="text-[11px] text-[#203430] font-medium tabular-nums">
                              Requested: <span className="font-bold text-[#0E4D41]">{reqWindow}</span>
                              {a.reasonCategory ? ` · ${a.reasonCategory}` : ""}
                            </p>
                          )}
                          <div className="flex justify-end">
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                setSelectedTeamFixRecord(a);
                                setIsTeamFixOpen(true);
                              }}
                              className="h-8 px-3.5 rounded-lg bg-[#0E4D41] hover:bg-[#0B3C32] text-white text-[11px] font-semibold cursor-pointer"
                            >
                              Review &amp; Approve
                            </button>
                          </div>
                        </div>
                      ) : isAwaitingSupervisor ? (
                        <div className="rounded-xl border border-[#D4E6D8] bg-[#F6FAF5] p-3 space-y-2">
                          <div className="flex flex-wrap items-center justify-between gap-x-2 gap-y-0.5">
                            <span className="inline-flex items-center gap-1.5 text-[11.5px] font-bold text-[#0E4D41]">
                              <Clock className="h-3.5 w-3.5 text-[#0E4D41] shrink-0" />
                              <span>Pending Attendance Review</span>
                            </span>
                            {(a.supervisorName || a.forwardedTo) && (
                              <span className="text-[10.5px] font-medium text-[#5E706C]">
                                Lead: {a.supervisorName || a.forwardedTo}
                              </span>
                            )}
                          </div>
                          {reqWindow && (
                            <p className="text-[11px] text-[#203430] font-medium tabular-nums">
                              Requested: <span className="font-bold text-[#0E4D41]">{reqWindow}</span>
                              {a.reasonCategory ? ` · ${a.reasonCategory}` : ""}
                            </p>
                          )}
                          <div className="flex justify-end">
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                setSelectedTeamFixRecord(a);
                                setIsTeamFixOpen(true);
                              }}
                              className="h-8 px-3.5 rounded-lg bg-[#0E4D41] hover:bg-[#0B3C32] text-white text-[11px] font-semibold cursor-pointer"
                            >
                              Review Fix
                            </button>
                          </div>
                        </div>
                      ) : hasPartialMissingPunch ? (
                        <div className="rounded-xl border border-[#DCE2E0] bg-[#F7F9F8] p-3 space-y-1.5">
                          <div className="flex items-center gap-1.5 text-[11.5px] font-bold text-[#203430]">
                            <AlertCircle className="h-3.5 w-3.5 text-[#0E4D41] shrink-0" />
                            <span>
                              {missingOut && !missingIn ? "Missing Check-Out Punch" : missingIn && !missingOut ? "Missing Check-In Punch" : "Missing Shift Punches"}
                            </span>
                          </div>
                          <p className="text-[11px] text-[#5E706C] leading-snug">
                            Incomplete shift log. Needs punch verification or correction.
                          </p>
                        </div>
                      ) : isUnexcusedAbsent ? (
                        <div className="rounded-xl border border-[#DCE2E0] bg-[#F7F9F8] p-3 space-y-1">
                          <div className="flex items-center gap-1.5 text-[11.5px] font-bold text-[#203430]">
                            <AlertCircle className="h-3.5 w-3.5 text-[#203430] shrink-0" />
                            <span>Unexcused Absence · No Punches</span>
                          </div>
                          <p className="text-[11px] text-[#5E706C] leading-snug">
                            {a.comment || "No punches or approved leave recorded."}
                          </p>
                        </div>
                      ) : undefined;

                      return (
                        <MobileEmployeeCard
                          key={`mob-att-${a.id}-${i}`}
                          eyebrow={a.job || a.role || "Staff"}
                          status={{ label: statusLabel, tone: statusTone }}
                          highlightTone={highlightTone}
                          title={a.name}
                          subtitle={[a.dept, a.model].filter(Boolean).join(" · ") || a.id}
                          metaLine={
                            <div className="space-y-0.5">
                              <div className="text-[11px] font-medium text-[#5E706C]">{a.date}</div>
                              {a.status === "On Leave" ? (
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
                                      <span className="font-semibold text-[#1F312E]">{a.in}</span>
                                    )}
                                  </span>
                                  <span className="text-[#B8C2BF]" aria-hidden="true">·</span>
                                  <span>
                                    <span className="text-[#5E706C]">Out: </span>
                                    {missingOut ? (
                                      <span className="font-bold text-[#203430]">Not logged</span>
                                    ) : (
                                      <span className="font-semibold text-[#1F312E]">{a.out}</span>
                                    )}
                                  </span>
                                </div>
                              )}
                            </div>
                          }
                          chips={[
                            { label: a.id, tone: "neutral" },
                            ...(hasPartialMissingPunch
                              ? [
                                  {
                                    label: missingOut && !missingIn ? "Missing Check-Out" : missingIn && !missingOut ? "Missing Check-In" : "Missing Punches",
                                    tone: "neutral" as const,
                                  },
                                ]
                              : []),
                            ...(a.duration && a.duration !== "–" && a.duration !== "—"
                              ? [{ label: a.duration, tone: "sage" as const }]
                              : []),
                          ]}
                          calloutSlot={calloutSlot}
                          avatarSrc={a.avatar}
                          avatarAlt={a.name}
                          avatarFallback={a.name}
                          onCardClick={() =>
                            isPendingReview
                              ? (setSelectedTeamFixRecord(a), setIsTeamFixOpen(true))
                              : navigate("/attendance")
                          }
                          expandAriaLabel={`Show shift details for ${a.name}`}
                          specs={[
                            { label: "Role", value: a.job || a.role || "Staff" },
                            { label: "Department", value: a.dept || "—" },
                            { label: "Check In", value: missingIn ? <span className="text-[#203430]">Not logged</span> : a.in || "—" },
                            { label: "Check Out", value: missingOut ? <span className="text-[#203430]">Not logged</span> : a.out || "—" },
                            { label: "Date", value: a.date },
                            { label: "Work Model", value: a.model || "—" },
                          ]}
                          actionsSlot={
                            <>
                              <button
                                type="button"
                                onClick={() => navigate(`/employees/${a.id}`)}
                                className="h-9 px-3.5 rounded-xl bg-white border border-[#DCE2E0] hover:bg-[#F7F9F8] text-[#203430] text-xs font-semibold cursor-pointer"
                              >
                                View Profile
                              </button>
                              <button
                                type="button"
                                onClick={() =>
                                  isPendingReview
                                    ? (setSelectedTeamFixRecord(a), setIsTeamFixOpen(true))
                                    : navigate("/attendance")
                                }
                                className="h-9 px-3.5 rounded-xl bg-[#0E4D41] hover:bg-[#0B3C32] text-white text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer transition-colors"
                              >
                                <span>{isPendingReview ? "Review Fix" : "Attendance"}</span>
                                <ArrowUpRight className="h-3.5 w-3.5" />
                              </button>
                            </>
                          }
                        />
                      );
                    })}
                  </div>

                  {/* Desktop Table */}
                  <div className="hidden sm:block overflow-x-auto flex-1">
                    <table className="w-full text-left">
                      <thead className="bg-[#F7F7F7] rounded-[8px]">
                        <tr className="text-[10px] text-[#63716E] font-normal">
                          <th className="px-3 py-2">
                            <span className="flex items-center gap-1">Name <ArrowUpDown className="h-3 w-3" /></span>
                          </th>
                          <th className="px-3 py-2">
                            <span className="flex items-center gap-1">Job Title <ArrowUpDown className="h-3 w-3" /></span>
                          </th>
                          <th className="px-3 py-2">
                            <span className="flex items-center gap-1">Date <ArrowUpDown className="h-3 w-3" /></span>
                          </th>
                          <th className="px-3 py-2">
                            <span className="flex items-center gap-1">Check In <ArrowUpDown className="h-3 w-3" /></span>
                          </th>
                          <th className="px-3 py-2">
                            <span className="flex items-center gap-1">Check Out <ArrowUpDown className="h-3 w-3" /></span>
                          </th>
                          <th className="px-3 py-2">
                            <span className="flex items-center gap-1">Status <ArrowUpDown className="h-3 w-3" /></span>
                          </th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-[#E5E6E6]">
                        {currentAttendanceRows.map((a, i) => (
                          <tr key={i} className="h-[48px] hover:bg-[#F7F7F7]/50 transition-colors">
                            <td className="px-3 py-1">
                              <div className="flex items-center gap-2.5">
                                <img
                                  src={a.avatar}
                                  className="h-8 w-8 rounded-full object-cover shrink-0"
                                  alt={a.name}
                                />
                                <div>
                                  <p className="text-[11px] font-medium text-[#203430]">
                                    {a.name}
                                  </p>
                                  <p className="text-[10px] text-[#63716E]">
                                    {a.id}
                                  </p>
                                </div>
                              </div>
                            </td>
                            <td className="px-3 py-1">
                              <div>
                                <p className="text-[11px] font-medium text-[#203430]">
                                  {a.job || a.role}
                                </p>
                                <p className="text-[10px] text-[#757575]">
                                  {a.dept}
                                </p>
                              </div>
                            </td>
                            <td className="px-3 py-1 text-[11px] text-[#203430]">
                              {a.date}
                            </td>
                            <td className="px-3 py-1 text-[11px] text-[#203430]">
                              {a.in}
                            </td>
                            <td className="px-3 py-1 text-[11px] text-[#203430]">
                              {a.out}
                            </td>
                            <td className="px-3 py-1">
                              <span
                                className={cn(
                                  "inline-flex items-center justify-center px-2.5 py-0.5 rounded-[9px] text-[11px] font-normal",
                                  a.status === "On-Time"
                                    ? "bg-[#35BFA3] text-white"
                                    : a.status === "Late"
                                      ? "bg-[#E4F2D3] text-[#203430]"
                                      : a.status === "On Leave"
                                        ? "bg-[#E5E6E6] text-[#203430]"
                                        : "bg-[#0E4D41] text-white"
                                )}
                              >
                                {a.status}
                              </span>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>

                  {/* Table Pagination Controls */}
                  <div className="flex items-center justify-between pt-2 border-t border-[#E5E6E6]">
                    <p className="text-[11px] text-[#63716E]">
                      Showing{" "}
                      <span className="font-semibold text-[#203430]">
                        {(attendancePage - 1) * pageSize + 1}
                      </span>{" "}
                      to{" "}
                      <span className="font-semibold text-[#203430]">
                        {Math.min(attendancePage * pageSize, attendance.length)}
                      </span>{" "}
                      of{" "}
                      <span className="font-semibold text-[#203430]">
                        {attendance.length}
                      </span>{" "}
                      employees
                    </p>
                    <div className="flex items-center gap-1.5">
                      <button
                        onClick={() => setAttendancePage(Math.max(1, attendancePage - 1))}
                        disabled={attendancePage === 1}
                        className="p-1.5 rounded-[8px] bg-[#F7F7F7] text-[#203430] disabled:opacity-40 cursor-pointer border-none"
                      >
                        <ChevronLeft className="h-4 w-4" />
                      </button>
                      {Array.from({ length: totalAttendancePages }, (_, pIdx) => pIdx + 1).map(
                        (pageNum) => (
                          <button
                            key={pageNum}
                            onClick={() => setAttendancePage(pageNum)}
                            className={cn(
                              "h-7 w-7 rounded-[8px] text-[11px] font-bold transition-colors cursor-pointer border-none",
                              attendancePage === pageNum
                                ? "bg-[#0E4D41] text-white"
                                : "bg-[#F7F7F7] text-[#203430] hover:bg-slate-200"
                            )}
                          >
                            {pageNum}
                          </button>
                        )
                      )}
                      <button
                        onClick={() => setAttendancePage(Math.min(totalAttendancePages, attendancePage + 1))}
                        disabled={attendancePage === totalAttendancePages}
                        className="p-1.5 rounded-[8px] bg-[#F7F7F7] text-[#203430] disabled:opacity-40 cursor-pointer border-none"
                      >
                        <ChevronRight className="h-4 w-4" />
                      </button>
                    </div>
                  </div>
                </>
              )}
            </Card>
          </div>

          {/* Right Column Group */}
          <div className="lg:col-span-4 flex flex-col gap-5 h-auto lg:h-[1214px]">
            {/* Team Performance Card */}
            <Card className="p-4 border-none rounded-[16px] bg-white shadow-sm flex flex-col justify-between h-auto lg:h-[300px]">
              <div className="flex items-center justify-between">
                <h3 className="text-[16px] font-semibold text-[#203430]">
                  Team Performance
                </h3>

                <TeamHubDatePicker
                  mode="hybrid"
                  label={teamPerfTimeframe}
                  presets={["Last 6 Months", "This Year", "Last 30 Days"]}
                  onPresetSelect={(p) => setTeamPerfTimeframe(p)}
                  onChange={({ label: l }) => setTeamPerfTimeframe(l)}
                  icon={false}
                  buttonClassName="text-[12px] px-3 py-1.5 font-medium"
                />
              </div>

              {employeesList.length === 0 ? (
                <div className="py-8 px-4 text-center border border-dashed border-[#E5E6E6] rounded-xl flex flex-col items-center justify-center space-y-2 bg-[#F7F7F7]/40 my-auto">
                  <Users className="h-6 w-6 text-[#63716E]/70" />
                  <p className="text-[13px] font-bold text-[#203430]">
                    No Performance Metrics Available
                  </p>
                  <p className="text-[10px] text-[#63716E] max-w-xs leading-relaxed">
                    Team performance analytics will generate as employee appraisals and evaluations are recorded.
                  </p>
                  <button
                    type="button"
                    onClick={() => navigate("/performance")}
                    className="text-[11px] bg-[#0E4D41] text-white font-semibold px-3.5 py-1.5 rounded-lg hover:bg-[#0B3C32] cursor-pointer border-none mt-1 shadow-2xs"
                  >
                    Conduct Review
                  </button>
                </div>
              ) : (
                <>
                  <div>
                    <span className="text-[24px] font-semibold text-[#203430]">
                      89.52%
                    </span>
                    <div className="flex items-center gap-1.5 mt-0.5">
                      <span className="bg-[#E4F2D3] text-[#0E4D41] text-[11px] font-medium px-1.5 py-0.5 rounded-[8px] flex items-center gap-0.5">
                        <ArrowUpRight className="h-3 w-3 text-[#35BFA3]" /> +3.84%
                      </span>
                      <span className="text-[11px] text-[#63716E]">
                        Increased vs last week
                      </span>
                    </div>
                  </div>

                  {/* Fix Bug 1: Chart Blue Border bug fixed using outline-none and tabIndex={-1} */}
                  <div className="h-[150px] w-full relative pt-2 focus:outline-none outline-none">
                    <ResponsiveContainer width="100%" height="100%">
                      <AreaChart
                        data={getTeamPerfData(teamPerfTimeframe)}
                        margin={{ top: 30, right: 10, left: -20, bottom: 0 }}
                        style={{ outline: "none" }}
                      >
                        <defs>
                          <linearGradient id="colorPerfGrad" x1="0" y1="0" x2="0" y2="1">
                            <stop offset="5%" stopColor="#35BFA3" stopOpacity={0.25} />
                            <stop offset="95%" stopColor="#E4F2D3" stopOpacity={0} />
                          </linearGradient>
                        </defs>
                        <YAxis
                          domain={[0, 100]}
                          ticks={[0, 25, 50, 75, 100]}
                          axisLine={false}
                          tickLine={false}
                          tick={{ fontSize: 9, fill: "#63716E" }}
                          tickFormatter={(val) => `${val}%`}
                        />
                        <XAxis
                          dataKey="name"
                          axisLine={false}
                          tickLine={false}
                          tick={{ fontSize: 10, fill: "#63716E" }}
                        />
                        <Area
                          type="monotone"
                          dataKey="value"
                          stroke="#35BFA3"
                          strokeWidth={2}
                          fill="url(#colorPerfGrad)"
                        />
                      </AreaChart>
                    </ResponsiveContainer>

                    {/* Active Callout Overlay */}
                    <div className="absolute right-[18%] top-0 flex flex-col items-center pointer-events-none">
                      <div className="bg-white px-2 py-0.5 rounded-[6px] shadow-md border border-[#E5E6E6] text-center">
                        <p className="text-[8px] text-[#63716E]">May 2035</p>
                        <p className="text-[11px] font-bold text-[#0E4D41]">95.2%</p>
                      </div>
                      <div className="w-2 h-2 rounded-full bg-[#35BFA3] ring-4 ring-[#35BFA3]/30 my-0.5" />
                      <div className="w-0.5 h-16 border-r border-dashed border-[#A4ACAB]" />
                    </div>
                  </div>
                </>
              )}
            </Card>

            {/* Employment Status Card */}
            <Card className="p-4 border-none rounded-[16px] bg-white shadow-sm flex flex-col justify-between h-auto lg:h-[283px]">
              <div className="flex items-center justify-between">
                <h3 className="text-[16px] font-semibold text-[#203430]">
                  Employment Status
                </h3>

                {/* Menu ... button for Employment Status */}
                <CardActionMenu
                  open={activeMenu === "empStatus"}
                  onOpenChange={(next) => setActiveMenu(next ? "empStatus" : null)}
                  title="Employment Status"
                  subtitle={`${employeesCount} total staff`}
                  desktopMenuWidthClass="w-48"
                  triggerClassName="text-[#363B3F] hover:bg-slate-100 p-1 rounded-lg"
                  iconClassName="h-5 w-5 text-[#363B3F]"
                  actions={[
                    {
                      label: "View Employee Roster",
                      icon: <Users className="h-4 w-4" />,
                      tone: "primary",
                      onClick: () => navigate("/employees"),
                    },
                  ]}
                />
              </div>

              <div>
                <span className="text-[24px] font-semibold text-[#203430]">
                  {employeesCount}
                </span>
                <span className="text-[11px] text-[#63716E] ml-1.5">
                  Employees
                </span>
              </div>

              {/* Multi-segment Status Progress Bar */}
              <div className="h-2.5 w-full flex bg-[#F7F7F7] rounded-full overflow-hidden">
                <div className="h-full bg-[#0E4D41]" style={{ width: `${ftPct}%` }} />
                <div className="h-full bg-[#35BFA3]" style={{ width: `${ptPct}%` }} />
                <div className="h-full bg-[#E4F2D3]" style={{ width: `${flPct}%` }} />
                <div className="h-full bg-[#A4ACAB]" style={{ width: `${inPct}%` }} />
              </div>
              <div className="flex justify-between text-[11px] text-[#63716E] -mt-2">
                <span>0%</span>
                <span>100%</span>
              </div>

              {/* 2x2 Legend Grid */}
              <div className="grid grid-cols-2 gap-4 pt-1">
                {[
                  {
                    label: "Full-Time",
                    pct: `${ftPct}%`,
                    emp: `${fullTimeCount} Employees`,
                    color: "bg-[#0E4D41]",
                  },
                  {
                    label: "Part-Time",
                    pct: `${ptPct}%`,
                    emp: `${partTimeCount} Employees`,
                    color: "bg-[#35BFA3]",
                  },
                  {
                    label: "Freelance",
                    pct: `${flPct}%`,
                    emp: `${freelanceCount} Employees`,
                    color: "bg-[#E4F2D3]",
                  },
                  {
                    label: "Internship",
                    pct: `${inPct}%`,
                    emp: `${internCount} Employees`,
                    color: "bg-[#A4ACAB]",
                  },
                ].map((item) => (
                  <div key={item.label} className="space-y-0.5">
                    <div className="flex items-center gap-1.5">
                      <div className={cn("h-2 w-2 rounded-full", item.color)} />
                      <span className="text-[12px] font-semibold text-[#203430]">
                        {item.label}
                      </span>
                    </div>
                    <p className="text-[12px] text-[#63716E] pl-3.5">
                      <span className="font-bold">{item.pct}</span> – {item.emp}
                    </p>
                  </div>
                ))}
              </div>
            </Card>

            {/* Tasks Card (includes Pending Requests & Actions + Checklist Tasks) */}
            <Card
              id="tasks-card-section"
              className="p-4 border-none rounded-[16px] bg-white shadow-sm flex flex-col gap-3 h-auto max-h-[420px] lg:max-h-none lg:h-[308px]"
            >
              {(() => {
                const showPendingQueue = canView("leave") || canView("attendance");
                const expiringContracts =
                  roleId === "hr_manager" && !liveData.isApiMode
                    ? getExpiringContracts(
                        getCollection("db_employees", initialEmployees),
                        60
                      )
                    : [];
                const pendingQueueCount =
                  (showPendingQueue
                    ? myPendingLeaves.length +
                      myPendingFixes.length +
                      teamPendingLeaves.length +
                      teamPendingFixes.length
                    : 0) + expiringContracts.length;
                const incompleteTasksCount = tasks.filter((t) => !t.completed).length;
                const totalActionCount = pendingQueueCount + incompleteTasksCount;

                return (
                  <>
                    <div className="flex items-center justify-between shrink-0">
                      <div className="flex items-center gap-2">
                        <h3 className="text-[16px] font-semibold text-[#203430]">
                          Tasks
                        </h3>
                        {totalActionCount > 0 && (
                          <span className="inline-flex items-center justify-center min-w-[20px] h-5 px-1.5 rounded-full bg-[#E4F2D3] text-[#0E4D41] text-[11px] font-bold tabular-nums">
                            {totalActionCount}
                          </span>
                        )}
                      </div>

                      {/* Add Task + Menu ... button for Tasks */}
                      <div className="relative flex items-center gap-1">
                        <button
                          type="button"
                          onClick={handleOpenAddTaskModal}
                          className="inline-flex items-center gap-1 text-[11px] bg-white hover:bg-[#F7F9F8] text-[#203430] border border-[#DCE2E0] font-semibold px-2.5 py-1 rounded-[8px] cursor-pointer transition-colors whitespace-nowrap"
                        >
                          <Plus className="h-3 w-3 text-[#0E4D41]" />
                          <span>Add Task</span>
                        </button>
                        <CardActionMenu
                          open={activeMenu === "tasksMenu"}
                          onOpenChange={(next) => setActiveMenu(next ? "tasksMenu" : null)}
                          title="Tasks & Approvals"
                          subtitle="Manage checklist items"
                          desktopMenuWidthClass="w-48"
                          triggerClassName="text-[#363B3F] hover:bg-slate-100 p-1 rounded-lg"
                          iconClassName="h-5 w-5 text-[#363B3F]"
                          actions={[
                            {
                              label: "Add New Task...",
                              icon: <Plus className="h-4 w-4" />,
                              tone: "primary",
                              onClick: handleOpenAddTaskModal,
                            },
                            {
                              label: "Clear Tasks List",
                              icon: <RotateCcw className="h-4 w-4" />,
                              tone: "danger",
                              onClick: () => {
                                const prevTasks = [...tasks];
                                setTasks([]);
                                saveCollection("db_tasks", []);
                                showToast("Cleared all tasks!", () => {
                                  setTasks(prevTasks);
                                  saveCollection("db_tasks", prevTasks);
                                  showToast("Restored tasks list.");
                                });
                              },
                            },
                          ]}
                        />
                      </div>
                    </div>

                    {pendingQueueCount === 0 && tasks.length === 0 ? (
                      <div className="py-6 text-center border border-dashed border-[#E5E6E6] rounded-xl flex flex-col items-center justify-center space-y-2 bg-[#F7F7F7]/30 my-auto">
                        <CheckCircle2 className="h-7 w-7 text-[#35BFA3]" />
                        <div>
                          <p className="text-[12px] font-bold text-[#203430]">
                            You're all caught up!
                          </p>
                          <p className="text-[10px] text-[#63716E]">
                            No outstanding tasks or pending requests found.
                          </p>
                        </div>
                        <button
                          type="button"
                          onClick={handleOpenAddTaskModal}
                          className="text-[11px] font-semibold text-white bg-[#0E4D41] hover:bg-[#0B3C32] px-3 py-1.5 rounded-lg border-none cursor-pointer transition-colors"
                        >
                          + Add Task
                        </button>
                      </div>
                    ) : (
                      <div className="space-y-2 flex-1 min-h-0 overflow-y-auto pr-1 custom-scrollbar">
                        {expiringContracts.map((item) => (
                          <div
                            key={`contract-exp-${item.employee.id}`}
                            className="flex items-center justify-between gap-2 px-2.5 py-2 rounded-xl bg-amber-50/70 border border-amber-200"
                          >
                            <div className="min-w-0">
                              <p className="text-[12px] font-semibold text-[#203430] truncate">
                                {item.employee.name} · Contract Expiry
                              </p>
                              <p className="text-[10.5px] text-[#63716E] truncate">
                                {item.daysRemaining < 0
                                  ? "Expired"
                                  : `Ends in ${item.daysRemaining}d (${item.endDateISO})`}
                              </p>
                            </div>
                            <button
                              type="button"
                              onClick={() => navigate("/employees?expiring=1")}
                              className="px-2.5 py-1 rounded-lg bg-[#0E4D41] hover:bg-[#175f51] text-white text-[11px] font-semibold cursor-pointer border-none transition-colors whitespace-nowrap shrink-0"
                            >
                              View
                            </button>
                          </div>
                        ))}

                        {showPendingQueue &&
                          teamPendingLeaves.map((lv, idx) => (
                            <div
                              key={`task-team-lv-${lv.id}-${lv.submit}-${idx}`}
                              className="flex items-center justify-between gap-2 px-2.5 py-2 rounded-xl bg-[#F8FCF3] border border-[#E4F2D3]"
                            >
                              <div className="min-w-0">
                                <p className="text-[12px] font-semibold text-[#203430] truncate">
                                  {lv.name} · {lv.type}
                                </p>
                                <p className="text-[10.5px] text-[#63716E] truncate">
                                  {lv.period} ({lv.duration}) · Pending Approval
                                </p>
                              </div>
                              <button
                                type="button"
                                onClick={() => {
                                  setSelectedLeaveReview(lv);
                                  setIsLeaveReviewOpen(true);
                                }}
                                className="px-2.5 py-1 rounded-lg bg-[#0E4D41] hover:bg-[#175f51] text-white text-[11px] font-semibold cursor-pointer border-none transition-colors whitespace-nowrap shrink-0"
                              >
                                Review
                              </button>
                            </div>
                          ))}

                        {showPendingQueue &&
                          teamPendingFixes.map((fx, idx) => (
                            <div
                              key={`task-team-fx-${fx.id}-${fx.date}-${idx}`}
                              className="flex items-center justify-between gap-2 px-2.5 py-2 rounded-xl bg-[#F8FCF3] border border-[#E4F2D3]"
                            >
                              <div className="min-w-0">
                                <p className="text-[12px] font-semibold text-[#203430] truncate">
                                  {fx.name} · Punch Fix
                                </p>
                                <p className="text-[10.5px] text-[#63716E] truncate">
                                  {fx.date} · Forwarded for approval
                                </p>
                              </div>
                              <button
                                type="button"
                                onClick={() => {
                                  setSelectedTeamFixRecord(fx);
                                  setIsTeamFixOpen(true);
                                }}
                                className="px-2.5 py-1 rounded-lg bg-[#0E4D41] hover:bg-[#175f51] text-white text-[11px] font-semibold cursor-pointer border-none transition-colors whitespace-nowrap shrink-0"
                              >
                                Review
                              </button>
                            </div>
                          ))}

                        {showPendingQueue &&
                          myPendingLeaves.map((lv, idx) => (
                            <div
                              key={`task-my-lv-${lv.id}-${lv.submit}-${idx}`}
                              className="flex items-center justify-between gap-2 px-2.5 py-2 rounded-xl bg-[#F7F7F7] border border-[#EBECEB]"
                            >
                              <div className="min-w-0">
                                <p className="text-[12px] font-semibold text-[#203430] truncate">
                                  My {lv.type} · {lv.period}
                                </p>
                                <p className="text-[10.5px] text-[#63716E] truncate">
                                  Pending approval · {lv.duration}
                                </p>
                              </div>
                              <button
                                type="button"
                                onClick={() => handleWithdrawOwnLeave(lv)}
                                className="px-2.5 py-1 rounded-lg bg-white hover:bg-[#F7F7F7] text-[#475569] hover:text-[#203430] border border-[#DCE2E0] text-[11px] font-semibold cursor-pointer transition-colors whitespace-nowrap shrink-0"
                              >
                                Withdraw
                              </button>
                            </div>
                          ))}

                        {showPendingQueue &&
                          myPendingFixes.map((fx, idx) => (
                            <div
                              key={`task-my-fx-${fx.id}-${fx.date}-${idx}`}
                              className="flex items-center justify-between gap-2 px-2.5 py-2 rounded-xl bg-[#F7F7F7] border border-[#EBECEB]"
                            >
                              <div className="min-w-0">
                                <p className="text-[12px] font-semibold text-[#203430] truncate">
                                  My Punch Fix · {fx.date}
                                </p>
                                <p className="text-[10.5px] text-[#63716E] truncate">
                                  {fx.requestedIn || fx.in} – {fx.requestedOut || fx.out} · Pending
                                </p>
                              </div>
                              <div className="flex items-center gap-1.5 shrink-0">
                                <button
                                  type="button"
                                  onClick={() => handleOpenSelfPunchFix(fx)}
                                  className="px-2 py-1 rounded-lg bg-white hover:bg-[#F7F9F8] text-[#203430] border border-[#DCE2E0] text-[11px] font-semibold cursor-pointer transition-colors whitespace-nowrap"
                                >
                                  Edit
                                </button>
                                <button
                                  type="button"
                                  onClick={() => handleWithdrawOwnFix(fx)}
                                  className="px-2 py-1 rounded-lg bg-white hover:bg-[#F7F7F7] text-[#475569] hover:text-[#203430] border border-[#DCE2E0] text-[11px] font-semibold cursor-pointer transition-colors whitespace-nowrap"
                                >
                                  Withdraw
                                </button>
                              </div>
                            </div>
                          ))}

                        {tasks.map((task, i) => (
                          <div
                            key={`checklist-${i}`}
                            className="flex gap-3 items-start pt-2 first:pt-0 border-t border-[#EBECEB] first:border-t-0"
                          >
                            <button
                              type="button"
                              onClick={() => handleToggleTask(i)}
                              className="mt-0.5 flex-shrink-0 cursor-pointer border-none bg-transparent p-0"
                            >
                              {task.completed ? (
                                <div className="h-4 w-4 rounded-[4px] bg-[#35BFA3] text-white flex items-center justify-center text-[10px]">
                                  ✓
                                </div>
                              ) : (
                                <div className="h-4 w-4 rounded-[4px] border border-[#E5E6E6] bg-[#F7F7F7]" />
                              )}
                            </button>
                            <div className="space-y-1 flex-grow min-w-0">
                              <p
                                className={cn(
                                  "text-[12px] leading-snug",
                                  task.completed
                                    ? "text-[#63716E] line-through"
                                    : "text-[#203430] font-normal"
                                )}
                              >
                                {task.title}
                              </p>
                              <div className="flex flex-wrap items-center gap-1.5">
                                <span className="bg-[#E4F2D3] text-[#0E4D41] text-[10.5px] font-medium px-2 py-0.5 rounded-[6px]">
                                  {task.category}
                                </span>
                                <span className="bg-[#F7F7F7] text-[#63716E] text-[10.5px] font-medium px-2 py-0.5 rounded-[6px]">
                                  {task.date}
                                </span>
                                {task.priority === "High" && (
                                  <span className="bg-amber-50 text-amber-800 text-[10.5px] font-semibold px-2 py-0.5 rounded-[6px]">
                                    High Priority
                                  </span>
                                )}
                              </div>
                            </div>
                          </div>
                        ))}
                      </div>
                    )}
                  </>
                );
              })()}
            </Card>

            {/* Recent Activities Card */}
            <Card className="p-4 border-none rounded-[16px] bg-white shadow-sm flex flex-col justify-between h-auto lg:h-[263px]">
              <div className="flex items-center justify-between">
                <h3 className="text-[16px] font-semibold text-[#203430]">
                  Recent Activities
                </h3>

                {/* Menu ... button for Recent Activities */}
                <CardActionMenu
                  open={activeMenu === "activitiesMenu"}
                  onOpenChange={(next) => setActiveMenu(next ? "activitiesMenu" : null)}
                  title="Recent Activities"
                  subtitle="System activity feed"
                  desktopMenuWidthClass="w-48"
                  triggerClassName="text-[#363B3F] hover:bg-slate-100 p-1 rounded-lg"
                  iconClassName="h-5 w-5 text-[#363B3F]"
                  actions={[
                    {
                      label: "Clear Activity Log",
                      icon: <RotateCcw className="h-4 w-4" />,
                      tone: "danger",
                      onClick: () => {
                        const prevActivities = [...activities];
                        setActivities([]);
                        saveCollection("db_activities", []);
                        showToast("Cleared activity log!", () => {
                          setActivities(prevActivities);
                          saveCollection("db_activities", prevActivities);
                          showToast("Restored activity log.");
                        });
                      },
                    },
                  ]}
                />
              </div>

              {/* Fix Bug 7: Real / Empty state for Recent Activities */}
              {activities.length === 0 ? (
                <div className="py-8 text-center border border-dashed border-[#E5E6E6] rounded-xl flex flex-col items-center justify-center space-y-1 bg-[#F7F7F7]/30 my-auto">
                  <Clock className="h-7 w-7 text-[#A4ACAB]" />
                  <p className="text-[12px] font-bold text-[#203430]">
                    No recent activity to display
                  </p>
                  <p className="text-[10px] text-[#63716E]">
                    Actions performed in the system will log here.
                  </p>
                </div>
              ) : (
                <div className="space-y-3 flex-1 flex flex-col justify-around">
                  {activities.map((activity, i) => (
                    <div key={i} className="flex gap-3 items-center">
                      <img
                        src={activity.avatar}
                        className="h-8 w-8 rounded-full shrink-0 object-cover"
                        alt={activity.name}
                      />
                      <div className="space-y-0.5">
                        <p className="text-[12px] leading-snug text-[#203430]">
                          <span className="font-bold">{activity.name}</span>{" "}
                          <span>{activity.action}</span>
                        </p>
                        <p className="text-[10px] text-[#63716E]">
                          19 June 2035 – {activity.time}
                        </p>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </Card>
          </div>
        </div>
      </div>

      {/* Footer Legal & Links */}
      <footer className="mt-8 py-4 border-t border-[#E5E6E6] flex flex-col sm:flex-row items-center justify-between gap-4">
        <p className="text-[12px] font-bold text-[#203430]">
          Copyright © 2025 Peterdraw
        </p>
        <div className="flex gap-6">
          <a href="#" className="text-[12px] text-[#63716E] hover:text-[#35BFA3] transition-colors">
            Privacy Policy
          </a>
          <a href="#" className="text-[12px] text-[#63716E] hover:text-[#35BFA3] transition-colors">
            Term and conditions
          </a>
          <a href="#" className="text-[12px] text-[#63716E] hover:text-[#35BFA3] transition-colors">
            Contact
          </a>
        </div>
      </footer>

      {/* Dynamic Toast with Optional Undo */}
      {toastState && (
        <div className="fixed bottom-16 sm:bottom-6 right-4 sm:right-6 left-4 sm:left-auto z-[2000] bg-[#203430] text-white px-4 sm:px-5 py-3 rounded-[12px] shadow-2xl flex items-center justify-between gap-3 border border-white/10 animate-[slideUp_0.3s_ease-out]">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="h-5 w-5 bg-[#35BFA3] rounded-full flex items-center justify-center text-white font-bold text-[10px] shrink-0">
              ✓
            </div>
            <p className="text-[12px] font-bold leading-tight truncate">{toastState.message}</p>
          </div>
          {toastState.onUndo && (
            <button
              type="button"
              onClick={() => {
                const fn = toastState.onUndo;
                setToastState(null);
                if (toastTimerRef.current) window.clearTimeout(toastTimerRef.current);
                fn?.();
              }}
              className="px-2.5 py-1 rounded-lg bg-white hover:bg-[#F2F4F3] text-[#0E4D41] text-[11px] font-bold border-none cursor-pointer shrink-0 flex items-center gap-1 transition-colors"
            >
              <RotateCcw className="h-3 w-3" />
              <span>Undo</span>
            </button>
          )}
        </div>
      )}

      {/* Approval Review Modals (Apply Leave, Fix Punch, and Add Task are rendered globally) */}
      <LeaveReviewModal
        isOpen={isLeaveReviewOpen}
        onClose={() => setIsLeaveReviewOpen(false)}
        record={selectedLeaveReview}
        onApprove={(updated, remark) => {
          if (liveData.isApiMode && (updated as any).apiId) {
            liveData
              .decideLiveLeave(
                (updated as any).apiId,
                (updated as any).apiVersion ?? (updated as any).version ?? 1,
                "approve",
                remark || ""
              )
              .then(() => showToast(`Approved leave for ${updated.name}`))
              .catch(() => showToast(`Failed to approve leave for ${updated.name}`));
            return;
          }
          showToast(`Approved leave for ${updated.name}`);
        }}
        onReject={(updated, remark) => {
          if (liveData.isApiMode && (updated as any).apiId) {
            liveData
              .decideLiveLeave(
                (updated as any).apiId,
                (updated as any).apiVersion ?? (updated as any).version ?? 1,
                "reject",
                remark || ""
              )
              .then(() => showToast(`Rejected leave for ${updated.name}`))
              .catch(() => showToast(`Failed to reject leave for ${updated.name}`));
            return;
          }
          showToast(`Rejected leave for ${updated.name}`);
        }}
        onWithdraw={handleWithdrawOwnLeave}
      />

      <AttendanceCorrectionModal
        isOpen={isTeamFixOpen}
        onClose={() => setIsTeamFixOpen(false)}
        record={selectedTeamFixRecord}
        onApproveBySupervisor={(recordId, remark) => {
          if (liveData.isApiMode && (selectedTeamFixRecord as any)?.apiCorrId) {
            liveData
              .decideLiveCorrection(
                (selectedTeamFixRecord as any).apiCorrId,
                (selectedTeamFixRecord as any).corrVersion ?? 1,
                "lead",
                "approve",
                remark
              )
              .then(() => {
                setSelectedTeamFixRecord((prev) =>
                  prev ? { ...prev, forwardedStatus: "Approved", supervisorRemark: remark } : null
                );
                showToast("Supervisor approval recorded.");
              })
              .catch(() => showToast("Failed to record supervisor approval."));
            return;
          }
          const ts = new Date().toLocaleDateString("en-GB", { day: "2-digit", month: "short", year: "numeric" });
          const fullAtt = getCollection<AttendanceRecord[]>("db_attendance", initialAttendance);
          const next = fullAtt.map((r) =>
            r.id === recordId && (!selectedTeamFixRecord?.date || r.date === selectedTeamFixRecord.date)
              ? { ...r, forwardedStatus: "Approved", supervisorRemark: remark, supervisorReviewedAt: ts }
              : r
          );
          saveCollection("db_attendance", next);
          setAttendance(next);
          setSelectedTeamFixRecord((prev) => (prev ? { ...prev, forwardedStatus: "Approved", supervisorRemark: remark } : null));
          showToast("Supervisor approval recorded.");
        }}
        onRejectBySupervisor={(recordId, remark) => {
          if (liveData.isApiMode && (selectedTeamFixRecord as any)?.apiCorrId) {
            liveData
              .decideLiveCorrection(
                (selectedTeamFixRecord as any).apiCorrId,
                (selectedTeamFixRecord as any).corrVersion ?? 1,
                "lead",
                "reject",
                remark
              )
              .then(() => {
                setSelectedTeamFixRecord((prev) =>
                  prev ? { ...prev, forwardedStatus: "Rejected", supervisorRemark: remark } : null
                );
                showToast("Supervisor rejection recorded.");
              })
              .catch(() => showToast("Failed to record supervisor rejection."));
            return;
          }
          const ts = new Date().toLocaleDateString("en-GB", { day: "2-digit", month: "short", year: "numeric" });
          const fullAtt = getCollection<AttendanceRecord[]>("db_attendance", initialAttendance);
          const next = fullAtt.map((r) =>
            r.id === recordId && (!selectedTeamFixRecord?.date || r.date === selectedTeamFixRecord.date)
              ? { ...r, forwardedStatus: "Rejected", supervisorRemark: remark, supervisorReviewedAt: ts }
              : r
          );
          saveCollection("db_attendance", next);
          setAttendance(next);
          setSelectedTeamFixRecord((prev) => (prev ? { ...prev, forwardedStatus: "Rejected", supervisorRemark: remark } : null));
          showToast("Supervisor rejection recorded.");
        }}
        onFinalApproveByAdmin={(recordId, adminRemark) => {
          if (liveData.isApiMode && (selectedTeamFixRecord as any)?.apiCorrId) {
            liveData
              .decideLiveCorrection(
                (selectedTeamFixRecord as any).apiCorrId,
                (selectedTeamFixRecord as any).corrVersion ?? 1,
                "hr",
                "approve",
                adminRemark
              )
              .then(() => {
                setSelectedTeamFixRecord((prev) =>
                  prev ? { ...prev, hrApprovalStatus: "Approved", status: "On-Time" } : null
                );
                showToast("Final HR approval granted!");
              })
              .catch(() => showToast("Failed to grant final HR approval."));
            return;
          }
          const ts = new Date().toLocaleDateString("en-GB", { day: "2-digit", month: "short", year: "numeric" });
          const fullAtt = getCollection<AttendanceRecord[]>("db_attendance", initialAttendance);
          const next = fullAtt.map((r) =>
            r.id === recordId && (!selectedTeamFixRecord?.date || r.date === selectedTeamFixRecord.date)
              ? {
                  ...r,
                  hrApprovalStatus: "Approved",
                  status: "On-Time",
                  in: r.requestedIn || (r.status === "Late" ? "09:00 AM" : r.in),
                  out: r.requestedOut || r.out,
                  adminRemark: adminRemark || r.adminRemark,
                  hrReviewedAt: ts,
                }
              : r
          );
          saveCollection("db_attendance", next);
          setAttendance(next);
          setSelectedTeamFixRecord((prev) => (prev ? { ...prev, hrApprovalStatus: "Approved", status: "On-Time" } : null));
          showToast("Final HR approval granted!");
        }}
        onFinalRejectByAdmin={(recordId, adminRemark) => {
          if (liveData.isApiMode && (selectedTeamFixRecord as any)?.apiCorrId) {
            liveData
              .decideLiveCorrection(
                (selectedTeamFixRecord as any).apiCorrId,
                (selectedTeamFixRecord as any).corrVersion ?? 1,
                "hr",
                "reject",
                adminRemark
              )
              .then(() => {
                setSelectedTeamFixRecord((prev) =>
                  prev ? { ...prev, hrApprovalStatus: "Rejected" } : null
                );
                showToast("Correction rejected.");
              })
              .catch(() => showToast("Failed to reject correction."));
            return;
          }
          const ts = new Date().toLocaleDateString("en-GB", { day: "2-digit", month: "short", year: "numeric" });
          const fullAtt = getCollection<AttendanceRecord[]>("db_attendance", initialAttendance);
          const next = fullAtt.map((r) =>
            r.id === recordId && (!selectedTeamFixRecord?.date || r.date === selectedTeamFixRecord.date)
              ? { ...r, hrApprovalStatus: "Rejected", adminRemark: adminRemark || r.adminRemark, hrReviewedAt: ts }
              : r
          );
          saveCollection("db_attendance", next);
          setAttendance(next);
          setSelectedTeamFixRecord((prev) => (prev ? { ...prev, hrApprovalStatus: "Rejected" } : null));
          showToast("Correction rejected.");
        }}
      />

      {/* Role-aware Slim Mobile Bottom Action Bar */}
      <MobileQuickActionBar
        actions={(() => {
          if (canManage("roles")) {
            // System Admin — strictly no punch/leave/payroll access
            const adminActions: MobileQuickAction[] = [
              {
                id: "roles",
                label: "Roles",
                icon: <ShieldCheck className="h-3.5 w-3.5" />,
                onClick: () => navigate("/settings/roles"),
                variant: "forest",
              },
              {
                id: "org",
                label: "Org Setup",
                icon: <Users className="h-3.5 w-3.5" />,
                onClick: () => navigate("/settings/organization"),
                variant: "neutral",
              },
              {
                id: "security",
                label: "Security",
                icon: <CheckCircle2 className="h-3.5 w-3.5" />,
                onClick: () => navigate("/settings/security"),
                variant: "neutral",
              },
            ];
            return adminActions;
          }

          if (roleId === "team_lead") {
            const leadActions: MobileQuickAction[] = [
              {
                id: "punch",
                label: livePunch.isClockedIn ? "Punch Out" : "Punch In",
                icon: livePunch.isClockedIn ? <LogOut className="h-3.5 w-3.5" /> : <LogIn className="h-3.5 w-3.5" />,
                onClick: handleTogglePunch,
                variant: "neutral",
              },
              {
                id: "leave",
                label: "Apply Leave",
                icon: <CalendarPlus className="h-3.5 w-3.5" />,
                onClick: handleOpenSelfLeaveModal,
                variant: "neutral",
              },
              {
                id: "approvals",
                label: "Approvals",
                icon: <CheckCircle2 className="h-3.5 w-3.5" />,
                badge: totalPendingApprovalsCount,
                onClick: () => {
                  if (totalPendingApprovalsCount > 0) {
                    document.getElementById("tasks-card-section")?.scrollIntoView({ behavior: "smooth" });
                  } else {
                    navigate("/leave");
                  }
                },
                variant: "forest",
              },
            ];
            return leadActions;
          }

          if (roleId === "finance_manager") {
            const finActions: MobileQuickAction[] = [
              {
                id: "payroll",
                label: "Payroll",
                icon: <Wallet className="h-3.5 w-3.5" />,
                onClick: () => navigate("/compensation/payroll"),
                variant: "forest",
              },
              {
                id: "leave",
                label: "Apply Leave",
                icon: <CalendarPlus className="h-3.5 w-3.5" />,
                onClick: handleOpenSelfLeaveModal,
                variant: "neutral",
              },
              {
                id: "fix",
                label: "Fix Punch",
                icon: <Clock className="h-3.5 w-3.5" />,
                onClick: () => handleOpenSelfPunchFix(),
                variant: "neutral",
              },
            ];
            return finActions;
          }

          // Senior & HR Manager
          const defaultActions: MobileQuickAction[] = [
            {
              id: "punch",
              label: livePunch.isClockedIn ? "Punch Out" : "Punch In",
              icon: livePunch.isClockedIn ? <LogOut className="h-3.5 w-3.5" /> : <LogIn className="h-3.5 w-3.5" />,
              onClick: handleTogglePunch,
              variant: "forest",
            },
            {
              id: "leave",
              label: "Apply Leave",
              icon: <CalendarPlus className="h-3.5 w-3.5" />,
              onClick: handleOpenSelfLeaveModal,
              variant: "neutral",
            },
            {
              id: "fix",
              label: "Fix Punch",
              icon: <Clock className="h-3.5 w-3.5" />,
              onClick: () => handleOpenSelfPunchFix(),
              variant: "neutral",
            },
          ];
          return defaultActions;
        })()}
      />
    </AppLayout>
  );
}
