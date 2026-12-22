import * as React from "react";
import { AppLayout } from "../components/layout/AppLayout";
import {
  getCollection,
  saveCollection,
  initialAttendance,
  initialLeaves,
  initialPayroll,
  AttendanceRecord,
  LeaveActivityItem,
  PayrollItem,
} from "../lib/db";
import { Card, StatSummaryCard, StatSummaryGrid } from "../components/ui/LayoutAddons";
import { TOP_STAT_TONE_SEQUENCE } from "../lib/topStatConfig";
import { CardActionMenu } from "../components/ui/CardActionMenu";
import { MobileCardon } from "../components/ui/MobileCardon";
import {
  MoreHorizontal,
  ChevronLeft,
  ChevronRight,
  ChevronDown,
  ArrowUpRight,
  CheckCircle2,
  LogIn,
  LogOut,
  Plus,
  Download,
  Cake,
  Globe,
  Sparkles,
  CalendarDays,
  X,
  Trash2,
  RotateCcw,
  Clock,
} from "lucide-react";
import { cn } from "../lib/utils";
import { useNavigate } from "react-router-dom";
import { TeamHubDatePicker } from "../components/ui/DatePicker";
import { useAuth } from "../context/AuthContext";
import { useGlobalModals } from "../context/GlobalModalsContext";
import { useLiveTimeCollabData } from "../hooks/useLiveTimeCollabData";
import { ApiError } from "../api/client";
import { ROLE_IDENTITY } from "../lib/roleScope";
import { RoleScopeBanner } from "../components/auth/RoleScopeBanner";
import { PayslipModal } from "../components/payroll/PayslipModal";
import { getMyPayslips } from "../lib/payslip";
import { MobileQuickActionBar } from "../components/layout/MobileQuickActionBar";
import {
  ScheduleEventItem,
  getCompanyUpcomingMilestones,
  sortUpcomingScheduleEvents,
} from "../lib/scheduleMilestones";

interface EmployeeTaskItem {
  id: string;
  title: string;
  category: string;
  date: string;
  completed: boolean;
  priority?: "Normal" | "High";
}

const LEGACY_TASK_CATEGORY_MAP: Record<string, string> = {
  Attendance: "Follow-Up",
  "Leave Plan": "Admin & HR",
  "My Payroll": "Admin & HR",
  "Design Sprint": "Work",
  "1:1 & Reviews": "Meetings",
  Timesheets: "Admin & HR",
};

type EmployeeScheduleItem = ScheduleEventItem;

const HEATMAP_DAYS = ["Mon", "Tue", "Wed", "Thu", "Fri"];

const getPersonalHeatmap = (timeframe: string) => {
  if (timeframe === "This Week") {
    return [
      { time: "8:30 AM", cells: ["#E4F2D3", "#35BFA3", "#E4F2D3", "#35BFA3", "#0E4D41"] },
      { time: "9:00 AM", cells: ["#0E4D41", "#0E4D41", "#0E4D41", "#35BFA3", "#0E4D41"] },
      { time: "9:15 AM", cells: ["#35BFA3", "#E4F2D3", "#35BFA3", "#E4F2D3", "#35BFA3"] },
      { time: "9:30 AM", cells: ["#F7F7F7", "#F7F7F7", "#E4F2D3", "#F7F7F7", "#F7F7F7"] },
      { time: "10:00 AM", cells: ["#F7F7F7", "#F7F7F7", "#F7F7F7", "#F7F7F7", "#F7F7F7"] },
    ];
  }
  if (timeframe === "Last Month") {
    return [
      { time: "8:30 AM", cells: ["#35BFA3", "#E4F2D3", "#35BFA3", "#35BFA3", "#E4F2D3"] },
      { time: "9:00 AM", cells: ["#0E4D41", "#0E4D41", "#0E4D41", "#0E4D41", "#35BFA3"] },
      { time: "9:15 AM", cells: ["#35BFA3", "#35BFA3", "#E4F2D3", "#35BFA3", "#E4F2D3"] },
      { time: "9:30 AM", cells: ["#E4F2D3", "#F7F7F7", "#F7F7F7", "#E4F2D3", "#F7F7F7"] },
      { time: "10:00 AM", cells: ["#F7F7F7", "#F7F7F7", "#F7F7F7", "#F7F7F7", "#F7F7F7"] },
    ];
  }
  return [
    { time: "8:30 AM", cells: ["#0E4D41", "#35BFA3", "#0E4D41", "#35BFA3", "#E4F2D3"] },
    { time: "9:00 AM", cells: ["#0E4D41", "#0E4D41", "#0E4D41", "#0E4D41", "#0E4D41"] },
    { time: "9:15 AM", cells: ["#35BFA3", "#E4F2D3", "#35BFA3", "#E4F2D3", "#35BFA3"] },
    { time: "9:30 AM", cells: ["#E4F2D3", "#E4F2D3", "#F7F7F7", "#E4F2D3", "#F7F7F7"] },
    { time: "10:00 AM", cells: ["#F7F7F7", "#F7F7F7", "#E4F2D3", "#F7F7F7", "#F7F7F7"] },
  ];
};

const DEFAULT_EMPLOYEE_SCHEDULES: EmployeeScheduleItem[] = [
  {
    id: "es-1",
    day: 19,
    month: 5,
    time: "10:00 AM",
    title: "Product Design Sprint Planning",
    category: "My Meeting",
    location: "Figma Huddle",
    kind: "meeting",
    users: [
      "https://images.unsplash.com/photo-1506794778202-cad84cf45f1d?auto=format&fit=facearea&facepad=2&w=100&h=100&q=80",
      "https://images.unsplash.com/photo-1554151228-14d9def656e4?auto=format&fit=facearea&facepad=2&w=100&h=100&q=80",
    ],
    extra: "+3",
  },
  {
    id: "es-2",
    day: 19,
    month: 5,
    time: "03:30 PM",
    title: "UI Review with Engineering Lead",
    category: "1:1 Check-In",
    location: "Zoom Room B",
    kind: "meeting",
    users: [
      "https://images.unsplash.com/photo-1506794778202-cad84cf45f1d?auto=format&fit=facearea&facepad=2&w=100&h=100&q=80",
      "https://images.unsplash.com/photo-1507003211169-0a1dd7228f2d?auto=format&fit=facearea&facepad=2&w=100&h=100&q=80",
    ],
  },
  {
    id: "es-3",
    day: 21,
    month: 5,
    time: "09:00 AM",
    title: "Mid-Year Design Critique",
    category: "Team Shift",
    location: "Design Studio",
    kind: "meeting",
    users: [
      "https://images.unsplash.com/photo-1506794778202-cad84cf45f1d?auto=format&fit=facearea&facepad=2&w=100&h=100&q=80",
    ],
    extra: "+4",
  },
];

const DEFAULT_EMPLOYEE_TASKS: EmployeeTaskItem[] = [
  {
    id: "et-1",
    title: "Confirm punch correction details for 19 Jun arrival",
    category: "Follow-Up",
    date: "19 June 2035",
    completed: false,
  },
  {
    id: "et-2",
    title: "Finalize Q2 UI component handoff checklist",
    category: "Work",
    date: "24 June 2035",
    completed: false,
  },
  {
    id: "et-3",
    title: "Download & archive June 2035 salary payslip PDF",
    category: "Admin & HR",
    date: "28 June 2035",
    completed: true,
  },
];

export default function EmployeeDashboardPage() {
  const navigate = useNavigate();
  const { user } = useAuth();
  const { openApplyLeave, openFixPunch, openAddTask } = useGlobalModals();
  const liveData = useLiveTimeCollabData();

  const identity = ROLE_IDENTITY[user?.roleId ?? "employee"];
  const selfName = user?.name || identity.employeeName;
  const selfId = liveData.isApiMode ? (user?.id || "SELF") : identity.employeeId || "EMP-0178";
  const selfAvatar =
    user?.avatar ||
    "https://images.unsplash.com/photo-1506794778202-cad84cf45f1d?auto=format&fit=facearea&facepad=2&w=100&h=100&q=80";

  const [toastState, setToastState] = React.useState<{
    message: string;
    onUndo?: () => void;
  } | null>(null);
  const toastTimerRef = React.useRef<number | null>(null);
  const showToast = React.useCallback((msg: string, onUndo?: () => void) => {
    if (toastTimerRef.current) {
      window.clearTimeout(toastTimerRef.current);
    }
    setToastState({ message: msg, onUndo });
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

  const [activeMenu, setActiveMenu] = React.useState<string | null>(null);
  const [attendanceTimeframe, setAttendanceTimeframe] = React.useState("This Month");
  const [tableTimeframe, setTableTimeframe] = React.useState("This Week");

  // Calendar state + Schedule toggle tab ("schedule" | "upcoming")
  const nowReal = React.useMemo(() => new Date(), []);
  const [calendarYear, setCalendarYear] = React.useState(() =>
    liveData.isApiMode ? nowReal.getFullYear() : 2035
  );
  const [calendarMonth, setCalendarMonth] = React.useState(() =>
    liveData.isApiMode ? nowReal.getMonth() : 5
  );
  const [showMonthMenu, setShowMonthMenu] = React.useState(false);
  const [selectedDay, setSelectedDay] = React.useState(() =>
    liveData.isApiMode ? nowReal.getDate() : 19
  );
  const [scheduleTab, setScheduleTab] = React.useState<"schedule" | "upcoming">("schedule");

  const MONTH_NAMES = [
    "January", "February", "March", "April", "May", "June",
    "July", "August", "September", "October", "November", "December",
  ];

  // Collections
  const [attendanceRaw, setAttendanceRaw] = React.useState<AttendanceRecord[]>([]);
  const [leavesRaw, setLeavesRaw] = React.useState<LeaveActivityItem[]>([]);
  const [payrollRaw, setPayrollRaw] = React.useState<PayrollItem[]>([]);
  const [schedulesList, setSchedulesList] = React.useState<EmployeeScheduleItem[]>([]);
  const [tasks, setTasks] = React.useState<EmployeeTaskItem[]>([]);
  const [recentUpdates, setRecentUpdates] = React.useState<
    { id: string; actor: string; action: string; time: string; avatar: string }[]
  >([]);

  // Live Punch State (localStorage persisted per user)
  const punchStorageKey = `teamhub_live_punch_${selfId}`;
  const [livePunch, setLivePunch] = React.useState<{
    clockedIn: boolean;
    inTime: string;
    outTime: string;
    model: "Remote" | "On-Site" | "Hybrid";
  }>(() => {
    try {
      const saved = localStorage.getItem(punchStorageKey);
      if (saved) return JSON.parse(saved);
    } catch {
      // ignore
    }
    return {
      clockedIn: true,
      inTime: "09:02 AM",
      outTime: "—",
      model: "Remote",
    };
  });

  // Table Tab + Pagination (Timesheet halted -> Attendance & Leaves only)
  const [activeTab, setActiveTab] = React.useState<"attendance" | "leaves">("attendance");
  const [tablePage, setTablePage] = React.useState(1);
  const pageSize = 5;

  // Local Payslip Modal (Leave, Fix Punch, and Add Task are handled globally)
  const [isPayslipOpen, setIsPayslipOpen] = React.useState(false);

  // Add personal schedule inline form
  const [showAddEvent, setShowAddEvent] = React.useState(false);
  const [newEventTitle, setNewEventTitle] = React.useState("");
  const [newEventTime, setNewEventTime] = React.useState("11:00 AM");
  const [newEventLocation, setNewEventLocation] = React.useState("Remote / Zoom");
  const [newEventCategory, setNewEventCategory] = React.useState("My Meeting");

  const loadSelfData = React.useCallback(() => {
    if (liveData.isApiMode) return;
    const atts = getCollection<AttendanceRecord[]>("db_attendance", []);
    const resolvedAtts = atts.length > 0 ? atts : initialAttendance;

    const lvs = getCollection<LeaveActivityItem[]>("db_leaves", []);
    const resolvedLeaves = lvs.length > 0 ? lvs : initialLeaves;

    const pays = getCollection<PayrollItem[]>("db_payroll", []);
    const resolvedPays = pays.length > 0 ? pays : initialPayroll;

    let empSchedules = getCollection<EmployeeScheduleItem[]>(
      `db_emp_schedules_${selfId}`,
      []
    );
    if (empSchedules.length === 0) {
      empSchedules = DEFAULT_EMPLOYEE_SCHEDULES;
      localStorage.setItem(`db_emp_schedules_${selfId}`, JSON.stringify(empSchedules));
    }

    let empTasks = getCollection<EmployeeTaskItem[]>(`db_emp_tasks_${selfId}`, []);
    if (empTasks.length === 0) {
      empTasks = DEFAULT_EMPLOYEE_TASKS;
      localStorage.setItem(`db_emp_tasks_${selfId}`, JSON.stringify(empTasks));
    } else {
      let migrated = false;
      empTasks = empTasks.map((t) => {
        const mapped = LEGACY_TASK_CATEGORY_MAP[t.category];
        if (mapped) {
          migrated = true;
          return { ...t, category: mapped };
        }
        return t;
      });
      if (migrated) {
        localStorage.setItem(`db_emp_tasks_${selfId}`, JSON.stringify(empTasks));
      }
    }

    const storedUpdates = getCollection<
      { id: string; actor: string; action: string; time: string; avatar: string }[]
    >(`db_emp_updates_${selfId}`, []);

    setAttendanceRaw(resolvedAtts);
    setLeavesRaw(resolvedLeaves);
    setPayrollRaw(resolvedPays);
    setSchedulesList(empSchedules);
    setTasks(empTasks);

    if (storedUpdates.length > 0) {
      setRecentUpdates(storedUpdates);
    } else {
      const defaults = [
        {
          id: "u-1",
          actor: "Sara Kim",
          action: "acknowledged your 19 Jun punch correction request",
          time: "10:15 AM",
          avatar:
            "https://images.unsplash.com/photo-1554151228-14d9def656e4?auto=format&fit=facearea&facepad=2&w=100&h=100&q=80",
        },
        {
          id: "u-2",
          actor: "Farah Nabila",
          action: "issued your June 2035 payslip ($3,400 net)",
          time: "09:30 AM",
          avatar:
            "https://images.unsplash.com/photo-1488426862026-3ee34a7d66df?auto=format&fit=facearea&facepad=2&w=100&h=100&q=80",
        },
        {
          id: "u-3",
          actor: selfName,
          action: "punched in remotely for morning shift",
          time: "Yesterday",
          avatar: selfAvatar,
        },
      ];
      setRecentUpdates(defaults);
      localStorage.setItem(`db_emp_updates_${selfId}`, JSON.stringify(defaults));
    }
  }, [selfId, selfName, selfAvatar]);

  React.useEffect(() => {
    if (liveData.isApiMode) return;
    loadSelfData();
    window.addEventListener("db_updated", loadSelfData);
    window.addEventListener("storage", loadSelfData);
    return () => {
      window.removeEventListener("db_updated", loadSelfData);
      window.removeEventListener("storage", loadSelfData);
    };
  }, [liveData.isApiMode, loadSelfData]);

  React.useEffect(() => {
    if (!liveData.isApiMode) return;
    setAttendanceRaw(liveData.attendance);
    setLeavesRaw(liveData.leaves);
    setTasks(liveData.tasks as EmployeeTaskItem[]);
    setSchedulesList(liveData.schedules as EmployeeScheduleItem[]);
    const todayIso = new Date().toISOString().slice(0, 10);
    const todayAtt = liveData.attendance.find(
      (a) => (a as AttendanceRecord & { isoWorkDate?: string }).isoWorkDate === todayIso && a.isSelf
    );
    if (todayAtt) {
      setLivePunch((prev) => ({
        ...prev,
        clockedIn: todayAtt.in !== "–" && todayAtt.out === "–",
        inTime: todayAtt.in !== "–" ? todayAtt.in : prev.inTime,
        outTime: todayAtt.out !== "–" ? todayAtt.out : "—",
      }));
    }
  }, [
    liveData.isApiMode,
    liveData.attendance,
    liveData.leaves,
    liveData.tasks,
    liveData.schedules,
  ]);

  // Helper to push an update to Ethan's personal feed
  const pushPersonalUpdate = React.useCallback(
    (action: string) => {
      const timeStr = new Date().toLocaleTimeString([], {
        hour: "2-digit",
        minute: "2-digit",
      });
      setRecentUpdates((prev) => {
        const next = [
          {
            id: `u-${Date.now()}`,
            actor: selfName,
            action,
            time: timeStr,
            avatar: selfAvatar,
          },
          ...prev,
        ].slice(0, 6);
        localStorage.setItem(`db_emp_updates_${selfId}`, JSON.stringify(next));
        return next;
      });
    },
    [selfId, selfName, selfAvatar]
  );

  // Scoped personal collections (STRICT Own-only filter)
  const myAttendance = React.useMemo(() => {
    const filtered = attendanceRaw.filter(
      (a) =>
        a.id === selfId ||
        a.name.toLowerCase() === selfName.toLowerCase()
    );
    if (filtered.length > 0) return filtered;
    return initialAttendance.filter((a) => a.id === "EMP-0178");
  }, [attendanceRaw, selfId, selfName]);

  const myLeaves = React.useMemo(() => {
    return leavesRaw.filter(
      (l) =>
        l.id === selfId ||
        l.name.toLowerCase() === selfName.toLowerCase()
    );
  }, [leavesRaw, selfId, selfName]);

  const myPayslip = React.useMemo(() => {
    // Latest PAID payslip first (published); otherwise fall back to any record
    const latestPaid = getMyPayslips(selfId)[0];
    if (latestPaid) return latestPaid;
    return (
      payrollRaw.find(
        (p) =>
          p.id === selfId ||
          p.name.toLowerCase() === selfName.toLowerCase()
      ) || initialPayroll.find((p) => p.id === "EMP-0178")
    );
  }, [payrollRaw, selfId, selfName]);

  const leaveSummary = React.useMemo(() => {
    const latest = myLeaves[0];
    const annual = latest?.annualLeavesRemaining ?? 7;
    const sick = latest?.sickLeavesRemaining ?? 5;
    const casual = latest?.casualLeavesRemaining ?? 2;
    const totalRemaining = annual + sick + casual;
    const maxQuota = 20;
    const pctRemaining = Math.min(100, Math.round((totalRemaining / maxQuota) * 100));
    return {
      annual,
      sick,
      casual,
      totalRemaining,
      maxQuota,
      pctRemaining,
    };
  }, [myLeaves]);

  const attendanceCounts = React.useMemo(() => {
    const onTime = myAttendance.filter((a) => a.status === "On-Time").length;
    const late = myAttendance.filter((a) => a.status === "Late").length;
    const pendingFix = myAttendance.filter((a) => a.forwardedStatus === "Pending").length;
    const leaveDays = myLeaves.filter((l) => l.status === "Approved").length;
    return { onTime, late, pendingFix, leaveDays };
  }, [myAttendance, myLeaves]);

  // Live Punch In / Punch Out Handler (safely merges into full db_attendance)
  const handleToggleLivePunch = async () => {
    const nowTime = new Date().toLocaleTimeString([], {
      hour: "2-digit",
      minute: "2-digit",
    });

    if (liveData.isApiMode) {
      try {
        const nextKind = livePunch.clockedIn ? "check_out" : "check_in";
        await liveData.recordLivePunch(nextKind);
        showToast(
          nextKind === "check_out"
            ? `Clocked out at ${nowTime}`
            : `Clocked in at ${nowTime}`
        );
      } catch (err) {
        showToast(err instanceof ApiError ? err.message : "Could not record punch.");
      }
      return;
    }

    if (livePunch.clockedIn) {
      const nextPunch = { ...livePunch, clockedIn: false, outTime: nowTime };
      setLivePunch(nextPunch);
      localStorage.setItem(punchStorageKey, JSON.stringify(nextPunch));

      const fullAtt = getCollection<AttendanceRecord[]>("db_attendance", initialAttendance);
      const hasTodayRow = fullAtt.some(
        (rec) => rec.id === selfId && rec.date === "20 Jun 2035"
      );
      const updatedAtt = hasTodayRow
        ? fullAtt.map((rec) =>
            rec.id === selfId && rec.date === "20 Jun 2035"
              ? { ...rec, out: nowTime, duration: "8h 10m" }
              : rec
          )
        : [
            {
              id: selfId,
              name: selfName,
              role: user?.title || "UI Designer",
              subRole: identity.deptHint || "Product Design",
              dept: identity.deptHint || "Product Design",
              date: "20 Jun 2035",
              model: livePunch.model,
              in: livePunch.inTime,
              out: nowTime,
              duration: "8h 10m",
              overtime: "–",
              status: "On-Time",
              avatar: selfAvatar,
              correctionRequestsThisMonth: 0,
              comment: "",
              forwardedTo: "",
              forwardedStatus: "None",
              hrApprovalStatus: "Approved",
            },
            ...fullAtt,
          ];
      saveCollection("db_attendance", updatedAtt);
      pushPersonalUpdate(`punched out for today at ${nowTime}`);
      showToast(`Clocked out at ${nowTime}`);
    } else {
      const nextPunch = { ...livePunch, clockedIn: true, inTime: nowTime, outTime: "—" };
      setLivePunch(nextPunch);
      localStorage.setItem(punchStorageKey, JSON.stringify(nextPunch));

      const fullAtt = getCollection<AttendanceRecord[]>("db_attendance", initialAttendance);
      const existingToday = fullAtt.find(
        (rec) => rec.id === selfId && rec.date === "20 Jun 2035"
      );
      const updatedAtt = existingToday
        ? fullAtt.map((rec) =>
            rec.id === selfId && rec.date === "20 Jun 2035"
              ? { ...rec, in: nowTime, out: "—", status: "On-Time" }
              : rec
          )
        : [
            {
              id: selfId,
              name: selfName,
              role: user?.title || "UI Designer",
              subRole: identity.deptHint || "Product Design",
              dept: identity.deptHint || "Product Design",
              date: "20 Jun 2035",
              model: livePunch.model,
              in: nowTime,
              out: "—",
              duration: "Active",
              overtime: "–",
              status: "On-Time",
              avatar: selfAvatar,
              correctionRequestsThisMonth: 0,
              comment: "",
              forwardedTo: "",
              forwardedStatus: "None",
              hrApprovalStatus: "Approved",
            },
            ...fullAtt,
          ];
      saveCollection("db_attendance", updatedAtt);
      pushPersonalUpdate(`punched in for shift at ${nowTime}`);
      showToast(`Clocked in at ${nowTime}`);
    }
  };

  const handleSharedAttendanceUpdated = (updatedRecord: AttendanceRecord) => {
    const stored = getCollection<AttendanceRecord[]>("db_attendance", initialAttendance);
    setAttendanceRaw(stored);
    pushPersonalUpdate(
      `submitted attendance / punch fix request for ${updatedRecord.date}`
    );
  };

  // Open global attendance correction modal (works with existing record or null for missing-date attendance)
  const openFixModal = (rec: AttendanceRecord | null = null) => {
    openFixPunch({
      record: rec,
      onUpdateRecord: handleSharedAttendanceUpdated,
      onWithdraw: handleWithdrawAttendanceFix,
    });
  };

  const openLeaveModal = () => {
    openApplyLeave({
      lockedEmployeeId: selfId,
      selfServiceMode: true,
      onLeaveAdded: (newRec) => {
        pushPersonalUpdate(
          `applied for ${newRec.duration} ${newRec.type} (${newRec.period})`
        );
        setActiveTab("leaves");
      },
    });
  };

  const handleWithdrawAttendanceFix = (rec: AttendanceRecord) => {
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
    const updatedAll = fullAtt.map((item) =>
      item.id === rec.id && item.date === rec.date ? cleared : item
    );
    saveCollection("db_attendance", updatedAll);
    setAttendanceRaw(updatedAll);
    pushPersonalUpdate(`withdrew punch correction for ${rec.date}`);
    showToast(`Punch fix for ${rec.date} withdrawn`, () => {
      const latest = getCollection<AttendanceRecord[]>("db_attendance", initialAttendance);
      const restored = latest.map((item) =>
        item.id === snapshot.id && item.date === snapshot.date ? snapshot : item
      );
      saveCollection("db_attendance", restored);
      setAttendanceRaw(restored);
      showToast(`Restored punch fix for ${snapshot.date}`);
    });
  };

  const handleWithdrawLeave = (lv: LeaveActivityItem) => {
    const matchesTarget = (item: LeaveActivityItem) =>
      item.id === lv.id &&
      item.submit === lv.submit &&
      item.period === lv.period &&
      item.type === lv.type;

    const fullLeaves = getCollection<LeaveActivityItem[]>("db_leaves", initialLeaves);
    const updatedAll = fullLeaves.map((item) =>
      matchesTarget(item)
        ? {
            ...item,
            status: "Cancelled" as const,
            adminComment: "Withdrawn by employee prior to final approval.",
          }
        : item
    );
    saveCollection("db_leaves", updatedAll);
    setLeavesRaw(updatedAll);
    pushPersonalUpdate(`withdrew ${lv.type} request (${lv.period})`);
    showToast(`Leave request (${lv.period}) withdrawn`, () => {
      const latest = getCollection<LeaveActivityItem[]>("db_leaves", initialLeaves);
      const restored = latest.map((item) =>
        matchesTarget(item)
          ? { ...item, status: "Pending" as const, adminComment: undefined }
          : item
      );
      saveCollection("db_leaves", restored);
      setLeavesRaw(restored);
      showToast(`Restored pending ${lv.type} request`);
    });
  };

  // Calendar event handlers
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

  const handleAddScheduleEvent = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newEventTitle.trim()) return;
    if (liveData.isApiMode) {
      const ymd = `${calendarYear}-${String(calendarMonth + 1).padStart(2, "0")}-${String(selectedDay).padStart(2, "0")}`;
      try {
        await liveData.addLiveEvent(
          newEventTitle.trim(),
          newEventLocation,
          new Date(`${ymd} 11:00:00`).toISOString(),
          new Date(`${ymd} 12:00:00`).toISOString()
        );
        setNewEventTitle("");
        setShowAddEvent(false);
        showToast(`Added schedule on ${selectedDay} ${MONTH_NAMES[calendarMonth]}`);
      } catch (err) {
        showToast(err instanceof ApiError ? err.message : "Could not add event.");
      }
      return;
    }
    const updated: EmployeeScheduleItem[] = [
      ...schedulesList,
      {
        id: `es-${Date.now()}`,
        day: selectedDay,
        month: calendarMonth,
        time: newEventTime,
        title: newEventTitle.trim(),
        category: newEventCategory,
        location: newEventLocation,
        kind: "meeting",
        users: [selfAvatar],
      },
    ];
    setSchedulesList(updated);
    localStorage.setItem(`db_emp_schedules_${selfId}`, JSON.stringify(updated));
    setNewEventTitle("");
    setShowAddEvent(false);
    showToast(`Added personal schedule on ${selectedDay} ${MONTH_NAMES[calendarMonth]}`);
  };

  // Task handlers
  const handleToggleTask = async (id: string) => {
    if (liveData.isApiMode) {
      const target = liveData.tasks.find((t) => t.id === id);
      if (target) {
        await liveData.toggleLiveTask(target.id, target.version, !target.completed);
      }
      return;
    }
    const updated = tasks.map((t) => (t.id === id ? { ...t, completed: !t.completed } : t));
    setTasks(updated);
    localStorage.setItem(`db_emp_tasks_${selfId}`, JSON.stringify(updated));
  };

  const handleDeleteTask = (id: string) => {
    const updated = tasks.filter((t) => t.id !== id);
    setTasks(updated);
    localStorage.setItem(`db_emp_tasks_${selfId}`, JSON.stringify(updated));
    showToast("Task removed from checklist");
  };

  const openAddTaskModal = () => {
    openAddTask({
      initialDate: { year: calendarYear, month: calendarMonth, day: selectedDay },
      storageKey: `db_emp_tasks_${selfId}`,
      titleLabel: "Add Personal Task",
      onTaskAdded: (task) => {
        showToast(`Task added to ${task.category}`);
      },
    });
  };

  // Combined personal meetings + birthdays + public holidays + international days
  const companyMilestones = React.useMemo(
    () => getCompanyUpcomingMilestones(selfName),
    [selfName]
  );

  const allCalendarEvents = React.useMemo(() => {
    const normalizedPersonal = schedulesList.map((s) => ({
      ...s,
      month: s.month ?? 5,
      kind: s.kind ?? ("meeting" as const),
    }));
    return [...normalizedPersonal, ...companyMilestones];
  }, [schedulesList, companyMilestones]);

  // Selected day schedule items (matches currently displayed month & selected day)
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

  // Performance & Goals metrics synced with EmployeeDetailsPage (My Profile)
  const performanceOverview = React.useMemo(() => {
    const storedPerf = getCollection<{ month: string; score: number }[]>(
      `db_employee_perf_${selfId}`,
      []
    );
    const latestScore =
      storedPerf.length > 0
        ? Math.min(100, Math.max(0, Math.round(Number(storedPerf[storedPerf.length - 1].score) || 87)))
        : 87;
    const ratingOutOf5 = (latestScore / 20).toFixed(1);
    const bandLabel =
      latestScore >= 85
        ? "Exceeds Target"
        : latestScore >= 70
          ? "Meets Expectations"
          : "Needs Focus";
    const completedGoals = tasks.filter((t) => t.completed).length;
    const totalGoals = Math.max(4, tasks.length + 1);
    return {
      score: latestScore,
      ratingOutOf5,
      bandLabel,
      nextReviewDate: "26 Jun 2035",
      reviewerName: "Sara Kim",
      goalsProgress: `${Math.min(totalGoals, completedGoals + 2)}/${totalGoals} Done`,
      qualityScore: "4.7 / 5.0",
      collabScore: "4.8 / 5.0",
    };
  }, [selfId, tasks]);

  // Gauge geometry (Performance Score inside My Performance & Goals)
  const gaugePct = performanceOverview.score;
  const gaugeRad = Math.PI * (1 - gaugePct / 100);
  const cx = 80;
  const cy = 80;
  const r = 60;
  const arcX = cx + r * Math.cos(gaugeRad);
  const arcY = cy - r * Math.sin(gaugeRad);
  const needleLen = 46;
  const needleX = cx + needleLen * Math.cos(gaugeRad);
  const needleY = cy - needleLen * Math.sin(gaugeRad);

  // Pagination helpers per active tab (Attendance & Leaves)
  const currentTabLength =
    activeTab === "attendance" ? myAttendance.length : myLeaves.length;
  const totalPages = Math.max(1, Math.ceil(currentTabLength / pageSize));
  const safePage = Math.min(tablePage, totalPages);
  const startIndex = (safePage - 1) * pageSize;

  const pagedAttendance = myAttendance.slice(startIndex, startIndex + pageSize);
  const pagedLeaves = myLeaves.slice(startIndex, startIndex + pageSize);

  // Real Monthly HR Time Allocation computed from Ethan's Attendance & Approved Leaves (no Timesheet dependency)
  const timeAllocationData = React.useMemo(() => {
    const monthlyTargetHours = 160;
    const remoteRecords = myAttendance.filter((a) => a.model === "Remote").length;
    const hybridOnsiteRecords = myAttendance.filter(
      (a) => a.model === "Hybrid" || a.model === "On-Site"
    ).length;

    // Baseline monthly shift hours scaled dynamically with live attendance logs
    const remoteHours = 80 + remoteRecords * 8;
    const onsiteHybridHours = 32 + hybridOnsiteRecords * 8;
    const overtimeHours = myAttendance.reduce((acc, rec) => {
      if (!rec.overtime || rec.overtime === "–") return acc;
      const mins = parseInt(rec.overtime, 10) || 0;
      return acc + Math.round((mins / 60) * 10) / 10;
    }, 4);
    const paidLeaveHours = attendanceCounts.leaveDays * 8;
    const totalScope = Math.max(
      monthlyTargetHours,
      remoteHours + onsiteHybridHours + overtimeHours + paidLeaveHours
    );

    const toPct = (val: number) => Math.round((val / totalScope) * 100);
    const remotePct = toPct(remoteHours);
    const onsitePct = toPct(onsiteHybridHours);
    const otPct = toPct(overtimeHours);
    const leavePct = Math.max(0, 100 - remotePct - onsitePct - otPct);

    return {
      totalHours: Math.round((remoteHours + onsiteHybridHours + overtimeHours) * 10) / 10,
      monthlyTarget: monthlyTargetHours,
      items: [
        {
          label: "Remote Shifts",
          pct: `${remotePct}%`,
          widthPct: (remoteHours / totalScope) * 100,
          hrs: `${remoteHours} hrs`,
          color: "bg-[#0E4D41]",
        },
        {
          label: "On-Site / Hybrid",
          pct: `${onsitePct}%`,
          widthPct: (onsiteHybridHours / totalScope) * 100,
          hrs: `${onsiteHybridHours} hrs`,
          color: "bg-[#35BFA3]",
        },
        {
          label: "Overtime",
          pct: `${otPct}%`,
          widthPct: (overtimeHours / totalScope) * 100,
          hrs: `${overtimeHours.toFixed(1)} hrs`,
          color: "bg-[#E4F2D3]",
        },
        {
          label: "Paid Leave",
          pct: `${leavePct}%`,
          widthPct: (paidLeaveHours / totalScope) * 100,
          hrs: `${paidLeaveHours} hrs`,
          color: "bg-[#A4ACAB]",
        },
      ],
    };
  }, [myAttendance, attendanceCounts.leaveDays]);

  return (
    <AppLayout title="Dashboard" breadcrumbs={[]}>
      <div className="space-y-3.5 sm:space-y-5">
        {/* Greeting Header & Self-Service Quick Actions */}
        <div className="flex items-start sm:items-center justify-between gap-2.5 sm:gap-4">
          <div className="min-w-0">
            <p className="text-[11.5px] sm:text-[14px] text-[#63716E]">
              Hello {selfName.split(" ")[0]}!
            </p>
            <h1 className="text-[17px] sm:text-[20px] font-bold text-[#203430] tracking-tight leading-tight">
              Good Morning
            </h1>
            <div className="flex flex-wrap items-center gap-1.5 mt-0.5">
              <p className="text-[11px] sm:text-[12px] text-slate-500 font-medium">
                Viewing as{" "}
                <span className="text-[#0E4D41] font-bold">{user?.roleLabel ?? "Employee"}</span>
                {" · "}
                <span>{identity.deptHint} ({selfId})</span>
              </p>
              <span
                className={cn(
                  "sm:hidden inline-flex items-center gap-1 px-1.5 py-0.5 rounded-md text-[10px] font-semibold whitespace-nowrap",
                  livePunch.clockedIn
                    ? "bg-[#E4F2D3] text-[#0E4D41]"
                    : "bg-[#F7F7F7] text-[#63716E]"
                )}
              >
                <span
                  className={cn(
                    "h-1.5 w-1.5 rounded-full",
                    livePunch.clockedIn ? "bg-[#35BFA3]" : "bg-[#A4ACAB]"
                  )}
                />
                {livePunch.clockedIn ? `In ${livePunch.inTime}` : "Clocked Out"}
              </span>
            </div>
          </div>

          {/* Legacy Employee Dashboard shortcut commented out — new EmployeeDashboardPage is finalized as default
          <button
            type="button"
            onClick={() => navigate("/legacy-dashboard")}
            className="sm:hidden inline-flex items-center gap-1 text-[11px] font-semibold bg-white hover:bg-[#F7F7F7] text-[#63716E] border border-[#DCE2E0] px-2.5 py-1.5 rounded-lg cursor-pointer transition-colors whitespace-nowrap shrink-0 mt-0.5"
            title="Open original legacy dashboard for comparison"
          >
            <History className="h-3.5 w-3.5 shrink-0" />
            <span>Legacy</span>
          </button>
          */}

          {/* Desktop & Tablet Quick Actions */}
          <div className="hidden sm:flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={handleToggleLivePunch}
              className="inline-flex items-center justify-center gap-1.5 text-[12px] font-semibold px-3.5 py-2 rounded-[10px] border-none cursor-pointer transition-colors shadow-xs whitespace-nowrap shrink-0 bg-[#0E4D41] hover:bg-[#0B3C32] text-white"
            >
              {livePunch.clockedIn ? (
                <>
                  <LogOut className="h-3.5 w-3.5 shrink-0" />
                  <span>Punch Out · {livePunch.inTime}</span>
                </>
              ) : (
                <>
                  <LogIn className="h-3.5 w-3.5 shrink-0" />
                  <span>Punch In Now</span>
                </>
              )}
            </button>

            <button
              type="button"
              onClick={openLeaveModal}
              className="inline-flex items-center justify-center gap-1.5 text-[12px] font-semibold bg-white hover:bg-[#F7F9F8] text-[#203430] border border-[#DCE2E0] px-3.5 py-2 rounded-[10px] cursor-pointer transition-colors whitespace-nowrap shrink-0"
            >
              <Plus className="h-3.5 w-3.5 shrink-0" />
              <span>Apply Leave</span>
            </button>

            {/* Legacy Employee Dashboard shortcut commented out — new EmployeeDashboardPage is finalized as default
            <button
              type="button"
              onClick={() => navigate("/legacy-dashboard")}
              className="inline-flex items-center justify-center gap-1.5 text-[11px] font-semibold bg-white hover:bg-slate-50 text-[#63716E] border border-[#E5E6E6] px-3 py-2 rounded-[10px] cursor-pointer transition-colors whitespace-nowrap shrink-0"
              title="Open original legacy dashboard for comparison"
            >
              <History className="h-3.5 w-3.5 shrink-0" />
              <span>Legacy</span>
            </button>
            */}
          </div>
        </div>

        <RoleScopeBanner module="attendance" />

        {/* Top Summary Row - 4 Equal KPI Cards */}
        <StatSummaryGrid pageId="employeeDashboard">
          {[
            {
              id: "todayStatus",
              label: "Today's Status",
              val: livePunch.clockedIn ? livePunch.inTime : livePunch.outTime || "Not In",
              unit: livePunch.clockedIn ? "Clocked In" : "Clocked Out",
              sub: livePunch.clockedIn
                ? `Shift 09:00–17:00 · ${livePunch.model}`
                : "Shift ended · Tap Punch In to resume",
              mobileSub: livePunch.clockedIn
                ? `09:00–17:00 · ${livePunch.model || "Onsite"}`
                : "Shift ended · Tap to punch",
              actions: [
                {
                  label: livePunch.clockedIn ? "Punch Out Now" : "Punch In Now",
                  description: livePunch.clockedIn
                    ? "End your shift and save clock-out time"
                    : "Start today's attendance shift",
                  icon: livePunch.clockedIn ? <LogOut className="h-4 w-4" /> : <LogIn className="h-4 w-4" />,
                  tone: "primary" as const,
                  act: handleToggleLivePunch,
                },
                {
                  label: "Request Punch Correction",
                  description: "Fix a missed or wrong check-in/out time",
                  icon: <Clock className="h-4 w-4" />,
                  act: () => openFixModal(myAttendance[0] ?? null),
                },
                {
                  label: "Open My Attendance",
                  description: "See full monthly attendance history",
                  icon: <CalendarDays className="h-4 w-4" />,
                  act: () => navigate("/attendance"),
                },
              ],
            },
            {
              id: "punctualityRate",
              label: "Monthly Attendance",
              val: `${attendanceCounts.onTime}/${Math.max(1, myAttendance.length)}`,
              unit: "On-Time Shifts",
              sub: `${attendanceCounts.late} Late · ${attendanceCounts.pendingFix} Correction Pending`,
              mobileSub: `${attendanceCounts.late} Late · ${attendanceCounts.pendingFix} Pending`,
              actions: [
                {
                  label: "View Attendance Logs",
                  description: "Jump to your recent shift records below",
                  icon: <CalendarDays className="h-4 w-4" />,
                  act: () => setActiveTab("attendance"),
                },
                {
                  label: "Request Punch Correction",
                  description: "Fix a missed or wrong punch time",
                  icon: <Clock className="h-4 w-4" />,
                  tone: "primary" as const,
                  act: () => openFixModal(myAttendance[0] ?? null),
                },
                {
                  label: "Open Attendance Page",
                  description: "View full calendar & attendance stats",
                  icon: <ArrowUpRight className="h-4 w-4" />,
                  act: () => navigate("/attendance"),
                },
              ],
            },
            {
              id: "leaveBalance",
              label: "Leave Balance",
              val: `${leaveSummary.totalRemaining} Days`,
              unit: "Available",
              sub: `Annual ${leaveSummary.annual}d · Sick ${leaveSummary.sick}d · Casual ${leaveSummary.casual}d`,
              mobileSub: `${leaveSummary.annual}d Annual · ${leaveSummary.sick}d Sick`,
              actions: [
                {
                  label: "Apply for Leave",
                  description: "Submit a new annual, sick, or casual leave",
                  icon: <Plus className="h-4 w-4" />,
                  tone: "primary" as const,
                  act: openLeaveModal,
                },
                {
                  label: "Open Leave History",
                  description: "Track approval status and remaining days",
                  icon: <CalendarDays className="h-4 w-4" />,
                  act: () => navigate("/leave"),
                },
              ],
            },
            {
              id: "latestPayslip",
              label: "June Payslip",
              val: myPayslip?.total || "$3,400",
              unit: myPayslip?.status ? `Net ${myPayslip.status}` : "Net Paid",
              sub: `Issued ${myPayslip?.date || "28 Jun 35"} · View & Download PDF`,
              mobileSub: `${(myPayslip?.date || "28 Jun 35").replace(/\s+20/, " ")} · View PDF`,
              onBannerClick: () => setIsPayslipOpen(true),
              actions: [
                {
                  label: "View & Download Payslip PDF",
                  description: "Inspect earnings, deductions, and export PDF",
                  icon: <Download className="h-4 w-4" />,
                  tone: "primary" as const,
                  act: () => setIsPayslipOpen(true),
                },
                {
                  label: "Open My Payroll",
                  description: "View salary history and past payslips",
                  icon: <ArrowUpRight className="h-4 w-4" />,
                  act: () => navigate("/compensation/payroll"),
                },
              ],
            },
          ].map((stat, idx) => (
            <StatSummaryCard
              key={stat.id}
              tone={TOP_STAT_TONE_SEQUENCE[idx % TOP_STAT_TONE_SEQUENCE.length]}
              label={stat.label}
              value={stat.val}
              unit={stat.unit}
              className="border-none shadow-sm"
              onSummaryClick={stat.onBannerClick}
              summary={
                <>
                  <span className="sm:hidden">{stat.mobileSub}</span>
                  <span className="hidden sm:inline">{stat.sub}</span>
                </>
              }
              actionSlot={
                <CardActionMenu
                  open={activeMenu === stat.id}
                  onOpenChange={(next) => setActiveMenu(next ? stat.id : null)}
                  title={stat.label}
                  subtitle={`${stat.val} · ${stat.unit}`}
                  ariaLabel={`${stat.label} options`}
                  actions={stat.actions.map((a) => ({
                    label: a.label,
                    description: a.description,
                    icon: a.icon,
                    tone: a.tone,
                    onClick: a.act,
                  }))}
                />
              }
            />
          ))}
        </StatSummaryGrid>

        {/* Main 12-Column Asymmetric Bento Grid matching DashboardPage.tsx */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
          {/* Left + Middle Column Group (8/12 cols) */}
          <div className="lg:col-span-8 flex flex-col gap-5">
            {/* Top Sub-row: 746px height on desktop */}
            <div className="grid grid-cols-1 md:grid-cols-2 gap-5 h-auto lg:h-[746px]">
              {/* Calendar & Personal Schedules Combined Card */}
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
                            <div className="flex items-center justify-between pb-2 mb-2 border-b border-[#E5E6E6]">
                              <button
                                type="button"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  setCalendarYear((y) => y - 1);
                                }}
                                className="p-1 rounded-lg hover:bg-slate-100 text-[#203430] border-none bg-transparent cursor-pointer transition-colors"
                              >
                                <ChevronLeft className="h-4 w-4" />
                              </button>
                              <span className="text-[13px] font-bold text-[#203430] tabular-nums">
                                {calendarYear}
                              </span>
                              <button
                                type="button"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  setCalendarYear((y) => y + 1);
                                }}
                                className="p-1 rounded-lg hover:bg-slate-100 text-[#203430] border-none bg-transparent cursor-pointer transition-colors"
                              >
                                <ChevronRight className="h-4 w-4" />
                              </button>
                            </div>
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
                                      : "bg-[#F7F7F7] text-[#203430] hover:bg-[#EBECEB]"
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

                    <div className="flex gap-1.5">
                      <button
                        type="button"
                        onClick={handlePrevMonth}
                        className="p-1.5 rounded-lg bg-[#F7F8F7] hover:bg-[#EBECEB] text-[#203430] border border-[#EBECEB] cursor-pointer transition-colors"
                        title="Previous Month"
                      >
                        <ChevronLeft className="h-4 w-4" />
                      </button>
                      <button
                        type="button"
                        onClick={handleNextMonth}
                        className="p-1.5 rounded-lg bg-[#F7F8F7] hover:bg-[#EBECEB] text-[#203430] border border-[#EBECEB] cursor-pointer transition-colors"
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

                {/* Separator */}
                <div className="border-t border-[#F7F7F7] my-2" />

                {/* Bottom Section: Toggleable My Schedules | Upcoming Events, Birthdays & Holidays */}
                <div className="space-y-3 flex-1 flex flex-col justify-start overflow-y-auto pr-0.5">
                  <div className="flex items-center justify-between gap-2 shrink-0 flex-wrap">
                    <div className="flex items-center gap-1 bg-[#F2F4F3] p-1 rounded-[10px]">
                      <button
                        type="button"
                        onClick={() => setScheduleTab("schedule")}
                        className={cn(
                          "px-2.5 py-1 text-[11px] rounded-[7px] transition-colors cursor-pointer border-none whitespace-nowrap",
                          scheduleTab === "schedule"
                            ? "bg-white text-[#0E4D41] font-bold shadow-xs"
                            : "bg-transparent text-[#63716E] font-medium hover:text-[#203430]"
                        )}
                      >
                        My Schedules
                      </button>
                      <button
                        type="button"
                        onClick={() => setScheduleTab("upcoming")}
                        className={cn(
                          "px-2.5 py-1 text-[11px] rounded-[7px] transition-colors cursor-pointer border-none whitespace-nowrap",
                          scheduleTab === "upcoming"
                            ? "bg-white text-[#0E4D41] font-bold shadow-xs"
                            : "bg-transparent text-[#63716E] font-medium hover:text-[#203430]"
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
                        className="h-8 text-[11px] bg-white hover:bg-[#F7F9F8] text-[#203430] border border-[#DCE2E0] font-semibold px-2.5 rounded-[8px] cursor-pointer transition-colors whitespace-nowrap inline-flex items-center gap-1"
                      >
                        <Plus className="h-3 w-3 text-[#0E4D41]" />
                        <span>Add Event</span>
                      </button>
                      <TeamHubDatePicker
                        mode="date"
                        year={calendarYear}
                        month={calendarMonth}
                        day={selectedDay}
                        buttonClassName="h-8 px-2.5 text-[11px]"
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
                        placeholder="Meeting title or personal event..."
                        value={newEventTitle}
                        onChange={(e) => setNewEventTitle(e.target.value)}
                        className="w-full text-xs font-semibold p-2 bg-white rounded-lg border border-[#E5E6E6] outline-none"
                        required
                      />
                      <div className="flex gap-2">
                        <input
                          type="text"
                          placeholder="Time"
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
                          <option value="My Meeting">My Meeting</option>
                          <option value="Team Shift">Team Shift</option>
                          <option value="1:1 Check-In">1:1 Check-In</option>
                          <option value="Personal Reminder">Personal Reminder</option>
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
                    /* Selected Day Schedule View */
                    <div className="space-y-2.5 mt-1">
                      {selectedDaySchedules.length === 0 ? (
                        <div className="py-8 px-4 text-center border border-dashed border-[#E5E6E6] rounded-xl flex flex-col items-center justify-center space-y-1.5 bg-[#F7F7F7]/50">
                          <p className="text-[12px] font-bold text-[#63716E]">
                            No Schedules for {selectedDay} {MONTH_NAMES[calendarMonth]}
                          </p>
                          <button
                            type="button"
                            onClick={() => setShowAddEvent(true)}
                            className="text-[11px] text-[#35BFA3] font-bold hover:underline cursor-pointer border-none bg-transparent"
                          >
                            + Schedule Personal Meeting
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
                              <span className="bg-[#F4F6F5] text-[#4A5754] border border-[#EBECEB] text-[10px] font-medium px-2 py-0.5 rounded-[6px]">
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
                    /* Upcoming Birthdays, Public Holidays, International Days & Meetings Tab */
                    <div className="space-y-1.5 mt-1">
                      {upcomingEvents.length === 0 ? (
                        <div className="py-8 px-4 text-center border border-dashed border-[#E5E6E6] rounded-xl flex flex-col items-center justify-center space-y-1.5 bg-[#F7F7F7]/50">
                          <CalendarDays className="h-6 w-6 text-[#A4ACAB]" />
                          <p className="text-[12px] font-bold text-[#63716E]">
                            No upcoming events or milestones
                          </p>
                        </div>
                      ) : (
                        upcomingEvents.map((ev, idx) => (
                          <button
                            key={ev.id || idx}
                            type="button"
                            onClick={() => {
                              setCalendarMonth(ev.month);
                              setSelectedDay(ev.day);
                              setScheduleTab("schedule");
                            }}
                            className="w-full text-left bg-[#F7F7F7]/80 hover:bg-[#F4F6F5] px-2.5 py-2 rounded-[10px] flex items-center justify-between gap-2 transition-colors border-none cursor-pointer"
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
                                        : "bg-white text-[#0E4D41] border border-[#E5E6E6]"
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
                        ))
                      )}
                    </div>
                  )}
                </div>
              </Card>

              {/* Middle Stacked Column: Personal Attendance Heatmap + Leave & Shift Gauge */}
              <div className="flex flex-col gap-5 h-auto lg:h-[746px]">
                {/* My Attendance Heatmap - 300px */}
                <Card className="p-4 border-none rounded-[16px] bg-white shadow-sm flex flex-col justify-between gap-3 h-auto lg:h-[300px]">
                  <div className="flex items-center justify-between mb-1">
                    <h3 className="text-[16px] font-semibold text-[#203430]">
                      My Attendance
                    </h3>
                    <TeamHubDatePicker
                      mode="hybrid"
                      label={attendanceTimeframe}
                      presets={["This Week", "This Month", "Last Month"]}
                      onPresetSelect={(p) => setAttendanceTimeframe(p)}
                      onChange={({ label: l }) => setAttendanceTimeframe(l)}
                      icon={false}
                      buttonClassName="text-[12px] px-3 py-1 font-semibold"
                    />
                  </div>

                  <div>
                    <div className="flex items-center gap-2">
                      <span className="text-[24px] font-semibold text-[#203430] tabular-nums">
                        {attendanceTimeframe === "This Week"
                          ? "100%"
                          : attendanceTimeframe === "Last Month"
                            ? "94.8%"
                            : "96.2%"}
                      </span>
                      <span className="bg-[#E4F2D3] text-[#0E4D41] text-[11px] font-medium px-1.5 py-0.5 rounded-[8px] flex items-center gap-0.5">
                        <ArrowUpRight className="h-3 w-3 text-[#35BFA3]" /> +1.80%
                      </span>
                    </div>
                    <p className="text-[11px] text-[#63716E]">
                      Personal Punctuality ({attendanceTimeframe})
                    </p>
                  </div>

                  {/* 5-Column Heatmap Grid */}
                  <div className="space-y-1.5">
                    {getPersonalHeatmap(attendanceTimeframe).map((row, rIdx) => (
                      <div key={rIdx} className="flex items-center gap-2">
                        <span className="w-12 text-right text-[10px] text-[#63716E] font-normal shrink-0 tabular-nums">
                          {row.time}
                        </span>
                        <div className="grid grid-cols-5 gap-1.5 flex-1">
                          {row.cells.map((color, cIdx) => (
                            <div
                              key={cIdx}
                              className="h-[19px] rounded-[5px] transition-transform hover:scale-105 cursor-pointer"
                              style={{ backgroundColor: color }}
                              title={`${HEATMAP_DAYS[cIdx]} · Check-in window ${row.time}`}
                            />
                          ))}
                        </div>
                      </div>
                    ))}
                    <div className="flex items-center gap-2 pt-0.5">
                      <span className="w-12 shrink-0" />
                      <div className="grid grid-cols-5 gap-1.5 flex-1 text-center">
                        {HEATMAP_DAYS.map((day) => (
                          <span key={day} className="text-[10px] text-[#63716E] font-normal">
                            {day}
                          </span>
                        ))}
                      </div>
                    </div>
                  </div>
                </Card>

                {/* My Performance & Goals Card (replaces My Compensation) - 426px */}
                <Card className="p-4 border-none rounded-[16px] bg-white shadow-sm flex flex-col justify-between gap-3 h-auto lg:h-[426px]">
                  <div className="flex items-center justify-between">
                    <h3 className="text-[16px] font-semibold text-[#203430]">
                      My Performance & Goals
                    </h3>
                    <CardActionMenu
                      open={activeMenu === "gaugeMenu"}
                      onOpenChange={(next) => setActiveMenu(next ? "gaugeMenu" : null)}
                      title="My Performance & Goals"
                      subtitle="Profile and review options"
                      ariaLabel="Performance options"
                      triggerClassName="text-[#363B3F] hover:bg-slate-100 p-1 rounded-lg"
                      iconClassName="h-5 w-5 text-[#363B3F]"
                      actions={[
                        {
                          label: "View Full Employee Profile",
                          description: "Open personal & performance details",
                          icon: <ArrowUpRight className="h-4 w-4" />,
                          onClick: () => navigate("/my-profile"),
                        },
                        {
                          label: "Open 1:1 Review Calendar",
                          description: "Check upcoming review meetings",
                          icon: <CalendarDays className="h-4 w-4" />,
                          onClick: () => navigate("/calendar"),
                        },
                      ]}
                    />
                  </div>

                  {/* Semi-Circular Gauge SVG (Overall Evaluation Score) */}
                  <div className="flex items-center justify-center my-1">
                    <div className="relative w-44 h-22 flex items-end justify-center">
                      <svg className="w-44 h-22 overflow-visible" viewBox="0 0 160 90">
                        <path
                          d="M 20 80 A 60 60 0 0 1 140 80"
                          fill="none"
                          stroke="#E4F2D3"
                          strokeWidth="12"
                          strokeLinecap="round"
                        />
                        {gaugePct > 0 && (
                          <path
                            d={`M 20 80 A 60 60 0 0 1 ${arcX} ${arcY}`}
                            fill="none"
                            stroke="#35BFA3"
                            strokeWidth="12"
                            strokeLinecap="round"
                          />
                        )}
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
                    <span className="text-[18px] font-bold text-[#203430] tabular-nums">
                      {performanceOverview.score}%
                    </span>
                    <p className="text-[12px] text-[#63716E]">
                      {performanceOverview.bandLabel} · {performanceOverview.ratingOutOf5} / 5.0 Rating
                    </p>
                  </div>

                  <button
                    type="button"
                    onClick={() => navigate("/my-profile")}
                    className="bg-[#F7F9F8] hover:bg-[#F2F4F3] border border-[#EBECEB] p-2 rounded-[8px] text-center w-full cursor-pointer transition-colors"
                  >
                    <p className="text-[11px] text-[#63716E]">
                      Next 1:1 Check-In:{" "}
                      <span className="font-bold text-[#0E4D41]">
                        {performanceOverview.nextReviewDate} · Lead: {performanceOverview.reviewerName}
                      </span>
                    </p>
                  </button>

                  <div className="space-y-2.5">
                    {[
                      {
                        label: "Q2 Design Objectives",
                        sub: "Design system v2 & Figma tokens",
                        metric: performanceOverview.goalsProgress,
                      },
                      {
                        label: "Work Quality & Craft",
                        sub: "UI reviews & engineering handoff",
                        metric: performanceOverview.qualityScore,
                      },
                      {
                        label: "Team Collaboration",
                        sub: "Sprint velocity & peer feedback",
                        metric: performanceOverview.collabScore,
                      },
                    ].map((row) => (
                      <div key={row.label} className="flex items-center justify-between gap-2">
                        <div className="min-w-0">
                          <p className="text-[12px] font-bold text-[#203430] leading-none truncate">
                            {row.label}
                          </p>
                          <p className="text-[11px] text-[#63716E] mt-0.5 truncate">{row.sub}</p>
                        </div>
                        <div className="shrink-0">
                          <span className="bg-[#F7F7F7] text-[#0E4D41] text-[11px] font-bold px-2.5 py-0.5 rounded-[8px] tabular-nums whitespace-nowrap">
                            {row.metric}
                          </span>
                        </div>
                      </div>
                    ))}
                  </div>
                </Card>
              </div>
            </div>

            {/* Bottom Sub-row: Interactive Self-Service Table Card (448px height on desktop) */}
            <Card className="p-4 border-none rounded-[16px] bg-white shadow-sm flex flex-col justify-between gap-3 h-auto lg:h-[448px]">
              {/* Mobile Header & Toolbar (< 640px) — calm tabs + single neutral filter row (primary CTA lives in thumb bar) */}
              <div className="sm:hidden space-y-2.5">
                <div className="flex items-center justify-between gap-2">
                  <h3 className="text-[15.5px] font-bold text-[#203430]">
                    My Logs
                  </h3>
                  <span className="px-2 py-0.5 rounded-full bg-[#F4F6F5] border border-[#EBECEB] text-[#4A5754] text-[10.5px] font-semibold tabular-nums">
                    {leaveSummary.totalRemaining}d Leave Left
                  </span>
                </div>

                <div className="grid grid-cols-2 gap-1 bg-[#F2F4F3] p-1 rounded-[10px]">
                  {(
                    [
                      {
                        id: "attendance",
                        label: `Attendance (${myAttendance.length})`,
                        icon: Clock,
                      },
                      {
                        id: "leaves",
                        label: `Leaves (${myLeaves.length})`,
                        icon: CalendarDays,
                      },
                    ] as const
                  ).map((tab) => {
                    const TabIcon = tab.icon;
                    return (
                      <button
                        key={`mob-tab-${tab.id}`}
                        type="button"
                        onClick={() => {
                          setActiveTab(tab.id);
                          setTablePage(1);
                        }}
                        className={cn(
                          "h-8 px-2 text-[11px] rounded-[8px] transition-colors cursor-pointer border-none inline-flex items-center justify-center gap-1.5 whitespace-nowrap",
                          activeTab === tab.id
                            ? "bg-white text-[#0E4D41] font-bold shadow-xs"
                            : "bg-transparent text-[#63716E] font-medium"
                        )}
                      >
                        <TabIcon className="h-3.5 w-3.5 shrink-0" />
                        <span>{tab.label}</span>
                      </button>
                    );
                  })}
                </div>

                <div className="flex items-center justify-between gap-2">
                  <TeamHubDatePicker
                    mode="hybrid"
                    label={tableTimeframe}
                    presets={["This Week", "This Month", "Last Month"]}
                    onPresetSelect={(p) => setTableTimeframe(p)}
                    onChange={({ label: l }) => setTableTimeframe(l)}
                    icon={false}
                    buttonClassName="text-[11.5px] h-8 px-3 font-semibold rounded-[8px]"
                  />

                  <button
                    type="button"
                    onClick={() => navigate(activeTab === "attendance" ? "/attendance" : "/leave")}
                    className="inline-flex items-center gap-1 text-[11.5px] font-semibold text-[#0E4D41] hover:underline bg-transparent border-none cursor-pointer px-1 py-1 whitespace-nowrap"
                  >
                    <span>{activeTab === "attendance" ? "Full Attendance" : "Leave History"}</span>
                    <ArrowUpRight className="h-3.5 w-3.5" />
                  </button>
                </div>

                {/* Contextual Mobile 3-Stat Strip */}
                {activeTab === "attendance" ? (
                  <div className="grid grid-cols-3 rounded-xl bg-[#F7F9F8] border border-[#EBECEB] py-2 px-1 text-center divide-x divide-[#E5E6E6]">
                    <div>
                      <p className="text-[15px] font-bold text-[#203430] tabular-nums leading-none">
                        {attendanceCounts.onTime}
                      </p>
                      <p className="text-[10px] text-[#63716E] mt-1">On-Time</p>
                    </div>
                    <div>
                      <p className="text-[15px] font-bold text-[#203430] tabular-nums leading-none">
                        {attendanceCounts.late}
                      </p>
                      <p className="text-[10px] text-[#63716E] mt-1">Late</p>
                    </div>
                    <div>
                      <p className="text-[15px] font-bold text-[#203430] tabular-nums leading-none">
                        {attendanceCounts.pendingFix}
                      </p>
                      <p className="text-[10px] text-[#63716E] mt-1">Pending Fix</p>
                    </div>
                  </div>
                ) : (
                  <div className="grid grid-cols-3 rounded-xl bg-[#F7F9F8] border border-[#EBECEB] py-2 px-1 text-center divide-x divide-[#E5E6E6]">
                    <div>
                      <p className="text-[15px] font-bold text-[#203430] tabular-nums leading-none">
                        {leaveSummary.annual}d
                      </p>
                      <p className="text-[10px] text-[#63716E] mt-1">Annual</p>
                    </div>
                    <div>
                      <p className="text-[15px] font-bold text-[#203430] tabular-nums leading-none">
                        {leaveSummary.sick}d
                      </p>
                      <p className="text-[10px] text-[#63716E] mt-1">Sick</p>
                    </div>
                    <div>
                      <p className="text-[15px] font-bold text-[#203430] tabular-nums leading-none">
                        {leaveSummary.casual}d
                      </p>
                      <p className="text-[10px] text-[#63716E] mt-1">Casual</p>
                    </div>
                  </div>
                )}
              </div>

              {/* Desktop / Tablet Header */}
              <div className="hidden sm:flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-3 flex-wrap">
                  <h3 className="text-[16px] font-bold text-[#203430]">
                    My Attendance & Leave Logs
                  </h3>
                  <div className="flex items-center gap-1 bg-[#F2F4F3] p-1 rounded-[10px]">
                    {(
                      [
                        { id: "attendance", label: "Attendance" },
                        { id: "leaves", label: "Leaves" },
                      ] as const
                    ).map((tab) => (
                      <button
                        key={tab.id}
                        type="button"
                        onClick={() => {
                          setActiveTab(tab.id);
                          setTablePage(1);
                        }}
                        className={cn(
                          "px-2.5 py-1 text-[11px] rounded-[7px] transition-colors cursor-pointer border-none whitespace-nowrap shrink-0",
                          activeTab === tab.id
                            ? "bg-white text-[#0E4D41] font-bold shadow-xs"
                            : "bg-transparent text-[#63716E] font-medium hover:text-[#203430]"
                        )}
                      >
                        {tab.label}
                      </button>
                    ))}
                  </div>
                </div>

                <div className="flex items-center gap-2 flex-wrap">
                  <TeamHubDatePicker
                    mode="hybrid"
                    label={tableTimeframe}
                    presets={["This Week", "This Month", "Last Month"]}
                    onPresetSelect={(p) => setTableTimeframe(p)}
                    onChange={({ label: l }) => setTableTimeframe(l)}
                    icon={false}
                    buttonClassName="text-[12px] px-3 py-1.5 font-semibold"
                  />

                  {activeTab === "attendance" && (
                    <button
                      type="button"
                      onClick={() => openFixModal(myAttendance[0] ?? null)}
                      className="inline-flex items-center gap-1.5 text-[11.5px] font-semibold bg-[#0E4D41] hover:bg-[#0B3C32] text-white px-3 py-1.5 rounded-[8px] border-none cursor-pointer transition-colors whitespace-nowrap shrink-0 shadow-xs"
                    >
                      <Clock className="h-3.5 w-3.5" />
                      <span>Request Correction</span>
                    </button>
                  )}

                  {activeTab === "leaves" && (
                    <button
                      type="button"
                      onClick={openLeaveModal}
                      className="inline-flex items-center gap-1.5 text-[11.5px] font-semibold bg-[#0E4D41] hover:bg-[#0B3C32] text-white px-3 py-1.5 rounded-[8px] border-none cursor-pointer transition-colors whitespace-nowrap shrink-0 shadow-xs"
                    >
                      <Plus className="h-3.5 w-3.5" />
                      <span>Apply Leave</span>
                    </button>
                  )}
                </div>
              </div>

              {/* Desktop Numbers Summary Row with Dividers (unchanged >= 640px) */}
              <div className="hidden sm:flex items-center gap-6 py-1 border-b border-[#E5E6E6] pb-3">
                <div className="flex items-center gap-2 pr-6 border-r border-[#E5E6E6]">
                  <span className="text-[28px] font-bold text-[#203430] tabular-nums leading-none">
                    {attendanceCounts.onTime}
                  </span>
                  <span className="text-[11px] text-[#63716E] leading-tight">On-Time</span>
                </div>
                <div className="flex items-center gap-2 pr-6 border-r border-[#E5E6E6]">
                  <span className="text-[28px] font-bold text-[#203430] tabular-nums leading-none">
                    {attendanceCounts.late}
                  </span>
                  <span className="text-[11px] text-[#63716E] leading-tight">Late</span>
                </div>
                <div className="flex items-center gap-2 pr-6 border-r border-[#E5E6E6]">
                  <span className="text-[28px] font-bold text-[#203430] tabular-nums leading-none">
                    {attendanceCounts.pendingFix}
                  </span>
                  <span className="text-[11px] text-[#63716E] leading-tight">Fixes</span>
                </div>
                <div className="flex items-center gap-2">
                  <span className="text-[28px] font-bold text-[#203430] tabular-nums leading-none">
                    {leaveSummary.totalRemaining}d
                  </span>
                  <span className="text-[11px] text-[#63716E] leading-tight">Leave Left</span>
                </div>
              </div>

              {/* Mobile Progressive-Disclosure Cardons (sm:hidden) */}
              <div className="sm:hidden space-y-2.5">
                {activeTab === "attendance" &&
                  (pagedAttendance.length === 0 ? (
                    <div className="py-7 text-center space-y-2 rounded-xl bg-[#F7F9F8] border border-dashed border-[#DCE2E0] p-4">
                      <Clock className="h-6 w-6 text-[#A4ACAB] mx-auto" />
                      <p className="text-[12.5px] font-bold text-[#203430]">
                        No attendance logs yet
                      </p>
                      <p className="text-[11px] text-[#63716E]">
                        Punch in or submit a missing attendance request below.
                      </p>
                      <button
                        type="button"
                        onClick={() => openFixModal(null)}
                        className="inline-flex items-center gap-1.5 h-8 px-3 rounded-lg bg-[#0E4D41] text-white text-[11px] font-semibold border-none cursor-pointer"
                      >
                        <Clock className="h-3.5 w-3.5" />
                        Request Attendance
                      </button>
                    </div>
                  ) : (
                    pagedAttendance.map((a, idx) => {
                      const timeLine = `${a.in || "—"} – ${a.out || "—"}`;
                      const cleanMeta = [a.duration, a.model]
                        .map((v) => (v || "").trim())
                        .filter(Boolean)
                        .join(" · ");
                      return (
                        <MobileCardon
                          key={`mob-att-${a.date}-${idx}`}
                          defaultExpanded={false}
                          title={a.date}
                          subtitle={cleanMeta || "Workday punch record"}
                          badge={
                            <span
                              className={cn(
                                "inline-flex items-center justify-center px-2 py-0.5 rounded-full text-[10px] font-semibold whitespace-nowrap shrink-0",
                                a.status === "On-Time"
                                  ? "bg-[#35BFA3] text-white"
                                  : a.status === "Late"
                                    ? "bg-[#F4F6F5] text-[#203430] border border-[#DCE2E0]"
                                    : "bg-[#E5E6E6] text-[#203430]"
                              )}
                            >
                              {a.forwardedStatus === "Pending" ? `${a.status} · Pending` : a.status}
                            </span>
                          }
                          summarySlot={
                            <div className="flex items-center justify-between gap-2 text-[11.5px] tabular-nums">
                              <span className="text-[#63716E]">
                                Punch: <strong className="text-[#203430] font-semibold">{timeLine}</strong>
                              </span>
                            </div>
                          }
                          specs={[
                            { label: "Check In", value: a.in || "—" },
                            { label: "Check Out", value: a.out || "—" },
                            { label: "Duration", value: a.duration || "Calculated on sign-out" },
                            { label: "Work Mode", value: a.model || "Onsite" },
                          ]}
                          note={
                            a.forwardedStatus === "Pending"
                              ? "Fix request sent and awaiting review."
                              : "Tap Fix Punch if your clock-in or clock-out needs an update."
                          }
                          actionsSlot={
                            <div className="flex items-center justify-between gap-2 w-full">
                              <button
                                type="button"
                                onClick={() => openFixModal(a)}
                                className="inline-flex items-center gap-1.5 h-8 px-3 rounded-lg text-[11px] font-semibold text-[#203430] bg-white hover:bg-[#F7F9F8] border border-[#DCE2E0] cursor-pointer transition-colors whitespace-nowrap"
                              >
                                <Clock className="h-3.5 w-3.5 text-[#63716E]" />
                                <span>{a.forwardedStatus === "Pending" ? "Update Fix" : "Fix Punch"}</span>
                              </button>
                              <div className="flex items-center gap-1.5">
                                {a.forwardedStatus === "Pending" && (
                                  <button
                                    type="button"
                                    onClick={() => handleWithdrawAttendanceFix(a)}
                                    className="h-8 px-2.5 rounded-lg text-[11px] font-semibold text-[#63716E] hover:text-[#203430] bg-white border border-[#DCE2E0] cursor-pointer whitespace-nowrap"
                                  >
                                    Withdraw
                                  </button>
                                )}
                                <CardActionMenu
                                  open={activeMenu === `mob-att-menu-${idx}`}
                                  onOpenChange={(next) =>
                                    setActiveMenu(next ? `mob-att-menu-${idx}` : null)
                                  }
                                  title={`Shift · ${a.date}`}
                                  subtitle={timeLine}
                                  actions={[
                                    {
                                      label: a.forwardedStatus === "Pending" ? "Update Punch Fix" : "Request Punch Fix",
                                      icon: <Clock className="h-4 w-4" />,
                                      tone: "primary",
                                      onClick: () => openFixModal(a),
                                    },
                                    {
                                      label: "Open Full Attendance",
                                      icon: <CalendarDays className="h-4 w-4" />,
                                      onClick: () => navigate("/attendance"),
                                    },
                                    ...(a.forwardedStatus === "Pending"
                                      ? [
                                          {
                                            label: "Withdraw Fix Request",
                                            icon: <RotateCcw className="h-4 w-4" />,
                                            tone: "danger" as const,
                                            onClick: () => handleWithdrawAttendanceFix(a),
                                          },
                                        ]
                                      : []),
                                  ]}
                                />
                              </div>
                            </div>
                          }
                        />
                      );
                    })
                  ))}

                {activeTab === "leaves" &&
                  (pagedLeaves.length === 0 ? (
                    <div className="py-7 text-center space-y-2 rounded-xl bg-[#F7F9F8] border border-dashed border-[#DCE2E0] p-4">
                      <CalendarDays className="h-6 w-6 text-[#A4ACAB] mx-auto" />
                      <p className="text-[12.5px] font-bold text-[#203430]">
                        No leave requests yet
                      </p>
                      <p className="text-[11px] text-[#63716E]">
                        Your submitted time-off requests will appear here.
                      </p>
                      <button
                        type="button"
                        onClick={openLeaveModal}
                        className="inline-flex items-center gap-1.5 h-8 px-3 rounded-lg bg-[#0E4D41] text-white text-[11px] font-semibold border-none cursor-pointer"
                      >
                        <Plus className="h-3.5 w-3.5" />
                        Apply Leave
                      </button>
                    </div>
                  ) : (
                    pagedLeaves.map((lv, idx) => (
                      <MobileCardon
                        key={`mob-lv-${lv.submit}-${idx}`}
                        title={lv.type}
                        subtitle={lv.period}
                        badge={
                          <span
                            className={cn(
                              "inline-flex items-center justify-center px-2 py-0.5 rounded-full text-[10px] font-semibold whitespace-nowrap shrink-0",
                              lv.status === "Approved"
                                ? "bg-[#35BFA3] text-white"
                                : lv.status === "Pending"
                                  ? "bg-[#F4F6F5] text-[#203430] border border-[#DCE2E0]"
                                  : lv.status === "Cancelled"
                                    ? "bg-slate-200 text-slate-600"
                                    : "bg-[#0E4D41] text-white"
                            )}
                          >
                            {lv.status === "Cancelled" ? "Withdrawn" : lv.status}
                          </span>
                        }
                        summarySlot={
                          <span className="text-[11.5px] text-[#63716E]">
                            Duration: <strong className="text-[#203430] font-semibold">{lv.duration}</strong>
                          </span>
                        }
                        specs={[
                          { label: "Leave Type", value: lv.type },
                          { label: "Duration", value: lv.duration },
                          { label: "Dates", value: lv.period, fullWidth: true },
                        ]}
                        note={lv.comment || lv.reason || undefined}
                        actionsSlot={
                          lv.status === "Pending" ? (
                            <div className="flex items-center justify-end w-full">
                              <button
                                type="button"
                                onClick={() => handleWithdrawLeave(lv)}
                                className="h-8 px-3 text-[11px] font-semibold text-[#63716E] hover:text-[#203430] bg-white border border-[#DCE2E0] rounded-lg cursor-pointer whitespace-nowrap"
                              >
                                Withdraw Request
                              </button>
                            </div>
                          ) : undefined
                        }
                      />
                    ))
                  ))}
              </div>

              {/* Desktop / Tablet Tab Content Table */}
              <div className="hidden sm:block overflow-x-auto flex-1">
                {activeTab === "attendance" && (
                  <table className="w-full text-left">
                    <thead className="bg-[#F7F7F7] rounded-[8px]">
                      <tr className="text-[10px] text-[#63716E] font-normal">
                        <th className="px-3 py-2">Date & Model</th>
                        <th className="px-3 py-2">Check In</th>
                        <th className="px-3 py-2">Check Out</th>
                        <th className="px-3 py-2">Duration</th>
                        <th className="px-3 py-2">Status</th>
                        <th className="px-3 py-2 text-right">Action</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#E5E6E6]">
                      {pagedAttendance.length === 0 ? (
                        <tr>
                          <td colSpan={6} className="py-10 text-center text-[12px] text-[#63716E]">
                            No attendance logs recorded yet.
                          </td>
                        </tr>
                      ) : (
                        pagedAttendance.map((a, idx) => (
                          <tr
                            key={`${a.date}-${idx}`}
                            className="h-[48px] hover:bg-[#F7F7F7]/50 transition-colors"
                          >
                            <td className="px-3 py-1">
                              <p className="text-[11px] font-medium text-[#203430] tabular-nums">
                                {a.date}
                              </p>
                              <p className="text-[10px] text-[#63716E]">{a.model}</p>
                            </td>
                            <td className="px-3 py-1 text-[11px] text-[#203430] tabular-nums">
                              {a.in}
                            </td>
                            <td className="px-3 py-1 text-[11px] text-[#203430] tabular-nums">
                              {a.out || "—"}
                            </td>
                            <td className="px-3 py-1 text-[11px] text-[#203430] tabular-nums">
                              {a.duration}
                            </td>
                            <td className="px-3 py-1">
                              <span
                                className={cn(
                                  "inline-flex items-center justify-center px-2.5 py-0.5 rounded-[9px] text-[11px] font-normal whitespace-nowrap",
                                  a.status === "On-Time"
                                    ? "bg-[#35BFA3] text-white"
                                    : a.status === "Late"
                                      ? "bg-[#E4F2D3] text-[#0E4D41]"
                                      : "bg-[#E5E6E6] text-[#203430]"
                                )}
                              >
                                {a.forwardedStatus === "Pending" ? `${a.status} · Fix Pending` : a.status}
                              </span>
                            </td>
                            <td className="px-3 py-1 text-right">
                              <div className="inline-flex items-center justify-end gap-1.5">
                                <button
                                  type="button"
                                  onClick={() => openFixModal(a)}
                                  className="text-[11px] font-semibold text-[#203430] bg-white hover:bg-[#F7F9F8] px-2.5 py-1 rounded-[8px] border border-[#DCE2E0] cursor-pointer transition-colors whitespace-nowrap"
                                >
                                  {a.forwardedStatus === "Pending" ? "Update Fix" : "Request Fix"}
                                </button>
                                {a.forwardedStatus === "Pending" && (
                                  <button
                                    type="button"
                                    onClick={() => handleWithdrawAttendanceFix(a)}
                                    className="text-[11px] font-semibold text-[#63716E] hover:text-[#203430] bg-white hover:bg-[#F7F7F7] px-2.5 py-1 rounded-[8px] border border-[#DCE2E0] cursor-pointer transition-colors whitespace-nowrap"
                                    title="Withdraw pending correction"
                                  >
                                    Withdraw
                                  </button>
                                )}
                              </div>
                            </td>
                          </tr>
                        ))
                      )}
                    </tbody>
                  </table>
                )}

                {activeTab === "leaves" && (
                  <table className="w-full text-left">
                    <thead className="bg-[#F7F7F7] rounded-[8px]">
                      <tr className="text-[10px] text-[#63716E] font-normal">
                        <th className="px-3 py-2">Leave Type</th>
                        <th className="px-3 py-2">Period</th>
                        <th className="px-3 py-2">Duration</th>
                        <th className="px-3 py-2">Remarks</th>
                        <th className="px-3 py-2">Status</th>
                        <th className="px-3 py-2 text-right">Action</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#E5E6E6]">
                      {pagedLeaves.length === 0 ? (
                        <tr>
                          <td colSpan={6} className="py-8 text-center text-[12px] text-[#63716E]">
                            No leave requests submitted yet.
                          </td>
                        </tr>
                      ) : (
                        pagedLeaves.map((lv, idx) => (
                          <tr
                            key={`${lv.submit}-${idx}`}
                            className="h-[48px] hover:bg-[#F7F7F7]/50 transition-colors"
                          >
                            <td className="px-3 py-1">
                              <p className="text-[11px] font-medium text-[#203430]">{lv.type}</p>
                              <p className="text-[10px] text-[#63716E]">{lv.paidType || "Paid"}</p>
                            </td>
                            <td className="px-3 py-1 text-[11px] text-[#203430] tabular-nums">
                              {lv.period}
                            </td>
                            <td className="px-3 py-1 text-[11px] text-[#203430] tabular-nums">
                              {lv.duration}
                            </td>
                            <td className="px-3 py-1 text-[11px] text-[#63716E] truncate max-w-[160px]">
                              {lv.comment || lv.reason}
                            </td>
                            <td className="px-3 py-1">
                              <span
                                className={cn(
                                  "inline-flex items-center justify-center px-2.5 py-0.5 rounded-[9px] text-[11px] font-medium whitespace-nowrap",
                                  lv.status === "Approved"
                                    ? "bg-[#35BFA3] text-white"
                                    : lv.status === "Pending"
                                      ? "bg-[#E4F2D3] text-[#0E4D41]"
                                      : lv.status === "Cancelled"
                                        ? "bg-slate-100 text-slate-600 border border-slate-200"
                                        : "bg-[#0E4D41] text-white"
                                )}
                              >
                                {lv.status === "Cancelled" ? "Withdrawn" : lv.status}
                              </span>
                            </td>
                            <td className="px-3 py-1 text-right">
                              {lv.status === "Pending" ? (
                                <button
                                  type="button"
                                  onClick={() => handleWithdrawLeave(lv)}
                                  className="text-[11px] font-semibold text-[#63716E] hover:text-[#203430] bg-white hover:bg-[#F7F7F7] px-2.5 py-1 rounded-[8px] border border-[#DCE2E0] cursor-pointer transition-colors whitespace-nowrap"
                                >
                                  Withdraw
                                </button>
                              ) : (
                                <span className="text-[11px] text-[#A4ACAB]">—</span>
                              )}
                            </td>
                          </tr>
                        ))
                      )}
                    </tbody>
                  </table>
                )}
              </div>

              {/* Pagination Footer */}
              <div className="flex items-center justify-between pt-2 border-t border-[#E5E6E6]">
                <p className="text-[11px] text-[#63716E]">
                  Showing{" "}
                  <span className="font-semibold text-[#203430] tabular-nums">
                    {currentTabLength === 0 ? 0 : startIndex + 1}
                  </span>{" "}
                  to{" "}
                  <span className="font-semibold text-[#203430] tabular-nums">
                    {Math.min(safePage * pageSize, currentTabLength)}
                  </span>{" "}
                  of{" "}
                  <span className="font-semibold text-[#203430] tabular-nums">
                    {currentTabLength}
                  </span>{" "}
                  records
                </p>
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => setTablePage(Math.max(1, safePage - 1))}
                    disabled={safePage === 1}
                    className="p-1.5 rounded-[8px] bg-[#F7F7F7] text-[#203430] disabled:opacity-40 cursor-pointer border-none"
                  >
                    <ChevronLeft className="h-4 w-4" />
                  </button>
                  {Array.from({ length: totalPages }, (_, pIdx) => pIdx + 1).map((pageNum) => (
                    <button
                      key={pageNum}
                      type="button"
                      onClick={() => setTablePage(pageNum)}
                      className={cn(
                        "h-7 w-7 rounded-[8px] text-[11px] font-bold transition-colors cursor-pointer border-none tabular-nums",
                        safePage === pageNum
                          ? "bg-[#35BFA3] text-white"
                          : "bg-[#F7F7F7] text-[#203430] hover:bg-slate-200"
                      )}
                    >
                      {pageNum}
                    </button>
                  ))}
                  <button
                    type="button"
                    onClick={() => setTablePage(Math.min(totalPages, safePage + 1))}
                    disabled={safePage === totalPages}
                    className="p-1.5 rounded-[8px] bg-[#F7F7F7] text-[#203430] disabled:opacity-40 cursor-pointer border-none"
                  >
                    <ChevronRight className="h-4 w-4" />
                  </button>
                </div>
              </div>
            </Card>
          </div>

          {/* Right Column Group (4/12 cols): Time Allocation (300px) + My Tasks (426px) + Recent Requests (448px) */}
          <div className="lg:col-span-4 flex flex-col gap-5 h-auto lg:h-[1214px]">
            {/* Card 1: Time Allocation Multi-Segment Card (moved up to replace Weekly Hours Trend) - 300px */}
            <Card className="p-4 border-none rounded-[16px] bg-white shadow-sm flex flex-col justify-between gap-3 h-auto lg:h-[300px]">
              <div className="flex items-center justify-between">
                <h3 className="text-[16px] font-semibold text-[#203430]">
                  Time Allocation
                </h3>
                <button
                  type="button"
                  onClick={() => setIsPayslipOpen(true)}
                  className="text-[11px] font-semibold text-[#0E4D41] hover:underline bg-transparent border-none cursor-pointer flex items-center gap-1"
                >
                  <Download className="h-3 w-3" />
                  Payslip PDF
                </button>
              </div>

              <div>
                <span className="text-[24px] font-semibold text-[#203430] tabular-nums">
                  {timeAllocationData.totalHours} / {timeAllocationData.monthlyTarget} hrs
                </span>
                <span className="text-[11px] text-[#63716E] ml-1.5">
                  Monthly Shift Allocation (June)
                </span>
              </div>

              <div className="h-2.5 w-full flex bg-[#F7F7F7] rounded-full overflow-hidden">
                {timeAllocationData.items.map((item) => (
                  <div
                    key={item.label}
                    className={cn("h-full transition-all duration-300", item.color)}
                    style={{ width: `${item.widthPct}%` }}
                  />
                ))}
              </div>
              <div className="flex justify-between text-[11px] text-[#63716E] -mt-2 tabular-nums">
                <span>0%</span>
                <span>100%</span>
              </div>

              <div className="grid grid-cols-2 gap-4 pt-1">
                {timeAllocationData.items.map((item) => (
                  <div key={item.label} className="space-y-0.5">
                    <div className="flex items-center gap-1.5">
                      <div className={cn("h-2 w-2 rounded-full", item.color)} />
                      <span className="text-[12px] font-semibold text-[#203430]">
                        {item.label}
                      </span>
                    </div>
                    <p className="text-[12px] text-[#63716E] pl-3.5 tabular-nums">
                      <span className="font-bold">{item.pct}</span> – {item.hrs}
                    </p>
                  </div>
                ))}
              </div>
            </Card>

            {/* Card 2: My Tasks Checklist - 426px */}
            <Card className="p-4 border-none rounded-[16px] bg-white shadow-sm flex flex-col h-auto lg:h-[426px]">
              <div className="flex items-center justify-between mb-3 shrink-0">
                <div className="flex items-center gap-2">
                  <h3 className="text-[16px] font-semibold text-[#203430]">
                    My Tasks
                  </h3>
                  <span className="text-[11px] text-[#63716E] font-medium tabular-nums">
                    ({tasks.filter((t) => !t.completed).length} pending)
                  </span>
                </div>
                <div className="relative flex items-center gap-1">
                  <button
                    type="button"
                    onClick={openAddTaskModal}
                    className="inline-flex items-center gap-1 text-[11px] bg-white hover:bg-[#F7F9F8] text-[#203430] border border-[#DCE2E0] font-semibold px-2.5 py-1 rounded-[8px] cursor-pointer transition-colors whitespace-nowrap"
                  >
                    <Plus className="h-3 w-3 text-[#0E4D41]" />
                    Add Task
                  </button>
                  <CardActionMenu
                    open={activeMenu === "empTasksMenu"}
                    onOpenChange={(next) => setActiveMenu(next ? "empTasksMenu" : null)}
                    title="My Tasks"
                    subtitle="Personal checklist options"
                    ariaLabel="Task options"
                    desktopMenuWidthClass="w-48"
                    triggerClassName="text-[#363B3F] hover:bg-slate-100 p-1 rounded-lg"
                    iconClassName="h-5 w-5 text-[#363B3F]"
                    actions={[
                      {
                        label: "New Personal Task...",
                        description: "Add a personal to-do item",
                        icon: <Plus className="h-4 w-4" />,
                        tone: "primary",
                        onClick: openAddTaskModal,
                      },
                      {
                        label: "Clear Completed",
                        description: "Remove tasks you have already finished",
                        icon: <Trash2 className="h-4 w-4" />,
                        onClick: () => {
                          const remaining = tasks.filter((t) => !t.completed);
                          setTasks(remaining);
                          localStorage.setItem(
                            `db_emp_tasks_${selfId}`,
                            JSON.stringify(remaining)
                          );
                          showToast("Cleared completed tasks");
                        },
                      },
                      {
                        label: "Reset Tasks",
                        description: "Restore starter checklist items",
                        icon: <RotateCcw className="h-4 w-4" />,
                        onClick: () => {
                          setTasks(DEFAULT_EMPLOYEE_TASKS);
                          localStorage.setItem(
                            `db_emp_tasks_${selfId}`,
                            JSON.stringify(DEFAULT_EMPLOYEE_TASKS)
                          );
                        },
                      },
                    ]}
                  />
                </div>
              </div>

              {tasks.length === 0 ? (
                <div className="py-8 text-center border border-dashed border-[#E5E6E6] rounded-xl flex flex-col items-center justify-center space-y-2 bg-[#F7F7F7]/30 flex-1">
                  <CheckCircle2 className="h-7 w-7 text-[#35BFA3]" />
                  <div>
                    <p className="text-[12px] font-bold text-[#203430]">You're all caught up!</p>
                    <p className="text-[11px] text-[#63716E]">No pending personal tasks.</p>
                  </div>
                  <button
                    type="button"
                    onClick={openAddTaskModal}
                    className="text-[11px] font-bold text-[#0E4D41] bg-[#E4F2D3] hover:bg-[#d8ebc3] px-3 py-1.5 rounded-lg border-none cursor-pointer transition-colors"
                  >
                    + Add Your First Task
                  </button>
                </div>
              ) : (
                <div className="flex-1 flex flex-col justify-between min-h-0">
                  <div className="divide-y divide-[#EBECEB] overflow-y-auto pr-0.5">
                    {tasks.map((task) => (
                      <div
                        key={task.id}
                        className="group flex gap-3 items-start py-2.5 first:pt-0.5 last:pb-0.5"
                      >
                        <button
                          type="button"
                          onClick={() => handleToggleTask(task.id)}
                          className="mt-0.5 flex-shrink-0 cursor-pointer border-none bg-transparent p-0"
                          aria-label={`Mark "${task.title}" ${task.completed ? "incomplete" : "complete"}`}
                        >
                          {task.completed ? (
                            <div className="h-4 w-4 rounded-[4px] bg-[#35BFA3] text-white flex items-center justify-center text-[10px]">
                              ✓
                            </div>
                          ) : (
                            <div className="h-4 w-4 rounded-[4px] border border-[#D4D8D7] bg-[#F7F7F7] hover:border-[#35BFA3] transition-colors" />
                          )}
                        </button>
                        <div className="space-y-1 flex-grow min-w-0">
                          <p
                            className={cn(
                              "text-[12.5px] leading-snug break-words",
                              task.completed
                                ? "text-[#63716E] line-through"
                                : "text-[#203430] font-medium"
                            )}
                          >
                            {task.title}
                          </p>
                          <div className="flex items-center gap-1.5 text-[11px] text-[#63716E]">
                            <span className="font-semibold text-[#0E4D41]">{task.category}</span>
                            <span aria-hidden="true">·</span>
                            <span className="tabular-nums">{task.date}</span>
                            {task.priority === "High" && !task.completed && (
                              <>
                                <span aria-hidden="true">·</span>
                                <span className="font-semibold text-amber-700">High Priority</span>
                              </>
                            )}
                          </div>
                        </div>
                        <button
                          type="button"
                          onClick={() => handleDeleteTask(task.id)}
                          className="opacity-100 sm:opacity-0 sm:group-hover:opacity-100 text-[#A4ACAB] hover:text-[#203430] p-1 rounded-md border-none bg-transparent cursor-pointer transition-opacity shrink-0"
                          title="Delete task"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    ))}
                  </div>

                  {/* Subtle Footer Strip */}
                  <div className="pt-2.5 mt-2 border-t border-[#EBECEB] flex items-center justify-between text-[11px] text-[#63716E] shrink-0">
                    <span className="tabular-nums">
                      {tasks.filter((t) => t.completed).length} of {tasks.length} completed
                    </span>
                    <button
                      type="button"
                      onClick={openAddTaskModal}
                      className="text-[11px] font-semibold text-[#0E4D41] hover:text-[#35BFA3] bg-transparent border-none cursor-pointer transition-colors"
                    >
                      + Create task
                    </button>
                  </div>
                </div>
              )}
            </Card>

            {/* Card 3: Recent Requests & Updates - 448px */}
            <Card className="p-4 border-none rounded-[16px] bg-white shadow-sm flex flex-col h-auto lg:h-[448px]">
              <div className="flex items-center justify-between mb-3 shrink-0">
                <h3 className="text-[16px] font-semibold text-[#203430]">
                  Recent Requests
                </h3>
                <button
                  type="button"
                  onClick={() => navigate("/inbox")}
                  className="text-[11px] font-semibold text-[#28C2A9] hover:underline bg-transparent border-none cursor-pointer"
                >
                  Open Inbox
                </button>
              </div>

              {recentUpdates.length === 0 ? (
                <div className="py-8 text-center border border-dashed border-[#DCE2E0] rounded-xl flex flex-col items-center justify-center space-y-1.5 bg-[#F7F9F8] flex-1">
                  <Clock className="h-6 w-6 text-[#A4ACAB]" />
                  <p className="text-[12px] font-bold text-[#203430]">No recent requests</p>
                  <p className="text-[11px] text-[#63716E]">Updates on your leaves and punch fixes appear here.</p>
                </div>
              ) : (
                <div className="divide-y divide-[#F0F1F0] flex-1 overflow-y-auto pr-0.5">
                  {recentUpdates.slice(0, 6).map((item) => (
                    <div key={item.id} className="flex gap-3 items-center py-2.5 first:pt-0.5 last:pb-0.5">
                      <img
                        src={item.avatar}
                        className="h-8 w-8 rounded-full shrink-0 object-cover"
                        alt={item.actor}
                      />
                      <div className="space-y-0.5 min-w-0">
                        <p className="text-[12px] leading-snug text-[#203430]">
                          <span className="font-bold">{item.actor}</span>{" "}
                          <span>{item.action}</span>
                        </p>
                        <p className="text-[10px] text-[#63716E]">
                          19 June 2035 – {item.time}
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

      {/* Footer matching DashboardPage.tsx */}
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

      {/* Read-Only Personal Payslip Modal */}
      <PayslipModal
        isOpen={isPayslipOpen}
        onClose={() => setIsPayslipOpen(false)}
        employee={myPayslip}
        period="June 2035"
      />

      {/* Slim Anchored Mobile Quick-Action Bar (single-line labels, native ergonomics) */}
      <MobileQuickActionBar
        actions={[
          {
            id: "punch",
            label: livePunch.clockedIn ? "Punch Out" : "Punch In",
            icon: livePunch.clockedIn ? (
              <LogOut className="h-3.5 w-3.5" />
            ) : (
              <LogIn className="h-3.5 w-3.5" />
            ),
            variant: livePunch.clockedIn ? "forest" : "mint",
            onClick: handleToggleLivePunch,
          },
          {
            id: "leave",
            label: "Apply Leave",
            icon: <Plus className="h-3.5 w-3.5" />,
            variant: "sage",
            onClick: openLeaveModal,
          },
          {
            id: "fix",
            label: "Fix Punch",
            icon: <Clock className="h-3.5 w-3.5 text-[#0E4D41]" />,
            variant: "neutral",
            onClick: () => openFixModal(myAttendance[0] ?? null),
          },
        ]}
      />

      {/* Toast Notification with Optional Interactive Undo */}
      {toastState && (
        <div className="fixed bottom-16 sm:bottom-6 right-3 sm:right-6 left-3 sm:left-auto z-[2000] bg-[#203430] text-white px-4 sm:px-5 py-3 rounded-[14px] shadow-2xl flex items-center justify-between gap-3 border border-white/10 animate-in fade-in slide-in-from-bottom-2">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="h-6 w-6 bg-[#35BFA3] rounded-full flex items-center justify-center text-white font-bold text-xs shrink-0">
              ✓
            </div>
            <p className="text-[12px] font-bold leading-tight truncate">
              {toastState.message}
            </p>
          </div>
          {toastState.onUndo && (
            <button
              type="button"
              onClick={() => {
                const undoFn = toastState.onUndo;
                setToastState(null);
                if (toastTimerRef.current) window.clearTimeout(toastTimerRef.current);
                undoFn?.();
              }}
              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-[#E4F2D3] hover:bg-[#d8ebc3] text-[#0E4D41] text-[11px] font-bold border-none cursor-pointer shrink-0 transition-colors"
            >
              <RotateCcw className="h-3 w-3" />
              Undo
            </button>
          )}
        </div>
      )}
    </AppLayout>
  );
}
