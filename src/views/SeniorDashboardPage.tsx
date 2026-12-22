import * as React from "react";
import { AppLayout } from "../components/layout/AppLayout";
import { Card, StatSummaryCard, StatSummaryGrid } from "../components/ui/LayoutAddons";
import { TOP_STAT_TONE_SEQUENCE } from "../lib/topStatConfig";
import { CardActionMenu } from "../components/ui/CardActionMenu";
import { MobileEmployeeCard } from "../components/ui/MobileEmployeeCard";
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
import { ApiError } from "../api/client";
import { ROLE_IDENTITY } from "../lib/roleScope";
import { RoleScopeBanner } from "../components/auth/RoleScopeBanner";
import { TeamHubDatePicker } from "../components/ui/DatePicker";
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
  Eye,
  Flame,
  Globe,
  LogIn,
  LogOut,
  MoreHorizontal,
  Plus,
  RotateCcw,
  ShieldCheck,
  Sparkles,
  Star,
  ThumbsUp,
  Trophy,
} from "lucide-react";
import { AreaChart, Area, XAxis, YAxis, ResponsiveContainer } from "recharts";

interface SeniorTaskItem {
  id: string;
  title: string;
  category: string;
  date: string;
  completed: boolean;
  priority?: "Normal" | "High";
}

interface JuniorSubmissionItem {
  id: string;
  employeeId: string;
  name: string;
  role: string;
  avatar: string;
  week: string;
  hours: string;
  deliverable: string;
  stage: "Awaiting 1st-Lvl" | "Forwarded to Lead" | "Flagged";
}

const HEATMAP_DAYS = ["Mon", "Tue", "Wed", "Thu", "Fri"];

const getJuniorHeatmap = (timeframe: string) => {
  if (timeframe === "This Week") {
    return [
      { time: "8:30 AM", cells: ["#0E4D41", "#35BFA3", "#E4F2D3", "#35BFA3", "#0E4D41"] },
      { time: "9:00 AM", cells: ["#0E4D41", "#0E4D41", "#35BFA3", "#0E4D41", "#35BFA3"] },
      { time: "9:15 AM", cells: ["#35BFA3", "#E4F2D3", "#35BFA3", "#E4F2D3", "#35BFA3"] },
      { time: "9:30 AM", cells: ["#E4F2D3", "#F7F7F7", "#E4F2D3", "#F7F7F7", "#F7F7F7"] },
      { time: "10:00 AM", cells: ["#F7F7F7", "#F7F7F7", "#F7F7F7", "#F7F7F7", "#F7F7F7"] },
    ];
  }
  if (timeframe === "Last Month") {
    return [
      { time: "8:30 AM", cells: ["#E4F2D3", "#35BFA3", "#E4F2D3", "#35BFA3", "#35BFA3"] },
      { time: "9:00 AM", cells: ["#0E4D41", "#0E4D41", "#0E4D41", "#35BFA3", "#0E4D41"] },
      { time: "9:15 AM", cells: ["#35BFA3", "#35BFA3", "#E4F2D3", "#E4F2D3", "#35BFA3"] },
      { time: "9:30 AM", cells: ["#F7F7F7", "#F7F7F7", "#E4F2D3", "#F7F7F7", "#F7F7F7"] },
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

const getJuniorHoursSeries = (timeframe: string) => {
  if (timeframe === "Last 30 Days") {
    return [
      { name: "W1", value: 84 },
      { name: "W2", value: 87 },
      { name: "W3", value: 90 },
      { name: "W4", value: 92 },
    ];
  }
  return [
    { name: "Mon", value: 86 },
    { name: "Tue", value: 91 },
    { name: "Wed", value: 89 },
    { name: "Thu", value: 94 },
    { name: "Fri", value: 92 },
  ];
};

const DEFAULT_SENIOR_SCHEDULES: ScheduleEventItem[] = [
  {
    id: "sr-s1",
    day: 20,
    month: 5,
    time: "11:00 AM",
    title: "Junior Timesheet & Sprint Deliverable Check-In",
    category: "1st-Level Review",
    location: "Operations Huddle",
    kind: "meeting",
    users: [
      "https://images.unsplash.com/photo-1507003211169-0a1dd7228f2d?auto=format&fit=facearea&facepad=2&w=100&h=100&q=80",
      "https://images.unsplash.com/photo-1506794778202-cad84cf45f1d?auto=format&fit=facearea&facepad=2&w=100&h=100&q=80",
    ],
    extra: "+2",
  },
  {
    id: "sr-s2",
    day: 21,
    month: 5,
    time: "02:00 PM",
    title: "UI Systems Pairing Session with Ethan Ray",
    category: "Mentorship",
    location: "Figma Live",
    kind: "meeting",
    users: [
      "https://images.unsplash.com/photo-1506794778202-cad84cf45f1d?auto=format&fit=facearea&facepad=2&w=100&h=100&q=80",
    ],
  },
  {
    id: "sr-s3",
    day: 24,
    month: 5,
    time: "04:00 PM",
    title: "Weekly Sync with Team Lead (Sara Kim)",
    category: "Escalation Sync",
    location: "Zoom Room C",
    kind: "meeting",
    users: [
      "https://images.unsplash.com/photo-1554151228-14d9def656e4?auto=format&fit=facearea&facepad=2&w=100&h=100&q=80",
    ],
  },
];

const DEFAULT_SENIOR_TASKS: SeniorTaskItem[] = [
  {
    id: "st-1",
    title: "Complete 1st-level sign-off on Ethan & Kelvin's weekly hours",
    category: "1st-Lvl Review",
    date: "20 June 2035",
    completed: false,
    priority: "High",
  },
  {
    id: "st-2",
    title: "Ping Jacob Yuen regarding field-site check-in gap",
    category: "Mentorship",
    date: "20 June 2035",
    completed: false,
    priority: "High",
  },
  {
    id: "st-3",
    title: "Submit Q2 Operations compliance checklist",
    category: "Core Work",
    date: "25 June 2035",
    completed: true,
  },
];

const DEFAULT_JUNIOR_SUBMISSIONS: JuniorSubmissionItem[] = [
  {
    id: "js-ethan",
    employeeId: "EMP-0178",
    name: "Ethan Ray",
    role: "UI Designer",
    avatar:
      "https://images.unsplash.com/photo-1506794778202-cad84cf45f1d?auto=format&fit=facearea&facepad=2&w=100&h=100&q=80",
    week: "16 Jun – 20 Jun",
    hours: "39.5 hrs",
    deliverable: "Design tokens v2 & mobile modal scaling",
    stage: "Awaiting 1st-Lvl",
  },
  {
    id: "js-kelvin",
    employeeId: "EMP-0159",
    name: "Kelvin Yu",
    role: "Training Coordinator",
    avatar:
      "https://images.unsplash.com/photo-1539571696357-5a69c17a67c6?auto=format&fit=facearea&facepad=2&w=100&h=100&q=80",
    week: "16 Jun – 20 Jun",
    hours: "32.0 hrs",
    deliverable: "New-hire cohort 3 onboarding workshop",
    stage: "Awaiting 1st-Lvl",
  },
  {
    id: "js-jacob",
    employeeId: "EMP-0115",
    name: "Jacob Yuen",
    role: "Site Supervisor",
    avatar:
      "https://images.unsplash.com/photo-1500648767791-00dcc994a43e?auto=format&fit=facearea&facepad=2&w=100&h=100&q=80",
    week: "16 Jun – 20 Jun",
    hours: "31.0 hrs",
    deliverable: "Denver site safety log (missing 19 Jun punch)",
    stage: "Awaiting 1st-Lvl",
  },
];

export default function SeniorDashboardPage() {
  const navigate = useNavigate();
  const { user } = useAuth();
  const { openApplyLeave, openFixPunch, openAddTask } = useGlobalModals();
  const liveData = useLiveTimeCollabData();

  const identity = ROLE_IDENTITY.senior;
  const selfName = user?.name || identity.employeeName;
  const selfId = liveData.isApiMode ? (user?.id || "SELF") : identity.employeeId || "EMP-0291";
  const juniorNames = React.useMemo(() => identity.teamNames, [identity.teamNames]);
  const squadNames = React.useMemo(
    () => Array.from(new Set([selfName, ...juniorNames])),
    [selfName, juniorNames]
  );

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

  const [employeesRaw, setEmployeesRaw] = React.useState<Employee[]>([]);
  const [attendanceRaw, setAttendanceRaw] = React.useState<AttendanceRecord[]>([]);
  const [leavesRaw, setLeavesRaw] = React.useState<LeaveActivityItem[]>([]);
  const [schedulesList, setSchedulesList] = React.useState<ScheduleEventItem[]>([]);
  const [tasks, setTasks] = React.useState<SeniorTaskItem[]>([]);
  const [juniorSubmissions, setJuniorSubmissions] = React.useState<JuniorSubmissionItem[]>([]);

  const [isDelegatedFromLead, setIsDelegatedFromLead] = React.useState<boolean>(() => {
    return localStorage.getItem("teamhub_delegate_senior_review") !== "false";
  });

  const [kudosMap, setKudosMap] = React.useState<Record<string, number>>(() => {
    try {
      const saved = localStorage.getItem("teamhub_kudos_map");
      return saved ? JSON.parse(saved) : {};
    } catch {
      return {};
    }
  });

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
    return { isClockedIn: true, clockInTime: "08:48 AM", clockOutTime: null };
  });

  // Calendar & UI controls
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
  const [newEventTime, setNewEventTime] = React.useState("02:00 PM");
  const [newEventLocation, setNewEventLocation] = React.useState("Zoom Room B");
  const [newEventCategory, setNewEventCategory] = React.useState("Mentorship");

  const [attendanceTimeframe, setAttendanceTimeframe] = React.useState("This Week");
  const [rankingMode, setRankingMode] = React.useState<"sprint" | "reliability">("sprint");
  const [velocityTimeframe, setVelocityTimeframe] = React.useState("This Week");
  const [activeBottomTab, setActiveBottomTab] = React.useState<"review" | "juniors">("review");
  const [activeMenu, setActiveMenu] = React.useState<string | null>(null);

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

    let srSchedules = getCollection<ScheduleEventItem[]>(`db_senior_schedules_${selfId}`, []);
    if (srSchedules.length === 0) {
      srSchedules = DEFAULT_SENIOR_SCHEDULES;
      localStorage.setItem(`db_senior_schedules_${selfId}`, JSON.stringify(srSchedules));
    }

    let srTasks = getCollection<SeniorTaskItem[]>(`db_senior_tasks_${selfId}`, []);
    if (srTasks.length === 0) {
      srTasks = DEFAULT_SENIOR_TASKS;
      localStorage.setItem(`db_senior_tasks_${selfId}`, JSON.stringify(srTasks));
    }

    let submissions = getCollection<JuniorSubmissionItem[]>("db_senior_junior_queue", []);
    if (submissions.length === 0) {
      submissions = DEFAULT_JUNIOR_SUBMISSIONS;
      localStorage.setItem("db_senior_junior_queue", JSON.stringify(submissions));
    }

    setEmployeesRaw(resolvedEmps);
    setAttendanceRaw(resolvedAtts);
    setLeavesRaw(resolvedLeaves);
    setSchedulesList(srSchedules);
    setTasks(srTasks);
    setJuniorSubmissions(submissions);
    setIsDelegatedFromLead(localStorage.getItem("teamhub_delegate_senior_review") !== "false");
  }, [selfId]);

  React.useEffect(() => {
    if (liveData.isApiMode) return;
    loadData();
    window.addEventListener("db_updated", loadData);
    window.addEventListener("storage", loadData);
    return () => {
      window.removeEventListener("db_updated", loadData);
      window.removeEventListener("storage", loadData);
    };
  }, [liveData.isApiMode, loadData]);

  React.useEffect(() => {
    if (!liveData.isApiMode) return;
    setEmployeesRaw(liveData.employees);
    setAttendanceRaw(liveData.attendance);
    setLeavesRaw(liveData.leaves);
    setTasks(liveData.tasks as SeniorTaskItem[]);
    setSchedulesList(liveData.schedules as ScheduleEventItem[]);
  }, [
    liveData.isApiMode,
    liveData.employees,
    liveData.attendance,
    liveData.leaves,
    liveData.tasks,
    liveData.schedules,
  ]);

  const isOwnRecord = React.useCallback(
    (rec: { id?: string; name?: string; isSelf?: boolean }) =>
      liveData.isApiMode
        ? Boolean(rec.isSelf)
        : rec.id === selfId ||
          (rec.name || "").trim().toLowerCase() === selfName.toLowerCase(),
    [liveData.isApiMode, selfId, selfName]
  );

  const isInJuniorScope = React.useCallback(
    (name?: string) =>
      liveData.isApiMode
        ? true
        : Boolean(name && squadNames.some((n) => n.toLowerCase() === name.trim().toLowerCase())),
    [liveData.isApiMode, squadNames]
  );

  const scopedAttendance = React.useMemo(
    () => (liveData.isApiMode ? attendanceRaw : attendanceRaw.filter((a) => isInJuniorScope(a.name))),
    [liveData.isApiMode, attendanceRaw, isInJuniorScope]
  );

  const juniorLeavesViewOnly = React.useMemo(
    () =>
      liveData.isApiMode
        ? leavesRaw.filter((l) => !(l as LeaveActivityItem & { isSelf?: boolean }).isSelf)
        : leavesRaw.filter((l) =>
            juniorNames.some((n) => n.toLowerCase() === (l.name || "").trim().toLowerCase())
          ),
    [liveData.isApiMode, leavesRaw, juniorNames]
  );

  const rankedSquad = React.useMemo(() => {
    const members = buildRankedMembers(
      squadNames,
      employeesRaw,
      scopedAttendance,
      kudosMap,
      selfName
    );
    if (rankingMode === "reliability") {
      return [...members].sort((a, b) => b.streakDays - a.streakDays);
    }
    return members;
  }, [squadNames, employeesRaw, scopedAttendance, kudosMap, selfName, rankingMode]);

  const rankedJuniorsOnly = React.useMemo(
    () => rankedSquad.filter((m) => !m.isSelf),
    [rankedSquad]
  );

  const activeJuniorsCount = rankedJuniorsOnly.filter(
    (m) => m.todayStatus === "On-Time" || m.todayStatus === "Late" || m.todayStatus === "Active"
  ).length;
  const topJunior = rankedJuniorsOnly[0];
  const pending1stLvl = juniorSubmissions.filter((s) => s.stage === "Awaiting 1st-Lvl");
  const juniorAvgScore = rankedJuniorsOnly.length
    ? (
        rankedJuniorsOnly.reduce((acc, m) => acc + m.score, 0) / rankedJuniorsOnly.length
      ).toFixed(1)
    : "0";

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
  const handleTogglePunch = async () => {
    const nowTime = new Date().toLocaleTimeString([], {
      hour: "2-digit",
      minute: "2-digit",
    });
    if (liveData.isApiMode) {
      try {
        const nextKind = livePunch.isClockedIn ? "check_out" : "check_in";
        await liveData.recordLivePunch(nextKind);
        showToast(nextKind === "check_out" ? `Clocked out at ${nowTime}` : `Clocked in at ${nowTime}`);
      } catch (err) {
        showToast(err instanceof ApiError ? err.message : "Could not record punch.");
      }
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
            role: selfEmp?.role || "Compliance Specialist",
            subRole: selfEmp?.dept || "Operations",
            dept: selfEmp?.dept || "Operations",
            date: todayStr,
            model: selfEmp?.model || "Remote",
            in: nowTime,
            out: "—",
            duration: "Active shift",
            overtime: "—",
            status: "On-Time",
            avatar:
              selfEmp?.avatar ||
              "https://images.unsplash.com/photo-1507003211169-0a1dd7228f2d?auto=format&fit=facearea&facepad=2&w=100&h=100&q=80",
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
        isOwnRecord(r) && r.date === todayStr ? { ...r, out: nowTime, duration: "8h 12m" } : r
      );
      saveCollection("db_attendance", updated);
      setAttendanceRaw(updated);
      showToast(`Clocked out at ${nowTime}`);
    }
  };

  const handleForwardToLead = (item: JuniorSubmissionItem) => {
    const prev = [...juniorSubmissions];
    const next = juniorSubmissions.map((s) =>
      s.id === item.id ? { ...s, stage: "Forwarded to Lead" as const } : s
    );
    setJuniorSubmissions(next);
    saveCollection("db_senior_junior_queue", next);
    showToast(`1st-level verified ${item.name} → forwarded to Sara Kim (Team Lead)`, () => {
      setJuniorSubmissions(prev);
      saveCollection("db_senior_junior_queue", prev);
      showToast(`Reverted ${item.name}'s 1st-level verification`);
    });
  };

  const handleFlagSubmission = (item: JuniorSubmissionItem) => {
    const prev = [...juniorSubmissions];
    const next = juniorSubmissions.map((s) =>
      s.id === item.id ? { ...s, stage: "Flagged" as const } : s
    );
    setJuniorSubmissions(next);
    saveCollection("db_senior_junior_queue", next);
    showToast(`Flagged ${item.name}'s log for clarification`, () => {
      setJuniorSubmissions(prev);
      saveCollection("db_senior_junior_queue", prev);
    });
  };

  const handleGiveKudos = (name: string) => {
    const next = { ...kudosMap, [name]: (kudosMap[name] || 0) + 1 };
    setKudosMap(next);
    localStorage.setItem("teamhub_kudos_map", JSON.stringify(next));
    showToast(`Sent peer kudos to ${name}!`);
  };

  const handleToggleTask = async (id: string) => {
    if (liveData.isApiMode) {
      const target = liveData.tasks.find((t) => t.id === id);
      if (target) {
        await liveData.toggleLiveTask(target.id, target.version, !target.completed);
      }
      return;
    }
    const next = tasks.map((t) => (t.id === id ? { ...t, completed: !t.completed } : t));
    setTasks(next);
    localStorage.setItem(`db_senior_tasks_${selfId}`, JSON.stringify(next));
  };

  const handleAddScheduleEvent = (e: React.FormEvent) => {
    e.preventDefault();
    if (!newEventTitle.trim()) return;
    const next: ScheduleEventItem[] = [
      ...schedulesList,
      {
        id: `sr-s-${Date.now()}`,
        day: selectedDay,
        month: calendarMonth,
        time: newEventTime,
        title: newEventTitle.trim(),
        category: newEventCategory,
        location: newEventLocation,
        kind: "meeting",
        users: [
          "https://images.unsplash.com/photo-1507003211169-0a1dd7228f2d?auto=format&fit=facearea&facepad=2&w=100&h=100&q=80",
        ],
      },
    ];
    setSchedulesList(next);
    localStorage.setItem(`db_senior_schedules_${selfId}`, JSON.stringify(next));
    setNewEventTitle("");
    setShowAddEvent(false);
    showToast(`Added mentorship schedule on ${selectedDay} ${MONTH_NAMES[calendarMonth]}`);
  };

  const handleOpenAddSeniorTask = () => {
    openAddTask({
      initialDate: { year: calendarYear, month: calendarMonth, day: selectedDay },
      storageKey: `db_senior_tasks_${selfId}`,
      titleLabel: "Add Senior Task",
      onTaskAdded: (task) => showToast(`Task added to ${task.category}`),
    });
  };

  const myOwnAttendance = React.useMemo(
    () => attendanceRaw.filter((a) => isOwnRecord(a)),
    [attendanceRaw, isOwnRecord]
  );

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
      onClick: () =>
        openApplyLeave({
          lockedEmployeeId: selfId,
          selfServiceMode: true,
          onLeaveAdded: (rec) => showToast(`${rec.type} submitted`),
        }),
      variant: "neutral",
    },
    {
      id: "review",
      label: "1st-Lvl",
      icon: <CheckCircle2 className="h-3.5 w-3.5" />,
      badge: pending1stLvl.length,
      onClick: () => {
        setActiveBottomTab("review");
        document.getElementById("senior-queue-card")?.scrollIntoView({ behavior: "smooth" });
      },
      variant: "forest",
    },
  ];

  return (
    <AppLayout title="Senior Workspace" breadcrumbs={[]}>
      <div className="space-y-4 sm:space-y-5">
        {/* Greeting Header */}
        <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-3">
          <div>
            <p className="text-[13px] sm:text-[14px] text-[#63716E]">
              Hello {selfName.split(" ")[0]}!
            </p>
            <div className="flex items-center gap-2.5 flex-wrap">
              <h1 className="text-[20px] sm:text-[24px] font-bold text-[#203430] tracking-tight">
                Personal & Junior Oversight
              </h1>
              {livePunch.isClockedIn && (
                <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-[#0E4D41] bg-[#E4F2D3] px-2 py-0.5 rounded-[7px] tabular-nums">
                  In {livePunch.clockInTime}
                </span>
              )}
              {isDelegatedFromLead && (
                <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-[#0E4D41] bg-[#F7F7F7] border border-[#DCE2E0] px-2 py-0.5 rounded-[7px]">
                  <ShieldCheck className="h-3 w-3 text-[#0E4D41]" />
                  1st-Lvl Delegated by Sara Kim
                </span>
              )}
            </div>
            <p className="text-[11.5px] sm:text-[12px] text-[#63716E] mt-0.5">
              Viewing as <span className="font-bold text-[#0E4D41]">Senior</span> ·{" "}
              {identity.deptHint} ({selfId}) · Mentoring {rankedJuniorsOnly.length} Juniors
            </p>
          </div>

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
              onClick={() =>
                openApplyLeave({
                  lockedEmployeeId: selfId,
                  selfServiceMode: true,
                  onLeaveAdded: (rec) => showToast(`${rec.type} submitted`),
                })
              }
              className="h-9 px-3.5 rounded-xl bg-white hover:bg-[#F7F9F8] text-[#203430] border border-[#DCE2E0] text-[12px] font-semibold flex items-center gap-1.5 cursor-pointer transition-colors whitespace-nowrap"
            >
              <Plus className="h-3.5 w-3.5 text-[#0E4D41]" />
              <span>Apply Leave</span>
            </button>

            <button
              type="button"
              onClick={() =>
                openFixPunch({
                  record: myOwnAttendance[0] ?? null,
                  onUpdateRecord: () => showToast("Personal punch correction submitted"),
                })
              }
              className="h-9 px-3 rounded-xl bg-white hover:bg-[#F7F9F8] text-[#203430] border border-[#DCE2E0] text-[12px] font-semibold flex items-center gap-1.5 cursor-pointer transition-colors whitespace-nowrap"
            >
              <Clock className="h-3.5 w-3.5 text-[#0E4D41]" />
              <span>Fix Punch</span>
            </button>
          </div>
        </div>

        <RoleScopeBanner module="timesheet" />

        {/* 4 Purposeful Senior KPIs */}
        <StatSummaryGrid pageId="seniorDashboard">
          {[
            {
              id: "juniors",
              label: "Assigned Juniors",
              val: `${activeJuniorsCount}/${rankedJuniorsOnly.length}`,
              unit: "Active",
              sub: `${rankedJuniorsOnly.length - activeJuniorsCount} needs check-in follow-up`,
              onClick: () => setActiveBottomTab("juniors"),
            },
            {
              id: "firstlvl",
              label: "1st-Level Queue",
              val: pending1stLvl.length.toString(),
              unit: "To Verify",
              sub: "Routes to Team Lead (Sara Kim)",
              onClick: () => {
                setActiveBottomTab("review");
                document.getElementById("senior-queue-card")?.scrollIntoView({ behavior: "smooth" });
              },
            },
            {
              id: "selfhours",
              label: "My Weekly Hours",
              val: "38.5",
              unit: "/ 40 hrs",
              sub: "14-day On-Time streak · #1 in squad",
              onClick: () => navigate("/attendance"),
            },
            {
              id: "topjunior",
              label: "Top Junior Score",
              val: topJunior ? `${topJunior.score}` : "—",
              unit: "/ 100 pts",
              sub: topJunior
                ? `${topJunior.name} · Junior Avg ${juniorAvgScore}`
                : "No junior scores",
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
            <div className="grid grid-cols-1 md:grid-cols-2 gap-5 h-auto lg:h-[746px]">
              {/* Col 1: My Calendar & Schedules + Upcoming Milestones */}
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
                        placeholder="Pairing session or review title..."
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
                          <option value="Mentorship">Mentorship</option>
                          <option value="1st-Level Review">1st-Level Review</option>
                          <option value="Escalation Sync">Escalation Sync</option>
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
                            + Add Pairing / Review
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

              {/* Col 2: Juniors Attendance Pulse + Top Ranking Juniors & Mentorship Board */}
              <div className="flex flex-col gap-5 h-auto lg:h-[746px]">
                {/* Juniors Attendance Pulse (300px) */}
                <Card className="p-4 border-none rounded-[16px] bg-white shadow-sm flex flex-col justify-between gap-3 h-auto lg:h-[300px]">
                  <div className="flex items-center justify-between">
                    <h3 className="text-[16px] font-semibold text-[#203430]">
                      Juniors Attendance Pulse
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
                        {Math.round((activeJuniorsCount / Math.max(1, rankedJuniorsOnly.length)) * 100)}%
                      </span>
                      <span className="bg-[#E4F2D3] text-[#0E4D41] text-[11px] font-medium px-1.5 py-0.5 rounded-[8px]">
                        {activeJuniorsCount}/{rankedJuniorsOnly.length} Juniors Checked In
                      </span>
                    </div>
                    <p className="text-[11px] text-[#63716E]">
                      Read-only check-in distribution ({attendanceTimeframe})
                    </p>
                  </div>

                  <div className="space-y-1.5">
                    {getJuniorHeatmap(attendanceTimeframe).map((row, rIdx) => (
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

                {/* Top Ranking Juniors & Mentorship Leaderboard (426px) */}
                <Card className="p-4 border-none rounded-[16px] bg-white shadow-sm flex flex-col justify-between gap-2.5 h-auto lg:h-[426px]">
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2 min-w-0">
                      <Trophy className="h-4 w-4 text-[#0E4D41] shrink-0" />
                      <h3 className="text-[15.5px] font-semibold text-[#203430] truncate">
                        Top Ranking Juniors & Peers
                      </h3>
                    </div>

                    <div className="flex items-center gap-1 bg-[#F2F4F3] p-0.5 rounded-[8px] shrink-0">
                      {(
                        [
                          { id: "sprint", label: "Score" },
                          { id: "reliability", label: "Streak" },
                        ] as const
                      ).map((tab) => (
                        <button
                          key={tab.id}
                          type="button"
                          onClick={() => setRankingMode(tab.id)}
                          className={cn(
                            "px-2 py-0.5 text-[10.5px] rounded-[6px] cursor-pointer border-none transition-colors",
                            rankingMode === tab.id
                              ? "bg-white text-[#0E4D41] font-bold shadow-xs"
                              : "bg-transparent text-[#63716E] font-semibold hover:text-[#203430]"
                          )}
                        >
                          {tab.label}
                        </button>
                      ))}
                    </div>
                  </div>

                  <div className="bg-[#E4F2D3] px-2.5 py-2 rounded-[10px] flex items-center justify-between gap-2">
                    <p className="text-[11px] text-[#0E4D41] font-medium truncate">
                      {topJunior
                        ? `${topJunior.name} leads junior output (${topJunior.score} pts)`
                        : "Mentorship cohort active"}
                    </p>
                    <button
                      type="button"
                      onClick={() => navigate("/performance")}
                      className="text-[10.5px] font-bold text-[#0E4D41] hover:underline bg-transparent border-none cursor-pointer shrink-0 whitespace-nowrap"
                    >
                      Metrics →
                    </button>
                  </div>

                  <div className="space-y-2 flex-1 overflow-y-auto pr-0.5">
                    {rankedSquad.map((member, idx) => {
                      const rank = idx + 1;
                      return (
                        <div
                          key={member.id}
                          className={cn(
                            "flex items-center justify-between gap-2 p-2.5 rounded-[12px] transition-colors",
                            member.isSelf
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
                                <span className="tabular-nums">{member.tasksDone}</span>
                              </div>
                            </div>
                          </div>

                          <div className="flex items-center gap-1.5 shrink-0">
                            <div className="text-right">
                              <p className="text-[13px] font-bold text-[#203430] tabular-nums leading-none">
                                {member.score}
                                <span className="text-[10px] font-normal text-[#63716E]"> pts</span>
                              </p>
                              <p className="text-[10px] text-[#63716E] flex items-center justify-end gap-0.5 mt-0.5 tabular-nums">
                                <Star className="h-2.5 w-2.5 fill-[#F8C947] text-[#F8C947]" />
                                {member.rating}
                              </p>
                            </div>
                            {!member.isSelf && (
                              <button
                                type="button"
                                onClick={() => handleGiveKudos(member.name)}
                                className="h-7 px-2 rounded-lg bg-white hover:bg-[#E4F2D3] border border-[#DCE2E0] text-[#0E4D41] text-[10.5px] font-semibold flex items-center gap-1 cursor-pointer transition-colors"
                                title={`Send kudos to ${member.name}`}
                              >
                                <ThumbsUp className="h-3 w-3 text-[#35BFA3]" />
                                <span className="tabular-nums">{member.kudosCount}</span>
                              </button>
                            )}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </Card>
              </div>
            </div>

            {/* Bottom Sub-row (448px): 1st-Level Review Queue & Read-Only Junior Snapshot */}
            <Card
              id="senior-queue-card"
              className="p-4 border-none rounded-[16px] bg-white shadow-sm flex flex-col justify-between gap-3 h-auto lg:h-[448px]"
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2.5 flex-wrap">
                  <h3 className="text-[16px] font-semibold text-[#203430]">
                    1st-Level Review & Juniors Log
                  </h3>
                  <div className="flex items-center gap-1 bg-[#F2F4F3] p-1 rounded-[10px]">
                    <button
                      type="button"
                      onClick={() => setActiveBottomTab("review")}
                      className={cn(
                        "px-2.5 py-1 text-[11px] rounded-[8px] transition-colors cursor-pointer border-none whitespace-nowrap",
                        activeBottomTab === "review"
                          ? "bg-white text-[#0E4D41] font-bold shadow-xs"
                          : "bg-transparent text-[#63716E] font-semibold hover:text-[#203430]"
                      )}
                    >
                      1st-Lvl Sign-Off ({pending1stLvl.length})
                    </button>
                    <button
                      type="button"
                      onClick={() => setActiveBottomTab("juniors")}
                      className={cn(
                        "px-2.5 py-1 text-[11px] rounded-[8px] transition-colors cursor-pointer border-none whitespace-nowrap",
                        activeBottomTab === "juniors"
                          ? "bg-white text-[#0E4D41] font-bold shadow-xs"
                          : "bg-transparent text-[#63716E] font-semibold hover:text-[#203430]"
                      )}
                    >
                      Juniors Live Status ({rankedJuniorsOnly.length})
                    </button>
                  </div>
                </div>

                <span className="inline-flex items-center gap-1 text-[10.5px] font-semibold text-[#63716E]">
                  <Eye className="h-3.5 w-3.5 text-[#0E4D41]" />
                  Final approval belongs to Team Lead (Sara Kim)
                </span>
              </div>

              <div className="flex-1 overflow-y-auto pr-0.5 space-y-2">
                {activeBottomTab === "review" ? (
                  juniorSubmissions.length === 0 ? (
                    <div className="py-10 text-center border border-dashed border-[#E5E6E6] rounded-xl bg-[#F7F7F7]/40 flex flex-col items-center justify-center gap-1.5">
                      <CheckCircle2 className="h-7 w-7 text-[#0E4D41]" />
                      <p className="text-[12.5px] font-bold text-[#203430]">
                        No junior submissions queued
                      </p>
                      <p className="text-[11px] text-[#63716E]">
                        Weekly deliverables and timesheets awaiting 1st-level sign-off will appear here.
                      </p>
                    </div>
                  ) : (
                    <>
                      {/* Mobile Structured Junior Submission Cards */}
                      <div className="sm:hidden space-y-3">
                        {juniorSubmissions.map((item) => {
                          const statusTone =
                            item.stage === "Forwarded to Lead"
                              ? "teal"
                              : item.stage === "Awaiting 1st-Lvl"
                                ? "sage"
                                : "amber";
                          return (
                            <MobileEmployeeCard
                              key={`mob-sr-sub-${item.id}`}
                              eyebrow={item.role || "Junior"}
                              status={{ label: item.stage, tone: statusTone }}
                              title={item.name}
                              subtitle={`${item.week} · ${item.hours}`}
                              metaLine={item.deliverable}
                              chips={[
                                { label: item.hours, tone: "sage" },
                                { label: item.week, tone: "neutral" },
                              ]}
                              avatarSrc={item.avatar}
                              avatarAlt={item.name}
                              avatarFallback={item.name}
                              specs={[
                                { label: "Role", value: item.role },
                                { label: "Week", value: item.week },
                                { label: "Logged Hours", value: item.hours },
                                { label: "Deliverable", value: item.deliverable, fullWidth: true },
                              ]}
                              actionsSlot={
                                item.stage === "Awaiting 1st-Lvl" ? (
                                  <>
                                    <button
                                      type="button"
                                      onClick={() => handleFlagSubmission(item)}
                                      className="h-9 px-3.5 rounded-xl bg-white hover:bg-[#F7F9F8] text-[#203430] border border-[#DCE2E0] text-xs font-semibold cursor-pointer"
                                    >
                                      Flag
                                    </button>
                                    <button
                                      type="button"
                                      onClick={() => handleForwardToLead(item)}
                                      className="h-9 px-3.5 rounded-xl bg-[#0E4D41] hover:bg-[#0B3C32] text-white text-xs font-semibold border-none cursor-pointer"
                                    >
                                      Verify → Lead
                                    </button>
                                  </>
                                ) : undefined
                              }
                            />
                          );
                        })}
                      </div>

                      {/* Desktop rows */}
                      <div className="hidden sm:block space-y-2">
                        {juniorSubmissions.map((item) => (
                          <div
                            key={item.id}
                            className={cn(
                              "flex flex-row items-center justify-between gap-2.5 p-3 rounded-xl border",
                              item.stage === "Awaiting 1st-Lvl"
                                ? "bg-[#F8FCF3] border-[#E4F2D3]"
                                : "bg-[#F7F7F7] border-[#EBECEB]"
                            )}
                          >
                            <div className="flex items-center gap-2.5 min-w-0">
                              <img
                                src={item.avatar}
                                alt={item.name}
                                className="h-8 w-8 rounded-full object-cover shrink-0"
                              />
                              <div className="min-w-0">
                                <div className="flex items-center gap-1.5 flex-wrap">
                                  <p className="text-[12.5px] font-bold text-[#203430] truncate">
                                    {item.name}
                                  </p>
                                  <span className="text-[10px] font-semibold text-[#0E4D41] bg-white px-1.5 py-0.5 rounded-[6px] border border-[#DCE2E0] tabular-nums">
                                    {item.hours} · {item.week}
                                  </span>
                                </div>
                                <p className="text-[11px] text-[#63716E] truncate">
                                  {item.deliverable}
                                </p>
                              </div>
                            </div>

                            {item.stage === "Awaiting 1st-Lvl" ? (
                              <div className="flex items-center gap-1.5 shrink-0">
                                <button
                                  type="button"
                                  onClick={() => handleForwardToLead(item)}
                                  className="h-8 px-3 rounded-lg bg-[#0E4D41] hover:bg-[#0B3C32] text-white text-[11px] font-semibold border-none cursor-pointer transition-colors whitespace-nowrap"
                                >
                                  Verify → Lead
                                </button>
                                <button
                                  type="button"
                                  onClick={() => handleFlagSubmission(item)}
                                  className="h-8 px-2.5 rounded-lg bg-white hover:bg-[#F7F9F8] text-[#203430] border border-[#DCE2E0] text-[11px] font-semibold cursor-pointer transition-colors whitespace-nowrap"
                                >
                                  Flag
                                </button>
                              </div>
                            ) : (
                              <span
                                className={cn(
                                  "inline-flex items-center justify-center px-2.5 py-1 rounded-lg text-[10.5px] font-semibold whitespace-nowrap shrink-0",
                                  item.stage === "Forwarded to Lead"
                                    ? "bg-[#35BFA3] text-white"
                                    : "bg-amber-100 text-amber-800"
                                )}
                              >
                                {item.stage}
                              </span>
                            )}
                          </div>
                        ))}
                      </div>
                    </>
                  )
                ) : (
                  rankedJuniorsOnly.length === 0 ? (
                    <div className="py-10 text-center border border-dashed border-[#E5E6E6] rounded-xl bg-[#F7F7F7]/40 flex flex-col items-center justify-center gap-1.5">
                      <CheckCircle2 className="h-7 w-7 text-[#63716E]/60" />
                      <p className="text-[12.5px] font-bold text-[#203430]">
                        No assigned juniors found
                      </p>
                      <p className="text-[11px] text-[#63716E]">
                        Mentored team members will appear here once assigned to your squad.
                      </p>
                    </div>
                  ) : (
                    <>
                      {/* Mobile Structured Junior Roster Cards */}
                      <div className="sm:hidden space-y-3">
                        {rankedJuniorsOnly.map((m) => {
                          const juniorLeave = juniorLeavesViewOnly.find(
                            (l) => l.name.toLowerCase() === m.name.toLowerCase() && l.status === "Pending"
                          );
                          const statusTone =
                            m.todayStatus === "On-Time"
                              ? "teal"
                              : m.todayStatus === "Late"
                                ? "amber"
                                : "muted";
                          return (
                            <MobileEmployeeCard
                              key={`mob-sr-jr-${m.id}`}
                              eyebrow={m.role}
                              status={{ label: m.todayStatus, tone: statusTone }}
                              title={m.name}
                              subtitle={[m.dept, m.model].filter(Boolean).join(" · ") || m.model}
                              metaLine={`In ${m.checkIn} – ${m.checkOut}`}
                              chips={[
                                { label: m.id, tone: "neutral" },
                                { label: m.model, tone: "sage" },
                                ...(juniorLeave ? [{ label: "Pending Leave", tone: "amber" as const }] : []),
                              ]}
                              avatarSrc={m.avatar}
                              avatarAlt={m.name}
                              avatarFallback={m.name}
                              onCardClick={() => navigate(`/employees/${m.id}`)}
                              specs={[
                                { label: "Work Model", value: m.model },
                                { label: "Check In / Out", value: `${m.checkIn} – ${m.checkOut}` },
                                ...(juniorLeave
                                  ? [{ label: "Pending Leave", value: `${juniorLeave.type} (${juniorLeave.period})`, fullWidth: true }]
                                  : []),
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

                      {/* Desktop rows */}
                      <div className="hidden sm:block space-y-2.5">
                        {rankedJuniorsOnly.map((m) => {
                          const juniorLeave = juniorLeavesViewOnly.find(
                            (l) => l.name.toLowerCase() === m.name.toLowerCase() && l.status === "Pending"
                          );
                          return (
                            <div
                              key={m.id}
                              className="p-3 rounded-xl bg-[#F7F7F7] flex flex-row items-center justify-between gap-2"
                            >
                              <div className="flex items-center gap-2.5 min-w-0">
                                <img
                                  src={m.avatar}
                                  alt={m.name}
                                  className="h-8 w-8 rounded-full object-cover shrink-0"
                                />
                                <div className="min-w-0">
                                  <p className="text-[12.5px] font-bold text-[#203430] truncate">
                                    {m.name} · {m.role}
                                  </p>
                                  <p className="text-[11px] text-[#63716E] truncate tabular-nums">
                                    {m.model} · Check-in {m.checkIn} – {m.checkOut}
                                    {juniorLeave ? ` · Pending ${juniorLeave.type} (${juniorLeave.period})` : ""}
                                  </p>
                                </div>
                              </div>

                              <div className="flex items-center gap-2 shrink-0">
                                <span
                                  className={cn(
                                    "inline-flex items-center justify-center px-2 py-0.5 rounded-[7px] text-[10.5px] font-semibold whitespace-nowrap",
                                    m.todayStatus === "On-Time"
                                      ? "bg-[#35BFA3] text-white"
                                      : m.todayStatus === "Late"
                                        ? "bg-[#E4F2D3] text-[#0E4D41]"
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
                                  View Profile
                                </button>
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    </>
                  )
                )}
              </div>
            </Card>
          </div>

          {/* Right Column (4 cols, 1214px desktop stack) */}
          <div className="lg:col-span-4 flex flex-col gap-5 h-auto lg:h-[1214px]">
            {/* Card 1: Junior Hours & Velocity (300px) */}
            <Card className="p-4 border-none rounded-[16px] bg-white shadow-sm flex flex-col justify-between h-auto lg:h-[300px]">
              <div className="flex items-center justify-between">
                <h3 className="text-[16px] font-semibold text-[#203430]">
                  Junior Output Velocity
                </h3>
                <TeamHubDatePicker
                  mode="hybrid"
                  label={velocityTimeframe}
                  presets={["This Week", "Last 30 Days"]}
                  onPresetSelect={(p) => setVelocityTimeframe(p)}
                  onChange={({ label: l }) => setVelocityTimeframe(l)}
                  icon={false}
                  buttonClassName="text-[12px] px-3 py-1.5 font-medium"
                />
              </div>

              <div>
                <span className="text-[24px] font-semibold text-[#203430] tabular-nums">
                  {juniorAvgScore}%
                </span>
                <div className="flex items-center gap-1.5 mt-0.5">
                  <span className="bg-[#E4F2D3] text-[#0E4D41] text-[11px] font-medium px-1.5 py-0.5 rounded-[8px] flex items-center gap-0.5">
                    <ArrowUpRight className="h-3 w-3 text-[#35BFA3]" /> +5.1%
                  </span>
                  <span className="text-[11px] text-[#63716E]">
                    Mentored sprint completion rate
                  </span>
                </div>
              </div>

              <div className="h-[150px] w-full relative pt-2 outline-none">
                <ResponsiveContainer width="100%" height="100%">
                  <AreaChart
                    data={getJuniorHoursSeries(velocityTimeframe)}
                    margin={{ top: 20, right: 10, left: -20, bottom: 0 }}
                  >
                    <defs>
                      <linearGradient id="srVelGrad" x1="0" y1="0" x2="0" y2="1">
                        <stop offset="5%" stopColor="#35BFA3" stopOpacity={0.28} />
                        <stop offset="95%" stopColor="#E4F2D3" stopOpacity={0} />
                      </linearGradient>
                    </defs>
                    <YAxis
                      domain={[60, 100]}
                      ticks={[60, 75, 90, 100]}
                      axisLine={false}
                      tickLine={false}
                      tick={{ fontSize: 9, fill: "#63716E" }}
                      tickFormatter={(v) => `${v}%`}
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
                      fill="url(#srVelGrad)"
                    />
                  </AreaChart>
                </ResponsiveContainer>
              </div>
            </Card>

            {/* Card 2: Senior Tasks & Mentorship Checklist (426px) */}
            <Card className="p-4 border-none rounded-[16px] bg-white shadow-sm flex flex-col h-auto lg:h-[426px]">
              <div className="flex items-center justify-between mb-3 shrink-0">
                <div className="flex items-center gap-2">
                  <h3 className="text-[16px] font-semibold text-[#203430]">
                    My Mentorship Tasks
                  </h3>
                  <span className="text-[11px] text-[#63716E] tabular-nums">
                    ({tasks.filter((t) => !t.completed).length} open)
                  </span>
                </div>
                <div className="flex items-center gap-1 relative">
                  <button
                    type="button"
                    onClick={handleOpenAddSeniorTask}
                    className="inline-flex items-center gap-1 text-[11px] bg-white hover:bg-[#F7F9F8] text-[#203430] border border-[#DCE2E0] font-semibold px-2.5 py-1 rounded-[8px] cursor-pointer transition-colors whitespace-nowrap"
                  >
                    <Plus className="h-3 w-3 text-[#0E4D41]" />
                    Add Task
                  </button>
                  <CardActionMenu
                    open={activeMenu === "srTasksMenu"}
                    onOpenChange={(next) => setActiveMenu(next ? "srTasksMenu" : null)}
                    title="Senior Tasks"
                    subtitle="Checklist options"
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
                            `db_senior_tasks_${selfId}`,
                            JSON.stringify(remaining)
                          );
                          showToast("Cleared completed tasks");
                        },
                      },
                      {
                        label: "Reset Default Tasks",
                        icon: <RotateCcw className="h-4 w-4" />,
                        onClick: () => {
                          setTasks(DEFAULT_SENIOR_TASKS);
                          localStorage.setItem(
                            `db_senior_tasks_${selfId}`,
                            JSON.stringify(DEFAULT_SENIOR_TASKS)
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

            {/* Card 3: My Focus & Mentorship Capacity (448px) */}
            <Card className="p-4 border-none rounded-[16px] bg-white shadow-sm flex flex-col justify-between gap-3 h-auto lg:h-[448px]">
              <div className="space-y-2.5">
                <div className="flex items-center justify-between">
                  <h3 className="text-[16px] font-semibold text-[#203430]">
                    My Time & Mentorship Split
                  </h3>
                  <span className="text-[11px] font-semibold text-[#0E4D41] tabular-nums">
                    38.5 / 40 hrs
                  </span>
                </div>

                <div className="h-2.5 w-full flex bg-[#F7F7F7] rounded-full overflow-hidden">
                  <div className="h-full bg-[#0E4D41]" style={{ width: "60%" }} />
                  <div className="h-full bg-[#35BFA3]" style={{ width: "24%" }} />
                  <div className="h-full bg-[#E4F2D3]" style={{ width: "16%" }} />
                </div>

                <div className="grid grid-cols-3 gap-2 pt-0.5 text-[11px]">
                  <div>
                    <p className="text-[#63716E] flex items-center gap-1">
                      <span className="h-2 w-2 rounded-full bg-[#0E4D41]" /> Core Ops
                    </p>
                    <p className="font-bold text-[#203430] tabular-nums pl-3">60% · 23h</p>
                  </div>
                  <div>
                    <p className="text-[#63716E] flex items-center gap-1">
                      <span className="h-2 w-2 rounded-full bg-[#35BFA3]" /> Reviews
                    </p>
                    <p className="font-bold text-[#203430] tabular-nums pl-3">24% · 9.5h</p>
                  </div>
                  <div>
                    <p className="text-[#63716E] flex items-center gap-1">
                      <span className="h-2 w-2 rounded-full bg-[#E4F2D3] border border-[#cfe4b7]" /> Pairing
                    </p>
                    <p className="font-bold text-[#203430] tabular-nums pl-3">16% · 6h</p>
                  </div>
                </div>
              </div>

              <div className="border-t border-[#EBECEB] pt-3 flex-1 flex flex-col justify-between gap-2 min-h-0">
                <h4 className="text-[13px] font-bold text-[#203430]">
                  Quick Workspace Shortcuts
                </h4>
                <div className="space-y-2">
                  {[
                    {
                      title: "View Junior Attendance Logs",
                      sub: "Read-only punch records for Ethan, Kelvin & Jacob",
                      cta: "Attendance",
                      onClick: () => navigate("/attendance"),
                    },
                    {
                      title: "Squad Performance & Appraisals",
                      sub: "Track ratings and peer reviews for assigned juniors",
                      cta: "Performance",
                      onClick: () => navigate("/performance"),
                    },
                    {
                      title: "Check Escalated Leave Calendar",
                      sub: "View upcoming team PTO dates (Sara Kim approves)",
                      cta: "Leave View",
                      onClick: () => navigate("/leave"),
                    },
                  ].map((s) => (
                    <div
                      key={s.title}
                      className="p-2.5 rounded-xl bg-[#F7F7F7] flex items-center justify-between gap-2"
                    >
                      <div className="min-w-0">
                        <p className="text-[12px] font-semibold text-[#203430] truncate">
                          {s.title}
                        </p>
                        <p className="text-[10.5px] text-[#63716E] truncate">{s.sub}</p>
                      </div>
                      <button
                        type="button"
                        onClick={s.onClick}
                        className="px-2.5 py-1 rounded-lg bg-white hover:bg-[#E4F2D3] border border-[#DCE2E0] text-[#0E4D41] text-[10.5px] font-semibold cursor-pointer whitespace-nowrap shrink-0"
                      >
                        {s.cta}
                      </button>
                    </div>
                  ))}
                </div>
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
              className="px-2.5 py-1 rounded-lg bg-[#E4F2D3] hover:bg-[#d8ecbe] text-[#0E4D41] text-[11px] font-bold border-none cursor-pointer shrink-0 flex items-center gap-1"
            >
              <RotateCcw className="h-3 w-3" />
              <span>Undo</span>
            </button>
          )}
        </div>
      )}

      <MobileQuickActionBar actions={mobileQuickActions} />
    </AppLayout>
  );
}
