import * as React from "react";
import { AppLayout } from "../components/layout/AppLayout";
import { Card, StatSummaryCard, StatSummaryGrid } from "../components/ui/LayoutAddons";
import { TOP_STAT_TONE_SEQUENCE } from "../lib/topStatConfig";
import { CardActionMenu } from "../components/ui/CardActionMenu";
import { MobileCardon } from "../components/ui/MobileCardon";
import {
  MobileEmployeeCard,
  MobileCardStatusTone,
  MobileCardHighlightTone,
} from "../components/ui/MobileEmployeeCard";
import {
  getCollection,
  saveCollection,
  initialEmployees,
  initialAttendance,
  initialLeaves,
  Employee,
  AttendanceRecord,
  LeaveActivityItem,
} from "../lib/db";
import { cn } from "../lib/utils";
import { useNavigate } from "react-router-dom";
import { useAuth } from "../context/AuthContext";
import { useGlobalModals } from "../context/GlobalModalsContext";
import { useLiveTimeCollabData } from "../hooks/useLiveTimeCollabData";
import { ROLE_IDENTITY } from "../lib/roleScope";
import { RoleScopeBanner } from "../components/auth/RoleScopeBanner";
import { TeamHubDatePicker } from "../components/ui/DatePicker";
import { LeaveReviewModal } from "../components/leave/LeaveReviewModal";
import { AttendanceCorrectionModal } from "../components/attendance/AttendanceCorrectionModal";
import { MobileQuickActionBar, MobileQuickAction } from "../components/layout/MobileQuickActionBar";
import {
  ScheduleEventItem,
  getCompanyUpcomingMilestones,
  sortUpcomingScheduleEvents,
} from "../lib/scheduleMilestones";
import { buildRankedMembers } from "../lib/teamRanking";
import {
  ArrowUpRight,
  Cake,
  CalendarDays,
  CalendarPlus,
  CheckCircle2,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Clock,
  Flame,
  Globe,
  LogIn,
  LogOut,
  MoreHorizontal,
  Plus,
  RotateCcw,
  Sparkles,
  Star,
  ThumbsUp,
  Trophy,
  ShieldCheck,
  AlertCircle,
} from "lucide-react";

interface LeadTaskItem {
  id: string;
  title: string;
  category: string;
  date: string;
  completed: boolean;
  priority?: "Normal" | "High";
}

interface TeamTimesheetItem {
  id: string;
  employeeId: string;
  name: string;
  role: string;
  avatar: string;
  week: string;
  hours: string;
  verifiedBySenior?: string;
  status: "Pending" | "Approved" | "Flagged";
}

interface LeadRecentActionItem {
  id: string;
  actor: string;
  action: string;
  time: string;
  dateLabel: string;
  category: "team" | "self";
  avatar: string;
}

const HEATMAP_DAYS = ["Mon", "Tue", "Wed", "Thu", "Fri"];

const getSquadHeatmap = (timeframe: string) => {
  if (timeframe === "This Week") {
    return [
      { time: "8:30 AM", cells: ["#35BFA3", "#0E4D41", "#E4F2D3", "#35BFA3", "#0E4D41"] },
      { time: "9:00 AM", cells: ["#0E4D41", "#0E4D41", "#35BFA3", "#0E4D41", "#0E4D41"] },
      { time: "9:15 AM", cells: ["#35BFA3", "#E4F2D3", "#35BFA3", "#E4F2D3", "#35BFA3"] },
      { time: "9:30 AM", cells: ["#E4F2D3", "#F7F7F7", "#E4F2D3", "#F7F7F7", "#E4F2D3"] },
      { time: "10:00 AM", cells: ["#F7F7F7", "#F7F7F7", "#F7F7F7", "#F7F7F7", "#F7F7F7"] },
    ];
  }
  if (timeframe === "Last Month") {
    return [
      { time: "8:30 AM", cells: ["#E4F2D3", "#35BFA3", "#E4F2D3", "#35BFA3", "#35BFA3"] },
      { time: "9:00 AM", cells: ["#0E4D41", "#0E4D41", "#0E4D41", "#35BFA3", "#0E4D41"] },
      { time: "9:15 AM", cells: ["#35BFA3", "#35BFA3", "#E4F2D3", "#E4F2D3", "#35BFA3"] },
      { time: "9:30 AM", cells: ["#E4F2D3", "#F7F7F7", "#E4F2D3", "#F7F7F7", "#F7F7F7"] },
      { time: "10:00 AM", cells: ["#F7F7F7", "#F7F7F7", "#F7F7F7", "#F7F7F7", "#F7F7F7"] },
    ];
  }
  return [
    { time: "8:30 AM", cells: ["#0E4D41", "#35BFA3", "#0E4D41", "#E4F2D3", "#35BFA3"] },
    { time: "9:00 AM", cells: ["#0E4D41", "#0E4D41", "#0E4D41", "#0E4D41", "#0E4D41"] },
    { time: "9:15 AM", cells: ["#35BFA3", "#E4F2D3", "#35BFA3", "#35BFA3", "#E4F2D3"] },
    { time: "9:30 AM", cells: ["#E4F2D3", "#E4F2D3", "#F7F7F7", "#E4F2D3", "#F7F7F7"] },
    { time: "10:00 AM", cells: ["#F7F7F7", "#F7F7F7", "#E4F2D3", "#F7F7F7", "#F7F7F7"] },
  ];
};

const DEFAULT_LEAD_SCHEDULES: ScheduleEventItem[] = [
  {
    id: "tl-s1",
    day: 20,
    month: 5,
    time: "10:00 AM",
    title: "Customer Ops Daily Standup & Queue Triage",
    category: "Team Standup",
    location: "Huddle Room B / Zoom",
    kind: "meeting",
    users: [
      "https://images.unsplash.com/photo-1554151228-14d9def656e4?auto=format&fit=facearea&facepad=2&w=100&h=100&q=80",
      "https://images.unsplash.com/photo-1507003211169-0a1dd7228f2d?auto=format&fit=facearea&facepad=2&w=100&h=100&q=80",
    ],
    extra: "+4",
  },
  {
    id: "tl-s2",
    day: 21,
    month: 5,
    time: "01:30 PM",
    title: "1:1 Check-In — Ethan Ray (Q2 Goals)",
    category: "1:1 Coaching",
    location: "Meet Room 2",
    kind: "meeting",
    users: [
      "https://images.unsplash.com/photo-1506794778202-cad84cf45f1d?auto=format&fit=facearea&facepad=2&w=100&h=100&q=80",
    ],
  },
  {
    id: "tl-s3",
    day: 24,
    month: 5,
    time: "03:00 PM",
    title: "Sprint Retrospective & Recognition Sync",
    category: "Squad Review",
    location: "Main Studio",
    kind: "meeting",
    users: [
      "https://images.unsplash.com/photo-1494790108377-be9c29b29330?auto=format&fit=facearea&facepad=2&w=100&h=100&q=80",
      "https://images.unsplash.com/photo-1539571696357-5a69c17a67c6?auto=format&fit=facearea&facepad=2&w=100&h=100&q=80",
    ],
    extra: "+3",
  },
];

const DEFAULT_LEAD_TASKS: LeadTaskItem[] = [
  {
    id: "lt-1",
    title: "Review Ethan Ray's 19 Jun biometric punch correction",
    category: "Approval",
    date: "20 June 2035",
    completed: false,
    priority: "High",
  },
  {
    id: "lt-2",
    title: "Check in with Jacob Yuen regarding unlogged morning shift",
    category: "Coverage",
    date: "20 June 2035",
    completed: false,
    priority: "High",
  },
  {
    id: "lt-3",
    title: "Finalize Q2 coaching notes for Daniel Cheung & Mia Torres",
    category: "Performance",
    date: "25 June 2035",
    completed: true,
  },
];

const DEFAULT_TEAM_TIMESHEETS: TeamTimesheetItem[] = [
  {
    id: "ts-ethan-w25",
    employeeId: "EMP-0178",
    name: "Ethan Ray",
    role: "UI Designer",
    avatar:
      "https://images.unsplash.com/photo-1506794778202-cad84cf45f1d?auto=format&fit=facearea&facepad=2&w=100&h=100&q=80",
    week: "16 Jun – 20 Jun",
    hours: "39.5 hrs",
    verifiedBySenior: "Daniel Cheung",
    status: "Pending",
  },
  {
    id: "ts-kelvin-w25",
    employeeId: "EMP-0159",
    name: "Kelvin Yu",
    role: "Training Coordinator",
    avatar:
      "https://images.unsplash.com/photo-1539571696357-5a69c17a67c6?auto=format&fit=facearea&facepad=2&w=100&h=100&q=80",
    week: "16 Jun – 20 Jun",
    hours: "32.0 hrs",
    verifiedBySenior: "Daniel Cheung",
    status: "Pending",
  },
];

export default function TeamLeadDashboardPage() {
  const navigate = useNavigate();
  const { user } = useAuth();
  const { openApplyLeave, openFixPunch, openAddTask } = useGlobalModals();

  const identity = ROLE_IDENTITY.team_lead;
  const selfName = user?.name || identity.employeeName;
  const selfId = identity.employeeId || "EMP-0356";
  const liveData = useLiveTimeCollabData();
  const teamNames = React.useMemo(() => {
    if (liveData.isApiMode) {
      const apiNames = new Set<string>([selfName]);
      liveData.employees.forEach((e) => {
        if (e.name) apiNames.add(e.name);
      });
      liveData.attendance.forEach((a) => {
        if (a.name) apiNames.add(a.name);
      });
      liveData.leaves.forEach((l) => {
        if (l.name) apiNames.add(l.name);
      });
      return Array.from(apiNames);
    }
    return Array.from(new Set([selfName, ...identity.teamNames]));
  }, [liveData.isApiMode, liveData.employees, liveData.attendance, liveData.leaves, selfName, identity.teamNames]);

  // Toast state
  const [toastState, setToastState] = React.useState<{
    message: string;
    onUndo?: () => void;
  } | null>(null);
  const toastTimerRef = React.useRef<number | null>(null);
  const showToast = React.useCallback((msg: string, onUndo?: () => void) => {
    if (toastTimerRef.current) window.clearTimeout(toastTimerRef.current);
    setToastState({ message: msg, onUndo });
    toastTimerRef.current = window.setTimeout(() => {
      setToastState(null);
      toastTimerRef.current = null;
    }, onUndo ? 5500 : 3200);
  }, []);

  React.useEffect(() => {
    return () => {
      if (toastTimerRef.current) window.clearTimeout(toastTimerRef.current);
    };
  }, []);

  // Collections
  const [employeesRaw, setEmployeesRaw] = React.useState<Employee[]>([]);
  const [attendanceRaw, setAttendanceRaw] = React.useState<AttendanceRecord[]>([]);
  const [leavesRaw, setLeavesRaw] = React.useState<LeaveActivityItem[]>([]);
  const [schedulesList, setSchedulesList] = React.useState<ScheduleEventItem[]>([]);
  const [tasks, setTasks] = React.useState<LeadTaskItem[]>([]);
  const [teamTimesheets, setTeamTimesheets] = React.useState<TeamTimesheetItem[]>([]);
  const [recentActions, setRecentActions] = React.useState<LeadRecentActionItem[]>([]);

  // Kudos & Delegation toggles
  const [kudosMap, setKudosMap] = React.useState<Record<string, number>>(() => {
    try {
      const saved = localStorage.getItem("teamhub_kudos_map");
      return saved ? JSON.parse(saved) : {};
    } catch {
      return {};
    }
  });

  const [delegateToSenior, setDelegateToSenior] = React.useState<boolean>(() => {
    return localStorage.getItem("teamhub_delegate_senior_review") !== "false";
  });

  const selfAvatar = React.useMemo(
    () =>
      employeesRaw.find(
        (e) =>
          e.id === selfId || e.name.trim().toLowerCase() === selfName.toLowerCase()
      )?.avatar ||
      "https://images.unsplash.com/photo-1554151228-14d9def656e4?auto=format&fit=facearea&facepad=2&w=100&h=100&q=80",
    [employeesRaw, selfId, selfName]
  );

  const pushLeadAction = React.useCallback(
    (action: string, category: "team" | "self" = "team", actorName?: string, actorAvatar?: string) => {
      const nowTime = new Date().toLocaleTimeString([], {
        hour: "2-digit",
        minute: "2-digit",
      });
      setRecentActions((prev) => {
        const entry: LeadRecentActionItem = {
          id: `tl-act-${Date.now()}`,
          actor: actorName || selfName,
          action,
          time: nowTime,
          dateLabel: "20 June 2035",
          category,
          avatar: actorAvatar || selfAvatar,
        };
        const updated = [entry, ...prev].slice(0, 15);
        localStorage.setItem(`db_lead_recent_actions_${selfId}`, JSON.stringify(updated));
        return updated;
      });
    },
    [selfId, selfName, selfAvatar]
  );

  const handleToggleDelegate = () => {
    const next = !delegateToSenior;
    setDelegateToSenior(next);
    localStorage.setItem("teamhub_delegate_senior_review", String(next));
    window.dispatchEvent(new Event("db_updated"));
    pushLeadAction(
      next
        ? "delegated 1st-level junior review to Daniel Cheung"
        : "paused Senior delegation and routed all reviews directly",
      "team"
    );
    showToast(
      next
        ? "1st-level junior screening delegated to Daniel Cheung (Senior)"
        : "1st-level screening paused — routing all items directly to you"
    );
  };

  // Live Punch
  const punchStorageKey = `teamhub_live_punch_${selfId}`;
  const [livePunch, setLivePunch] = React.useState<{
    isClockedIn: boolean;
    clockInTime: string;
    clockOutTime: string | null;
  }>(() => {
    try {
      const saved = localStorage.getItem(punchStorageKey);
      if (saved) return JSON.parse(saved);
    } catch {
      // ignore
    }
    return { isClockedIn: true, clockInTime: "09:02 AM", clockOutTime: null };
  });

  // UI states
  const nowDate = React.useMemo(() => new Date(), []);
  const [calendarYear, setCalendarYear] = React.useState(
    import.meta.env.VITE_DEMO_MODE === "false" ? nowDate.getFullYear() : 2035
  );
  const [calendarMonth, setCalendarMonth] = React.useState(
    import.meta.env.VITE_DEMO_MODE === "false" ? nowDate.getMonth() : 5
  );
  const [showMonthMenu, setShowMonthMenu] = React.useState(false);
  const [selectedDay, setSelectedDay] = React.useState(
    import.meta.env.VITE_DEMO_MODE === "false" ? nowDate.getDate() : 20
  );
  const [scheduleTab, setScheduleTab] = React.useState<"schedule" | "upcoming">("schedule");
  const [showAddEvent, setShowAddEvent] = React.useState(false);
  const [newEventTitle, setNewEventTitle] = React.useState("");
  const [newEventTime, setNewEventTime] = React.useState("11:00 AM");
  const [newEventLocation, setNewEventLocation] = React.useState("Zoom Room A");
  const [newEventCategory, setNewEventCategory] = React.useState("Team Standup");

  const [attendanceTimeframe, setAttendanceTimeframe] = React.useState("This Week");
  const [rankingRange, setRankingRange] = React.useState<"sprint" | "month">("sprint");
  const [activeBottomTab, setActiveBottomTab] = React.useState<
    "approvals" | "roster" | "my_attendance" | "my_leaves"
  >("approvals");
  const [teamLogFilter, setTeamLogFilter] = React.useState<"roster" | "attendance" | "leaves">("roster");
  const [selectedMemberFilter, setSelectedMemberFilter] = React.useState<string>("All");
  const [recentActionFilter, setRecentActionFilter] = React.useState<"all" | "team" | "self">("all");
  const [activeMenu, setActiveMenu] = React.useState<string | null>(null);

  // Approval Modals
  const [selectedLeaveReview, setSelectedLeaveReview] = React.useState<LeaveActivityItem | null>(null);
  const [isLeaveReviewOpen, setIsLeaveReviewOpen] = React.useState(false);
  const [selectedTeamFixRecord, setSelectedTeamFixRecord] = React.useState<AttendanceRecord | null>(null);
  const [isTeamFixOpen, setIsTeamFixOpen] = React.useState(false);

  const MONTH_NAMES = [
    "January", "February", "March", "April", "May", "June",
    "July", "August", "September", "October", "November", "December",
  ];

  const loadData = React.useCallback(() => {
    if (liveData.isApiMode) return;
    const emps = getCollection<Employee[]>("db_employees", []);
    const resolvedEmps = emps.length > 0 ? emps : initialEmployees;

    const atts = getCollection<AttendanceRecord[]>("db_attendance", []);
    const resolvedAtts = atts.length > 0 ? atts : initialAttendance;

    const lvs = getCollection<LeaveActivityItem[]>("db_leaves", []);
    const resolvedLeaves = lvs.length > 0 ? lvs : initialLeaves;

    let leadSchedules = getCollection<ScheduleEventItem[]>(`db_lead_schedules_${selfId}`, []);
    if (leadSchedules.length === 0) {
      leadSchedules = DEFAULT_LEAD_SCHEDULES;
      localStorage.setItem(`db_lead_schedules_${selfId}`, JSON.stringify(leadSchedules));
    }

    let leadTasks = getCollection<LeadTaskItem[]>(`db_lead_tasks_${selfId}`, []);
    if (leadTasks.length === 0) {
      leadTasks = DEFAULT_LEAD_TASKS;
      localStorage.setItem(`db_lead_tasks_${selfId}`, JSON.stringify(leadTasks));
    }

    let timesheets = getCollection<TeamTimesheetItem[]>("db_team_timesheets", []);
    if (timesheets.length === 0) {
      timesheets = DEFAULT_TEAM_TIMESHEETS;
      localStorage.setItem("db_team_timesheets", JSON.stringify(timesheets));
    }

    let storedActions = getCollection<LeadRecentActionItem[]>(`db_lead_recent_actions_${selfId}`, []);
    if (storedActions.length === 0) {
      storedActions = [
        {
          id: "tla-1",
          actor: selfName,
          action: "clocked in for Customer Service lead shift",
          time: "09:02 AM",
          dateLabel: "20 June 2035",
          category: "self",
          avatar:
            "https://images.unsplash.com/photo-1554151228-14d9def656e4?auto=format&fit=facearea&facepad=2&w=100&h=100&q=80",
        },
        {
          id: "tla-2",
          actor: "Daniel Cheung",
          action: "1st-level verified Ethan Ray & Kelvin Yu weekly timesheets",
          time: "09:40 AM",
          dateLabel: "20 June 2035",
          category: "team",
          avatar:
            "https://images.unsplash.com/photo-1507003211169-0a1dd7228f2d?auto=format&fit=facearea&facepad=2&w=100&h=100&q=80",
        },
        {
          id: "tla-3",
          actor: selfName,
          action: "sent Team Lead kudos to Mia Torres for 98% QA SLA",
          time: "04:15 PM",
          dateLabel: "19 June 2035",
          category: "team",
          avatar:
            "https://images.unsplash.com/photo-1554151228-14d9def656e4?auto=format&fit=facearea&facepad=2&w=100&h=100&q=80",
        },
        {
          id: "tla-4",
          actor: "Ethan Ray",
          action: "submitted biometric punch correction for 19 Jun",
          time: "05:32 PM",
          dateLabel: "19 June 2035",
          category: "team",
          avatar:
            "https://images.unsplash.com/photo-1506794778202-cad84cf45f1d?auto=format&fit=facearea&facepad=2&w=100&h=100&q=80",
        },
      ];
      localStorage.setItem(`db_lead_recent_actions_${selfId}`, JSON.stringify(storedActions));
    }

    setEmployeesRaw(resolvedEmps);
    setAttendanceRaw(resolvedAtts);
    setLeavesRaw(resolvedLeaves);
    setSchedulesList(leadSchedules);
    setTasks(leadTasks);
    setTeamTimesheets(timesheets);
    setRecentActions(storedActions);
  }, [liveData.isApiMode, selfId, selfName]);

  React.useEffect(() => {
    if (!liveData.isApiMode) return;
    setEmployeesRaw(liveData.employees as Employee[]);
    setAttendanceRaw(liveData.attendance);
    setLeavesRaw(liveData.leaves);
    setSchedulesList(liveData.schedules);
    setTasks(
      liveData.tasks.map((t) => ({
        id: t.id,
        title: t.title,
        category: t.category || "Operations",
        date: t.date || "Today",
        priority: t.priority === "High" ? "High" : "Normal",
        completed: Boolean(t.completed),
      }))
    );
    setTeamTimesheets([]);
    setRecentActions([]);
  }, [liveData.isApiMode, liveData.employees, liveData.attendance, liveData.leaves, liveData.schedules, liveData.tasks]);

  React.useEffect(() => {
    loadData();
    window.addEventListener("db_updated", loadData);
    window.addEventListener("storage", loadData);
    return () => {
      window.removeEventListener("db_updated", loadData);
      window.removeEventListener("storage", loadData);
    };
  }, [loadData]);

  const isTeamMember = React.useCallback(
    (name?: string) =>
      liveData.isApiMode
        ? true
        : Boolean(name && teamNames.some((t) => t.toLowerCase() === name.trim().toLowerCase())),
    [liveData.isApiMode, teamNames]
  );

  const isOwnRecord = React.useCallback(
    (rec: { id?: string; name?: string; isSelf?: boolean }) =>
      liveData.isApiMode
        ? Boolean(rec.isSelf)
        : rec.id === selfId ||
          (rec.name || "").trim().toLowerCase() === selfName.toLowerCase(),
    [liveData.isApiMode, selfId, selfName]
  );

  // Team-scoped attendance, leaves & ranked members
  const teamAttendance = React.useMemo(
    () => attendanceRaw.filter((a) => isTeamMember(a.name)),
    [attendanceRaw, isTeamMember]
  );

  const teamLeaves = React.useMemo(
    () => leavesRaw.filter((l) => isTeamMember(l.name)),
    [leavesRaw, isTeamMember]
  );

  const rankedTeam = React.useMemo(() => {
    const members = buildRankedMembers(
      teamNames,
      employeesRaw,
      teamAttendance,
      kudosMap,
      selfName
    );
    if (rankingRange === "month") {
      return [...members].sort((a, b) => b.quarterScore - a.quarterScore);
    }
    return members;
  }, [teamNames, employeesRaw, teamAttendance, kudosMap, selfName, rankingRange]);

  // Pending approvals strictly for Sara's team (excluding self)
  const pendingFixes = React.useMemo(
    () => teamAttendance.filter((a) => a.forwardedStatus === "Pending" && !isOwnRecord(a)),
    [teamAttendance, isOwnRecord]
  );

  const pendingLeaves = React.useMemo(
    () => teamLeaves.filter((l) => l.status === "Pending" && !isOwnRecord(l)),
    [teamLeaves, isOwnRecord]
  );

  const pendingTimesheets = React.useMemo(
    () => teamTimesheets.filter((t) => t.status === "Pending"),
    [teamTimesheets]
  );

  const totalPendingApprovals =
    pendingFixes.length + pendingLeaves.length + pendingTimesheets.length;

  // Team Coverage metrics
  const activeTodayCount = rankedTeam.filter(
    (m) => m.todayStatus === "On-Time" || m.todayStatus === "Late" || m.todayStatus === "Active"
  ).length;
  const onTimeCount = rankedTeam.filter((m) => m.todayStatus === "On-Time").length;
  const teamOnTimePct = rankedTeam.length
    ? Math.round((onTimeCount / rankedTeam.length) * 100)
    : 0;
  const squadAvgScore = rankedTeam.length
    ? (
        rankedTeam.reduce(
          (acc, m) => acc + (rankingRange === "sprint" ? m.score : m.quarterScore),
          0
        ) / rankedTeam.length
      ).toFixed(1)
    : "0";
  const topPlayer = rankedTeam[0];

  const remoteCount = rankedTeam.filter(
    (m) => m.model === "Remote" && m.todayStatus !== "Absent" && m.todayStatus !== "On Leave"
  ).length;
  const onsiteHybridCount = Math.max(0, activeTodayCount - remoteCount);
  const offOrAbsentCount = Math.max(0, rankedTeam.length - activeTodayCount);

  // Calendar & Milestones
  const companyMilestones = React.useMemo(
    () => getCompanyUpcomingMilestones(selfName),
    [selfName]
  );

  const allCalendarEvents = React.useMemo(() => {
    const normalized = schedulesList.map((s) => ({
      ...s,
      month: s.month ?? 5,
      kind: s.kind ?? ("meeting" as const),
    }));
    return [...normalized, ...companyMilestones];
  }, [schedulesList, companyMilestones]);

  const selectedDaySchedules = React.useMemo(
    () =>
      allCalendarEvents.filter(
        (s) => Number(s.day) === Number(selectedDay) && Number(s.month ?? 5) === calendarMonth
      ),
    [allCalendarEvents, selectedDay, calendarMonth]
  );

  const upcomingEvents = React.useMemo(
    () => sortUpcomingScheduleEvents(allCalendarEvents),
    [allCalendarEvents]
  );

  // Handlers
  const handleTogglePunch = () => {
    const nowTime = new Date().toLocaleTimeString([], {
      hour: "2-digit",
      minute: "2-digit",
    });
    if (liveData.isApiMode) {
      const nextKind = !livePunch.isClockedIn ? "check_in" : "check_out";
      liveData
        .recordLivePunch(nextKind)
        .then(() => {
          const next = !livePunch.isClockedIn
            ? { isClockedIn: true, clockInTime: nowTime, clockOutTime: null }
            : { isClockedIn: false, clockInTime: livePunch.clockInTime, clockOutTime: nowTime };
          setLivePunch(next);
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
      const next = { isClockedIn: true, clockInTime: nowTime, clockOutTime: null };
      setLivePunch(next);
      localStorage.setItem(punchStorageKey, JSON.stringify(next));

      const existingIdx = fullAtt.findIndex((r) => isOwnRecord(r) && r.date === todayStr);
      let updated: AttendanceRecord[];
      if (existingIdx >= 0) {
        updated = fullAtt.map((r, i) =>
          i === existingIdx ? { ...r, in: nowTime, status: "On-Time" } : r
        );
      } else {
        const selfEmp = employeesRaw.find((e) => isOwnRecord(e));
        updated = [
          {
            id: selfId,
            name: selfName,
            role: selfEmp?.role || "Team Lead",
            subRole: selfEmp?.dept || "Customer Service",
            dept: selfEmp?.dept || "Customer Service",
            date: todayStr,
            model: selfEmp?.model || "On-Site",
            in: nowTime,
            out: "—",
            duration: "Active shift",
            overtime: "—",
            status: "On-Time",
            avatar:
              selfEmp?.avatar ||
              "https://images.unsplash.com/photo-1554151228-14d9def656e4?auto=format&fit=facearea&facepad=2&w=100&h=100&q=80",
            correctionRequestsThisMonth: 0,
            comment: "",
            forwardedTo: "",
            forwardedStatus: "None",
            hrApprovalStatus: "Approved",
          },
          ...fullAtt,
        ];
      }
      saveCollection("db_attendance", updated);
      setAttendanceRaw(updated);
      pushLeadAction(`clocked in at ${nowTime}`, "self");
      showToast(`Clocked in at ${nowTime}`);
    } else {
      const next = {
        isClockedIn: false,
        clockInTime: livePunch.clockInTime,
        clockOutTime: nowTime,
      };
      setLivePunch(next);
      localStorage.setItem(punchStorageKey, JSON.stringify(next));
      const updated = fullAtt.map((r) =>
        isOwnRecord(r) && r.date === todayStr ? { ...r, out: nowTime, duration: "8h 05m" } : r
      );
      saveCollection("db_attendance", updated);
      setAttendanceRaw(updated);
      pushLeadAction(`clocked out at ${nowTime}`, "self");
      showToast(`Clocked out at ${nowTime}`);
    }
  };

  const handleGiveKudos = (name: string) => {
    const next = { ...kudosMap, [name]: (kudosMap[name] || 0) + 1 };
    setKudosMap(next);
    localStorage.setItem("teamhub_kudos_map", JSON.stringify(next));
    pushLeadAction(`sent kudos to ${name}`, "team");
    showToast(`Sent Team Lead kudos to ${name}!`);
  };

  const handleApproveTimesheet = (ts: TeamTimesheetItem) => {
    const prev = [...teamTimesheets];
    const next = teamTimesheets.map((item) =>
      item.id === ts.id ? { ...item, status: "Approved" as const } : item
    );
    setTeamTimesheets(next);
    saveCollection("db_team_timesheets", next);
    pushLeadAction(`approved ${ts.name}'s weekly timesheet (${ts.hours})`, "team");
    showToast(`Approved ${ts.name}'s weekly timesheet (${ts.hours})`, () => {
      setTeamTimesheets(prev);
      saveCollection("db_team_timesheets", prev);
      showToast(`Restored ${ts.name}'s timesheet to pending`);
    });
  };

  const handleQuickApproveLeave = (lv: LeaveActivityItem) => {
    if (liveData.isApiMode && (lv as any).apiId) {
      liveData
        .decideLiveLeave(
          (lv as any).apiId,
          (lv as any).apiVersion ?? (lv as any).version ?? 1,
          "approve",
          "Approved by Team Lead from Squad Queue."
        )
        .then(() => showToast(`Lead approval recorded for ${lv.name}'s ${lv.type}`))
        .catch(() => showToast(`Failed to approve ${lv.name}'s leave request`));
      return;
    }
    const prev = getCollection<LeaveActivityItem[]>("db_leaves", initialLeaves);
    const next = prev.map((item) =>
      item.id === lv.id && item.submit === lv.submit
        ? {
            ...item,
            forwardedStatus: "Approved",
            supervisorStatus: "Approved" as const,
            supervisorName: selfName,
            supervisorRole: "Team Lead",
            supervisorComment: "Approved by Team Lead from Squad Queue.",
          }
        : item
    );
    saveCollection("db_leaves", next);
    setLeavesRaw(next);
    pushLeadAction(`approved leave review for ${lv.name} (${lv.type})`, "team");
    showToast(`Lead approval recorded for ${lv.name}'s ${lv.type}`, () => {
      saveCollection("db_leaves", prev);
      setLeavesRaw(prev);
      showToast(`Reverted ${lv.name}'s leave review`);
    });
  };

  const handleToggleTask = (id: string) => {
    const target = tasks.find((t) => t.id === id);
    if (liveData.isApiMode) {
      const liveTask = liveData.tasks.find((t) => t.id === id);
      if (target && liveTask) {
        liveData
          .toggleLiveTask(target.id, liveTask.version, !target.completed)
          .catch(() => showToast("Failed to update task"));
      }
      return;
    }
    const next = tasks.map((t) => (t.id === id ? { ...t, completed: !t.completed } : t));
    setTasks(next);
    localStorage.setItem(`db_lead_tasks_${selfId}`, JSON.stringify(next));
    if (target && !target.completed) {
      pushLeadAction(`completed task "${target.title}"`, "self");
    }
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
          showToast(`Scheduled squad event for ${selectedDay} ${MONTH_NAMES[calendarMonth]}`);
        })
        .catch(() => showToast("Failed to schedule event"));
      return;
    }
    const next: ScheduleEventItem[] = [
      ...schedulesList,
      {
        id: `tl-s-${Date.now()}`,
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
    setSchedulesList(next);
    localStorage.setItem(`db_lead_schedules_${selfId}`, JSON.stringify(next));
    pushLeadAction(`scheduled "${newEventTitle.trim()}" for ${selectedDay} ${MONTH_NAMES[calendarMonth]}`, "team");
    setNewEventTitle("");
    setShowAddEvent(false);
    showToast(`Scheduled squad event for ${selectedDay} ${MONTH_NAMES[calendarMonth]}`);
  };

  const handleOpenAddLeadTask = () => {
    openAddTask({
      initialDate: { year: calendarYear, month: calendarMonth, day: selectedDay },
      storageKey: `db_lead_tasks_${selfId}`,
      titleLabel: "Add Team Lead Task",
      onTaskAdded: (task) => {
        pushLeadAction(`added task "${task.title}"`, "self");
        showToast(`Task added to ${task.category}`);
      },
    });
  };

  const myOwnAttendance = React.useMemo(
    () => attendanceRaw.filter((a) => isOwnRecord(a)),
    [attendanceRaw, isOwnRecord]
  );

  const myOwnLeaves = React.useMemo(
    () => leavesRaw.filter((l) => isOwnRecord(l)),
    [leavesRaw, isOwnRecord]
  );

  const teammatesAttendance = React.useMemo(() => {
    const base = teamAttendance.filter((a) => !isOwnRecord(a));
    if (selectedMemberFilter === "All") return base;
    return base.filter((a) => a.name === selectedMemberFilter);
  }, [teamAttendance, isOwnRecord, selectedMemberFilter]);

  const teammatesLeaves = React.useMemo(() => {
    const base = teamLeaves.filter((l) => !isOwnRecord(l));
    if (selectedMemberFilter === "All") return base;
    return base.filter((l) => l.name === selectedMemberFilter);
  }, [teamLeaves, isOwnRecord, selectedMemberFilter]);

  const handleWithdrawMyAttendanceFix = (rec: AttendanceRecord) => {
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
    pushLeadAction(`withdrew personal punch fix for ${rec.date}`, "self");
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

  const handleWithdrawMyLeave = (lv: LeaveActivityItem) => {
    if (liveData.isApiMode && (lv as any).apiId) {
      liveData
        .decideLiveLeave(
          (lv as any).apiId,
          (lv as any).apiVersion ?? (lv as any).version ?? 1,
          "cancel",
          "Withdrawn by Team Lead prior to HR approval."
        )
        .then(() => showToast(`Leave request (${lv.period}) withdrawn`))
        .catch(() => showToast("Failed to withdraw leave request"));
      return;
    }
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
            adminComment: "Withdrawn by Team Lead prior to HR approval.",
          }
        : item
    );
    saveCollection("db_leaves", updatedAll);
    setLeavesRaw(updatedAll);
    pushLeadAction(`withdrew personal ${lv.type} request (${lv.period})`, "self");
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

  const openMyApplyLeave = () => {
    openApplyLeave({
      lockedEmployeeId: selfId,
      selfServiceMode: true,
      onLeaveAdded: (rec) => {
        pushLeadAction(`applied for ${rec.duration} ${rec.type} (${rec.period})`, "self");
        setActiveBottomTab("my_leaves");
        showToast(`${rec.type} submitted`);
      },
    });
  };

  const openMyAttendanceModal = (record: AttendanceRecord | null) => {
    openFixPunch({
      record,
      onUpdateRecord: (updatedRec) => {
        pushLeadAction(
          record
            ? `submitted punch correction for ${updatedRec.date}`
            : `requested attendance for ${updatedRec.date}`,
          "self"
        );
        setActiveBottomTab("my_attendance");
        showToast("Personal attendance request submitted");
      },
      onWithdraw: handleWithdrawMyAttendanceFix,
    });
  };

  const filteredRecentActions = React.useMemo(() => {
    if (recentActionFilter === "all") return recentActions;
    return recentActions.filter((a) => a.category === recentActionFilter);
  }, [recentActions, recentActionFilter]);

  // Squad capacity split
  const totalTeam = Math.max(1, rankedTeam.length);
  const remotePct = Math.round((remoteCount / totalTeam) * 100);
  const onsitePct = Math.round((onsiteHybridCount / totalTeam) * 100);
  const offPct = Math.max(0, 100 - remotePct - onsitePct);

  // Squad Alerts
  const squadAlerts = React.useMemo(() => {
    const items: { id: string; title: string; detail: string; actionLabel: string; onClick: () => void }[] = [];
    rankedTeam.forEach((m) => {
      if (m.todayStatus === "Absent") {
        items.push({
          id: `alert-abs-${m.id}`,
          title: `${m.name} — Missing check-in`,
          detail: `${m.role} · Scheduled 09:00 AM ${m.model}`,
          actionLabel: "View Log",
          onClick: () => navigate("/attendance"),
        });
      }
    });
    pendingFixes.forEach((fx, idx) => {
      items.push({
        id: `alert-fix-${(fx as any).apiCorrId || fx.id}-${fx.date}-${idx}`,
        title: `${fx.name} requested a punch fix`,
        detail: `${fx.date} · ${fx.reasonCategory || "Time adjustment"}`,
        actionLabel: "Review",
        onClick: () => {
          setSelectedTeamFixRecord(fx);
          setIsTeamFixOpen(true);
        },
      });
    });
    if (items.length === 0) {
      items.push({
        id: "alert-clear",
        title: "Full squad coverage on track",
        detail: "No unexcused absences or urgent escalations today.",
        actionLabel: "Open Team",
        onClick: () => setActiveBottomTab("roster"),
      });
    }
    return items.slice(0, 3);
  }, [rankedTeam, pendingFixes, navigate]);

  const mobileQuickActions: MobileQuickAction[] = [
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
      onClick: openMyApplyLeave,
      variant: "neutral",
    },
    {
      id: "approvals",
      label: "Approvals",
      icon: <CheckCircle2 className="h-3.5 w-3.5" />,
      badge: totalPendingApprovals,
      onClick: () => {
        setActiveBottomTab("approvals");
        document.getElementById("team-approvals-card")?.scrollIntoView({ behavior: "smooth" });
      },
      variant: "forest",
    },
  ];

  return (
    <AppLayout title="Team Lead Dashboard" breadcrumbs={[]}>
      <div className="space-y-4 sm:space-y-5">
        {/* Greeting + Lead Quick Controls */}
        <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-3">
          <div>
            <p className="text-[13px] sm:text-[14px] text-[#63716E]">
              Hello {selfName.split(" ")[0]}!
            </p>
            <div className="flex items-center gap-2.5 flex-wrap">
              <h1 className="text-[20px] sm:text-[24px] font-bold text-[#203430] tracking-tight">
                Squad Operations & Team Hub
              </h1>
              {livePunch.isClockedIn && (
                <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-[#0E4D41] bg-[#E4F2D3] px-2 py-0.5 rounded-[7px] tabular-nums">
                  In {livePunch.clockInTime}
                </span>
              )}
            </div>
            <p className="text-[11.5px] sm:text-[12px] text-[#63716E] mt-0.5">
              Viewing as <span className="font-bold text-[#0E4D41]">Team Lead</span> ·{" "}
              {identity.deptHint} ({selfId}) · {rankedTeam.length} Team Members
            </p>
          </div>

          <div className="flex items-center gap-2 flex-wrap">
            {/* Delegate 1st-level toggle */}
            <button
              type="button"
              onClick={handleToggleDelegate}
              className="h-9 px-3 rounded-xl bg-white border border-[#DCE2E0] text-[#203430] hover:bg-[#F7F9F8] text-[11.5px] font-semibold flex items-center gap-1.5 cursor-pointer transition-colors whitespace-nowrap"
              title="Toggle whether Daniel Cheung (Senior) performs 1st-level screening"
            >
              <span className={cn("h-2 w-2 rounded-full shrink-0", delegateToSenior ? "bg-[#0E4D41]" : "bg-slate-300")} />
              <span>1st-Lvl Delegate: {delegateToSenior ? "Daniel (On)" : "Off"}</span>
            </button>

            <div className="hidden sm:flex items-center gap-2">
              <button
                type="button"
                onClick={handleTogglePunch}
                className="h-9 px-3.5 rounded-xl text-[12px] font-semibold flex items-center gap-1.5 cursor-pointer border-none bg-[#0E4D41] hover:bg-[#0B3C32] text-white transition-colors whitespace-nowrap"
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

              <button
                type="button"
                onClick={openMyApplyLeave}
                className="h-9 px-3.5 rounded-xl bg-white hover:bg-[#F7F9F8] text-[#203430] border border-[#DCE2E0] text-[12px] font-semibold flex items-center gap-1.5 cursor-pointer transition-colors whitespace-nowrap"
              >
                <Plus className="h-3.5 w-3.5 text-[#0E4D41]" />
                <span>Apply Leave</span>
              </button>

              <button
                type="button"
                onClick={() => openMyAttendanceModal(myOwnAttendance[0] ?? null)}
                className="h-9 px-3 rounded-xl bg-white hover:bg-[#F7F9F8] text-[#203430] border border-[#DCE2E0] text-[12px] font-semibold flex items-center gap-1.5 cursor-pointer transition-colors whitespace-nowrap"
              >
                <Clock className="h-3.5 w-3.5 text-[#0E4D41]" />
                <span>Fix / Apply Attendance</span>
              </button>
            </div>
          </div>
        </div>

        <RoleScopeBanner module="leave" />

        {/* 4 Actionable Team Lead KPIs (Zero HR/Finance Noise) */}
        <StatSummaryGrid pageId="teamLeadDashboard">
          {[
            {
              id: "coverage",
              label: "Team Active Today",
              val: `${activeTodayCount}/${rankedTeam.length}`,
              unit: "Present",
              sub: `${remoteCount} Remote · ${onsiteHybridCount} On-Site/Hybrid`,
              onClick: () => setActiveBottomTab("roster"),
            },
            {
              id: "approvals",
              label: "Pending Approvals",
              val: totalPendingApprovals.toString(),
              unit: totalPendingApprovals === 1 ? "Item" : "Items",
              sub: `${pendingFixes.length} Punch · ${pendingLeaves.length} Leave · ${pendingTimesheets.length} Timesheet`,
              onClick: () => {
                setActiveBottomTab("approvals");
                document.getElementById("team-approvals-card")?.scrollIntoView({ behavior: "smooth" });
              },
            },
            {
              id: "ontime",
              label: "Squad On-Time Rate",
              val: `${teamOnTimePct}%`,
              unit: "Today",
              sub: "+2.4% reliability vs last week",
              onClick: () => navigate("/attendance"),
            },
            {
              id: "topscore",
              label: "Top Squad Performer",
              val: topPlayer ? `${topPlayer.score}` : "—",
              unit: topPlayer ? `/ 100 pts` : "",
              sub: topPlayer
                ? `#1 ${topPlayer.name} · Avg ${squadAvgScore}`
                : "No performance scores",
              onClick: () => navigate("/performance"),
            },
          ].map((kpi, idx) => (
            <StatSummaryCard
              key={kpi.id}
              tone={TOP_STAT_TONE_SEQUENCE[idx % TOP_STAT_TONE_SEQUENCE.length]}
              label={kpi.label}
              value={kpi.val}
              unit={kpi.unit}
              summary={kpi.sub}
              onClick={kpi.onClick}
              className="border-none shadow-sm hover:shadow-md"
              summaryClassName="bg-[#E4F2D3] border-transparent"
              actionSlot={<ArrowUpRight className="h-4 w-4 text-[#35BFA3] shrink-0" />}
            />
          ))}
        </StatSummaryGrid>

        {/* Main 12-Col Bento Grid */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
          {/* Left + Middle (8 cols) */}
          <div className="lg:col-span-8 flex flex-col gap-5">
            {/* Top Sub-row (746px on desktop) */}
            <div className="grid grid-cols-1 md:grid-cols-2 gap-5 h-auto lg:h-[746px]">
              {/* Col 1: Team Calendar & Schedules + Upcoming Milestones */}
              <Card className="p-4 border-none rounded-[16px] bg-white shadow-sm flex flex-col justify-between h-auto lg:h-[746px]">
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
                          <div className="absolute left-0 top-9 z-[200] w-60 bg-white rounded-2xl shadow-xl border border-[#E5E6E6] p-3 text-left">
                            <div className="flex items-center justify-between pb-2 mb-2 border-b border-[#E5E6E6]">
                              <button
                                type="button"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  setCalendarYear((y) => y - 1);
                                }}
                                className="p-1 rounded-lg hover:bg-slate-100 text-[#203430] border-none bg-transparent cursor-pointer"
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
                                className="p-1 rounded-lg hover:bg-slate-100 text-[#203430] border-none bg-transparent cursor-pointer"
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
                        type="button"
                        onClick={() =>
                          calendarMonth === 0
                            ? (setCalendarMonth(11), setCalendarYear((y) => y - 1))
                            : setCalendarMonth((m) => m - 1)
                        }
                        className="p-1.5 rounded-lg bg-white border border-[#DCE2E0] hover:bg-[#F7F9F8] text-[#203430] cursor-pointer transition-colors"
                      >
                        <ChevronLeft className="h-4 w-4" />
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          calendarMonth === 11
                            ? (setCalendarMonth(0), setCalendarYear((y) => y + 1))
                            : setCalendarMonth((m) => m + 1)
                        }
                        className="p-1.5 rounded-lg bg-white border border-[#DCE2E0] hover:bg-[#F7F9F8] text-[#203430] cursor-pointer transition-colors"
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

                <div className="border-t border-[#F7F7F7] my-2" />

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
                        Team Schedules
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

                    <div className="flex items-center gap-1.5">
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
                        placeholder="Squad meeting or 1:1 title..."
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
                          <option value="Team Standup">Team Standup</option>
                          <option value="1:1 Coaching">1:1 Coaching</option>
                          <option value="Squad Review">Squad Review</option>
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
                            + Schedule Team Sync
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

              {/* Col 2: Squad Attendance Pulse + Top Ranking Players Leaderboard */}
              <div className="flex flex-col gap-5 h-auto lg:h-[746px]">
                {/* Squad Attendance Pulse (300px) */}
                <Card className="p-4 border-none rounded-[16px] bg-white shadow-sm flex flex-col justify-between gap-3 h-auto lg:h-[300px]">
                  <div className="flex items-center justify-between">
                    <h3 className="text-[16px] font-semibold text-[#203430]">
                      Squad Attendance Pulse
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

                  <div>
                    <div className="flex items-center gap-2">
                      <span className="text-[24px] font-semibold text-[#203430] tabular-nums">
                        {teamOnTimePct}%
                      </span>
                      <span className="bg-[#E4F2D3] text-[#0E4D41] text-[11px] font-medium px-1.5 py-0.5 rounded-[8px] flex items-center gap-0.5">
                        <ArrowUpRight className="h-3 w-3 text-[#35BFA3]" /> {activeTodayCount}/{rankedTeam.length} Active
                      </span>
                    </div>
                    <p className="text-[11px] text-[#63716E]">
                      Squad Check-In Distribution ({attendanceTimeframe})
                    </p>
                  </div>

                  <div className="space-y-1.5">
                    {getSquadHeatmap(attendanceTimeframe).map((row, rIdx) => (
                      <div key={rIdx} className="flex items-center gap-2">
                        <span className="w-12 text-right text-[10px] text-[#63716E] shrink-0 tabular-nums">
                          {row.time}
                        </span>
                        <div className="grid grid-cols-5 gap-1.5 flex-1">
                          {row.cells.map((color, cIdx) => (
                            <div
                              key={cIdx}
                              className="h-[17px] rounded-[5px] transition-transform hover:scale-105 cursor-pointer"
                              style={{ backgroundColor: color }}
                              title={`${HEATMAP_DAYS[cIdx]} ${row.time}`}
                            />
                          ))}
                        </div>
                      </div>
                    ))}
                    <div className="flex items-center gap-2 pt-0.5">
                      <span className="w-12 shrink-0" />
                      <div className="grid grid-cols-5 gap-1.5 flex-1 text-center">
                        {HEATMAP_DAYS.map((d) => (
                          <span key={d} className="text-[10px] text-[#63716E]">
                            {d}
                          </span>
                        ))}
                      </div>
                    </div>
                  </div>
                </Card>

                {/* Top Ranking Players / Contributors (426px) */}
                <Card className="p-4 border-none rounded-[16px] bg-white shadow-sm flex flex-col justify-between gap-2.5 h-auto lg:h-[426px]">
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2 min-w-0">
                      <Trophy className="h-4 w-4 text-[#0E4D41] shrink-0" />
                      <h3 className="text-[15.5px] font-semibold text-[#203430] truncate">
                        Top Ranking Members
                      </h3>
                    </div>

                    <div className="flex items-center gap-1 bg-[#F2F4F3] p-0.5 rounded-[8px] shrink-0">
                      {(
                        [
                          { id: "sprint", label: "Sprint" },
                          { id: "month", label: "Quarter" },
                        ] as const
                      ).map((tab) => (
                        <button
                          key={tab.id}
                          type="button"
                          onClick={() => setRankingRange(tab.id)}
                          className={cn(
                            "px-2 py-0.5 text-[10.5px] rounded-[6px] cursor-pointer border-none transition-colors",
                            rankingRange === tab.id
                              ? "bg-white text-[#0E4D41] font-bold shadow-xs"
                              : "bg-transparent text-[#63716E] font-semibold hover:text-[#203430]"
                          )}
                        >
                          {tab.label}
                        </button>
                      ))}
                    </div>
                  </div>

                  {/* Highlight Banner */}
                  <div className="bg-[#E4F2D3] px-2.5 py-2 rounded-[10px] flex items-center justify-between gap-2">
                    <p className="text-[11px] text-[#0E4D41] font-medium truncate">
                      Squad Avg <span className="font-bold tabular-nums">{squadAvgScore} pts</span> ·{" "}
                      {topPlayer ? `${topPlayer.name} leads SLA (${topPlayer.slaPct}%)` : "Active"}
                    </p>
                    <button
                      type="button"
                      onClick={() => navigate("/performance")}
                      className="text-[10.5px] font-bold text-[#0E4D41] hover:underline bg-transparent border-none cursor-pointer shrink-0 whitespace-nowrap"
                    >
                      Reviews →
                    </button>
                  </div>

                  {/* Ranked List */}
                  <div className="space-y-2 flex-1 overflow-y-auto pr-0.5">
                    {rankedTeam.slice(0, 4).map((member, idx) => {
                      const displayScore =
                        rankingRange === "sprint" ? member.score : member.quarterScore;
                      const rank = idx + 1;
                      return (
                        <div
                          key={member.id}
                          className={cn(
                            "flex items-center justify-between gap-2 p-2.5 rounded-[12px] transition-colors",
                            rank === 1
                              ? "bg-[#F8FCF3] border border-[#E4F2D3]"
                              : "bg-[#F7F7F7]/80 hover:bg-[#F7F7F7]"
                          )}
                        >
                          <div className="flex items-center gap-2.5 min-w-0">
                            <div
                              className={cn(
                                "h-6 w-6 rounded-[7px] flex items-center justify-center text-[11px] font-bold tabular-nums shrink-0",
                                rank === 1
                                  ? "bg-[#0E4D41] text-white"
                                  : rank === 2
                                    ? "bg-[#35BFA3] text-white"
                                    : "bg-white text-[#203430] border border-[#E5E6E6]"
                              )}
                            >
                              {rank}
                            </div>
                            <img
                              src={member.avatar}
                              alt={member.name}
                              className="h-8 w-8 rounded-full object-cover shrink-0 border border-white"
                            />
                            <div className="min-w-0">
                              <button
                                type="button"
                                onClick={() => navigate(`/employees/${member.id}`)}
                                className="text-[12.5px] font-bold text-[#203430] hover:text-[#0E4D41] truncate block text-left bg-transparent border-none p-0 cursor-pointer"
                              >
                                {member.name}
                                {member.isSelf && " (You)"}
                              </button>
                              <div className="flex items-center gap-1.5 text-[10px] text-[#63716E] truncate">
                                <span>{member.role}</span>
                                <span aria-hidden="true">·</span>
                                <span className="inline-flex items-center gap-0.5 text-[#0E4D41] font-semibold tabular-nums">
                                  <Flame className="h-2.5 w-2.5 text-amber-500" />
                                  {member.streakDays}d
                                </span>
                                <span aria-hidden="true">·</span>
                                <span className="tabular-nums">{member.slaPct}% SLA</span>
                              </div>
                            </div>
                          </div>

                          <div className="flex items-center gap-1.5 shrink-0">
                            <div className="text-right">
                              <p className="text-[13px] font-bold text-[#203430] tabular-nums leading-none">
                                {displayScore}
                                <span className="text-[10px] font-normal text-[#63716E]"> pts</span>
                              </p>
                              <p className="text-[10px] text-[#63716E] flex items-center justify-end gap-0.5 mt-0.5 tabular-nums">
                                <Star className="h-2.5 w-2.5 fill-[#F8C947] text-[#F8C947]" />
                                {member.rating}
                              </p>
                            </div>
                            <button
                              type="button"
                              onClick={() => handleGiveKudos(member.name)}
                              className="h-7 px-2 rounded-lg bg-white hover:bg-[#E4F2D3] border border-[#DCE2E0] text-[#0E4D41] text-[10.5px] font-semibold flex items-center gap-1 cursor-pointer transition-colors"
                              title={`Send kudos to ${member.name}`}
                            >
                              <ThumbsUp className="h-3 w-3 text-[#35BFA3]" />
                              <span className="tabular-nums">{member.kudosCount}</span>
                            </button>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </Card>
              </div>
            </div>

            {/* Bottom Sub-row (448px): Unified Approval Queue, Team Logs & My Self-Service */}
            <Card
              id="team-approvals-card"
              className="p-4 border-none rounded-[16px] bg-white shadow-sm flex flex-col justify-between gap-2.5 h-auto lg:h-[448px]"
            >
              <div className="flex flex-col sm:flex-row sm:flex-wrap sm:items-center sm:justify-between gap-2.5 sm:gap-2">
                <div className="flex flex-col sm:flex-row sm:items-center gap-2 sm:flex-wrap">
                  <h3 className="text-[16px] font-semibold text-[#203430]">
                    Team Approvals &amp; Live Roster
                  </h3>
                  <div className="grid grid-cols-2 sm:flex items-center gap-1 bg-[#F2F4F3] p-1 rounded-[10px] w-full sm:w-auto max-w-full">
                    {(
                      [
                        { id: "approvals", label: `Approvals (${totalPendingApprovals})` },
                        { id: "roster", label: `Team Logs (${rankedTeam.length})` },
                        { id: "my_attendance", label: `My Attendance (${myOwnAttendance.length})` },
                        { id: "my_leaves", label: `My Leaves (${myOwnLeaves.length})` },
                      ] as const
                    ).map((tab) => (
                      <button
                        key={tab.id}
                        type="button"
                        onClick={() => setActiveBottomTab(tab.id)}
                        className={cn(
                          "px-2.5 py-1.5 sm:py-1 text-[11px] rounded-[8px] transition-colors cursor-pointer border-none whitespace-nowrap text-center",
                          activeBottomTab === tab.id
                            ? "bg-white text-[#0E4D41] font-bold shadow-xs"
                            : "bg-transparent text-[#63716E] font-semibold hover:text-[#203430]"
                        )}
                      >
                        {tab.label}
                      </button>
                    ))}
                  </div>
                </div>

                <div className="grid grid-cols-2 sm:flex items-center gap-2 sm:gap-1.5 sm:flex-wrap">
                  <button
                    type="button"
                    onClick={() => openMyAttendanceModal(null)}
                    className="h-9 sm:h-auto justify-center text-[11px] font-semibold text-[#203430] bg-white hover:bg-[#F7F9F8] border border-[#DCE2E0] px-2.5 py-1.5 rounded-[8px] cursor-pointer transition-colors whitespace-nowrap flex items-center gap-1"
                  >
                    <Clock className="h-3.5 w-3.5 sm:h-3 sm:w-3 text-[#0E4D41]" />
                    <span>Apply Attendance</span>
                  </button>
                  <button
                    type="button"
                    onClick={openMyApplyLeave}
                    className="h-9 sm:h-auto justify-center text-[11px] font-semibold text-[#203430] bg-white hover:bg-[#F7F9F8] border border-[#DCE2E0] px-2.5 py-1.5 rounded-[8px] cursor-pointer transition-colors whitespace-nowrap flex items-center gap-1"
                  >
                    <Plus className="h-3.5 w-3.5 sm:h-3 sm:w-3 text-[#0E4D41]" />
                    <span>Apply Leave</span>
                  </button>
                </div>
              </div>

              {/* Contextual Sub-Bar: Team Filters or Quick Metrics */}
              {activeBottomTab === "roster" ? (
                <div className="flex flex-wrap items-center justify-between gap-2 pb-2 border-b border-[#E5E6E6]">
                  <div className="flex items-center gap-1 bg-[#F2F4F3] p-0.5 rounded-[8px]">
                    {(
                      [
                        { id: "roster", label: "Live Status" },
                        { id: "attendance", label: `Team Attendance (${teammatesAttendance.length})` },
                        { id: "leaves", label: `Team Leaves (${teammatesLeaves.length})` },
                      ] as const
                    ).map((sub) => (
                      <button
                        key={sub.id}
                        type="button"
                        onClick={() => setTeamLogFilter(sub.id)}
                        className={cn(
                          "px-2.5 py-1 text-[10.5px] rounded-[6px] border-none cursor-pointer transition-colors whitespace-nowrap",
                          teamLogFilter === sub.id
                            ? "bg-white text-[#0E4D41] font-bold shadow-xs"
                            : "bg-transparent text-[#63716E] font-semibold hover:text-[#203430]"
                        )}
                      >
                        {sub.label}
                      </button>
                    ))}
                  </div>

                  {teamLogFilter !== "roster" ? (
                    <select
                      value={selectedMemberFilter}
                      onChange={(e) => setSelectedMemberFilter(e.target.value)}
                      className="h-7 px-2 rounded-lg bg-[#F7F7F7] border border-[#DCE2E0] text-[11px] font-semibold text-[#203430] outline-none cursor-pointer"
                    >
                      <option value="All">All Teammates</option>
                      {teamNames
                        .filter((n) => n.toLowerCase() !== selfName.toLowerCase())
                        .map((n) => (
                          <option key={n} value={n}>
                            {n}
                          </option>
                        ))}
                    </select>
                  ) : (
                    <button
                      type="button"
                      onClick={() => navigate("/employees")}
                      className="text-[11px] font-semibold text-[#0E4D41] hover:underline bg-transparent border-none cursor-pointer"
                    >
                      Squad Directory →
                    </button>
                  )}
                </div>
              ) : (
                <div className="grid grid-cols-4 sm:flex sm:items-center gap-2 sm:gap-6 py-1 border-b border-[#E5E6E6] pb-2">
                  <div className="flex flex-col sm:flex-row sm:items-center sm:gap-2 sm:pr-6 border-r border-[#E5E6E6] pr-1.5">
                    <span className="text-[18px] sm:text-[22px] font-bold text-[#203430] tabular-nums leading-none">
                      {pendingFixes.length}
                    </span>
                    <span className="text-[9.5px] sm:text-[11px] text-[#63716E]">Team Fixes</span>
                  </div>
                  <div className="flex flex-col sm:flex-row sm:items-center sm:gap-2 sm:pr-6 border-r border-[#E5E6E6] pr-1.5">
                    <span className="text-[18px] sm:text-[22px] font-bold text-[#203430] tabular-nums leading-none">
                      {pendingLeaves.length}
                    </span>
                    <span className="text-[9.5px] sm:text-[11px] text-[#63716E]">Team Leaves</span>
                  </div>
                  <div className="flex flex-col sm:flex-row sm:items-center sm:gap-2 sm:pr-6 border-r border-[#E5E6E6] pr-1.5">
                    <span className="text-[18px] sm:text-[22px] font-bold text-[#203430] tabular-nums leading-none">
                      {myOwnAttendance.filter((a) => a.forwardedStatus === "Pending").length}
                    </span>
                    <span className="text-[9.5px] sm:text-[11px] text-[#63716E]">My Fixes</span>
                  </div>
                  <div className="flex flex-col sm:flex-row sm:items-center sm:gap-2">
                    <span className="text-[18px] sm:text-[22px] font-bold text-[#203430] tabular-nums leading-none">
                      {myOwnLeaves.filter((l) => l.status === "Pending").length}
                    </span>
                    <span className="text-[9.5px] sm:text-[11px] text-[#63716E]">My Leaves</span>
                  </div>
                </div>
              )}

              {/* Tab Content */}
              <div className="flex-1 overflow-y-auto pr-0.5 space-y-2">
                {activeBottomTab === "approvals" && (
                  totalPendingApprovals === 0 ? (
                    <div className="py-10 text-center border border-dashed border-[#E5E6E6] rounded-xl bg-[#F7F7F7]/40 flex flex-col items-center justify-center gap-1.5">
                      <CheckCircle2 className="h-7 w-7 text-[#0E4D41]" />
                      <p className="text-[12.5px] font-bold text-[#203430]">
                        All squad approvals cleared!
                      </p>
                      <p className="text-[11px] text-[#63716E]">
                        New punch fixes, leave requests, and Senior-verified timesheets appear here.
                      </p>
                    </div>
                  ) : (
                    <>
                      {/* Mobile Structured Cards for Approvals */}
                      <div className="sm:hidden space-y-3">
                        {pendingFixes.map((fx, i) => (
                          <MobileEmployeeCard
                            key={`mob-tl-fix-${fx.id}-${i}`}
                            eyebrow={`Punch Fix · ${fx.role || "Team"}`}
                            status={{ label: "Pending Fix", tone: "amber" }}
                            title={fx.name}
                            subtitle={`${fx.dept || "Squad"} · ${fx.model || "Onsite"}`}
                            metaLine={`${fx.date} · Req ${fx.requestedIn || fx.in} – ${fx.requestedOut || fx.out}`}
                            chips={[
                              { label: fx.id, tone: "neutral" },
                              { label: fx.reasonCategory || "Punch Fix", tone: "amber" },
                            ]}
                            avatarSrc={fx.avatar}
                            avatarAlt={fx.name}
                            avatarFallback={fx.name}
                            onCardClick={() => {
                              setSelectedTeamFixRecord(fx);
                              setIsTeamFixOpen(true);
                            }}
                            specs={[
                              { label: "Date", value: fx.date },
                              { label: "Requested", value: `${fx.requestedIn || fx.in} – ${fx.requestedOut || fx.out}` },
                              { label: "Reason", value: fx.reasonCategory || "Time adjustment", fullWidth: true },
                            ]}
                            actionsSlot={
                              <button
                                type="button"
                                onClick={() => {
                                  setSelectedTeamFixRecord(fx);
                                  setIsTeamFixOpen(true);
                                }}
                                className="h-9 px-3.5 rounded-xl bg-[#0E4D41] hover:bg-[#0B3C32] text-white text-xs font-semibold border-none cursor-pointer"
                              >
                                Review Fix
                              </button>
                            }
                          />
                        ))}
                        {pendingLeaves.map((lv, i) => (
                          <MobileEmployeeCard
                            key={`mob-tl-lv-${lv.id}-${i}`}
                            eyebrow={`Leave · ${lv.role || "Team"}`}
                            status={{ label: "Pending", tone: "amber" }}
                            title={lv.name}
                            subtitle={[lv.dept, lv.type].filter(Boolean).join(" · ")}
                            metaLine={`${lv.period} · ${lv.duration}`}
                            chips={[
                              { label: lv.id, tone: "neutral" },
                              { label: lv.type, tone: "sage" },
                              { label: lv.duration, tone: "neutral" },
                            ]}
                            avatarSrc={lv.avatar}
                            avatarAlt={lv.name}
                            avatarFallback={lv.name}
                            onCardClick={() => {
                              setSelectedLeaveReview(lv);
                              setIsLeaveReviewOpen(true);
                            }}
                            specs={[
                              { label: "Period", value: lv.period },
                              { label: "Duration", value: lv.duration },
                              { label: "Reason", value: lv.reason || "Leave request", fullWidth: true },
                            ]}
                            actionsSlot={
                              <>
                                <button
                                  type="button"
                                  onClick={() => {
                                    setSelectedLeaveReview(lv);
                                    setIsLeaveReviewOpen(true);
                                  }}
                                  className="h-9 px-3.5 rounded-xl bg-white hover:bg-[#F7F9F8] text-[#203430] border border-[#DCE2E0] text-xs font-semibold cursor-pointer"
                                >
                                  Details
                                </button>
                                <button
                                  type="button"
                                  onClick={() => handleQuickApproveLeave(lv)}
                                  className="h-9 px-3.5 rounded-xl bg-[#0E4D41] hover:bg-[#0B3C32] text-white text-xs font-semibold border-none cursor-pointer"
                                >
                                  Approve
                                </button>
                              </>
                            }
                          />
                        ))}
                        {pendingTimesheets.map((ts) => (
                          <MobileEmployeeCard
                            key={`mob-tl-ts-${ts.id}`}
                            eyebrow="Timesheet Approval"
                            status={{ label: "Timesheet", tone: "sage" }}
                            title={ts.name}
                            subtitle={`${ts.week} · ${ts.hours}`}
                            metaLine={ts.verifiedBySenior ? `Verified by ${ts.verifiedBySenior}` : "Awaiting sign-off"}
                            chips={[
                              { label: ts.hours, tone: "sage" },
                              { label: ts.week, tone: "neutral" },
                            ]}
                            avatarSrc={ts.avatar}
                            avatarAlt={ts.name}
                            avatarFallback={ts.name}
                            onCardClick={() => handleApproveTimesheet(ts)}
                            specs={[
                              { label: "Week", value: ts.week },
                              { label: "Hours", value: ts.hours },
                              { label: "1st-Lvl", value: ts.verifiedBySenior || "Pending", fullWidth: true },
                            ]}
                            actionsSlot={
                              <button
                                type="button"
                                onClick={() => handleApproveTimesheet(ts)}
                                className="h-9 px-3.5 rounded-xl bg-[#0E4D41] hover:bg-[#0B3C32] text-white text-xs font-semibold border-none cursor-pointer"
                              >
                                Approve Timesheet
                              </button>
                            }
                          />
                        ))}
                      </div>

                      {/* Desktop approvals list */}
                      <div className="hidden sm:block space-y-2">
                        {pendingFixes.map((fx, i) => (
                          <div
                            key={`tl-fix-${fx.id}-${i}`}
                            className="flex flex-row items-center justify-between gap-2.5 p-2.5 rounded-xl bg-[#F8FCF3] border border-[#E4F2D3]"
                          >
                            <div className="flex items-center gap-2.5 min-w-0">
                              <img
                                src={fx.avatar}
                                alt={fx.name}
                                className="h-8 w-8 rounded-full object-cover shrink-0"
                              />
                              <div className="min-w-0">
                                <div className="flex items-center gap-1.5 flex-wrap">
                                  <p className="text-[12.5px] font-bold text-[#203430] truncate">
                                    {fx.name}
                                  </p>
                                  <span className="text-[10px] font-semibold text-[#0E4D41] bg-white px-1.5 py-0.5 rounded-[6px] border border-[#DCE2E0]">
                                    Punch Fix
                                  </span>
                                </div>
                                <p className="text-[11px] text-[#63716E] truncate tabular-nums">
                                  {fx.date} · Req {fx.requestedIn || fx.in} – {fx.requestedOut || fx.out} ·{" "}
                                  {fx.reasonCategory || "Time adjustment"}
                                </p>
                              </div>
                            </div>
                            <button
                              type="button"
                              onClick={() => {
                                setSelectedTeamFixRecord(fx);
                                setIsTeamFixOpen(true);
                              }}
                              className="h-8 px-3 rounded-lg bg-[#0E4D41] hover:bg-[#0B3C32] text-white text-[11px] font-semibold border-none cursor-pointer transition-colors whitespace-nowrap shrink-0"
                            >
                              Review Fix
                            </button>
                          </div>
                        ))}

                        {pendingLeaves.map((lv, i) => (
                          <div
                            key={`tl-lv-${lv.id}-${i}`}
                            className="flex flex-row items-center justify-between gap-2.5 p-2.5 rounded-xl bg-[#F8FCF3] border border-[#E4F2D3]"
                          >
                            <div className="flex items-center gap-2.5 min-w-0">
                              <img
                                src={lv.avatar}
                                alt={lv.name}
                                className="h-8 w-8 rounded-full object-cover shrink-0"
                              />
                              <div className="min-w-0">
                                <div className="flex items-center gap-1.5 flex-wrap">
                                  <p className="text-[12.5px] font-bold text-[#203430] truncate">
                                    {lv.name}
                                  </p>
                                  <span className="text-[10px] font-semibold text-[#0E4D41] bg-white px-1.5 py-0.5 rounded-[6px] border border-[#DCE2E0]">
                                    {lv.type} · {lv.duration}
                                  </span>
                                </div>
                                <p className="text-[11px] text-[#63716E] truncate tabular-nums">
                                  {lv.period} · {lv.reason || "Leave request"}
                                </p>
                              </div>
                            </div>
                            <div className="flex items-center gap-1.5 shrink-0">
                              <button
                                type="button"
                                onClick={() => handleQuickApproveLeave(lv)}
                                className="h-8 px-2.5 rounded-lg bg-[#0E4D41] hover:bg-[#0B3C32] text-white text-[11px] font-semibold border-none cursor-pointer transition-colors whitespace-nowrap"
                              >
                                Approve
                              </button>
                              <button
                                type="button"
                                onClick={() => {
                                  setSelectedLeaveReview(lv);
                                  setIsLeaveReviewOpen(true);
                                }}
                                className="h-8 px-2.5 rounded-lg bg-white hover:bg-[#F7F9F8] text-[#203430] border border-[#DCE2E0] text-[11px] font-semibold cursor-pointer transition-colors whitespace-nowrap"
                              >
                                Details
                              </button>
                            </div>
                          </div>
                        ))}

                        {pendingTimesheets.map((ts) => (
                          <div
                            key={ts.id}
                            className="flex flex-row items-center justify-between gap-2.5 p-2.5 rounded-xl bg-[#F7F7F7] border border-[#EBECEB]"
                          >
                            <div className="flex items-center gap-2.5 min-w-0">
                              <img
                                src={ts.avatar}
                                alt={ts.name}
                                className="h-8 w-8 rounded-full object-cover shrink-0"
                              />
                              <div className="min-w-0">
                                <div className="flex items-center gap-1.5 flex-wrap">
                                  <p className="text-[12.5px] font-bold text-[#203430] truncate">
                                    {ts.name}
                                  </p>
                                  <span className="text-[10px] font-semibold text-[#0E4D41] bg-[#E4F2D3] px-1.5 py-0.5 rounded-[6px]">
                                    Timesheet · {ts.hours}
                                  </span>
                                </div>
                                <p className="text-[11px] text-[#63716E] truncate">
                                  {ts.week} ·{" "}
                                  {ts.verifiedBySenior
                                    ? `1st-Lvl Verified by ${ts.verifiedBySenior}`
                                    : "Awaiting final sign-off"}
                                </p>
                              </div>
                            </div>
                            <button
                              type="button"
                              onClick={() => handleApproveTimesheet(ts)}
                              className="h-8 px-3 rounded-lg bg-[#0E4D41] hover:bg-[#0B3C32] text-white text-[11px] font-semibold border-none cursor-pointer transition-colors whitespace-nowrap shrink-0"
                            >
                              Approve Timesheet
                            </button>
                          </div>
                        ))}
                      </div>
                    </>
                  )
                )}

                {activeBottomTab === "roster" && teamLogFilter === "roster" && (
                  rankedTeam.length === 0 ? (
                    <div className="py-10 text-center border border-dashed border-[#E5E6E6] rounded-xl bg-[#F7F7F7]/40 text-[12px] text-[#63716E]">
                      No squad members found.
                    </div>
                  ) : (
                    <>
                      <div className="sm:hidden space-y-3">
                        {rankedTeam.map((m) => {
                          const statusTone =
                            m.todayStatus === "On-Time"
                              ? "teal"
                              : m.todayStatus === "Late"
                                ? "amber"
                                : m.todayStatus === "On Leave"
                                  ? "muted"
                                  : "amber";
                          return (
                            <MobileEmployeeCard
                              key={`mob-tl-roster-${m.id}`}
                              eyebrow={m.role}
                              status={{ label: m.todayStatus, tone: statusTone }}
                              title={`${m.name}${m.isSelf ? " (You)" : ""}`}
                              subtitle={`${m.dept || "Squad"} · ${m.model}`}
                              metaLine={`Shift ${m.checkIn} – ${m.checkOut} · ${m.score} pts`}
                              chips={[
                                { label: m.id, tone: "neutral" },
                                { label: `${m.score} pts`, tone: "sage" },
                                { label: `${m.tasksDone} tasks`, tone: "neutral" },
                              ]}
                              avatarSrc={m.avatar}
                              avatarAlt={m.name}
                              avatarFallback={m.name}
                              onCardClick={() => navigate(`/employees/${m.id}`)}
                              specs={[
                                { label: "Work Model", value: m.model },
                                { label: "Check In / Out", value: `${m.checkIn} – ${m.checkOut}` },
                                { label: "Score", value: `${m.score} pts` },
                                { label: "Tasks", value: String(m.tasksDone) },
                              ]}
                              actionsSlot={
                                <button
                                  type="button"
                                  onClick={() => navigate(`/employees/${m.id}`)}
                                  className="h-9 px-3.5 rounded-xl bg-[#0E4D41] hover:bg-[#0B3C32] text-white text-xs font-semibold cursor-pointer"
                                >
                                  View Profile
                                </button>
                              }
                            />
                          );
                        })}
                      </div>
                      <div className="hidden sm:block divide-y divide-[#EBECEB]">
                        {rankedTeam.map((m) => (
                          <div
                            key={m.id}
                            className="py-2.5 flex flex-row items-center justify-between gap-2 hover:bg-[#F7F7F7]/50 px-1.5 rounded-lg transition-colors"
                          >
                            <div className="flex items-center gap-2.5 min-w-0">
                              <img
                                src={m.avatar}
                                alt={m.name}
                                className="h-8 w-8 rounded-full object-cover shrink-0"
                              />
                              <div className="min-w-0">
                                <p className="text-[12.5px] font-bold text-[#203430] truncate">
                                  {m.name} {m.isSelf && "(You)"}
                                </p>
                                <p className="text-[11px] text-[#63716E] truncate">
                                  {m.role} · {m.model} ·{" "}
                                  <span className="tabular-nums">
                                    {m.checkIn} – {m.checkOut}
                                  </span>
                                </p>
                              </div>
                            </div>

                            <div className="flex items-center justify-end gap-2 shrink-0">
                              <span className="text-[11px] font-bold text-[#0E4D41] tabular-nums">
                                {m.score} pts · {m.tasksDone}
                              </span>
                              <span
                                className={cn(
                                  "inline-flex items-center justify-center px-2 py-0.5 rounded-[7px] text-[10.5px] font-semibold whitespace-nowrap",
                                  m.todayStatus === "On-Time"
                                    ? "bg-[#35BFA3] text-white"
                                    : m.todayStatus === "Late"
                                      ? "bg-[#E4F2D3] text-[#0E4D41]"
                                      : m.todayStatus === "On Leave"
                                        ? "bg-[#E5E6E6] text-[#203430]"
                                        : "bg-[#0E4D41] text-white"
                                )}
                              >
                                {m.todayStatus}
                              </span>
                              <button
                                type="button"
                                onClick={() => navigate(`/employees/${m.id}`)}
                                className="h-7 px-2.5 rounded-lg bg-white hover:bg-[#F7F9F8] border border-[#DCE2E0] text-[#203430] text-[10.5px] font-semibold cursor-pointer"
                              >
                                Profile
                              </button>
                            </div>
                          </div>
                        ))}
                      </div>
                    </>
                  )
                )}

                {activeBottomTab === "roster" && teamLogFilter === "attendance" && (
                  teammatesAttendance.length === 0 ? (
                    <div className="py-8 text-center border border-dashed border-[#E5E6E6] rounded-xl bg-[#F7F7F7]/40 text-[12px] text-[#63716E]">
                      No team attendance logs match this filter.
                    </div>
                  ) : (
                    <>
                      <div className="sm:hidden space-y-3">
                        {teammatesAttendance.map((a, idx) => {
                          const isBlank = (v?: string) => {
                            const s = (v || "").trim().toLowerCase();
                            return !s || s === "–" || s === "-" || s === "—" || s === "---" || s === "not recorded";
                          };
                          const missingIn = a.status !== "On Leave" && isBlank(a.in);
                          const missingOut = a.status !== "On Leave" && isBlank(a.out);
                          const hasPartialMissingPunch =
                            a.status !== "On Leave" && a.status !== "Absent" && (missingIn || missingOut);
                          const isPendingFix = a.forwardedStatus === "Pending";
                          const isUnexcusedAbsent = a.status === "Absent" && !isPendingFix;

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

                          if (isPendingFix) {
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

                          const calloutSlot = isPendingFix ? (
                            <div className="rounded-xl border border-[#D4E6D8] bg-[#F6FAF5] p-3 space-y-2">
                              <div className="flex flex-wrap items-center justify-between gap-x-2 gap-y-0.5">
                                <span className="inline-flex items-center gap-1.5 text-[11.5px] font-bold text-[#0E4D41]">
                                  <Clock className="h-3.5 w-3.5 text-[#0E4D41] shrink-0" />
                                  <span>Awaiting Your Review</span>
                                </span>
                                {a.reasonCategory && (
                                  <span className="text-[10.5px] font-medium text-[#5E706C]">
                                    {a.reasonCategory}
                                  </span>
                                )}
                              </div>
                              {reqWindow && (
                                <p className="text-[11px] text-[#203430] font-medium tabular-nums">
                                  Requested: <span className="font-bold text-[#0E4D41]">{reqWindow}</span>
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
                            <div className="rounded-xl border border-[#DCE2E0] bg-[#F7F9F8] p-3 space-y-1">
                              <div className="flex items-center gap-1.5 text-[11.5px] font-bold text-[#203430]">
                                <AlertCircle className="h-3.5 w-3.5 text-[#0E4D41] shrink-0" />
                                <span>
                                  {missingOut && !missingIn ? "Missing Check-Out Punch" : missingIn && !missingOut ? "Missing Check-In Punch" : "Missing Shift Punches"}
                                </span>
                              </div>
                              <p className="text-[11px] text-[#5E706C] leading-snug">
                                Incomplete shift log. Verify punch timing with squad member.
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
                              key={`mob-tm-att-${a.id}-${a.date}-${idx}`}
                              eyebrow={a.role || "Squad Member"}
                              status={{
                                label: statusLabel,
                                tone: statusTone,
                              }}
                              highlightTone={highlightTone}
                              title={a.name}
                              subtitle={[a.dept, a.model].filter(Boolean).join(" · ")}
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
                              onCardClick={
                                isPendingFix
                                  ? () => {
                                      setSelectedTeamFixRecord(a);
                                      setIsTeamFixOpen(true);
                                    }
                                  : () => navigate("/attendance")
                              }
                              specs={[
                                { label: "Date", value: a.date },
                                { label: "Work Model", value: a.model },
                                { label: "Check In", value: missingIn ? <span className="text-[#203430]">Not logged</span> : a.in || "—" },
                                { label: "Check Out", value: missingOut ? <span className="text-[#203430]">Not logged</span> : a.out || "—" },
                                { label: "Duration", value: a.duration || "—" },
                              ]}
                              actionsSlot={
                                isPendingFix ? (
                                  <button
                                    type="button"
                                    onClick={() => {
                                      setSelectedTeamFixRecord(a);
                                      setIsTeamFixOpen(true);
                                    }}
                                    className="h-9 px-3.5 rounded-xl bg-[#0E4D41] hover:bg-[#0B3C32] text-white text-xs font-semibold border-none cursor-pointer"
                                  >
                                    Review Fix
                                  </button>
                                ) : (
                                  <button
                                    type="button"
                                    onClick={() => navigate("/attendance")}
                                    className="h-9 px-3.5 rounded-xl bg-white hover:bg-[#F7F9F8] border border-[#DCE2E0] text-[#203430] text-xs font-semibold cursor-pointer"
                                  >
                                    View Attendance
                                  </button>
                                )
                              }
                            />
                          );
                        })}
                      </div>
                      <div className="hidden sm:block divide-y divide-[#EBECEB]">
                        {teammatesAttendance.map((a, idx) => (
                          <div
                            key={`tm-att-${a.id}-${a.date}-${idx}`}
                            className="py-2.5 flex flex-row items-center justify-between gap-2 hover:bg-[#F7F7F7]/50 px-1.5 rounded-lg"
                          >
                            <div className="flex items-center gap-2.5 min-w-0">
                              <img
                                src={a.avatar}
                                alt={a.name}
                                className="h-8 w-8 rounded-full object-cover shrink-0"
                              />
                              <div className="min-w-0">
                                <p className="text-[12.5px] font-bold text-[#203430] truncate">
                                  {a.name}
                                </p>
                                <p className="text-[11px] text-[#63716E] tabular-nums truncate">
                                  {a.date} · {a.in} – {a.out || "—"} ({a.duration}) · {a.model}
                                </p>
                              </div>
                            </div>
                            <div className="flex items-center justify-end gap-2 shrink-0">
                              <span
                                className={cn(
                                  "inline-flex items-center justify-center px-2 py-0.5 rounded-[7px] text-[10.5px] font-semibold whitespace-nowrap",
                                  a.status === "On-Time"
                                    ? "bg-[#35BFA3] text-white"
                                    : a.status === "Late"
                                      ? "bg-[#E4F2D3] text-[#0E4D41]"
                                      : "bg-[#E5E6E6] text-[#203430]"
                                )}
                              >
                                {a.forwardedStatus === "Pending" ? `${a.status} · Fix Pending` : a.status}
                              </span>
                              {a.forwardedStatus === "Pending" ? (
                                <button
                                  type="button"
                                  onClick={() => {
                                    setSelectedTeamFixRecord(a);
                                    setIsTeamFixOpen(true);
                                  }}
                                  className="h-7 px-2.5 rounded-lg bg-[#0E4D41] hover:bg-[#0B3C32] text-white text-[10.5px] font-semibold border-none cursor-pointer whitespace-nowrap"
                                >
                                  Review Fix
                                </button>
                              ) : (
                                <button
                                  type="button"
                                  onClick={() => navigate("/attendance")}
                                  className="h-7 px-2.5 rounded-lg bg-white hover:bg-[#F7F9F8] border border-[#DCE2E0] text-[#203430] text-[10.5px] font-semibold cursor-pointer whitespace-nowrap"
                                >
                                  View
                                </button>
                              )}
                            </div>
                          </div>
                        ))}
                      </div>
                    </>
                  )
                )}

                {activeBottomTab === "roster" && teamLogFilter === "leaves" && (
                  teammatesLeaves.length === 0 ? (
                    <div className="py-8 text-center border border-dashed border-[#E5E6E6] rounded-xl bg-[#F7F7F7]/40 text-[12px] text-[#63716E]">
                      No team leave requests recorded for this selection.
                    </div>
                  ) : (
                    <>
                      <div className="sm:hidden space-y-3">
                        {teammatesLeaves.map((lv, idx) => {
                          const statusLabel = lv.status === "Cancelled" ? "Withdrawn" : lv.status;
                          const statusTone =
                            lv.status === "Approved"
                              ? "teal"
                              : lv.status === "Pending"
                                ? "amber"
                                : lv.status === "Cancelled"
                                  ? "muted"
                                  : "slate";
                          return (
                            <MobileEmployeeCard
                              key={`mob-tm-lv-${lv.id}-${lv.submit}-${idx}`}
                              eyebrow={lv.role || "Squad Member"}
                              status={{ label: statusLabel, tone: statusTone }}
                              title={lv.name}
                              subtitle={[lv.dept, lv.type].filter(Boolean).join(" · ")}
                              metaLine={`${lv.period} · ${lv.duration}`}
                              chips={[
                                { label: lv.id, tone: "neutral" },
                                { label: lv.type, tone: "sage" },
                                { label: lv.duration, tone: "neutral" },
                              ]}
                              avatarSrc={lv.avatar}
                              avatarAlt={lv.name}
                              avatarFallback={lv.name}
                              onCardClick={() => {
                                setSelectedLeaveReview(lv);
                                setIsLeaveReviewOpen(true);
                              }}
                              specs={[
                                { label: "Period", value: lv.period },
                                { label: "Duration", value: lv.duration },
                                { label: "Reason", value: lv.reason || "No comment", fullWidth: true },
                              ]}
                              actionsSlot={
                                lv.status === "Pending" ? (
                                  <button
                                    type="button"
                                    onClick={() => {
                                      setSelectedLeaveReview(lv);
                                      setIsLeaveReviewOpen(true);
                                    }}
                                    className="h-9 px-3.5 rounded-xl bg-[#0E4D41] hover:bg-[#0B3C32] text-white text-xs font-semibold border-none cursor-pointer"
                                  >
                                    Review
                                  </button>
                                ) : (
                                  <button
                                    type="button"
                                    onClick={() => {
                                      setSelectedLeaveReview(lv);
                                      setIsLeaveReviewOpen(true);
                                    }}
                                    className="h-9 px-3.5 rounded-xl bg-white hover:bg-[#F7F9F8] border border-[#DCE2E0] text-[#203430] text-xs font-semibold cursor-pointer"
                                  >
                                    View Details
                                  </button>
                                )
                              }
                            />
                          );
                        })}
                      </div>
                      <div className="hidden sm:block divide-y divide-[#EBECEB]">
                        {teammatesLeaves.map((lv, idx) => (
                          <div
                            key={`tm-lv-${lv.id}-${lv.submit}-${idx}`}
                            className="py-2.5 flex flex-row items-center justify-between gap-2 hover:bg-[#F7F7F7]/50 px-1.5 rounded-lg"
                          >
                            <div className="flex items-center gap-2.5 min-w-0">
                              <img
                                src={lv.avatar}
                                alt={lv.name}
                                className="h-8 w-8 rounded-full object-cover shrink-0"
                              />
                              <div className="min-w-0">
                                <p className="text-[12.5px] font-bold text-[#203430] truncate">
                                  {lv.name} ·{" "}
                                  <span className="font-semibold text-[#0E4D41]">{lv.type}</span>
                                </p>
                                <p className="text-[11px] text-[#63716E] tabular-nums truncate">
                                  {lv.period} ({lv.duration}) · {lv.reason || "No comment"}
                                </p>
                              </div>
                            </div>
                            <div className="flex items-center justify-end gap-2 shrink-0">
                              <span
                                className={cn(
                                  "inline-flex items-center justify-center px-2 py-0.5 rounded-[7px] text-[10.5px] font-semibold whitespace-nowrap",
                                  lv.status === "Approved"
                                    ? "bg-[#35BFA3] text-white"
                                    : lv.status === "Pending"
                                      ? "bg-[#E4F2D3] text-[#0E4D41]"
                                      : lv.status === "Cancelled"
                                        ? "bg-slate-200 text-slate-600"
                                        : "bg-[#0E4D41] text-white"
                                )}
                              >
                                {lv.status === "Cancelled" ? "Withdrawn" : lv.status}
                              </span>
                              {lv.status === "Pending" ? (
                                <button
                                  type="button"
                                  onClick={() => {
                                    setSelectedLeaveReview(lv);
                                    setIsLeaveReviewOpen(true);
                                  }}
                                  className="h-7 px-2.5 rounded-lg bg-[#0E4D41] hover:bg-[#0B3C32] text-white text-[10.5px] font-semibold border-none cursor-pointer whitespace-nowrap"
                                >
                                  Review
                                </button>
                              ) : (
                                <button
                                  type="button"
                                  onClick={() => {
                                    setSelectedLeaveReview(lv);
                                    setIsLeaveReviewOpen(true);
                                  }}
                                  className="h-7 px-2.5 rounded-lg bg-white hover:bg-[#F7F9F8] border border-[#DCE2E0] text-[#203430] text-[10.5px] font-semibold cursor-pointer whitespace-nowrap"
                                >
                                  Details
                                </button>
                              )}
                            </div>
                          </div>
                        ))}
                      </div>
                    </>
                  )
                )}

                {activeBottomTab === "my_attendance" && (
                  <div className="space-y-2">
                    <div className="flex items-center justify-between gap-2 bg-[#F8FCF3] border border-[#E4F2D3] px-3 py-2 rounded-xl">
                      <p className="text-[11.5px] text-[#0E4D41] font-medium">
                        Need to log a missed date or adjust your own check-in?
                      </p>
                      <button
                        type="button"
                        onClick={() => openMyAttendanceModal(null)}
                        className="h-7 px-2.5 rounded-lg bg-[#0E4D41] hover:bg-[#0B3C32] text-white text-[11px] font-semibold border-none cursor-pointer whitespace-nowrap shrink-0"
                      >
                        + Request Attendance
                      </button>
                    </div>
                    {myOwnAttendance.length === 0 ? (
                      <div className="py-8 text-center border border-dashed border-[#E5E6E6] rounded-xl bg-[#F7F7F7]/40 text-[12px] text-[#63716E]">
                        No personal attendance records logged yet.
                      </div>
                    ) : (
                      <>
                        <div className="sm:hidden space-y-2">
                          {myOwnAttendance.map((a, idx) => (
                            <MobileCardon
                              key={`mob-my-att-${a.date}-${idx}`}
                              defaultExpanded={false}
                              title={a.date}
                              subtitle={a.model}
                              badge={
                                <span
                                  className={cn(
                                    "px-2 py-0.5 rounded-full text-[10px] font-semibold whitespace-nowrap",
                                    a.status === "On-Time"
                                      ? "bg-[#35BFA3] text-white"
                                      : a.status === "Late"
                                        ? "bg-[#E4F2D3] text-[#0E4D41]"
                                        : "bg-[#E5E6E6] text-[#203430]"
                                  )}
                                >
                                  {a.forwardedStatus === "Pending" ? `${a.status} · Fix Pending` : a.status}
                                </span>
                              }
                              summarySlot={
                                <span className="text-[11px] text-[#63716E] tabular-nums">
                                  In {a.in} · Out {a.out || "—"} · {a.duration}
                                </span>
                              }
                              specs={[
                                { label: "Check In", value: a.in },
                                { label: "Check Out", value: a.out || "—" },
                                { label: "Duration", value: a.duration },
                                { label: "Work Model", value: a.model },
                              ]}
                              actionsSlot={
                                <div className="flex items-center gap-2 w-full">
                                  <button
                                    type="button"
                                    onClick={() => openMyAttendanceModal(a)}
                                    className="flex-1 h-8 px-3 rounded-lg bg-white hover:bg-[#F7F9F8] border border-[#DCE2E0] text-[#203430] text-[11px] font-semibold cursor-pointer"
                                  >
                                    {a.forwardedStatus === "Pending" ? "Update Fix" : "Request Fix"}
                                  </button>
                                  {a.forwardedStatus === "Pending" && (
                                    <button
                                      type="button"
                                      onClick={() => handleWithdrawMyAttendanceFix(a)}
                                      className="h-8 px-3 rounded-lg bg-white hover:bg-[#F7F9F8] border border-[#DCE2E0] text-[#475569] text-[11px] font-semibold cursor-pointer"
                                    >
                                      Withdraw
                                    </button>
                                  )}
                                </div>
                              }
                            />
                          ))}
                        </div>
                        <div className="hidden sm:block divide-y divide-[#EBECEB]">
                          {myOwnAttendance.map((a, idx) => (
                            <div
                              key={`my-att-${a.date}-${idx}`}
                              className="py-2.5 flex flex-row items-center justify-between gap-2 px-1"
                            >
                              <div className="min-w-0">
                                <p className="text-[12.5px] font-bold text-[#203430] tabular-nums">
                                  {a.date} · {a.model}
                                </p>
                                <p className="text-[11px] text-[#63716E] tabular-nums">
                                  In {a.in} · Out {a.out || "—"} · {a.duration}
                                </p>
                              </div>
                              <div className="flex items-center justify-end gap-2 shrink-0">
                                <span
                                  className={cn(
                                    "inline-flex items-center justify-center px-2 py-0.5 rounded-[7px] text-[10.5px] font-semibold whitespace-nowrap",
                                    a.status === "On-Time"
                                      ? "bg-[#35BFA3] text-white"
                                      : a.status === "Late"
                                        ? "bg-[#E4F2D3] text-[#0E4D41]"
                                        : "bg-[#E5E6E6] text-[#203430]"
                                  )}
                                >
                                  {a.forwardedStatus === "Pending" ? `${a.status} · Fix Pending` : a.status}
                                </span>
                                <button
                                  type="button"
                                  onClick={() => openMyAttendanceModal(a)}
                                  className="h-7 px-2.5 rounded-lg bg-white hover:bg-[#F7F9F8] border border-[#DCE2E0] text-[#203430] text-[10.5px] font-semibold cursor-pointer whitespace-nowrap"
                                >
                                  {a.forwardedStatus === "Pending" ? "Update Fix" : "Request Fix"}
                                </button>
                                {a.forwardedStatus === "Pending" && (
                                  <button
                                    type="button"
                                    onClick={() => handleWithdrawMyAttendanceFix(a)}
                                    className="h-7 px-2.5 rounded-lg bg-white hover:bg-[#F7F9F8] border border-[#DCE2E0] text-[#475569] text-[10.5px] font-semibold cursor-pointer whitespace-nowrap"
                                  >
                                    Withdraw
                                  </button>
                                )}
                              </div>
                            </div>
                          ))}
                        </div>
                      </>
                    )}
                  </div>
                )}

                {activeBottomTab === "my_leaves" && (
                  <div className="space-y-2">
                    <div className="flex items-center justify-between gap-2 bg-[#F8FCF3] border border-[#E4F2D3] px-3 py-2 rounded-xl">
                      <p className="text-[11.5px] text-[#0E4D41] font-medium">
                        Personal leave requests &amp; remaining PTO balance
                      </p>
                      <button
                        type="button"
                        onClick={openMyApplyLeave}
                        className="h-7 px-2.5 rounded-lg bg-[#0E4D41] hover:bg-[#0B3C32] text-white text-[11px] font-semibold border-none cursor-pointer whitespace-nowrap shrink-0"
                      >
                        + Apply Leave
                      </button>
                    </div>
                    {myOwnLeaves.length === 0 ? (
                      <div className="py-8 text-center border border-dashed border-[#E5E6E6] rounded-xl bg-[#F7F7F7]/40 text-[12px] text-[#63716E]">
                        You have not submitted any leave requests yet.
                      </div>
                    ) : (
                      <>
                        <div className="sm:hidden space-y-2">
                          {myOwnLeaves.map((lv, idx) => (
                            <MobileCardon
                              key={`mob-my-lv-${lv.submit}-${idx}`}
                              defaultExpanded={false}
                              title={lv.type}
                              subtitle={lv.duration}
                              badge={
                                <span
                                  className={cn(
                                    "px-2 py-0.5 rounded-full text-[10px] font-semibold whitespace-nowrap",
                                    lv.status === "Approved"
                                      ? "bg-[#35BFA3] text-white"
                                      : lv.status === "Pending"
                                        ? "bg-[#E4F2D3] text-[#0E4D41]"
                                        : lv.status === "Cancelled"
                                          ? "bg-slate-200 text-slate-600"
                                          : "bg-[#0E4D41] text-white"
                                  )}
                                >
                                  {lv.status === "Cancelled" ? "Withdrawn" : lv.status}
                                </span>
                              }
                              summarySlot={
                                <span className="text-[11px] text-[#63716E] tabular-nums">
                                  {lv.period}
                                </span>
                              }
                              specs={[
                                { label: "Period", value: lv.period },
                                { label: "Duration", value: lv.duration },
                                { label: "Note", value: lv.comment || lv.reason || "Submitted", fullWidth: true },
                              ]}
                              actionsSlot={
                                lv.status === "Pending" ? (
                                  <button
                                    type="button"
                                    onClick={() => handleWithdrawMyLeave(lv)}
                                    className="w-full h-8 px-3 rounded-lg bg-white hover:bg-[#F7F9F8] border border-[#DCE2E0] text-[#475569] text-[11px] font-semibold cursor-pointer"
                                  >
                                    Withdraw
                                  </button>
                                ) : undefined
                              }
                            />
                          ))}
                        </div>
                        <div className="hidden sm:block divide-y divide-[#EBECEB]">
                          {myOwnLeaves.map((lv, idx) => (
                            <div
                              key={`my-lv-${lv.submit}-${idx}`}
                              className="py-2.5 flex flex-row items-center justify-between gap-2 px-1"
                            >
                              <div className="min-w-0">
                                <p className="text-[12.5px] font-bold text-[#203430]">
                                  {lv.type} · {lv.duration}
                                </p>
                                <p className="text-[11px] text-[#63716E] tabular-nums truncate">
                                  {lv.period} · {lv.comment || lv.reason || "Submitted"}
                                </p>
                              </div>
                              <div className="flex items-center justify-end gap-2 shrink-0">
                                <span
                                  className={cn(
                                    "inline-flex items-center justify-center px-2 py-0.5 rounded-[7px] text-[10.5px] font-semibold whitespace-nowrap",
                                    lv.status === "Approved"
                                      ? "bg-[#35BFA3] text-white"
                                      : lv.status === "Pending"
                                        ? "bg-[#E4F2D3] text-[#0E4D41]"
                                        : lv.status === "Cancelled"
                                          ? "bg-slate-200 text-slate-600"
                                          : "bg-[#0E4D41] text-white"
                                  )}
                                >
                                  {lv.status === "Cancelled" ? "Withdrawn" : lv.status}
                                </span>
                                {lv.status === "Pending" && (
                                  <button
                                    type="button"
                                    onClick={() => handleWithdrawMyLeave(lv)}
                                    className="h-7 px-2.5 rounded-lg bg-white hover:bg-[#F7F9F8] border border-[#DCE2E0] text-[#475569] text-[10.5px] font-semibold cursor-pointer whitespace-nowrap"
                                  >
                                    Withdraw
                                  </button>
                                )}
                              </div>
                            </div>
                          ))}
                        </div>
                      </>
                    )}
                  </div>
                )}
              </div>
            </Card>
          </div>

          {/* Right Column (4 cols, 1214px desktop stack) */}
          <div className="lg:col-span-4 flex flex-col gap-5 h-auto lg:h-[1214px]">
            {/* Card 1: Today's Squad Coverage (300px) */}
            <Card className="p-4 border-none rounded-[16px] bg-white shadow-sm flex flex-col justify-between gap-2.5 h-auto lg:h-[300px]">
              <div className="space-y-2">
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <h3 className="text-[16px] font-semibold text-[#203430]">
                      Today&apos;s Squad Coverage
                    </h3>
                    <p className="text-[11px] text-[#63716E]">
                      Where teammates are working today &amp; shift alerts
                    </p>
                  </div>
                  <span className="text-[11px] font-semibold text-[#0E4D41] bg-[#E4F2D3] px-2 py-0.5 rounded-[7px] tabular-nums shrink-0">
                    {activeTodayCount}/{rankedTeam.length} Active
                  </span>
                </div>

                <div className="h-2.5 w-full flex bg-[#F7F7F7] rounded-full overflow-hidden">
                  <div className="h-full bg-[#35BFA3]" style={{ width: `${remotePct}%` }} />
                  <div className="h-full bg-[#0E4D41]" style={{ width: `${onsitePct}%` }} />
                  <div className="h-full bg-[#E4F2D3]" style={{ width: `${offPct}%` }} />
                </div>

                <div className="grid grid-cols-3 gap-2 text-[11px]">
                  <div>
                    <p className="text-[#63716E] flex items-center gap-1">
                      <span className="h-2 w-2 rounded-full bg-[#35BFA3]" /> Remote
                    </p>
                    <p className="font-bold text-[#203430] tabular-nums pl-3">
                      {remoteCount} ({remotePct}%)
                    </p>
                  </div>
                  <div>
                    <p className="text-[#63716E] flex items-center gap-1">
                      <span className="h-2 w-2 rounded-full bg-[#0E4D41]" /> On-Site
                    </p>
                    <p className="font-bold text-[#203430] tabular-nums pl-3">
                      {onsiteHybridCount} ({onsitePct}%)
                    </p>
                  </div>
                  <div>
                    <p className="text-[#63716E] flex items-center gap-1">
                      <span className="h-2 w-2 rounded-full bg-[#E4F2D3] border border-[#cfe4b7]" /> Away
                    </p>
                    <p className="font-bold text-[#203430] tabular-nums pl-3">
                      {offOrAbsentCount} ({offPct}%)
                    </p>
                  </div>
                </div>
              </div>

              <div className="border-t border-[#EBECEB] pt-2.5 flex-1 flex flex-col justify-between gap-1.5 min-h-0">
                <div className="flex items-center justify-between">
                  <h4 className="text-[12px] font-bold text-[#203430]">
                    Shift Alerts
                  </h4>
                  <button
                    type="button"
                    onClick={() => {
                      setActiveBottomTab("roster");
                      setTeamLogFilter("attendance");
                    }}
                    className="text-[11px] font-semibold text-[#0E4D41] hover:underline bg-transparent border-none cursor-pointer"
                  >
                    Team Logs →
                  </button>
                </div>

                <div className="space-y-1.5 overflow-y-auto">
                  {squadAlerts.slice(0, 2).map((alert) => (
                    <div
                      key={alert.id}
                      className="p-2 rounded-xl bg-[#F7F7F7] flex items-center justify-between gap-2"
                    >
                      <div className="min-w-0">
                        <p className="text-[11.5px] font-semibold text-[#203430] truncate">
                          {alert.title}
                        </p>
                        <p className="text-[10px] text-[#63716E] truncate">
                          {alert.detail}
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={alert.onClick}
                        className="px-2 py-1 rounded-lg bg-white hover:bg-[#E4F2D3] border border-[#DCE2E0] text-[#0E4D41] text-[10px] font-semibold cursor-pointer whitespace-nowrap shrink-0"
                      >
                        {alert.actionLabel}
                      </button>
                    </div>
                  ))}
                </div>
              </div>
            </Card>

            {/* Card 2: Lead Tasks Checklist (426px) */}
            <Card className="p-4 border-none rounded-[16px] bg-white shadow-sm flex flex-col h-auto lg:h-[426px]">
              <div className="flex items-center justify-between mb-3 shrink-0">
                <div className="flex items-center gap-2">
                  <h3 className="text-[16px] font-semibold text-[#203430]">
                    Lead Tasks
                  </h3>
                  <span className="text-[11px] text-[#63716E] tabular-nums">
                    ({tasks.filter((t) => !t.completed).length} open)
                  </span>
                </div>
                <div className="flex items-center gap-1 relative">
                  <button
                    type="button"
                    onClick={handleOpenAddLeadTask}
                    className="inline-flex items-center gap-1 text-[11px] bg-white hover:bg-[#F7F9F8] text-[#203430] border border-[#DCE2E0] font-semibold px-2.5 py-1 rounded-[8px] cursor-pointer transition-colors whitespace-nowrap"
                  >
                    <Plus className="h-3 w-3 text-[#0E4D41]" />
                    Add Task
                  </button>
                  <CardActionMenu
                    open={activeMenu === "tlTasksMenu"}
                    onOpenChange={(next) => setActiveMenu(next ? "tlTasksMenu" : null)}
                    title="Lead Tasks"
                    subtitle="Squad checklist options"
                    desktopMenuWidthClass="w-44"
                    triggerClassName="text-[#363B3F] hover:bg-slate-100 p-1 rounded-lg"
                    iconClassName="h-5 w-5"
                    actions={[
                      {
                        label: "Clear Completed",
                        icon: <CheckCircle2 className="h-4 w-4" />,
                        onClick: () => {
                          const remaining = tasks.filter((t) => !t.completed);
                          setTasks(remaining);
                          localStorage.setItem(
                            `db_lead_tasks_${selfId}`,
                            JSON.stringify(remaining)
                          );
                          showToast("Cleared completed tasks");
                        },
                      },
                      {
                        label: "Reset Default Tasks",
                        icon: <RotateCcw className="h-4 w-4" />,
                        onClick: () => {
                          setTasks(DEFAULT_LEAD_TASKS);
                          localStorage.setItem(
                            `db_lead_tasks_${selfId}`,
                            JSON.stringify(DEFAULT_LEAD_TASKS)
                          );
                        },
                      },
                    ]}
                  />
                </div>
              </div>

              <div className="flex-1 overflow-y-auto divide-y divide-[#EBECEB] pr-0.5">
                {tasks.map((task) => (
                  <div
                    key={task.id}
                    className="flex gap-3 items-start py-2.5 first:pt-0.5"
                  >
                    <button
                      type="button"
                      onClick={() => handleToggleTask(task.id)}
                      className="mt-0.5 flex-shrink-0 cursor-pointer border-none bg-transparent p-0"
                    >
                      {task.completed ? (
                        <div className="h-4 w-4 rounded-[4px] bg-[#35BFA3] text-white flex items-center justify-center text-[10px]">
                          ✓
                        </div>
                      ) : (
                        <div className="h-4 w-4 rounded-[4px] border border-[#D4D8D7] bg-[#F7F7F7] hover:border-[#35BFA3]" />
                      )}
                    </button>
                    <div className="space-y-1 flex-grow min-w-0">
                      <p
                        className={cn(
                          "text-[12.5px] leading-snug",
                          task.completed
                            ? "text-[#63716E] line-through"
                            : "text-[#203430] font-medium"
                        )}
                      >
                        {task.title}
                      </p>
                      <div className="flex items-center gap-1.5 text-[11px] text-[#63716E] flex-wrap">
                        <span className="font-semibold text-[#0E4D41]">{task.category}</span>
                        <span aria-hidden="true">·</span>
                        <span className="tabular-nums">{task.date}</span>
                        {task.priority === "High" && !task.completed && (
                          <>
                            <span aria-hidden="true">·</span>
                            <span className="text-amber-700 font-semibold">High Priority</span>
                          </>
                        )}
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            </Card>

            {/* Card 3: Recent Actions (448px) */}
            <Card className="p-4 border-none rounded-[16px] bg-white shadow-sm flex flex-col h-auto lg:h-[448px]">
              <div className="flex items-center justify-between gap-2 mb-3 shrink-0">
                <h3 className="text-[16px] font-semibold text-[#203430]">
                  Recent Actions
                </h3>

                <div className="flex items-center gap-1.5">
                  <div className="flex items-center gap-0.5 bg-[#F2F4F3] p-0.5 rounded-[8px]">
                    {(
                      [
                        { id: "all", label: "All" },
                        { id: "team", label: "Team" },
                        { id: "self", label: "Mine" },
                      ] as const
                    ).map((f) => (
                      <button
                        key={f.id}
                        type="button"
                        onClick={() => setRecentActionFilter(f.id)}
                        className={cn(
                          "px-2 py-0.5 text-[10px] rounded-[6px] border-none cursor-pointer transition-colors",
                          recentActionFilter === f.id
                            ? "bg-white text-[#0E4D41] font-bold shadow-xs"
                            : "bg-transparent text-[#63716E] font-semibold hover:text-[#203430]"
                        )}
                      >
                        {f.label}
                      </button>
                    ))}
                  </div>

                  <CardActionMenu
                    open={activeMenu === "tlRecentMenu"}
                    onOpenChange={(next) => setActiveMenu(next ? "tlRecentMenu" : null)}
                    title="Recent Actions"
                    subtitle="Activity history options"
                    desktopMenuWidthClass="w-40"
                    triggerClassName="text-[#363B3F] hover:bg-slate-100 p-1 rounded-lg"
                    iconClassName="h-4 w-4"
                    actions={[
                      {
                        label: "Open Inbox",
                        icon: <ArrowUpRight className="h-4 w-4" />,
                        tone: "primary",
                        onClick: () => navigate("/inbox"),
                      },
                      {
                        label: "Clear Log",
                        icon: <RotateCcw className="h-4 w-4" />,
                        tone: "danger",
                        onClick: () => {
                          const prev = [...recentActions];
                          setRecentActions([]);
                          localStorage.setItem(`db_lead_recent_actions_${selfId}`, JSON.stringify([]));
                          showToast("Cleared recent actions", () => {
                            setRecentActions(prev);
                            localStorage.setItem(`db_lead_recent_actions_${selfId}`, JSON.stringify(prev));
                          });
                        },
                      },
                    ]}
                  />
                </div>
              </div>

              <div className="divide-y divide-[#F0F1F0] flex-1 overflow-y-auto pr-0.5">
                {filteredRecentActions.length === 0 ? (
                  <div className="py-10 text-center text-[12px] text-[#63716E]">
                    No recent actions recorded yet.
                  </div>
                ) : (
                  filteredRecentActions.slice(0, 7).map((item) => (
                    <div
                      key={item.id}
                      className="flex gap-3 items-start py-2.5 first:pt-0.5 last:pb-0.5"
                    >
                      <img
                        src={item.avatar}
                        className="h-8 w-8 rounded-full shrink-0 object-cover mt-0.5"
                        alt={item.actor}
                      />
                      <div className="space-y-0.5 min-w-0 flex-1">
                        <p className="text-[12px] leading-snug text-[#203430]">
                          <span className="font-bold">{item.actor}</span>{" "}
                          <span>{item.action}</span>
                        </p>
                        <div className="flex items-center gap-1.5 text-[10px] text-[#63716E]">
                          <span className="tabular-nums">
                            {item.dateLabel} – {item.time}
                          </span>
                          <span aria-hidden="true">·</span>
                          <span className="font-semibold text-[#0E4D41]">
                            {item.category === "self" ? "Personal" : "Squad"}
                          </span>
                        </div>
                      </div>
                    </div>
                  ))
                )}
              </div>
            </Card>
          </div>
        </div>
      </div>

      {/* Footer */}
      <footer className="mt-8 py-4 border-t border-[#E5E6E6] flex flex-col sm:flex-row items-center justify-between gap-4">
        <p className="text-[12px] font-bold text-[#203430]">Copyright © 2025 Peterdraw</p>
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

      {/* Toast */}
      {toastState && (
        <div className="fixed bottom-16 sm:bottom-6 right-4 sm:right-6 left-4 sm:left-auto z-[2000] bg-[#203430] text-white px-4 sm:px-5 py-3 rounded-[12px] shadow-2xl flex items-center justify-between gap-3 border border-white/10">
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
              className="px-2.5 py-1 rounded-lg bg-white hover:bg-[#F2F4F3] text-[#0E4D41] text-[11px] font-bold border-none cursor-pointer shrink-0 flex items-center gap-1"
            >
              <RotateCcw className="h-3 w-3" />
              <span>Undo</span>
            </button>
          )}
        </div>
      )}

      {/* Modals for Team Approvals */}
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
              .then(() => showToast(`Approved leave review for ${updated.name}`))
              .catch(() => showToast(`Failed to approve leave for ${updated.name}`));
            return;
          }
          pushLeadAction(`approved leave review for ${updated.name}`, "team");
          showToast(`Approved leave review for ${updated.name}`);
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
          pushLeadAction(`rejected leave request for ${updated.name}`, "team");
          showToast(`Rejected leave for ${updated.name}`);
        }}
        onWithdraw={handleWithdrawMyLeave}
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
                showToast("Team Lead punch approval recorded.");
              })
              .catch(() => showToast("Failed to approve punch correction."));
            return;
          }
          const ts = new Date().toLocaleDateString("en-GB", {
            day: "2-digit",
            month: "short",
            year: "numeric",
          });
          const fullAtt = getCollection<AttendanceRecord[]>("db_attendance", initialAttendance);
          const targetRec = fullAtt.find(
            (r) => r.id === recordId && (!selectedTeamFixRecord?.date || r.date === selectedTeamFixRecord.date)
          );
          const next = fullAtt.map((r) =>
            r.id === recordId && (!selectedTeamFixRecord?.date || r.date === selectedTeamFixRecord.date)
              ? {
                  ...r,
                  forwardedStatus: "Approved",
                  supervisorRemark: remark,
                  supervisorReviewedAt: ts,
                }
              : r
          );
          saveCollection("db_attendance", next);
          setAttendanceRaw(next);
          setSelectedTeamFixRecord((prev) =>
            prev ? { ...prev, forwardedStatus: "Approved", supervisorRemark: remark } : null
          );
          pushLeadAction(
            `approved punch fix for ${targetRec?.name || "teammate"} (${targetRec?.date || ""})`,
            "team"
          );
          showToast("Team Lead punch approval recorded.");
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
                showToast("Team Lead punch rejection recorded.");
              })
              .catch(() => showToast("Failed to reject punch correction."));
            return;
          }
          const ts = new Date().toLocaleDateString("en-GB", {
            day: "2-digit",
            month: "short",
            year: "numeric",
          });
          const fullAtt = getCollection<AttendanceRecord[]>("db_attendance", initialAttendance);
          const targetRec = fullAtt.find(
            (r) => r.id === recordId && (!selectedTeamFixRecord?.date || r.date === selectedTeamFixRecord.date)
          );
          const next = fullAtt.map((r) =>
            r.id === recordId && (!selectedTeamFixRecord?.date || r.date === selectedTeamFixRecord.date)
              ? {
                  ...r,
                  forwardedStatus: "Rejected",
                  supervisorRemark: remark,
                  supervisorReviewedAt: ts,
                }
              : r
          );
          saveCollection("db_attendance", next);
          setAttendanceRaw(next);
          setSelectedTeamFixRecord((prev) =>
            prev ? { ...prev, forwardedStatus: "Rejected", supervisorRemark: remark } : null
          );
          pushLeadAction(
            `rejected punch fix for ${targetRec?.name || "teammate"} (${targetRec?.date || ""})`,
            "team"
          );
          showToast("Team Lead punch rejection recorded.");
        }}
      />

      <MobileQuickActionBar actions={mobileQuickActions} />
    </AppLayout>
  );
}
