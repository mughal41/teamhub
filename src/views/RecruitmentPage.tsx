import * as React from "react";
import { useNavigate } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { AppLayout } from "../components/layout/AppLayout";
import { TeamHubIcon } from "../components/ui/TeamHubLogo";
import { CardActionMenu } from "../components/ui/CardActionMenu";
import { MobileEmployeeCard } from "../components/ui/MobileEmployeeCard";
import { StatSummaryCard, TopStatScope } from "../components/ui/LayoutAddons";
import { useTopStatVariant } from "../lib/topStatConfig";
import {
  ChevronLeft,
  ChevronRight,
  Filter,
  Search,
  ChevronDown,
  ArrowUpDown,
  Briefcase,
  Monitor,
  Users,
  UsersRound,
  X,
  FileText,
  MessageSquare,
  UserCheck,
  Facebook,
  Twitter,
  Instagram,
  Youtube,
  Linkedin,
  CalendarDays,
  ArrowRight,
  Clock,
  Check,
  Mail,
  MapPin,
  Plus,
} from "lucide-react";
import {
  BarChart,
  Bar,
  XAxis,
  YAxis,
  CartesianGrid,
  LabelList,
  Tooltip,
  ResponsiveContainer,
  Area,
  AreaChart,
  Cell,
} from "recharts";
import { cn } from "@/src/lib/utils";
import {
  Candidate,
  JobVacancy,
  getCollection,
  saveCollection,
  initialCandidates,
  initialJobs,
  generateInitialsAvatarDataUri,
} from "../lib/db";
import { useAuth } from "../context/AuthContext";
import { can, canAccessNav } from "../lib/rbac";
import {
  fetchApplications,
  fetchInterviews,
  fetchJobOpenings,
  moveApplicationStage,
  scheduleInterview,
  type ApplicationDTO,
} from "../api/hiringReviews";
import { queryKeys } from "../api/queryKeys";
import { queryClient } from "../api/queryClient";
import { useFeatureFlags } from "../lib/featureFlags";
import {
  ScheduleEventItem,
  getCompanyUpcomingMilestones,
  sortUpcomingScheduleEvents,
} from "../lib/scheduleMilestones";

const RECRUITMENT_MONTHS = [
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

const SHORT_MONTHS = [
  "Jan",
  "Feb",
  "Mar",
  "Apr",
  "May",
  "Jun",
  "Jul",
  "Aug",
  "Sep",
  "Oct",
  "Nov",
  "Dec",
];

const STAGE_LABELS: Record<number, string> = {
  1: "Application Received",
  2: "Interview Scheduled",
  3: "Final Interview",
  4: "Test Completed",
  5: "Hired",
};

type SortColumn = "name" | "job" | "date" | "employment" | "stage";

function parseCandidateDate(dateStr?: string): { day: number; monthIdx: number; year: number; timestamp: number } | null {
  if (!dateStr) return null;
  const parts = String(dateStr).trim().split(/\s+/);
  if (parts.length < 3) return null;
  const day = parseInt(parts[0], 10);
  const monShort = parts[1].slice(0, 3).toLowerCase();
  const monthIdx = SHORT_MONTHS.findIndex((m) => m.toLowerCase() === monShort);
  const year = parseInt(parts[2], 10);
  if (Number.isNaN(day) || monthIdx < 0 || Number.isNaN(year)) return null;
  return {
    day,
    monthIdx,
    year,
    timestamp: new Date(year, monthIdx, day).getTime(),
  };
}

function normalizeSourceLabel(rawSource?: string): string {
  const s = (rawSource || "").trim().toLowerCase();
  if (!s || s.includes("portal") || s.includes("indeed") || s.includes("glassdoor")) {
    return "Job Portal";
  }
  if (s.includes("website") || s.includes("career") || s.includes("company")) {
    return "Company Website";
  }
  if (s.includes("referral") || s.includes("employee")) {
    return "Employee Referral";
  }
  if (s.includes("linkedin") || s.includes("social")) {
    return "Social Media (LinkedIn)";
  }
  return "Job Portal";
}

function CustomDeptTick(props: {
  x?: number;
  y?: number;
  payload?: { value: string };
  selectedDept?: string | null;
}) {
  const { x = 0, y = 0, payload, selectedDept } = props;
  const label = payload?.value || "";
  const words = label.split(" ");
  let lines: string[] = [label];
  if (words.length >= 2) {
    const mid = Math.ceil(words.length / 2);
    lines = [words.slice(0, mid).join(" "), words.slice(mid).join(" ")];
  }
  const isSelected = selectedDept && selectedDept.toLowerCase() === label.toLowerCase();

  return (
    <g transform={`translate(${x},${y})`}>
      <text
        x={0}
        y={0}
        dy={11}
        textAnchor="middle"
        fill={isSelected ? "#0E4D41" : "#63716E"}
        fontSize={8.5}
        fontWeight={isSelected ? 700 : 500}
      >
        {lines.map((line, i) => (
          <tspan key={i} x={0} dy={i === 0 ? 11 : 10}>
            {line}
          </tspan>
        ))}
      </text>
    </g>
  );
}

function formatShortCandidateDate(iso?: string | null): string {
  if (!iso) return "01 Jun 2026";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "01 Jun 2026";
  const day = String(d.getUTCDate()).padStart(2, "0");
  const mon = SHORT_MONTHS[d.getUTCMonth()] || "Jun";
  const year = d.getUTCFullYear();
  return `${day} ${mon} ${year}`;
}

function backendStageToStep(stage: ApplicationDTO["stage"]): 1 | 2 | 3 | 4 | 5 {
  switch (stage) {
    case "applied":
      return 1;
    case "screening":
      return 2;
    case "interview":
      return 3;
    case "offer":
      return 4;
    case "hired":
      return 5;
    default:
      return 1;
  }
}

function stepToBackendStage(step: 1 | 2 | 3 | 4 | 5): ApplicationDTO["stage"] {
  switch (step) {
    case 1:
      return "applied";
    case 2:
      return "screening";
    case 3:
      return "interview";
    case 4:
      return "offer";
    case 5:
      return "hired";
  }
}

export default function RecruitmentPage() {
  const { user, activeOrgId, isApiMode, hasCapability } = useAuth();
  const orgId = activeOrgId ?? "";
  const actorId = user?.id ?? "";
  const navigate = useNavigate();
  const flags = useFeatureFlags();
  const recruitmentTopVariant = useTopStatVariant("recruitment");

  const canManageRecruitment = isApiMode
    ? hasCapability("recruitment.manage")
    : Boolean(user && canAccessNav(user.roleId, "recruitment") && can(user.roleId, "employees", "full"));

  // Filters & Table State
  const [activeTab, setActiveTab] = React.useState<string>("All");
  const [searchQuery, setSearchQuery] = React.useState<string>("");
  const [selectedDeptFilter, setSelectedDeptFilter] = React.useState<string | null>(null);
  const [selectedSourceFilter, setSelectedSourceFilter] = React.useState<string | null>(null);
  const [selectedVacancyTitle, setSelectedVacancyTitle] = React.useState<string | null>(null);
  const [sortConfig, setSortConfig] = React.useState<{ key: SortColumn; dir: "asc" | "desc" }>({
    key: "date",
    dir: "desc",
  });
  const [selectedCandidateIds, setSelectedCandidateIds] = React.useState<string[]>([]);
  const [pageSize, setPageSize] = React.useState<number>(7);
  const [currentPage, setCurrentPage] = React.useState<number>(1);
  const [isPageSizeOpen, setIsPageSizeOpen] = React.useState<boolean>(false);

  // Vacancy Filter Popover State
  const [isVacancyFilterOpen, setIsVacancyFilterOpen] = React.useState<boolean>(false);
  const [vacancyModelFilter, setVacancyModelFilter] = React.useState<string>("All");
  const [vacancyTypeFilter, setVacancyTypeFilter] = React.useState<string>("All");
  const [showAllVacancies, setShowAllVacancies] = React.useState<boolean>(false);
  const vacancyFilterRef = React.useRef<HTMLDivElement>(null);

  // Application Chart Range State
  const [appRange, setAppRange] = React.useState<"Last 6 Months" | "Jul – Dec" | "Last 12 Months">(
    "Last 6 Months"
  );
  const [isAppRangeOpen, setIsAppRangeOpen] = React.useState<boolean>(false);
  const appRangeRef = React.useRef<HTMLDivElement>(null);

  // Schedules State
  const [scheduleMonth, setScheduleMonth] = React.useState<number>(5); // June (0-indexed)
  const [selectedScheduleDay, setSelectedScheduleDay] = React.useState<number>(20);
  const [weekStartDay, setWeekStartDay] = React.useState<number>(17);
  const [scheduleCardTab, setScheduleCardTab] = React.useState<"schedule" | "upcoming">("schedule");
  const [activeCardMenu, setActiveCardMenu] = React.useState<"dept" | "resources" | "schedules" | null>(
    null
  );

  // Interactive Detail Modals
  const [inspectCandidate, setInspectCandidate] = React.useState<Candidate | null>(null);
  const [inspectEvent, setInspectEvent] = React.useState<ScheduleEventItem | null>(null);
  const [isScheduleModalOpen, setIsScheduleModalOpen] = React.useState<boolean>(false);
  const [newSchedTitle, setNewSchedTitle] = React.useState<string>("");
  const [newSchedCandidate, setNewSchedCandidate] = React.useState<string>("");
  const [newSchedRole, setNewSchedRole] = React.useState<string>("");
  const [newSchedTime, setNewSchedTime] = React.useState<string>("01:00 PM");
  const [newSchedDay, setNewSchedDay] = React.useState<number>(20);
  const [schedApplicationId, setSchedApplicationId] = React.useState<string>("");
  const syncedSchedDateRef = React.useRef(false);

  const jobsQuery = useQuery({
    queryKey: queryKeys.recruitmentJobs(orgId, actorId),
    queryFn: () => fetchJobOpenings(orgId),
    enabled: Boolean(isApiMode && orgId && actorId),
  });

  const applicationsQuery = useQuery({
    queryKey: queryKeys.recruitmentApplications(orgId, actorId),
    queryFn: () => fetchApplications(orgId),
    enabled: Boolean(isApiMode && orgId && actorId),
  });

  const interviewsQuery = useQuery({
    queryKey: queryKeys.recruitmentInterviews(orgId, actorId),
    queryFn: () => fetchInterviews(orgId),
    enabled: Boolean(isApiMode && orgId && actorId),
  });

  // Live Collections (demo fallback only when VITE_DEMO_MODE=true)
  const [demoApplicantListStore, setDemoApplicantListStoreState] = React.useState<Candidate[]>(() =>
    isApiMode ? [] : getCollection<Candidate[]>("db_candidates", initialCandidates)
  );
  const [demoJobsList, setDemoJobsListState] = React.useState<JobVacancy[]>(() =>
    isApiMode ? [] : getCollection<JobVacancy[]>("db_jobs", initialJobs)
  );
  const [schedulesStore, setSchedulesStoreState] = React.useState<any[]>(() =>
    isApiMode ? [] : getCollection<any[]>("db_schedules", [])
  );
  const [calendarEventsV2, setCalendarEventsV2] = React.useState<any[]>(() =>
    isApiMode ? [] : getCollection<any[]>("db_schedules_v2", [])
  );

  const liveJobs = React.useMemo<JobVacancy[]>(
    () =>
      (jobsQuery.data?.items ?? []).map((j, idx) => ({
        id: j.id,
        title: j.title,
        dept: j.department_name || "General",
        type:
          j.employment_type === "part_time"
            ? "Part-Time"
            : j.employment_type === "contract"
              ? "Contract"
              : j.employment_type === "intern"
                ? "Internship"
                : "Full-Time",
        model:
          j.work_model === "remote"
            ? "Remote"
            : j.work_model === "onsite"
              ? "On-Site"
              : "Hybrid",
        applicants: `${j.applicant_count ?? 0} Applicants`,
        color: idx % 2 === 0 ? "#0E4D41" : "#35BFA3",
      })),
    [jobsQuery.data]
  );

  const liveCandidates = React.useMemo<Candidate[]>(
    () =>
      (applicationsQuery.data?.items ?? []).map((app) => ({
        id: app.id,
        name: app.full_name,
        email: app.email,
        phone: app.phone || "",
        job: app.job_title,
        subJob: app.offer_job_title || app.job_title,
        dept: app.department_name || "General",
        date: formatShortCandidateDate(app.applied_at),
        type:
          app.offer_employment_type === "part_time"
            ? "Part-Time"
            : app.offer_employment_type === "contract"
              ? "Contract"
              : app.offer_employment_type === "intern"
                ? "Internship"
                : "Full-Time",
        model:
          app.offer_work_model === "remote"
            ? "Remote"
            : app.offer_work_model === "onsite"
              ? "On-Site"
              : "Hybrid",
        stage: backendStageToStep(app.stage),
        avatar: generateInitialsAvatarDataUri(app.full_name),
        source: app.source || "Direct",
        acceptedSalary: app.offered_salary ? Number(app.offered_salary) : undefined,
        currency: app.offered_currency || "USD",
        location: app.location || "",
        onboardedEmployeeId: app.onboarded_employee_id ?? undefined,
      })),
    [applicationsQuery.data]
  );

  const applicantListStore = isApiMode ? liveCandidates : demoApplicantListStore;
  const jobsList = isApiMode ? liveJobs : demoJobsList;

  const setApplicantListStore = (update: Candidate[] | ((prev: Candidate[]) => Candidate[])) => {
    if (isApiMode) return;
    if (typeof update === "function") {
      setDemoApplicantListStoreState((prev) => {
        const next = update(prev);
        saveCollection("db_candidates", next);
        return next;
      });
    } else {
      saveCollection("db_candidates", update);
      setDemoApplicantListStoreState(update);
    }
  };

  React.useEffect(() => {
    if (!isApiMode || syncedSchedDateRef.current) return;
    const first = interviewsQuery.data?.items?.[0];
    if (first?.starts_at) {
      const dt = new Date(first.starts_at);
      if (!Number.isNaN(dt.getTime())) {
        const d = dt.getDate();
        setScheduleMonth(dt.getMonth());
        setSelectedScheduleDay(d);
        setWeekStartDay(Math.max(1, d - 2));
        setNewSchedDay(d);
        syncedSchedDateRef.current = true;
      }
    }
  }, [isApiMode, interviewsQuery.data]);

  React.useEffect(() => {
    if (isApiMode) return;
    const handleDbUpdate = () => {
      setDemoApplicantListStoreState(getCollection<Candidate[]>("db_candidates", initialCandidates));
      setDemoJobsListState(getCollection<JobVacancy[]>("db_jobs", initialJobs));
      setSchedulesStoreState(getCollection<any[]>("db_schedules", []));
      setCalendarEventsV2(getCollection<any[]>("db_schedules_v2", []));
    };

    window.addEventListener("storage", handleDbUpdate);
    window.addEventListener("db_updated", handleDbUpdate);

    return () => {
      window.removeEventListener("storage", handleDbUpdate);
      window.removeEventListener("db_updated", handleDbUpdate);
    };
  }, []);

  React.useEffect(() => {
    const handleOutside = (e: MouseEvent) => {
      const target = e.target as Node;
      if (vacancyFilterRef.current && !vacancyFilterRef.current.contains(target)) {
        setIsVacancyFilterOpen(false);
      }
      if (appRangeRef.current && !appRangeRef.current.contains(target)) {
        setIsAppRangeOpen(false);
      }
    };
    document.addEventListener("mousedown", handleOutside);
    return () => document.removeEventListener("mousedown", handleOutside);
  }, []);

  // KPI Metrics (Strictly computed from live candidate data)
  const totalApplicants = applicantListStore.length;
  const interviewedCount = applicantListStore.filter((a) => a.stage >= 2 && a.stage !== 5).length;
  const hiredCount = applicantListStore.filter((a) => a.stage === 5).length;
  const unOnboardedHiredCount = applicantListStore.filter(
    (a) => a.stage === 5 && !a.onboardedEmployeeId
  ).length;

  const interviewedPct =
    totalApplicants > 0 ? ((interviewedCount / totalApplicants) * 100).toFixed(1) : "0.0";
  const hiredPct = totalApplicants > 0 ? ((hiredCount / totalApplicants) * 100).toFixed(1) : "0.0";

  // Month-over-Month Growth Calculation (Honest & Non-Fabricated)
  const monthlyGrowthInfo = React.useMemo(() => {
    const parsedDates = applicantListStore
      .map((a) => parseCandidateDate(a.date))
      .filter((d): d is NonNullable<typeof d> => d !== null);

    if (parsedDates.length === 0) {
      return { comparable: false, label: "No data", detail: "No dated submissions" };
    }

    // Find latest active month-year present in dataset
    let latestYear = 2035;
    let latestMonth = 5;
    let maxTs = -1;
    parsedDates.forEach((d) => {
      if (d.timestamp > maxTs) {
        maxTs = d.timestamp;
        latestYear = d.year;
        latestMonth = d.monthIdx;
      }
    });

    const prevMonth = latestMonth === 0 ? 11 : latestMonth - 1;
    const prevYear = latestMonth === 0 ? latestYear - 1 : latestYear;

    const currentMonthCount = parsedDates.filter(
      (d) => d.year === latestYear && d.monthIdx === latestMonth
    ).length;
    const prevMonthCount = parsedDates.filter(
      (d) => d.year === prevYear && d.monthIdx === prevMonth
    ).length;

    if (prevMonthCount > 0) {
      const pct = ((currentMonthCount - prevMonthCount) / prevMonthCount) * 100;
      return {
        comparable: true,
        isPositive: pct >= 0,
        label: `${pct >= 0 ? "+" : ""}${pct.toFixed(1)}%`,
        detail: "vs last month",
      };
    }

    return {
      comparable: false,
      label: `${SHORT_MONTHS[latestMonth]} ${latestYear}`,
      detail: `${currentMonthCount} logged this month`,
    };
  }, [applicantListStore]);

  // Filtered Vacancies
  const filteredJobs = React.useMemo(() => {
    return jobsList.filter((job) => {
      const modelOk = vacancyModelFilter === "All" || job.model === vacancyModelFilter;
      const typeOk = vacancyTypeFilter === "All" || job.type === vacancyTypeFilter;
      return modelOk && typeOk;
    });
  }, [jobsList, vacancyModelFilter, vacancyTypeFilter]);

  const displayedVacancies = showAllVacancies ? filteredJobs : filteredJobs.slice(0, 4);
  const activeVacancyFilters =
    (vacancyModelFilter !== "All" ? 1 : 0) + (vacancyTypeFilter !== "All" ? 1 : 0);

  // Application Trend Series
  const fullYearApplicationData = React.useMemo(() => {
    const counts: Record<string, number> = {};
    SHORT_MONTHS.forEach((m) => {
      counts[m] = 0;
    });

    applicantListStore.forEach((a) => {
      const parsed = parseCandidateDate(a.date);
      if (parsed) {
        const key = SHORT_MONTHS[parsed.monthIdx];
        counts[key] = (counts[key] || 0) + 1;
      }
    });

    return SHORT_MONTHS.map((m) => ({ month: m, count: counts[m] }));
  }, [applicantListStore]);

  const visibleApplicationData = React.useMemo(() => {
    if (appRange === "Last 6 Months") return fullYearApplicationData.slice(0, 6); // Jan–Jun
    if (appRange === "Jul – Dec") return fullYearApplicationData.slice(6, 12);
    return fullYearApplicationData;
  }, [fullYearApplicationData, appRange]);

  // Department Bar Series
  const dynamicDeptData = React.useMemo(() => {
    const departments = [
      { name: "Human Resources", count: 0 },
      { name: "Marketing", count: 0 },
      { name: "Product Design", count: 0 },
      { name: "R&D", count: 0 },
      { name: "Operations", count: 0 },
      { name: "Customer Service", count: 0 },
    ];

    applicantListStore.forEach((a) => {
      const deptName = (a.subJob || a.dept || "").trim();
      const exact = departments.find((d) => d.name.toLowerCase() === deptName.toLowerCase());
      if (exact) {
        exact.count++;
      } else if (deptName) {
        const partial = departments.find(
          (d) =>
            deptName.toLowerCase().includes(d.name.toLowerCase()) ||
            d.name.toLowerCase().includes(deptName.toLowerCase())
        );
        if (partial) partial.count++;
      }
    });

    return departments;
  }, [applicantListStore]);

  const maxDeptCount = React.useMemo(
    () => Math.max(0, ...dynamicDeptData.map((d) => d.count)),
    [dynamicDeptData]
  );

  // Applicant Resources Breakdown (reconciles cleanly with 1 decimal place)
  const dynamicResourcesData = React.useMemo(() => {
    const sources = [
      { label: "Job Portal", count: 0 },
      { label: "Company Website", count: 0 },
      { label: "Employee Referral", count: 0 },
      { label: "Social Media (LinkedIn)", count: 0 },
    ];

    applicantListStore.forEach((a) => {
      const norm = normalizeSourceLabel(a.source);
      const target = sources.find((s) => s.label === norm);
      if (target) target.count++;
    });

    return sources.map((s) => {
      const rawPct = totalApplicants > 0 ? (s.count / totalApplicants) * 100 : 0;
      return {
        label: s.label,
        percentageNum: rawPct,
        percentageLabel: totalApplicants > 0 ? `${rawPct.toFixed(1)}%` : "0.0%",
        val: s.count,
      };
    });
  }, [applicantListStore, totalApplicants]);

  const maxSourceCount = React.useMemo(
    () => Math.max(0, ...dynamicResourcesData.map((r) => r.val)),
    [dynamicResourcesData]
  );

  // Synchronized Recruitment & Operational Schedules
  const recruitmentMilestones = React.useMemo(
    () => getCompanyUpcomingMilestones(user?.name),
    [user?.name]
  );

  const allRecruitmentEvents = React.useMemo<ScheduleEventItem[]>(() => {
    if (isApiMode) {
      return (interviewsQuery.data?.items ?? []).map((iv) => {
        const dt = new Date(iv.starts_at);
        const day = Number.isNaN(dt.getTime()) ? 20 : dt.getDate();
        const month = Number.isNaN(dt.getTime()) ? scheduleMonth : dt.getMonth();
        const time = Number.isNaN(dt.getTime())
          ? "10:00 AM"
          : dt.toLocaleTimeString("en-US", { hour: "2-digit", minute: "2-digit" });
        return {
          id: iv.id,
          day,
          month,
          time,
          title: iv.title,
          category: "Talent Acquisition",
          location: [iv.candidate_name, iv.location || iv.job_title].filter(Boolean).join(" • "),
          users: (iv.participants ?? []).map((p) => generateInitialsAvatarDataUri(p.full_name)),
          kind: "meeting" as const,
        };
      });
    }
    const fromDbSchedules: ScheduleEventItem[] = schedulesStore.map((s, idx) => ({
      id: s.id || `rec-sched-${idx}`,
      day: Number(s.day) || 20,
      month: s.month !== undefined ? Number(s.month) : 5,
      time: s.time || "10:00 AM",
      title: s.title || "Interview Session",
      category: s.category || "Talent Acquisition",
      location: s.location || s.subtitle || "Talent Review",
      users: Array.isArray(s.users) ? s.users : [],
      extra: s.extra,
      kind: (s.kind as ScheduleEventItem["kind"]) || "meeting",
    }));

    const fromCalendarV2: ScheduleEventItem[] = calendarEventsV2
      .filter((ev) => {
        const cat = String(ev.category || "").toLowerCase();
        const title = String(ev.title || "").toLowerCase();
        return (
          cat.includes("talent") ||
          cat.includes("recruit") ||
          title.includes("interview") ||
          title.includes("recruit")
        );
      })
      .map((ev) => ({
        id: `cal-${ev.id}`,
        day: Number(ev.day),
        month: ev.month !== undefined ? Number(ev.month) : 5,
        time: ev.time || "10:00 AM",
        title: ev.title,
        category: ev.category || "Talent Acquisition",
        location: ev.loc || "Meeting Room",
        users: Array.isArray(ev.attendees) ? ev.attendees.map((a: any) => a.avatar).filter(Boolean) : [],
        kind: "meeting" as const,
      }));

    // Merge without duplicates by id/title+day
    const combined: ScheduleEventItem[] = [...fromDbSchedules];
    fromCalendarV2.forEach((ev) => {
      if (
        !combined.some(
          (x) =>
            x.day === ev.day &&
            (x.month ?? 5) === (ev.month ?? 5) &&
            x.title.toLowerCase() === ev.title.toLowerCase()
        )
      ) {
        combined.push(ev);
      }
    });
    recruitmentMilestones.forEach((m) => {
      if (
        !combined.some(
          (x) => x.day === m.day && (x.month ?? 5) === (m.month ?? 5) && x.title === m.title
        )
      ) {
        combined.push(m);
      }
    });
    return combined;
  }, [isApiMode, interviewsQuery.data, scheduleMonth, schedulesStore, calendarEventsV2, recruitmentMilestones]);

  const selectedDayRecruitmentSchedules = React.useMemo(
    () =>
      allRecruitmentEvents.filter(
        (ev) =>
          Number(ev.day) === Number(selectedScheduleDay) &&
          Number(ev.month ?? 5) === scheduleMonth
      ),
    [allRecruitmentEvents, selectedScheduleDay, scheduleMonth]
  );

  const upcomingRecruitmentEvents = React.useMemo(
    () => sortUpcomingScheduleEvents(allRecruitmentEvents),
    [allRecruitmentEvents]
  );

  const visibleWeekDays = React.useMemo(
    () =>
      Array.from({ length: 7 }, (_, i) => {
        const d = weekStartDay + i;
        return d <= 30 ? d : d - 30;
      }),
    [weekStartDay]
  );

  // Filtered + Sorted Applicants
  const filteredApplicants = React.useMemo(() => {
    const query = searchQuery.trim().toLowerCase();

    const matches = applicantListStore.filter((a) => {
      const nameMatch = (a.name || "").toLowerCase();
      const jobMatch = (a.job || "").toLowerCase();
      const emailMatch = (a.email || "").toLowerCase();
      const deptVal = (a.subJob || a.dept || "").toLowerCase();

      const matchesSearch =
        !query || nameMatch.includes(query) || jobMatch.includes(query) || emailMatch.includes(query);

      const matchesTab =
        activeTab === "All" ||
        (activeTab === "Application Received" && a.stage === 1) ||
        (activeTab === "Interview Scheduled" && a.stage === 2) ||
        (activeTab === "Final Interview" && a.stage === 3) ||
        (activeTab === "Test Completed" && a.stage === 4) ||
        (activeTab === "Hired" && a.stage === 5);

      const matchesDept =
        !selectedDeptFilter ||
        deptVal === selectedDeptFilter.toLowerCase() ||
        deptVal.includes(selectedDeptFilter.toLowerCase());

      const matchesSource =
        !selectedSourceFilter || normalizeSourceLabel(a.source) === selectedSourceFilter;

      const matchesVacancy =
        !selectedVacancyTitle ||
        jobMatch.includes(selectedVacancyTitle.toLowerCase()) ||
        selectedVacancyTitle.toLowerCase().includes(jobMatch);

      return matchesSearch && matchesTab && matchesDept && matchesSource && matchesVacancy;
    });

    return [...matches].sort((a, b) => {
      let cmp = 0;
      switch (sortConfig.key) {
        case "name":
          cmp = (a.name || "").localeCompare(b.name || "");
          break;
        case "job":
          cmp = (a.job || "").localeCompare(b.job || "");
          break;
        case "date": {
          const tsA = parseCandidateDate(a.date)?.timestamp || 0;
          const tsB = parseCandidateDate(b.date)?.timestamp || 0;
          cmp = tsA - tsB;
          break;
        }
        case "employment":
          cmp = `${a.type} ${a.model}`.localeCompare(`${b.type} ${b.model}`);
          break;
        case "stage":
          cmp = (a.stage || 1) - (b.stage || 1);
          break;
      }
      return sortConfig.dir === "asc" ? cmp : -cmp;
    });
  }, [
    applicantListStore,
    searchQuery,
    activeTab,
    selectedDeptFilter,
    selectedSourceFilter,
    selectedVacancyTitle,
    sortConfig,
  ]);

  const totalPages = Math.max(1, Math.ceil(filteredApplicants.length / pageSize));
  const safePage = Math.min(currentPage, totalPages);
  const paginatedApplicants = React.useMemo(() => {
    const start = (safePage - 1) * pageSize;
    return filteredApplicants.slice(start, start + pageSize);
  }, [filteredApplicants, safePage, pageSize]);

  React.useEffect(() => {
    setCurrentPage(1);
  }, [activeTab, searchQuery, selectedDeptFilter, selectedSourceFilter, selectedVacancyTitle]);

  const handleSort = (key: SortColumn) => {
    setSortConfig((prev) => ({
      key,
      dir: prev.key === key && prev.dir === "asc" ? "desc" : "asc",
    }));
  };

  const allVisibleSelected =
    paginatedApplicants.length > 0 &&
    paginatedApplicants.every((a) => selectedCandidateIds.includes(a.id));

  const toggleSelectAllVisible = () => {
    if (allVisibleSelected) {
      const visibleIds = new Set(paginatedApplicants.map((a) => a.id));
      setSelectedCandidateIds((prev) => prev.filter((id) => !visibleIds.has(id)));
    } else {
      setSelectedCandidateIds((prev) => {
        const next = new Set(prev);
        paginatedApplicants.forEach((a) => next.add(a.id));
        return Array.from(next);
      });
    }
  };

  const toggleSelectOne = (id: string) => {
    setSelectedCandidateIds((prev) =>
      prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id]
    );
  };

  const handleUpdateStage = async (candidateId: string, newStage: 1 | 2 | 3 | 4 | 5) => {
    if (!canManageRecruitment) return;
    if (isApiMode) {
      const app = (applicationsQuery.data?.items ?? []).find((a) => a.id === candidateId);
      if (!app) return;
      const targetStage = stepToBackendStage(newStage);
      if (app.stage === targetStage) return;
      let ver = app.version;
      if (
        (app.stage === "applied" || app.stage === "screening") &&
        targetStage === "hired"
      ) {
        const offered = await moveApplicationStage(orgId, candidateId, ver, {
          to_stage: "offer",
          reason: "Extended offer before marking hired",
        });
        ver = offered.version;
      }
      await moveApplicationStage(orgId, candidateId, ver, {
        to_stage: targetStage,
        reason: `Stage updated to ${STAGE_LABELS[newStage]}`,
      });
      setInspectCandidate((prev) =>
        prev && prev.id === candidateId ? { ...prev, stage: newStage } : prev
      );
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: queryKeys.recruitmentApplications(orgId, actorId) }),
        queryClient.invalidateQueries({ queryKey: queryKeys.recruitmentJobs(orgId, actorId) }),
      ]);
      return;
    }
    setApplicantListStore((prev) =>
      prev.map((c) => (c.id === candidateId ? { ...c, stage: newStage } : c))
    );
    setInspectCandidate((prev) =>
      prev && prev.id === candidateId ? { ...prev, stage: newStage } : prev
    );
  };

  const handleAddRecruitmentSchedule = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!canManageRecruitment || !newSchedTitle.trim()) return;
    if (isApiMode) {
      const apps = applicationsQuery.data?.items ?? [];
      const candNeedle = newSchedCandidate.trim().toLowerCase();
      const targetApp =
        apps.find((a) => a.id === schedApplicationId) ||
        (candNeedle ? apps.find((a) => a.full_name.toLowerCase().includes(candNeedle)) : undefined) ||
        apps[0];
      if (!targetApp) return;

      const dayNum = Number(newSchedDay) || selectedScheduleDay;
      const now = new Date();
      let hour = 13;
      let minute = 0;
      const m = newSchedTime.trim().match(/^(\d{1,2}):(\d{2})\s*(AM|PM)?$/i);
      if (m) {
        hour = parseInt(m[1], 10);
        minute = parseInt(m[2], 10);
        const ampm = (m[3] || "").toUpperCase();
        if (ampm === "PM" && hour < 12) hour += 12;
        if (ampm === "AM" && hour === 12) hour = 0;
      }
      const startDt = new Date(now.getFullYear(), scheduleMonth, dayNum, hour, minute, 0);
      const endDt = new Date(startDt.getTime() + 60 * 60 * 1000);

      await scheduleInterview(orgId, {
        application_id: targetApp.id,
        title: newSchedTitle.trim(),
        interview_kind: "screen",
        starts_at: startDt.toISOString(),
        ends_at: endDt.toISOString(),
        timezone: Intl.DateTimeFormat().resolvedOptions().timeZone || "UTC",
        location:
          newSchedCandidate.trim() && newSchedRole.trim()
            ? `${newSchedCandidate.trim()} • ${newSchedRole.trim()}`
            : newSchedRole.trim() || "Interview Panel",
      });
      await queryClient.invalidateQueries({
        queryKey: queryKeys.recruitmentInterviews(orgId, actorId),
      });
      setSelectedScheduleDay(dayNum);
      setScheduleCardTab("schedule");
      setNewSchedTitle("");
      setNewSchedCandidate("");
      setNewSchedRole("");
      setSchedApplicationId("");
      setIsScheduleModalOpen(false);
      return;
    }
    const newItem = {
      id: `rec-int-${Date.now()}`,
      day: Number(newSchedDay) || selectedScheduleDay,
      month: scheduleMonth,
      time: newSchedTime.trim() || "01:00 PM",
      title: newSchedTitle.trim(),
      category: "Talent Acquisition",
      location:
        newSchedCandidate.trim() && newSchedRole.trim()
          ? `${newSchedCandidate.trim()} • ${newSchedRole.trim()}`
          : newSchedCandidate.trim() || newSchedRole.trim() || "Interview Panel",
      users: [],
      kind: "meeting",
    };
    const next = [...schedulesStore, newItem];
    saveCollection("db_schedules", next);
    setSchedulesStoreState(next);
    setSelectedScheduleDay(newItem.day);
    setScheduleCardTab("schedule");
    setNewSchedTitle("");
    setNewSchedCandidate("");
    setNewSchedRole("");
    setIsScheduleModalOpen(false);
  };

  const hasAnyActiveTableFilter =
    Boolean(searchQuery.trim()) ||
    activeTab !== "All" ||
    Boolean(selectedDeptFilter) ||
    Boolean(selectedSourceFilter) ||
    Boolean(selectedVacancyTitle);

  const clearAllTableFilters = () => {
    setSearchQuery("");
    setActiveTab("All");
    setSelectedDeptFilter(null);
    setSelectedSourceFilter(null);
    setSelectedVacancyTitle(null);
  };

  return (
    <AppLayout
      title="Recruitment"
      breadcrumbs={[
        { label: "Dashboard", href: "/" },
        { label: "Recruitment" },
      ]}
    >
      <div className="pb-4 sm:pb-0">
        {/* =========================================================================
            OUTER 3-COLUMN FIGMA ARCHITECTURE:
            - Main Workspace (~76%: Columns A 44% + B 32% + bottom full-width Applicants)
            - Dedicated Right Sidebar (~24%: Column C Applicant Resources + Schedules)
            ========================================================================= */}
        <div className="grid grid-cols-1 xl:grid-cols-[minmax(0,765fr)_minmax(244px,235fr)] gap-4 lg:gap-5 items-stretch">
          {/* MAIN WORKSPACE (Columns A + B, then Applicants spanning both) */}
          <div className="min-w-0 flex flex-col gap-4 lg:gap-5">
            {/* UPPER WORKSPACE: Column A (43fr) + Column B (31fr) */}
            <div className="grid grid-cols-1 lg:grid-cols-[minmax(0,43fr)_minmax(0,31fr)] gap-4 lg:gap-5 items-stretch">
              {/* COLUMN A — Recruitment KPIs + Current Vacancies */}
              <div className="min-w-0 flex flex-col gap-4 lg:gap-5">
                {/* KPI GROUP: Total Applicants beside Interviewed & Hired */}
                {recruitmentTopVariant === "header-band" ? (
                  <TopStatScope pageId="recruitment">
                    <div className="grid grid-cols-1 sm:grid-cols-[minmax(0,0.86fr)_minmax(0,1.14fr)] gap-3.5 items-stretch">
                      <StatSummaryCard
                        tone="sage"
                        label="Total Applicants"
                        value={totalApplicants}
                        unit="Candidates"
                        badge={monthlyGrowthInfo.label}
                        badgeTone={
                          monthlyGrowthInfo.comparable
                            ? monthlyGrowthInfo.isPositive
                              ? "positive"
                              : "neutral"
                            : "neutral"
                        }
                        badgeNote={monthlyGrowthInfo.detail}
                        summary="View all pipeline candidates"
                        onClick={() => setActiveTab("All")}
                        className="min-h-[184px]"
                      />

                      <div className="flex flex-col gap-3.5 h-full">
                        <StatSummaryCard
                          tone="teal"
                          label="Interviewed"
                          value={interviewedCount}
                          unit="Candidates"
                          badge={`${interviewedPct}%`}
                          badgeTone="positive"
                          badgeNote="of applicants"
                          onClick={() => setActiveTab("Interview Scheduled")}
                          className="flex-1 min-h-[86px] sm:min-h-0"
                        />
                        <StatSummaryCard
                          tone="forest"
                          label="Hired"
                          value={hiredCount}
                          unit="Candidates"
                          badge={`${hiredPct}%`}
                          badgeTone="positive"
                          badgeNote="of applicants"
                          onClick={() => setActiveTab("Hired")}
                          className="flex-1 min-h-[86px] sm:min-h-0"
                        />
                      </div>
                    </div>
                  </TopStatScope>
                ) : (
                <div className="grid grid-cols-1 sm:grid-cols-[minmax(0,0.86fr)_minmax(0,1.14fr)] gap-3.5 items-stretch">
                  {/* 1. Total Applicants Card (Sage-Green Vertical Highlight) */}
                  <button
                    type="button"
                    onClick={() => setActiveTab("All")}
                    className="relative overflow-hidden rounded-[16px] bg-[#E4F2D3] border border-[#D4E6BE] p-4 sm:p-5 text-left flex flex-col justify-between min-h-[184px] cursor-pointer hover:border-[#35BFA3]/60 transition-colors"
                  >
                    {/* Subtle Brand Motif */}
                    <TeamHubIcon
                      size={148}
                      color="#0E4D41"
                      className="absolute -top-4 -right-5 opacity-[0.06] pointer-events-none select-none rotate-12"
                    />

                    <div className="relative z-10 h-11 w-11 rounded-full bg-[#0E4D41] flex items-center justify-center text-white shrink-0">
                      <FileText className="h-5 w-5 text-white" />
                    </div>

                    <div className="relative z-10 mt-6">
                      <div className="flex items-center gap-2.5 flex-wrap">
                        <span className="text-[36px] xl:text-[42px] font-bold text-[#203430] leading-none tracking-[-0.03em] tabular-nums">
                          {totalApplicants}
                        </span>
                        <div className="flex flex-col items-start leading-tight">
                          <span
                            className={cn(
                              "inline-flex items-center px-2 py-0.5 rounded-full text-[10px] font-bold whitespace-nowrap",
                              monthlyGrowthInfo.comparable
                                ? monthlyGrowthInfo.isPositive
                                  ? "bg-[#35BFA3] text-white"
                                  : "bg-[#0E4D41] text-white"
                                : "bg-white/75 text-[#0E4D41]"
                            )}
                          >
                            {monthlyGrowthInfo.label}
                          </span>
                          <span className="text-[10.5px] text-[#4B5E59] mt-0.5 whitespace-nowrap">
                            {monthlyGrowthInfo.detail}
                          </span>
                        </div>
                      </div>
                      <p className="text-[12.5px] font-medium text-[#4B5E59] mt-2">
                        Total Applicants
                      </p>
                    </div>
                  </button>

                  {/* 2 & 3. Interviewed & Hired Cards Vertically Stacked */}
                  <div className="flex flex-col gap-3.5 h-full">
                    {/* Interviewed Card */}
                    <button
                      type="button"
                      onClick={() => setActiveTab("Interview Scheduled")}
                      className="flex-1 bg-white rounded-[16px] border border-[#EBECEB] p-3.5 shadow-2xs flex items-center justify-between gap-2 text-left cursor-pointer hover:border-[#D5DEDB] transition-colors"
                    >
                      <div className="flex items-center gap-2.5 min-w-0">
                        <div className="h-9 w-9 rounded-full bg-[#EFF7F4] border border-[#DCEAE4] flex items-center justify-center text-[#35BFA3] shrink-0">
                          <MessageSquare className="h-4 w-4" />
                        </div>
                        <div className="min-w-0">
                          <p className="text-[11.5px] font-medium text-[#63716E] leading-tight whitespace-nowrap">
                            Interviewed
                          </p>
                          <p className="text-[22px] font-bold text-[#203430] leading-tight tabular-nums mt-0.5">
                            {interviewedCount}
                          </p>
                        </div>
                      </div>
                      <div className="flex flex-col items-end text-right shrink-0">
                        <span className="px-2 py-0.5 rounded-full bg-[#EFF6EA] text-[#0E4D41] text-[10.5px] font-bold tabular-nums">
                          {interviewedPct}%
                        </span>
                        <span className="text-[10px] text-[#63716E] mt-1 whitespace-nowrap">
                          of applicants
                        </span>
                      </div>
                    </button>

                    {/* Hired Card */}
                    <button
                      type="button"
                      onClick={() => setActiveTab("Hired")}
                      className="flex-1 bg-white rounded-[16px] border border-[#EBECEB] p-3.5 shadow-2xs flex items-center justify-between gap-2 text-left cursor-pointer hover:border-[#D5DEDB] transition-colors"
                    >
                      <div className="flex items-center gap-2.5 min-w-0">
                        <div className="h-9 w-9 rounded-full bg-[#EFF7F4] border border-[#DCEAE4] flex items-center justify-center text-[#35BFA3] shrink-0">
                          <UserCheck className="h-4 w-4" />
                        </div>
                        <div className="min-w-0">
                          <p className="text-[11.5px] font-medium text-[#63716E] leading-tight whitespace-nowrap">
                            Hired
                          </p>
                          <p className="text-[22px] font-bold text-[#203430] leading-tight tabular-nums mt-0.5">
                            {hiredCount}
                          </p>
                        </div>
                      </div>
                      <div className="flex flex-col items-end text-right shrink-0">
                        <span className="px-2 py-0.5 rounded-full bg-[#EFF6EA] text-[#0E4D41] text-[10.5px] font-bold tabular-nums">
                          {hiredPct}%
                        </span>
                        <span className="text-[10px] text-[#63716E] mt-1 whitespace-nowrap">
                          of applicants
                        </span>
                      </div>
                    </button>
                  </div>
                </div>
                )}

                {/* CURRENT VACANCIES (Directly below KPI group in Column A) */}
                <div className="bg-white rounded-[16px] border border-[#EBECEB] p-4 sm:p-5 shadow-2xs flex-1 flex flex-col justify-between">
                  <div>
                    <div className="flex items-center justify-between gap-2 mb-4">
                      <div className="flex items-center gap-2 min-w-0">
                        <h2 className="text-[15px] font-bold text-[#203430] truncate">
                          Current Vacancies
                        </h2>
                        {jobsList.length > 4 && (
                          <button
                            type="button"
                            onClick={() => setShowAllVacancies((v) => !v)}
                            className="text-[11px] font-semibold text-[#0E4D41] hover:underline cursor-pointer shrink-0"
                          >
                            {showAllVacancies ? "Show Top 4" : `View All (${filteredJobs.length})`}
                          </button>
                        )}
                      </div>

                      {/* Styled Filter Popover */}
                      <div className="relative" ref={vacancyFilterRef}>
                        <button
                          type="button"
                          onClick={() => setIsVacancyFilterOpen((o) => !o)}
                          className={cn(
                            "h-8 px-3 rounded-[8px] border text-[12px] font-semibold inline-flex items-center gap-1.5 transition-colors cursor-pointer",
                            isVacancyFilterOpen || activeVacancyFilters > 0
                              ? "bg-[#E4F2D3] border-[#0E4D41]/40 text-[#0E4D41]"
                              : "bg-[#EFF6EA] hover:bg-[#E4F2D3] border-[#DCE8D3] text-[#0E4D41]"
                          )}
                        >
                          <Filter className="h-3.5 w-3.5" />
                          <span>Filter</span>
                          {activeVacancyFilters > 0 && (
                            <span className="h-4 min-w-[16px] px-1 rounded-full bg-[#0E4D41] text-white text-[10px] font-bold inline-flex items-center justify-center tabular-nums">
                              {activeVacancyFilters}
                            </span>
                          )}
                          <ChevronDown
                            className={cn(
                              "h-3 w-3 transition-transform",
                              isVacancyFilterOpen && "rotate-180"
                            )}
                          />
                        </button>

                        {isVacancyFilterOpen && (
                          <div className="absolute right-0 top-full mt-2 w-[256px] bg-white rounded-2xl shadow-xl shadow-[#203430]/12 border border-[#DCE2E0] p-3.5 z-50 text-left space-y-3 animate-popover-in">
                            <div className="flex items-center justify-between pb-2 border-b border-[#F0F2F1]">
                              <span className="text-[12px] font-bold text-[#203430]">
                                Filter Vacancies
                              </span>
                              <button
                                type="button"
                                onClick={() => setIsVacancyFilterOpen(false)}
                                className="h-6 w-6 rounded-md flex items-center justify-center text-[#63716E] hover:bg-[#F7F9F8] cursor-pointer"
                                aria-label="Close vacancy filter"
                              >
                                <X className="h-3.5 w-3.5" />
                              </button>
                            </div>

                            <div className="space-y-1.5">
                              <span className="text-[10px] font-bold uppercase tracking-wider text-[#63716E] block">
                                Work Model
                              </span>
                              <div className="grid grid-cols-2 gap-1.5">
                                {["All", "Remote", "Hybrid", "On-Site"].map((m) => (
                                  <button
                                    key={m}
                                    type="button"
                                    onClick={() => setVacancyModelFilter(m)}
                                    className={cn(
                                      "h-7 px-2 rounded-lg border text-[11px] font-semibold cursor-pointer transition-colors",
                                      vacancyModelFilter === m
                                        ? "bg-[#EFF6EA] border-[#0E4D41] text-[#0E4D41]"
                                        : "bg-white border-[#DCE2E0] text-[#4B5855] hover:bg-[#F7F9F8]"
                                    )}
                                  >
                                    {m}
                                  </button>
                                ))}
                              </div>
                            </div>

                            <div className="space-y-1.5">
                              <span className="text-[10px] font-bold uppercase tracking-wider text-[#63716E] block">
                                Employment Type
                              </span>
                              <div className="flex flex-wrap gap-1.5">
                                {["All", "Full-Time", "Part-Time", "Internship"].map((t) => (
                                  <button
                                    key={t}
                                    type="button"
                                    onClick={() => setVacancyTypeFilter(t)}
                                    className={cn(
                                      "h-7 px-2 rounded-lg border text-[11px] font-semibold cursor-pointer transition-colors",
                                      vacancyTypeFilter === t
                                        ? "bg-[#EFF6EA] border-[#0E4D41] text-[#0E4D41]"
                                        : "bg-white border-[#DCE2E0] text-[#4B5855] hover:bg-[#F7F9F8]"
                                    )}
                                  >
                                    {t}
                                  </button>
                                ))}
                              </div>
                            </div>

                            <div className="pt-2 border-t border-[#F0F2F1] flex items-center justify-between">
                              <button
                                type="button"
                                onClick={() => {
                                  setVacancyModelFilter("All");
                                  setVacancyTypeFilter("All");
                                }}
                                className="text-[11px] font-semibold text-[#63716E] hover:text-[#203430] cursor-pointer"
                              >
                                Reset
                              </button>
                              <button
                                type="button"
                                onClick={() => setIsVacancyFilterOpen(false)}
                                className="h-7 px-3 rounded-lg bg-[#0E4D41] hover:bg-[#0B3C32] text-white text-[11px] font-semibold cursor-pointer"
                              >
                                Done
                              </button>
                            </div>
                          </div>
                        )}
                      </div>
                    </div>

                    {displayedVacancies.length === 0 ? (
                      <div className="p-6 text-center bg-[#F7F9F8] border border-[#EBECEB] rounded-[12px] flex flex-col items-center justify-center space-y-2">
                        <div className="h-8 w-8 rounded-full bg-white flex items-center justify-center border border-[#DCE2E0] text-[#63716E]">
                          <Briefcase className="h-4 w-4" />
                        </div>
                        <h4 className="text-[12px] font-bold text-[#203430]">
                          {jobsList.length === 0 ? "No Active Vacancies Listed" : "No Matching Vacancies"}
                        </h4>
                        <p className="text-[10.5px] text-[#63716E] max-w-xs mx-auto leading-relaxed">
                          {jobsList.length === 0
                            ? "All organizational hiring requirements have been fulfilled."
                            : "Try clearing your work model or employment type filter."}
                        </p>
                        {activeVacancyFilters > 0 && (
                          <button
                            type="button"
                            onClick={() => {
                              setVacancyModelFilter("All");
                              setVacancyTypeFilter("All");
                            }}
                            className="h-7 px-3 rounded-lg bg-white border border-[#DCE2E0] text-[11px] font-semibold text-[#0E4D41] cursor-pointer"
                          >
                            Reset Vacancy Filter
                          </button>
                        )}
                      </div>
                    ) : (
                      <div
                        className={cn(
                          "grid grid-cols-1 sm:grid-cols-2 gap-3.5",
                          showAllVacancies && filteredJobs.length > 4 && "max-h-[260px] overflow-y-auto pr-0.5"
                        )}
                      >
                        {displayedVacancies.map((job) => {
                          const isSelected = selectedVacancyTitle === job.title;
                          const shortApplicantCount = String(job.applicants || "0").replace(
                            /\s*Applicants?$/i,
                            ""
                          );
                          return (
                            <button
                              key={job.id || job.title}
                              type="button"
                              onClick={() =>
                                setSelectedVacancyTitle((prev) =>
                                  prev === job.title ? null : job.title
                                )
                              }
                              title={`${job.title} · ${job.applicants} cumulative opening applications (click to filter candidates)`}
                              className={cn(
                                "p-3.5 rounded-[12px] text-left space-y-2.5 transition-colors cursor-pointer border",
                                isSelected
                                  ? "bg-[#EFF6EA] border-[#0E4D41]/50"
                                  : "bg-[#F7F7F7] hover:bg-[#F1F5F2] border-transparent hover:border-[#DCE2E0]"
                              )}
                            >
                              <h3 className="text-[13.5px] font-bold text-[#0E4D41] leading-snug truncate">
                                {job.title}
                              </h3>
                              <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[10.5px] text-[#63716E] font-medium">
                                <span className="inline-flex items-center gap-1 whitespace-nowrap">
                                  <Briefcase className="h-3.5 w-3.5 shrink-0" />
                                  <span>{job.type}</span>
                                </span>
                                <span className="inline-flex items-center gap-1 whitespace-nowrap">
                                  <Monitor className="h-3.5 w-3.5 shrink-0" />
                                  <span>{job.model}</span>
                                </span>
                                <span className="inline-flex items-center gap-1 whitespace-nowrap tabular-nums">
                                  <Users className="h-3.5 w-3.5 shrink-0" />
                                  <span>{shortApplicantCount}</span>
                                </span>
                              </div>
                            </button>
                          );
                        })}
                      </div>
                    )}
                  </div>
                </div>
              </div>

              {/* COLUMN B — Recruitment Analytics (Application + Application by Department) */}
              <div className="min-w-0 flex flex-col gap-4 lg:gap-5">
                {/* 1. Application Area Chart */}
                <div className="bg-white rounded-[16px] border border-[#EBECEB] p-4 sm:p-5 shadow-2xs flex flex-col">
                  <div className="flex items-center justify-between gap-2 mb-3">
                    <h3 className="text-[15px] font-bold text-[#203430]">Application</h3>

                    {/* Sage-Green Time-Range Selector */}
                    <div className="relative" ref={appRangeRef}>
                      <button
                        type="button"
                        onClick={() => setIsAppRangeOpen((o) => !o)}
                        className="h-8 px-3 rounded-[8px] bg-[#EFF6EA] hover:bg-[#E4F2D3] border border-[#DCE8D3] text-[#0E4D41] text-[11.5px] font-semibold inline-flex items-center gap-1.5 cursor-pointer transition-colors whitespace-nowrap"
                      >
                        <span>{appRange}</span>
                        <ChevronDown
                          className={cn(
                            "h-3 w-3 transition-transform",
                            isAppRangeOpen && "rotate-180"
                          )}
                        />
                      </button>

                      {isAppRangeOpen && (
                        <div className="absolute right-0 top-full mt-1.5 w-36 bg-white rounded-xl shadow-xl border border-[#DCE2E0] p-1 z-50 animate-popover-in">
                          {(["Last 6 Months", "Jul – Dec", "Last 12 Months"] as const).map(
                            (rng) => (
                              <button
                                key={rng}
                                type="button"
                                onClick={() => {
                                  setAppRange(rng);
                                  setIsAppRangeOpen(false);
                                }}
                                className={cn(
                                  "w-full text-left px-2.5 py-1.5 rounded-lg text-[11.5px] cursor-pointer flex items-center justify-between",
                                  appRange === rng
                                    ? "bg-[#EFF6EA] text-[#0E4D41] font-bold"
                                    : "text-[#203430] hover:bg-[#F7F9F8] font-medium"
                                )}
                              >
                                <span>{rng}</span>
                                {appRange === rng && <Check className="h-3 w-3 text-[#0E4D41]" />}
                              </button>
                            )
                          )}
                        </div>
                      )}
                    </div>
                  </div>

                  <div className="w-full">
                    {totalApplicants === 0 ? (
                      <div className="h-[155px] flex flex-col items-center justify-center text-center">
                        <div className="h-8 w-8 rounded-full bg-[#F7F9F8] border border-[#EBECEB] flex items-center justify-center text-[#63716E] mb-2">
                          <FileText className="h-4 w-4" />
                        </div>
                        <p className="text-[11.5px] font-bold text-[#203430]">
                          No Application Trends
                        </p>
                        <p className="text-[10px] text-[#63716E] max-w-[200px] mt-0.5">
                          Monthly application counts appear here as candidates apply.
                        </p>
                      </div>
                    ) : (
                      <ResponsiveContainer width="100%" height={155}>
                        <AreaChart
                          data={visibleApplicationData}
                          margin={{ top: 8, right: 8, left: -10, bottom: 0 }}
                        >
                          <defs>
                            <linearGradient id="colorAppCount" x1="0" y1="0" x2="0" y2="1">
                              <stop offset="5%" stopColor="#35BFA3" stopOpacity={0.22} />
                              <stop offset="95%" stopColor="#35BFA3" stopOpacity={0.01} />
                            </linearGradient>
                          </defs>
                          <CartesianGrid vertical={false} stroke="#F0F2F1" />
                          <XAxis
                            dataKey="month"
                            axisLine={false}
                            tickLine={false}
                            tick={{ fontSize: 10, fill: "#63716E" }}
                            dy={4}
                          />
                          <YAxis
                            axisLine={false}
                            tickLine={false}
                            tick={{ fontSize: 10, fill: "#63716E" }}
                            width={30}
                            allowDecimals={false}
                          />
                          <Tooltip
                            contentStyle={{
                              backgroundColor: "#ffffff",
                              borderRadius: "10px",
                              border: "1px solid #DCE2E0",
                              fontSize: "11px",
                              boxShadow: "0 6px 18px rgba(32,52,48,0.08)",
                            }}
                            formatter={(val) => [`${val ?? 0} applicants`, "Applications"]}
                          />
                          <Area
                            type="monotone"
                            dataKey="count"
                            stroke="#22B89A"
                            fillOpacity={1}
                            fill="url(#colorAppCount)"
                            strokeWidth={2.2}
                            isAnimationActive={false}
                            dot={{ r: 3.5, fill: "#22B89A", stroke: "#ffffff", strokeWidth: 1.5 }}
                            activeDot={{
                              r: 5,
                              fill: "#0E4D41",
                              stroke: "#ffffff",
                              strokeWidth: 2,
                            }}
                          />
                        </AreaChart>
                      </ResponsiveContainer>
                    )}
                  </div>
                </div>

                {/* 2. Application by Department Bar Chart */}
                <div className="bg-white rounded-[16px] border border-[#EBECEB] p-4 sm:p-5 shadow-2xs flex-1 flex flex-col justify-between">
                  <div className="flex items-center justify-between gap-2 mb-2">
                    <div className="flex items-center gap-2 min-w-0">
                      <h3 className="text-[15px] font-bold text-[#203430] truncate">
                        Application by Department
                      </h3>
                      {selectedDeptFilter && (
                        <button
                          type="button"
                          onClick={() => setSelectedDeptFilter(null)}
                          className="text-[10px] font-semibold px-2 py-0.5 rounded-full bg-[#EFF6EA] text-[#0E4D41] hover:bg-[#E4F2D3] cursor-pointer shrink-0"
                        >
                          {selectedDeptFilter} ×
                        </button>
                      )}
                    </div>

                    <CardActionMenu
                      open={activeCardMenu === "dept"}
                      onOpenChange={(next) => setActiveCardMenu(next ? "dept" : null)}
                      title="Application by Department"
                      subtitle={`${totalApplicants} total applicant(s)`}
                      desktopMenuWidthClass="w-44"
                      triggerClassName="p-1 rounded hover:bg-[#F7F9F8] shrink-0"
                      iconClassName="h-4 w-4 text-[#63716E]"
                      actions={[
                        {
                          label: "Show All Departments",
                          description: "Clear department highlight",
                          icon: <Filter className="h-3.5 w-3.5" />,
                          onClick: () => {
                            setSelectedDeptFilter(null);
                            setActiveTab("All");
                          },
                        },
                        {
                          label: "Focus Interview Stage",
                          icon: <CalendarDays className="h-3.5 w-3.5" />,
                          tone: "primary",
                          onClick: () => setActiveTab("Interview Scheduled"),
                        },
                      ]}
                    />
                  </div>

                  <div className="w-full flex-1 flex flex-col justify-center">
                    {totalApplicants === 0 ? (
                      <div className="h-[175px] flex flex-col items-center justify-center text-center">
                        <div className="h-8 w-8 rounded-full bg-[#F7F9F8] border border-[#EBECEB] flex items-center justify-center text-[#63716E] mb-2">
                          <Users className="h-4 w-4" />
                        </div>
                        <p className="text-[11.5px] font-bold text-[#203430]">
                          No Departmental Data
                        </p>
                        <p className="text-[10px] text-[#63716E] max-w-[200px] mt-0.5">
                          Department counts map dynamically once applications arrive.
                        </p>
                      </div>
                    ) : (
                      <ResponsiveContainer width="100%" height={180}>
                        <BarChart
                          data={dynamicDeptData}
                          margin={{ top: 20, right: 0, left: 0, bottom: 16 }}
                        >
                          <CartesianGrid vertical={false} stroke="#F0F2F1" />
                          <XAxis
                            dataKey="name"
                            axisLine={false}
                            tickLine={false}
                            interval={0}
                            height={34}
                            tick={<CustomDeptTick selectedDept={selectedDeptFilter} />}
                          />
                          <YAxis
                            hide
                            allowDecimals={false}
                            domain={[0, (dataMax: number) => Math.max(dataMax + 1, 2)]}
                          />
                          <Tooltip
                            cursor={{ fill: "#F7F9F8" }}
                            contentStyle={{
                              backgroundColor: "#ffffff",
                              borderRadius: "10px",
                              border: "1px solid #DCE2E0",
                              fontSize: "11px",
                              boxShadow: "0 6px 18px rgba(32,52,48,0.08)",
                            }}
                            formatter={(val) => [`${val ?? 0} applicants`, "Count"]}
                          />
                          <Bar
                            dataKey="count"
                            radius={[6, 6, 0, 0]}
                            maxBarSize={26}
                            isAnimationActive={false}
                            className="cursor-pointer"
                            onClick={(data) => {
                              const deptName = typeof data?.name === "string" ? data.name : null;
                              if (deptName) {
                                setSelectedDeptFilter((prev) =>
                                  prev === deptName ? null : deptName
                                );
                              }
                            }}
                          >
                            <LabelList
                              dataKey="count"
                              position="top"
                              style={{
                                fontSize: 10,
                                fontWeight: 600,
                                fill: "#203430",
                              }}
                            />
                            {dynamicDeptData.map((entry, idx) => {
                              const isHighlighted = selectedDeptFilter
                                ? entry.name.toLowerCase() === selectedDeptFilter.toLowerCase()
                                : maxDeptCount > 0 && entry.count === maxDeptCount;
                              const isDimmed =
                                Boolean(selectedDeptFilter) &&
                                entry.name.toLowerCase() !== selectedDeptFilter?.toLowerCase();
                              return (
                                <Cell
                                  key={`dept-bar-${idx}`}
                                  fill={isHighlighted ? "#0E4D41" : "#35BFA3"}
                                  opacity={isDimmed ? 0.45 : 1}
                                />
                              );
                            })}
                          </Bar>
                        </BarChart>
                      </ResponsiveContainer>
                    )}
                  </div>
                </div>
              </div>
            </div>

            {/* =========================================================================
                APPLICANTS TABLE (Spanning Columns A + B beneath the upper dashboard)
                ========================================================================= */}
            <div className="bg-white rounded-[16px] border border-[#EBECEB] shadow-2xs overflow-hidden p-0 flex flex-col">
              {/* Primary Table Heading + Mint-Teal Stage Filter Tabs */}
              <div className="px-4 sm:px-5 pt-4 pb-3 flex flex-col lg:flex-row lg:items-center justify-between gap-2.5">
                <h2 className="text-[15.5px] font-bold text-[#203430] shrink-0">
                  Applicants
                </h2>

                <div className="flex flex-wrap sm:flex-nowrap items-center gap-0.5 p-1 bg-[#F7F9F8] rounded-[10px] overflow-x-auto no-scrollbar">
                  {[
                    "All",
                    "Application Received",
                    "Interview Scheduled",
                    "Final Interview",
                    "Test Completed",
                    "Hired",
                  ].map((tab) => {
                    const isActive = tab === activeTab;
                    return (
                      <button
                        key={tab}
                        type="button"
                        onClick={() => setActiveTab(tab)}
                        className={cn(
                          "px-2 py-1 text-[10.5px] rounded-[7px] transition-colors cursor-pointer whitespace-nowrap shrink-0",
                          isActive
                            ? "bg-[#35BFA3] text-white font-semibold shadow-2xs"
                            : "bg-transparent text-[#63716E] hover:text-[#203430] hover:bg-white/70 font-medium"
                        )}
                      >
                        {tab}
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Compact Secondary Toolbar: Search, Active Filters, Contextual Batch Onboard */}
              <div className="px-4 sm:px-5 py-2.5 bg-[#FAFBFB] border-y border-[#EBECEB] flex flex-wrap items-center justify-between gap-2.5">
                <div className="flex flex-wrap items-center gap-2 flex-1 min-w-[200px]">
                  <div className="relative w-full sm:w-56">
                    <Search className="absolute left-2.5 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-[#63716E]" />
                    <input
                      type="text"
                      value={searchQuery}
                      onChange={(e) => setSearchQuery(e.target.value)}
                      placeholder="Search candidates..."
                      className="h-8 pl-8 pr-3 w-full text-[11.5px] bg-white border border-[#DCE2E0] rounded-[8px] text-[#203430] placeholder:text-[#63716E] focus:outline-none focus:border-[#35BFA3] transition-colors"
                    />
                  </div>

                  {selectedVacancyTitle && (
                    <span className="inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-[#EFF6EA] border border-[#DCE8D3] text-[11px] font-semibold text-[#0E4D41]">
                      <span>Role: {selectedVacancyTitle}</span>
                      <button
                        type="button"
                        onClick={() => setSelectedVacancyTitle(null)}
                        className="hover:text-[#203430] cursor-pointer"
                        aria-label="Clear vacancy filter"
                      >
                        <X className="h-3 w-3" />
                      </button>
                    </span>
                  )}

                  {selectedDeptFilter && (
                    <span className="inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-[#EFF6EA] border border-[#DCE8D3] text-[11px] font-semibold text-[#0E4D41]">
                      <span>Dept: {selectedDeptFilter}</span>
                      <button
                        type="button"
                        onClick={() => setSelectedDeptFilter(null)}
                        className="hover:text-[#203430] cursor-pointer"
                        aria-label="Clear department filter"
                      >
                        <X className="h-3 w-3" />
                      </button>
                    </span>
                  )}

                  {selectedSourceFilter && (
                    <span className="inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-[#EFF6EA] border border-[#DCE8D3] text-[11px] font-semibold text-[#0E4D41]">
                      <span>Source: {selectedSourceFilter}</span>
                      <button
                        type="button"
                        onClick={() => setSelectedSourceFilter(null)}
                        className="hover:text-[#203430] cursor-pointer"
                        aria-label="Clear source filter"
                      >
                        <X className="h-3 w-3" />
                      </button>
                    </span>
                  )}

                  {selectedCandidateIds.length > 0 && (
                    <div className="inline-flex items-center gap-2 px-2.5 py-1 rounded-lg bg-white border border-[#DCE2E0] text-[11px] font-semibold text-[#203430]">
                      <span>{selectedCandidateIds.length} selected</span>
                      <button
                        type="button"
                        onClick={() => setSelectedCandidateIds([])}
                        className="text-[#63716E] hover:text-[#203430] cursor-pointer"
                      >
                        Clear
                      </button>
                    </div>
                  )}
                </div>

                {flags.batchOnboarding && unOnboardedHiredCount > 0 && canManageRecruitment && (
                  <button
                    type="button"
                    onClick={() => navigate("/employees/batch?from=recruitment")}
                    className="h-8 px-3 rounded-[8px] bg-[#E4F2D3] hover:bg-[#d8e8c5] text-[#0E4D41] text-[11px] font-bold inline-flex items-center gap-1.5 whitespace-nowrap cursor-pointer transition-colors"
                  >
                    <UsersRound className="h-3.5 w-3.5" />
                    <span>Batch Onboard Hired ({unOnboardedHiredCount})</span>
                  </button>
                )}
              </div>

              {/* Mobile Structured Applicant Cards (< sm) */}
              <div className="sm:hidden p-3 space-y-3 bg-[#F8FAF9]">
                {paginatedApplicants.length === 0 ? (
                  <div className="px-4 py-10 text-center flex flex-col items-center justify-center space-y-2 bg-white rounded-2xl border border-[#EBECEB]">
                    <div className="h-9 w-9 bg-[#F7F9F8] border border-[#DCE2E0] rounded-full flex items-center justify-center text-[#63716E]">
                      <Users className="h-4 w-4" />
                    </div>
                    <p className="text-[12.5px] font-bold text-[#203430]">
                      No Candidates Found
                    </p>
                    <p className="text-[11px] text-[#63716E] max-w-xs mx-auto leading-relaxed">
                      {hasAnyActiveTableFilter
                        ? "No candidates match your active filters or search query."
                        : "Recruitment applications will appear here once submitted."}
                    </p>
                    {hasAnyActiveTableFilter && (
                      <button
                        type="button"
                        onClick={clearAllTableFilters}
                        className="mt-1 h-8 px-3 rounded-lg bg-white border border-[#DCE2E0] hover:bg-[#F7F9F8] text-[#203430] text-[11px] font-semibold cursor-pointer"
                      >
                        Reset Filters
                      </button>
                    )}
                  </div>
                ) : (
                  paginatedApplicants.map((a, i) => {
                    const stageLabel = STAGE_LABELS[a.stage] || "Application Received";
                    const statusTone =
                      a.stage === 5 ? "teal" : a.stage >= 3 ? "forest" : "sage";
                    const isSelected = selectedCandidateIds.includes(a.id);

                    return (
                      <MobileEmployeeCard
                        key={`mob-app-${a.id || i}`}
                        selectable
                        selected={isSelected}
                        onToggleSelect={() => toggleSelectOne(a.id)}
                        selectAriaLabel={`Select ${a.name}`}
                        eyebrow={a.job || "Candidate"}
                        status={{ label: `Stage ${a.stage}/5`, tone: statusTone }}
                        title={a.name}
                        subtitle={[a.subJob || a.dept || "Team", a.source || "Direct"]
                          .filter(Boolean)
                          .join(" · ")}
                        metaLine={`${stageLabel} · Applied ${a.date}`}
                        chips={[
                          { label: a.id || `CAN-${i + 1}`, tone: "neutral" },
                          { label: a.type || "Full-Time", tone: "sage" },
                          ...(a.model ? [{ label: a.model, tone: "neutral" as const }] : []),
                        ]}
                        avatarSrc={a.avatar}
                        avatarAlt={a.name}
                        avatarFallback={a.name}
                        onCardClick={() => setInspectCandidate(a)}
                        expandAriaLabel={`Show pipeline details for ${a.name}`}
                        specs={[
                          { label: "Email", value: a.email || "—", fullWidth: true },
                          { label: "Employment", value: a.type || "Full-Time" },
                          { label: "Source", value: normalizeSourceLabel(a.source) },
                          { label: "Applied Date", value: a.date || "—" },
                          { label: "Candidate ID", value: a.id || `CAN-${i + 1}` },
                        ]}
                        actionsSlot={
                          <>
                            <button
                              type="button"
                              onClick={() => setInspectCandidate(a)}
                              className="h-9 px-3 rounded-xl bg-white hover:bg-[#F7F9F8] text-[#203430] border border-[#DCE2E0] text-xs font-semibold cursor-pointer"
                            >
                              Details
                            </button>
                            {a.stage === 5 &&
                              canManageRecruitment &&
                              (a.onboardedEmployeeId ? (
                                <button
                                  type="button"
                                  onClick={() =>
                                    navigate(`/employees/${encodeURIComponent(a.onboardedEmployeeId!)}`)
                                  }
                                  className="h-9 px-3.5 rounded-xl bg-[#E4F2D3] text-[#0E4D41] text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
                                >
                                  <span>
                                    {a.onboardedEmployeeId.length > 16
                                      ? "Onboarded"
                                      : `Onboarded (${a.onboardedEmployeeId})`}
                                  </span>
                                  <ArrowRight className="h-3.5 w-3.5" />
                                </button>
                              ) : (
                                <button
                                  type="button"
                                  onClick={() =>
                                    navigate(`/employees/new?candidateId=${encodeURIComponent(a.id)}`)
                                  }
                                  className="h-9 px-3.5 rounded-xl bg-[#0E4D41] hover:bg-[#0B3C32] text-white text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
                                >
                                  <span>Onboard Hire</span>
                                  <ArrowRight className="h-3.5 w-3.5" />
                                </button>
                              ))}
                          </>
                        }
                      >
                        <div className="flex items-center justify-between gap-2 px-1">
                          <span className="text-[10.5px] font-semibold text-[#63716E]">
                            Pipeline Progress
                          </span>
                          <div className="flex gap-1">
                            {[1, 2, 3, 4, 5].map((s) => (
                              <div
                                key={s}
                                className={cn(
                                  "h-5 w-5 flex items-center justify-center text-[9px] font-bold rounded-[4px]",
                                  s < a.stage
                                    ? "bg-[#E4F2D3] text-[#0E4D41]"
                                    : s === a.stage
                                      ? "bg-[#35BFA3] text-white"
                                      : "bg-[#F4F6F5] text-[#94A3B8]"
                                )}
                              >
                                {s}
                              </div>
                            ))}
                          </div>
                        </div>
                      </MobileEmployeeCard>
                    );
                  })
                )}
              </div>

              {/* Desktop Applicants Table (cleanly proportioned to fit Columns A + B) */}
              <div className="hidden sm:block overflow-x-auto">
                <table className="w-full text-left border-collapse">
                  <thead>
                    <tr className="bg-[#F7F7F7] border-b border-[#EBECEB] text-[10px] font-medium text-[#63716E]">
                      <th className="py-2.5 pl-3 pr-1.5 w-7">
                        <input
                          type="checkbox"
                          aria-label="Select all visible applicants"
                          checked={allVisibleSelected}
                          onChange={toggleSelectAllVisible}
                          className="h-3.5 w-3.5 rounded border-[#CBD5E1] accent-[#0E4D41] focus:ring-[#0E4D41]/25 cursor-pointer"
                        />
                      </th>
                      <th
                        onClick={() => handleSort("name")}
                        className="py-2.5 px-2 cursor-pointer select-none hover:text-[#203430] whitespace-nowrap"
                      >
                        <div className="flex items-center gap-1">
                          <span>Name</span>
                          <ArrowUpDown className="h-2.5 w-2.5" />
                        </div>
                      </th>
                      <th
                        onClick={() => handleSort("job")}
                        className="py-2.5 px-2 cursor-pointer select-none hover:text-[#203430] whitespace-nowrap"
                      >
                        <div className="flex items-center gap-1">
                          <span>Job Title</span>
                          <ArrowUpDown className="h-2.5 w-2.5" />
                        </div>
                      </th>
                      <th
                        onClick={() => handleSort("date")}
                        className="py-2.5 px-2 cursor-pointer select-none hover:text-[#203430] whitespace-nowrap"
                      >
                        <div className="flex items-center gap-1">
                          <span>Applied Date</span>
                          <ArrowUpDown className="h-2.5 w-2.5" />
                        </div>
                      </th>
                      <th
                        onClick={() => handleSort("employment")}
                        className="py-2.5 px-2 cursor-pointer select-none hover:text-[#203430] whitespace-nowrap"
                      >
                        <div className="flex items-center gap-1">
                          <span>Employment</span>
                          <ArrowUpDown className="h-2.5 w-2.5" />
                        </div>
                      </th>
                      <th
                        onClick={() => handleSort("stage")}
                        className="py-2.5 px-2 cursor-pointer select-none hover:text-[#203430] whitespace-nowrap"
                      >
                        <div className="flex items-center gap-1">
                          <span>Status (Stage)</span>
                          <ArrowUpDown className="h-2.5 w-2.5" />
                        </div>
                      </th>
                      <th className="py-2.5 pl-1.5 pr-3 text-right whitespace-nowrap">
                        Action
                      </th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#EBECEB] text-[11px] text-[#203430]">
                    {paginatedApplicants.length === 0 ? (
                      <tr>
                        <td colSpan={7} className="px-5 py-12 text-center text-[#63716E]">
                          <Users className="h-8 w-8 mx-auto text-[#A4ACAB] mb-2" />
                          <p className="text-[13px] font-bold text-[#203430]">
                            No Active Job Candidates Listed
                          </p>
                          <p className="text-[11px] max-w-sm mx-auto mt-0.5">
                            {hasAnyActiveTableFilter
                              ? "No candidates match your current stage, filter, or search criteria."
                              : "There are currently no candidates in the recruitment queue."}
                          </p>
                          {hasAnyActiveTableFilter && (
                            <button
                              type="button"
                              onClick={clearAllTableFilters}
                              className="mt-3 h-8 px-3 rounded-lg bg-white border border-[#DCE2E0] hover:bg-[#F7F9F8] text-[#203430] text-[11px] font-semibold cursor-pointer"
                            >
                              Reset Filters
                            </button>
                          )}
                        </td>
                      </tr>
                    ) : (
                      paginatedApplicants.map((a, i) => {
                        const isSelected = selectedCandidateIds.includes(a.id);
                        const stageLabel = STAGE_LABELS[a.stage] || "Application Received";
                        return (
                          <tr
                            key={a.id || i}
                            onClick={() => setInspectCandidate(a)}
                            className={cn(
                              "hover:bg-[#F8FCF3]/70 transition-colors cursor-pointer",
                              isSelected && "bg-[#F8FCF3]"
                            )}
                          >
                            <td
                              className="py-2.5 pl-3 pr-1.5"
                              onClick={(e) => e.stopPropagation()}
                            >
                              <input
                                type="checkbox"
                                aria-label={`Select ${a.name}`}
                                checked={isSelected}
                                onChange={() => toggleSelectOne(a.id)}
                                className="h-3.5 w-3.5 rounded border-[#CBD5E1] accent-[#0E4D41] focus:ring-[#0E4D41]/25 cursor-pointer"
                              />
                            </td>

                            {/* Name + Email */}
                            <td className="py-2.5 px-2">
                              <div className="flex items-center gap-2 min-w-0">
                                <img
                                  src={a.avatar}
                                  alt={a.name}
                                  className="h-7 w-7 rounded-full border border-[#35BFA3]/20 object-cover shrink-0"
                                />
                                <div className="min-w-0">
                                  <p className="text-[11px] font-bold text-[#203430] leading-tight truncate max-w-[125px]">
                                    {a.name}
                                  </p>
                                  <p className="text-[9.5px] text-[#63716E] leading-tight mt-0.5 truncate max-w-[128px]">
                                    {a.email}
                                  </p>
                                </div>
                              </div>
                            </td>

                            {/* Job Title + Department */}
                            <td className="py-2.5 px-2">
                              <div className="min-w-0">
                                <p className="text-[11px] font-medium text-[#203430] leading-tight truncate max-w-[116px]">
                                  {a.job}
                                </p>
                                <p className="text-[9.5px] text-[#63716E] leading-tight mt-0.5 truncate max-w-[116px]">
                                  {a.subJob || a.dept}
                                </p>
                              </div>
                            </td>

                            {/* Applied Date */}
                            <td className="py-2.5 px-2 text-[10.5px] text-[#63716E] whitespace-nowrap">
                              {a.date}
                            </td>

                            {/* Employment + Work Model */}
                            <td className="py-2.5 px-2 whitespace-nowrap">
                              <div className="inline-flex items-center gap-1">
                                <span className="text-[10.5px] font-medium text-[#203430]">
                                  {a.type}
                                </span>
                                <span
                                  className={cn(
                                    "px-1.5 py-0.5 rounded-full text-[9px] font-semibold leading-none inline-flex items-center",
                                    a.model === "Remote"
                                      ? "bg-[#F1F5F9] text-[#475569] border border-[#DCE2E0]"
                                      : a.model === "Hybrid"
                                        ? "bg-[#35BFA3] text-white"
                                        : "bg-[#0E4D41] text-white"
                                  )}
                                >
                                  {a.model}
                                </span>
                              </div>
                            </td>

                            {/* Status (Stage) with Numbered Progress Segments */}
                            <td className="py-2.5 px-2 whitespace-nowrap">
                              <div className="flex flex-col items-start gap-1">
                                <span className="text-[10px] font-medium text-[#203430] leading-none">
                                  {stageLabel}
                                </span>
                                <div className="flex items-center gap-[3px]">
                                  {[1, 2, 3, 4, 5].map((s) => (
                                    <span
                                      key={s}
                                      className={cn(
                                        "h-3.5 w-4 flex items-center justify-center text-[8px] font-bold rounded-[3px] tabular-nums",
                                        s < a.stage
                                          ? "bg-[#E4F2D3] text-[#0E4D41]"
                                          : s === a.stage
                                            ? "bg-[#35BFA3] text-white"
                                            : "bg-[#F4F6F5] text-[#9CA3AF]"
                                      )}
                                    >
                                      {s}
                                    </span>
                                  ))}
                                </div>
                              </div>
                            </td>

                            {/* Onboarding Action */}
                            <td
                              className="py-2.5 pl-1.5 pr-3 text-right whitespace-nowrap"
                              onClick={(e) => e.stopPropagation()}
                            >
                              {a.stage === 5 ? (
                                a.onboardedEmployeeId ? (
                                  <button
                                    type="button"
                                    onClick={() =>
                                      navigate(
                                        `/employees/${encodeURIComponent(a.onboardedEmployeeId!)}`
                                      )
                                    }
                                    className="h-6.5 px-2 rounded-lg bg-[#E4F2D3] hover:bg-[#d8e8c5] text-[#0E4D41] text-[10px] font-bold inline-flex items-center gap-1 cursor-pointer tabular-nums"
                                  >
                                    <span>
                                      {a.onboardedEmployeeId.length > 16
                                        ? "Onboarded"
                                        : a.onboardedEmployeeId}
                                    </span>
                                    <ArrowRight className="h-2.5 w-2.5" />
                                  </button>
                                ) : canManageRecruitment ? (
                                  <button
                                    type="button"
                                    onClick={() =>
                                      navigate(`/employees/new?candidateId=${encodeURIComponent(a.id)}`)
                                    }
                                    className="h-6.5 px-2 rounded-lg bg-[#0E4D41] hover:bg-[#0B3C32] text-white text-[10px] font-semibold inline-flex items-center gap-1 cursor-pointer"
                                  >
                                    <span>Onboard</span>
                                    <ArrowRight className="h-2.5 w-2.5" />
                                  </button>
                                ) : (
                                  <span className="text-[10px] font-medium text-[#63716E]">
                                    Hired
                                  </span>
                                )
                              ) : (
                                <button
                                  type="button"
                                  onClick={() => setInspectCandidate(a)}
                                  className="h-6.5 px-2 rounded-lg border border-[#DCE2E0] bg-white hover:bg-[#F7F9F8] text-[#475569] hover:text-[#203430] text-[10px] font-semibold cursor-pointer"
                                >
                                  Review
                                </button>
                              )}
                            </td>
                          </tr>
                        );
                      })
                    )}
                  </tbody>
                </table>
              </div>

              {/* Footer Pagination */}
              <div className="p-4 border-t border-[#EBECEB] flex flex-col sm:flex-row items-center justify-between gap-3 text-xs text-[#757575] bg-white">
                <div className="flex items-center gap-2 relative">
                  <span>Show</span>
                  <div className="relative">
                    <button
                      type="button"
                      onClick={() => setIsPageSizeOpen((o) => !o)}
                      className="h-7 px-2.5 bg-[#F7F7F7] border border-[#EBECEB] rounded-[8px] text-xs font-medium text-[#203430] flex items-center gap-1.5 hover:bg-[#EFEFEF] cursor-pointer"
                    >
                      <span>{pageSize}</span>
                      <ChevronDown className="h-3 w-3" />
                    </button>
                    {isPageSizeOpen && (
                      <div className="absolute left-0 bottom-full mb-1 w-20 bg-white rounded-xl shadow-xl border border-[#DCE2E0] p-1 z-50">
                        {[7, 10, 20].map((sz) => (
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
                                : "text-[#203430] hover:bg-[#F7F9F8]"
                            )}
                          >
                            {sz}
                          </button>
                        ))}
                      </div>
                    )}
                  </div>
                  <span>of {filteredApplicants.length} results</span>
                </div>

                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    disabled={safePage === 1}
                    onClick={() => setCurrentPage((p) => Math.max(1, p - 1))}
                    className="h-7 w-7 flex items-center justify-center rounded-[8px] bg-[#F5F5F5] hover:bg-[#E5E6E6] text-[#203430] disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer transition-colors"
                    aria-label="Previous page"
                  >
                    <ChevronLeft className="h-4 w-4" />
                  </button>
                  {Array.from({ length: totalPages }, (_, idx) => idx + 1).map((pg) => (
                    <button
                      key={pg}
                      type="button"
                      onClick={() => setCurrentPage(pg)}
                      className={cn(
                        "h-7 w-7 flex items-center justify-center rounded-[8px] text-xs transition-colors cursor-pointer",
                        safePage === pg
                          ? "bg-[#0E4D41] text-white font-bold"
                          : "bg-[#F7F7F7] text-[#203430] hover:bg-[#E5E6E6] font-medium"
                      )}
                    >
                      {pg}
                    </button>
                  ))}
                  <button
                    type="button"
                    disabled={safePage >= totalPages}
                    onClick={() => setCurrentPage((p) => Math.min(totalPages, p + 1))}
                    className="h-7 w-7 flex items-center justify-center rounded-[8px] bg-[#F7F7F7] hover:bg-[#E5E6E6] text-[#203430] disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer transition-colors"
                    aria-label="Next page"
                  >
                    <ChevronRight className="h-4 w-4" />
                  </button>
                </div>
              </div>
            </div>
          </div>

          {/* =========================================================================
              COLUMN C — Dedicated Right Sidebar (Applicant Resources + Schedules)
              ========================================================================= */}
          <div className="min-w-0 h-full flex flex-col gap-4 lg:gap-5">
            {/* 1. Applicant Resources Card */}
            <div className="bg-white rounded-[16px] border border-[#EBECEB] p-5 shadow-2xs flex flex-col justify-between xl:min-h-[340px]">
              <div className="flex items-center justify-between gap-2 mb-5">
                <div className="flex items-center gap-2 min-w-0">
                  <h3 className="text-[15px] font-bold text-[#203430] truncate">
                    Applicant Resources
                  </h3>
                  {selectedSourceFilter && (
                    <button
                      type="button"
                      onClick={() => setSelectedSourceFilter(null)}
                      className="text-[10px] font-semibold px-1.5 py-0.5 rounded-full bg-[#EFF6EA] text-[#0E4D41] cursor-pointer shrink-0"
                    >
                      Clear
                    </button>
                  )}
                </div>

                <CardActionMenu
                  open={activeCardMenu === "resources"}
                  onOpenChange={(next) => setActiveCardMenu(next ? "resources" : null)}
                  title="Applicant Resources"
                  subtitle={`${totalApplicants} sourced candidate(s)`}
                  desktopMenuWidthClass="w-44"
                  triggerClassName="p-1 rounded hover:bg-[#F7F9F8] shrink-0"
                  iconClassName="h-4 w-4 text-[#63716E]"
                  actions={[
                    {
                      label: "Show All Sources",
                      icon: <Users className="h-3.5 w-3.5" />,
                      onClick: () => {
                        setSelectedSourceFilter(null);
                        setActiveTab("All");
                      },
                    },
                    {
                      label: "Final Interview Stage",
                      icon: <UserCheck className="h-3.5 w-3.5" />,
                      tone: "primary",
                      onClick: () => setActiveTab("Final Interview"),
                    },
                  ]}
                />
              </div>

              {totalApplicants === 0 ? (
                <div className="py-8 text-center flex-1 flex flex-col items-center justify-center">
                  <div className="h-8 w-8 rounded-full bg-[#F7F9F8] border border-[#EBECEB] flex items-center justify-center text-[#63716E] mb-2">
                    <Briefcase className="h-4 w-4" />
                  </div>
                  <h4 className="text-[11.5px] font-bold text-[#203430]">
                    No Acquisition Sources
                  </h4>
                  <p className="text-[10px] text-[#63716E] max-w-[190px] mt-0.5 leading-relaxed">
                    Referral channels and portals appear here as applicants enter the pipeline.
                  </p>
                </div>
              ) : (
                <div className="flex-1 flex flex-col justify-between gap-4 relative">
                  {/* Vertical Grid Lines */}
                  <div className="absolute inset-0 bottom-6 flex justify-between pointer-events-none opacity-60">
                    {[0, 25, 50, 75, 100].map((mark) => (
                      <div key={mark} className="w-px h-full border-l border-dashed border-[#E5E6E6]" />
                    ))}
                  </div>

                  <div className="space-y-4 relative z-10">
                    {dynamicResourcesData.map((res) => {
                      const isLeading = res.val === maxSourceCount && res.val > 0;
                      const isSelectedSource = selectedSourceFilter === res.label;
                      const isDimmed = Boolean(selectedSourceFilter) && !isSelectedSource;
                      return (
                        <button
                          key={res.label}
                          type="button"
                          onClick={() =>
                            setSelectedSourceFilter((prev) =>
                              prev === res.label ? null : res.label
                            )
                          }
                          className={cn(
                            "w-full text-left space-y-2 cursor-pointer transition-opacity",
                            isDimmed && "opacity-50 hover:opacity-80"
                          )}
                        >
                          <div className="flex justify-between items-baseline gap-2">
                            <span className="text-[11.5px] font-medium text-[#203430] truncate">
                              {res.label}
                            </span>
                            <div className="flex items-center gap-1.5 shrink-0 tabular-nums">
                              <span className="text-[10.5px] text-[#63716E]">
                                {res.percentageLabel}
                              </span>
                              <span className="h-2.5 w-px bg-[#E5E6E6]" />
                              <span className="text-[11px] font-bold text-[#203430]">
                                {res.val}
                              </span>
                            </div>
                          </div>
                          <div className="h-2.5 w-full bg-[#EEF1F0] rounded-full overflow-hidden">
                            <div
                              className="h-full rounded-full transition-all duration-300"
                              style={{
                                width: `${res.percentageNum}%`,
                                backgroundColor:
                                  isSelectedSource || isLeading ? "#0E4D41" : "#35BFA3",
                              }}
                            />
                          </div>
                        </button>
                      );
                    })}
                  </div>

                  <div className="flex justify-between pt-2 relative z-10 text-[9.5px] text-[#63716E] tabular-nums">
                    {["0", "25", "50", "75", "100"].map((v) => (
                      <span key={v}>{v}</span>
                    ))}
                  </div>
                </div>
              )}
            </div>

            {/* 2. Schedules Card (Directly underneath Applicant Resources in Column C) */}
            <div className="bg-white rounded-[16px] border border-[#EBECEB] p-5 shadow-2xs flex-1 flex flex-col">
              <div className="flex items-center justify-between gap-2 mb-3.5">
                <div className="flex items-center gap-2 min-w-0">
                  <h3 className="text-[15px] font-bold text-[#203430]">Schedules</h3>
                  {scheduleCardTab === "upcoming" && (
                    <button
                      type="button"
                      onClick={() => setScheduleCardTab("schedule")}
                      className="text-[10px] font-semibold px-2 py-0.5 rounded-full bg-[#EFF6EA] text-[#0E4D41] cursor-pointer"
                    >
                      Day View
                    </button>
                  )}
                </div>

                <CardActionMenu
                  open={activeCardMenu === "schedules"}
                  onOpenChange={(next) => setActiveCardMenu(next ? "schedules" : null)}
                  title="Recruitment Schedules"
                  subtitle={`${upcomingRecruitmentEvents.length} upcoming item(s)`}
                  desktopMenuWidthClass="w-48"
                  triggerClassName="p-1 rounded hover:bg-[#F7F9F8] shrink-0"
                  iconClassName="h-4 w-4 text-[#63716E]"
                  actions={[
                    {
                      label:
                        scheduleCardTab === "schedule"
                          ? `Upcoming Events (${upcomingRecruitmentEvents.length})`
                          : "Back to Day Timeline",
                      icon: <CalendarDays className="h-3.5 w-3.5" />,
                      onClick: () =>
                        setScheduleCardTab((t) => (t === "schedule" ? "upcoming" : "schedule")),
                    },
                    ...(canManageRecruitment
                      ? [
                          {
                            label: "Schedule Interview",
                            icon: <Plus className="h-3.5 w-3.5" />,
                            tone: "primary" as const,
                            onClick: () => {
                              setNewSchedDay(selectedScheduleDay);
                              setIsScheduleModalOpen(true);
                            },
                          },
                        ]
                      : []),
                    {
                      label: "Open Full Calendar",
                      icon: <ArrowRight className="h-3.5 w-3.5" />,
                      onClick: () => navigate("/calendar"),
                    },
                  ]}
                />
              </div>

              {/* Compact Weekly Calendar inside soft neutral container */}
              <div className="bg-[#F7F9F8] rounded-[12px] p-3 mb-4">
                <div className="flex items-center justify-between gap-2 mb-3">
                  <button
                    type="button"
                    onClick={() => {
                      if (weekStartDay - 7 < 1) {
                        setScheduleMonth((m) => (m === 0 ? 11 : m - 1));
                        setWeekStartDay(24);
                      } else {
                        setWeekStartDay((w) => w - 7);
                      }
                    }}
                    className="h-7 w-7 rounded-[8px] border border-[#EBECEB] bg-white hover:bg-[#F1F5F2] flex items-center justify-center shrink-0 cursor-pointer transition-colors shadow-2xs"
                    title="Previous Week"
                    aria-label="Previous week"
                  >
                    <ChevronLeft className="h-3.5 w-3.5 text-[#203430]" />
                  </button>
                  <span className="text-[12.5px] font-bold text-[#203430] whitespace-nowrap">
                    {RECRUITMENT_MONTHS[scheduleMonth]} 2035
                  </span>
                  <button
                    type="button"
                    onClick={() => {
                      if (weekStartDay + 7 > 24) {
                        setScheduleMonth((m) => (m === 11 ? 0 : m + 1));
                        setWeekStartDay(1);
                      } else {
                        setWeekStartDay((w) => w + 7);
                      }
                    }}
                    className="h-7 w-7 rounded-[8px] border border-[#EBECEB] bg-white hover:bg-[#F1F5F2] flex items-center justify-center shrink-0 cursor-pointer transition-colors shadow-2xs"
                    title="Next Week"
                    aria-label="Next week"
                  >
                    <ChevronRight className="h-3.5 w-3.5 text-[#203430]" />
                  </button>
                </div>

                {/* Seven-day horizontal column selector (Mint-teal pill highlight like Figma) */}
                <div className="grid grid-cols-7 gap-1 text-center">
                  {["S", "M", "T", "W", "T", "F", "S"].map((weekday, idx) => {
                    const dayNum = visibleWeekDays[idx];
                    const dayEvs = allRecruitmentEvents.filter(
                      (ev) => Number(ev.day) === dayNum && Number(ev.month ?? 5) === scheduleMonth
                    );
                    const hasEvents = dayEvs.length > 0;
                    const isSelected = dayNum === selectedScheduleDay;

                    return (
                      <button
                        key={`${weekday}-${dayNum}-${idx}`}
                        type="button"
                        onClick={() => {
                          setSelectedScheduleDay(dayNum);
                          setScheduleCardTab("schedule");
                        }}
                        className={cn(
                          "py-2 px-1 rounded-[10px] flex flex-col items-center justify-center gap-0.5 transition-colors cursor-pointer relative",
                          isSelected
                            ? "bg-[#35BFA3] text-white font-bold shadow-2xs"
                            : "bg-transparent text-[#203430] hover:bg-white/80"
                        )}
                      >
                        <span
                          className={cn(
                            "text-[9.5px] font-medium leading-none",
                            isSelected ? "text-white/95" : "text-[#63716E]"
                          )}
                        >
                          {weekday}
                        </span>
                        <span
                          className={cn(
                            "text-[11.5px] leading-tight tabular-nums mt-0.5",
                            isSelected
                              ? "font-bold text-white"
                              : hasEvents
                                ? "font-bold text-[#0E4D41]"
                                : "font-semibold text-[#203430]"
                          )}
                        >
                          {dayNum}
                        </span>
                        {hasEvents && !isSelected && (
                          <span className="h-1 w-1 rounded-full bg-[#0E4D41]" />
                        )}
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Interview & Schedule Timeline */}
              {scheduleCardTab === "schedule" ? (
                <div className="flex-1 flex flex-col justify-between gap-4">
                  <div className="space-y-3">
                    {selectedDayRecruitmentSchedules.length === 0 ? (
                      <div className="py-5 px-3 text-center border border-dashed border-[#DCE2E0] rounded-[12px] bg-[#F7F9F8] space-y-2">
                        <p className="text-[11.5px] font-semibold text-[#203430]">
                          No schedules for {selectedScheduleDay} {RECRUITMENT_MONTHS[scheduleMonth]}
                        </p>
                        <p className="text-[10px] text-[#63716E]">
                          Select a highlighted date or view upcoming milestones.
                        </p>
                        <div className="flex items-center justify-center gap-2 pt-0.5">
                          <button
                            type="button"
                            onClick={() => setScheduleCardTab("upcoming")}
                            className="h-7 px-2.5 rounded-lg bg-white border border-[#DCE2E0] hover:bg-[#F1F5F9] text-[10.5px] font-semibold text-[#0E4D41] cursor-pointer"
                          >
                            Upcoming ({upcomingRecruitmentEvents.length})
                          </button>
                          {canManageRecruitment && (
                            <button
                              type="button"
                              onClick={() => {
                                setNewSchedDay(selectedScheduleDay);
                                setIsScheduleModalOpen(true);
                              }}
                              className="h-7 px-2.5 rounded-lg bg-[#0E4D41] hover:bg-[#0B3C32] text-white text-[10.5px] font-semibold cursor-pointer"
                            >
                              + Schedule
                            </button>
                          )}
                        </div>
                      </div>
                    ) : (
                      selectedDayRecruitmentSchedules.map((s, idx) => (
                        <div key={s.id || idx} className="flex items-stretch gap-2.5">
                          {/* Vertical Timeline Track + Mint-Teal Marker */}
                          <div className="flex flex-col items-center pt-2 shrink-0">
                            <div className="h-2.5 w-2.5 rounded-full bg-[#35BFA3] ring-4 ring-[#EFF7F4] shrink-0" />
                            {(idx !== selectedDayRecruitmentSchedules.length - 1 ||
                              selectedDayRecruitmentSchedules.length < 3) && (
                              <div className="w-px flex-1 bg-[#E5E6E6] mt-1.5" />
                            )}
                          </div>

                          {/* Soft Sage-Green Event Card */}
                          <button
                            type="button"
                            onClick={() => setInspectEvent(s)}
                            className="flex-1 bg-[#E4F2D3] hover:bg-[#D9ECC4] p-3 rounded-[10px] min-w-0 text-left transition-colors cursor-pointer"
                          >
                            <p className="text-[10px] font-medium text-[#5E706C] tabular-nums leading-none">
                              {s.time}
                            </p>
                            <h4 className="text-[12px] font-bold text-[#203430] mt-1 leading-snug">
                              {s.title}
                            </h4>
                            <p className="text-[10.5px] text-[#5E706C] mt-0.5 truncate">
                              {s.location}
                            </p>
                          </button>
                        </div>
                      ))
                    )}

                    {/* Continue timeline seamlessly with next genuine upcoming items when selected day has few events */}
                    {selectedDayRecruitmentSchedules.length < 4 &&
                      (() => {
                        const nextItems = upcomingRecruitmentEvents
                          .filter(
                            (ev) =>
                              !(
                                Number(ev.day) === Number(selectedScheduleDay) &&
                                Number(ev.month ?? 5) === scheduleMonth
                              )
                          )
                          .slice(0, Math.max(0, 4 - selectedDayRecruitmentSchedules.length));
                        if (nextItems.length === 0) return null;
                        return nextItems.map((s, idx) => (
                          <div key={s.id || `up-${idx}`} className="flex items-stretch gap-2.5">
                            <div className="flex flex-col items-center pt-2 shrink-0">
                              <div className="h-2.5 w-2.5 rounded-full bg-[#35BFA3] ring-4 ring-[#EFF7F4] shrink-0" />
                              {idx !== nextItems.length - 1 && (
                                <div className="w-px flex-1 bg-[#E5E6E6] mt-1.5" />
                              )}
                            </div>
                            <button
                              type="button"
                              onClick={() => setInspectEvent(s)}
                              className="flex-1 bg-[#E4F2D3] hover:bg-[#D9ECC4] p-3 rounded-[10px] min-w-0 text-left transition-colors cursor-pointer"
                            >
                              <p className="text-[10px] font-medium text-[#5E706C] tabular-nums leading-none">
                                {s.day} {SHORT_MONTHS[s.month ?? 5]} · {s.time}
                              </p>
                              <h4 className="text-[12px] font-bold text-[#203430] mt-1 leading-snug truncate">
                                {s.title}
                              </h4>
                              <p className="text-[10.5px] text-[#5E706C] mt-0.5 truncate">
                                {s.location}
                              </p>
                            </button>
                          </div>
                        ));
                      })()}
                  </div>

                  {canManageRecruitment && (
                    <button
                      type="button"
                      onClick={() => {
                        setNewSchedDay(selectedScheduleDay);
                        setIsScheduleModalOpen(true);
                      }}
                      className="w-full h-8 rounded-[10px] border border-dashed border-[#DCE2E0] bg-[#FAFBFB] hover:bg-[#EFF6EA] hover:border-[#0E4D41]/40 text-[11px] font-semibold text-[#0E4D41] inline-flex items-center justify-center gap-1.5 transition-colors cursor-pointer"
                    >
                      <Plus className="h-3.5 w-3.5" />
                      <span>Schedule Interview</span>
                    </button>
                  )}
                </div>
              ) : (
                <div className="space-y-2 max-h-[300px] overflow-y-auto pr-0.5">
                  {upcomingRecruitmentEvents.map((ev, idx) => (
                    <button
                      key={ev.id || idx}
                      type="button"
                      onClick={() => {
                        setScheduleMonth(ev.month);
                        setSelectedScheduleDay(ev.day);
                        setWeekStartDay(Math.max(1, Math.min(24, ev.day - 3)));
                        setScheduleCardTab("schedule");
                      }}
                      className="w-full text-left bg-[#F7F9F8] hover:bg-[#E4F2D3]/60 px-3 py-2 rounded-[10px] flex items-center justify-between gap-2 transition-colors cursor-pointer border border-transparent hover:border-[#D4E6BE]"
                    >
                      <div className="min-w-0">
                        <p className="text-[11.5px] font-bold text-[#203430] truncate">
                          {ev.title}
                        </p>
                        <p className="text-[10px] text-[#63716E] truncate">
                          {ev.time} · {ev.location}
                        </p>
                      </div>
                      <span className="text-[10px] font-bold text-[#0E4D41] bg-white px-2 py-0.5 rounded-[6px] border border-[#DCE2E0] shrink-0 tabular-nums">
                        {ev.day} {SHORT_MONTHS[ev.month]}
                      </span>
                    </button>
                  ))}
                </div>
              )}
            </div>
          </div>
        </div>
      </div>

      {/* Footer */}
      <footer className="mt-10 sm:mt-14 py-6 border-t border-[#EBECEB] flex flex-col sm:flex-row items-center justify-between gap-4 sm:gap-6">
        <div className="flex flex-col sm:flex-row items-center gap-4 sm:gap-6 lg:gap-12">
          <p className="text-[12px] font-bold text-[#203430]">Copyright © 2025 Peterdraw</p>
          <div className="flex flex-wrap justify-center gap-4 sm:gap-6">
            {["Privacy Policy", "Term and conditions", "Contact"].map((l) => (
              <a
                key={l}
                href="#"
                onClick={(e) => e.preventDefault()}
                className="text-[12px] text-[#63716E] hover:text-[#0E4D41] transition-colors whitespace-nowrap"
              >
                {l}
              </a>
            ))}
          </div>
        </div>
        <div className="flex gap-4">
          {[Facebook, Twitter, Instagram, Youtube, Linkedin].map((Icon, i) => (
            <Icon
              key={i}
              className="h-4 w-4 text-[#63716E] cursor-pointer hover:text-[#0E4D41]"
            />
          ))}
        </div>
      </footer>

      {/* =========================================================================
          CANDIDATE DETAIL & STAGE MANAGEMENT MODAL
          ========================================================================= */}
      {inspectCandidate && (
        <div
          className="fixed inset-0 z-[120] bg-[#203430]/40 backdrop-blur-[1px] flex items-center justify-center p-4 animate-backdrop-in"
          onClick={() => setInspectCandidate(null)}
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="candidate-detail-title"
            className="w-full max-w-md bg-white rounded-2xl border border-[#EBECEB] shadow-2xl overflow-hidden animate-modal-in"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="px-5 py-4 border-b border-[#EBECEB] flex items-center justify-between gap-3">
              <div className="flex items-center gap-3 min-w-0">
                <img
                  src={inspectCandidate.avatar}
                  alt={inspectCandidate.name}
                  className="h-10 w-10 rounded-full object-cover border border-[#35BFA3]/30 shrink-0"
                />
                <div className="min-w-0">
                  <h3
                    id="candidate-detail-title"
                    className="text-[14.5px] font-bold text-[#203430] truncate"
                  >
                    {inspectCandidate.name}
                  </h3>
                  <p className="text-[11.5px] text-[#63716E] truncate">
                    {inspectCandidate.job} · {inspectCandidate.subJob || inspectCandidate.dept}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setInspectCandidate(null)}
                className="h-8 w-8 rounded-lg hover:bg-[#F7F9F8] text-[#63716E] flex items-center justify-center cursor-pointer"
                aria-label="Close candidate details"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="p-5 space-y-4 text-xs">
              <div className="grid grid-cols-2 gap-3 bg-[#F7F9F8] border border-[#EBECEB] rounded-xl p-3">
                <div>
                  <span className="text-[10.5px] text-[#63716E] block">Email</span>
                  <span className="font-medium text-[#203430] inline-flex items-center gap-1 mt-0.5 break-all">
                    <Mail className="h-3 w-3 text-[#63716E] shrink-0" />
                    {inspectCandidate.email}
                  </span>
                </div>
                <div>
                  <span className="text-[10.5px] text-[#63716E] block">Source &amp; Applied</span>
                  <span className="font-semibold text-[#203430] block mt-0.5">
                    {normalizeSourceLabel(inspectCandidate.source)} · {inspectCandidate.date}
                  </span>
                </div>
                <div>
                  <span className="text-[10.5px] text-[#63716E] block">Arrangement</span>
                  <span className="font-semibold text-[#203430] block mt-0.5">
                    {inspectCandidate.type} · {inspectCandidate.model}
                  </span>
                </div>
                <div>
                  <span className="text-[10.5px] text-[#63716E] block">Location</span>
                  <span className="font-medium text-[#203430] inline-flex items-center gap-1 mt-0.5">
                    <MapPin className="h-3 w-3 text-[#63716E] shrink-0" />
                    {inspectCandidate.location || "Remote / HQ"}
                  </span>
                </div>
              </div>

              <div className="space-y-2">
                <div className="flex items-center justify-between">
                  <span className="text-[11px] font-bold uppercase tracking-wider text-[#63716E]">
                    Recruitment Stage
                  </span>
                  <span className="text-[11.5px] font-bold text-[#0E4D41]">
                    {STAGE_LABELS[inspectCandidate.stage]}
                  </span>
                </div>
                <div className="grid grid-cols-5 gap-1.5">
                  {([1, 2, 3, 4, 5] as const).map((s) => (
                    <button
                      key={s}
                      type="button"
                      disabled={!canManageRecruitment}
                      onClick={() => handleUpdateStage(inspectCandidate.id, s)}
                      title={STAGE_LABELS[s]}
                      className={cn(
                        "h-8 rounded-lg text-[11px] font-bold border transition-colors",
                        canManageRecruitment ? "cursor-pointer" : "cursor-default",
                        s < inspectCandidate.stage
                          ? "bg-[#E4F2D3] border-[#CBE0B4] text-[#0E4D41]"
                          : s === inspectCandidate.stage
                            ? "bg-[#35BFA3] border-[#35BFA3] text-white"
                            : "bg-[#F7F9F8] border-[#DCE2E0] text-[#63716E] hover:bg-white"
                      )}
                    >
                      {s}
                    </button>
                  ))}
                </div>
                <p className="text-[10.5px] text-[#63716E]">
                  1: Received · 2: Interview · 3: Final · 4: Test · 5: Hired
                </p>
              </div>
            </div>

            <div className="px-5 py-3.5 border-t border-[#EBECEB] bg-[#FAFBFB] flex flex-wrap items-center justify-between gap-2">
              {canManageRecruitment && (
                <button
                  type="button"
                  onClick={() => {
                    setSchedApplicationId(inspectCandidate.id);
                    setNewSchedTitle("Candidate Interview");
                    setNewSchedCandidate(inspectCandidate.name);
                    setNewSchedRole(inspectCandidate.job);
                    setNewSchedDay(selectedScheduleDay);
                    setInspectCandidate(null);
                    setIsScheduleModalOpen(true);
                  }}
                  className="h-9 px-3 rounded-lg border border-[#DCE2E0] bg-white hover:bg-[#F7F9F8] text-xs font-semibold text-[#203430] inline-flex items-center gap-1.5 cursor-pointer"
                >
                  <CalendarDays className="h-3.5 w-3.5 text-[#0E4D41]" />
                  Schedule Interview
                </button>
              )}

              <div className="flex items-center gap-2 ml-auto">
                {inspectCandidate.stage === 5 &&
                  (inspectCandidate.onboardedEmployeeId ? (
                    <button
                      type="button"
                      onClick={() => {
                        const empId = inspectCandidate.onboardedEmployeeId!;
                        setInspectCandidate(null);
                        navigate(`/employees/${encodeURIComponent(empId)}`);
                      }}
                      className="h-9 px-3.5 rounded-lg bg-[#E4F2D3] hover:bg-[#d8e8c5] text-[#0E4D41] text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
                    >
                      <span>
                        {inspectCandidate.onboardedEmployeeId.length > 16
                          ? "Onboarded"
                          : `Onboarded (${inspectCandidate.onboardedEmployeeId})`}
                      </span>
                      <ArrowRight className="h-3.5 w-3.5" />
                    </button>
                  ) : canManageRecruitment ? (
                    <button
                      type="button"
                      onClick={() => {
                        const candId = inspectCandidate.id;
                        setInspectCandidate(null);
                        navigate(`/employees/new?candidateId=${encodeURIComponent(candId)}`);
                      }}
                      className="h-9 px-3.5 rounded-lg bg-[#0E4D41] hover:bg-[#0B3C32] text-white text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
                    >
                      <span>Onboard Hire</span>
                      <ArrowRight className="h-3.5 w-3.5" />
                    </button>
                  ) : null)}

                <button
                  type="button"
                  onClick={() => setInspectCandidate(null)}
                  className="h-9 px-3.5 rounded-lg border border-[#DCE2E0] bg-white hover:bg-[#F7F9F8] text-xs font-semibold text-[#203430] cursor-pointer"
                >
                  Close
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* =========================================================================
          SCHEDULE EVENT DETAIL MODAL
          ========================================================================= */}
      {inspectEvent && (
        <div
          className="fixed inset-0 z-[120] bg-[#203430]/40 backdrop-blur-[1px] flex items-center justify-center p-4 animate-backdrop-in"
          onClick={() => setInspectEvent(null)}
        >
          <div
            role="dialog"
            aria-modal="true"
            className="w-full max-w-sm bg-white rounded-2xl border border-[#EBECEB] shadow-2xl p-5 space-y-4 animate-modal-in"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start justify-between gap-2">
              <div className="space-y-1">
                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-[#E4F2D3] text-[#0E4D41] text-[10.5px] font-bold">
                  <Clock className="h-3 w-3" />
                  {inspectEvent.time} · {inspectEvent.day}{" "}
                  {SHORT_MONTHS[inspectEvent.month ?? scheduleMonth]} 2035
                </span>
                <h3 className="text-[15px] font-bold text-[#203430]">{inspectEvent.title}</h3>
              </div>
              <button
                type="button"
                onClick={() => setInspectEvent(null)}
                className="h-7 w-7 rounded-lg hover:bg-[#F7F9F8] text-[#63716E] flex items-center justify-center cursor-pointer"
                aria-label="Close schedule details"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="rounded-xl bg-[#F7F9F8] border border-[#EBECEB] p-3 text-xs space-y-1.5">
              <p className="text-[#63716E]">
                <strong className="text-[#203430]">Category:</strong> {inspectEvent.category}
              </p>
              <p className="text-[#63716E]">
                <strong className="text-[#203430]">Details:</strong> {inspectEvent.location}
              </p>
            </div>

            <div className="flex items-center justify-end gap-2">
              <button
                type="button"
                onClick={() => {
                  setInspectEvent(null);
                  navigate("/calendar");
                }}
                className="h-8 px-3 rounded-lg bg-[#EFF6EA] hover:bg-[#E4F2D3] text-[#0E4D41] text-xs font-semibold cursor-pointer"
              >
                Open Calendar
              </button>
              <button
                type="button"
                onClick={() => setInspectEvent(null)}
                className="h-8 px-3 rounded-lg bg-[#0E4D41] hover:bg-[#0B3C32] text-white text-xs font-semibold cursor-pointer"
              >
                Done
              </button>
            </div>
          </div>
        </div>
      )}

      {/* =========================================================================
          ADD RECRUITMENT SCHEDULE MODAL
          ========================================================================= */}
      {isScheduleModalOpen && (
        <div
          className="fixed inset-0 z-[120] bg-[#203430]/40 backdrop-blur-[1px] flex items-center justify-center p-4 animate-backdrop-in"
          onClick={() => setIsScheduleModalOpen(false)}
        >
          <form
            onSubmit={handleAddRecruitmentSchedule}
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-sm bg-white rounded-2xl border border-[#EBECEB] shadow-2xl p-5 space-y-3.5 text-xs animate-modal-in"
          >
            <div className="flex items-center justify-between">
              <h3 className="text-[14.5px] font-bold text-[#203430]">
                Schedule Interview ({RECRUITMENT_MONTHS[scheduleMonth]} 2035)
              </h3>
              <button
                type="button"
                onClick={() => setIsScheduleModalOpen(false)}
                className="h-7 w-7 rounded-lg hover:bg-[#F7F9F8] text-[#63716E] flex items-center justify-center cursor-pointer"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="space-y-1">
              <label className="font-semibold text-[#203430] block">Interview Title *</label>
              <input
                type="text"
                required
                value={newSchedTitle}
                onChange={(e) => setNewSchedTitle(e.target.value)}
                placeholder="e.g. Technical Assessment"
                className="w-full h-9 px-3 rounded-lg border border-[#DCE2E0] outline-none focus:border-[#0E4D41]"
              />
            </div>

            <div className="grid grid-cols-2 gap-2.5">
              <div className="space-y-1">
                <label className="font-semibold text-[#203430] block">Day (1–30)</label>
                <input
                  type="number"
                  min={1}
                  max={30}
                  value={newSchedDay}
                  onChange={(e) => setNewSchedDay(Number(e.target.value))}
                  className="w-full h-9 px-3 rounded-lg border border-[#DCE2E0] outline-none focus:border-[#0E4D41]"
                />
              </div>
              <div className="space-y-1">
                <label className="font-semibold text-[#203430] block">Time</label>
                <input
                  type="text"
                  value={newSchedTime}
                  onChange={(e) => setNewSchedTime(e.target.value)}
                  placeholder="01:00 PM"
                  className="w-full h-9 px-3 rounded-lg border border-[#DCE2E0] outline-none focus:border-[#0E4D41]"
                />
              </div>
            </div>

            <div className="grid grid-cols-2 gap-2.5">
              <div className="space-y-1">
                <label className="font-semibold text-[#203430] block">Candidate Name</label>
                <input
                  type="text"
                  value={newSchedCandidate}
                  onChange={(e) => setNewSchedCandidate(e.target.value)}
                  placeholder="Candidate"
                  className="w-full h-9 px-3 rounded-lg border border-[#DCE2E0] outline-none focus:border-[#0E4D41]"
                />
              </div>
              <div className="space-y-1">
                <label className="font-semibold text-[#203430] block">Role / Room</label>
                <input
                  type="text"
                  value={newSchedRole}
                  onChange={(e) => setNewSchedRole(e.target.value)}
                  placeholder="Product Designer"
                  className="w-full h-9 px-3 rounded-lg border border-[#DCE2E0] outline-none focus:border-[#0E4D41]"
                />
              </div>
            </div>

            <div className="pt-2 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setIsScheduleModalOpen(false)}
                className="h-8 px-3 rounded-lg border border-[#DCE2E0] bg-white text-[#203430] font-semibold cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                className="h-8 px-3.5 rounded-lg bg-[#0E4D41] hover:bg-[#0B3C32] text-white font-semibold cursor-pointer"
              >
                Save Schedule
              </button>
            </div>
          </form>
        </div>
      )}
    </AppLayout>
  );
}
