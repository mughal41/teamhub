import * as React from "react";
import { AppLayout } from "../components/layout/AppLayout";
import {
  ArrowLeft,
  MoreHorizontal,
  Mail,
  Phone,
  MapPin,
  Calendar as CalendarIcon,
  Linkedin,
  Instagram,
  FileText,
  TrendingUp,
  User,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Check,
  Download,
  Copy,
  Printer,
  Upload,
  Plus,
  Share2,
  X,
  Edit,
  Clock,
  CheckCircle2,
  Award,
  ShieldCheck,
  Trash2,
  Archive,
  Lock,
  RotateCcw,
  FileClock,
  Users,
  UserPlus2,
  AlertTriangle,
  History,
} from "lucide-react";
import { getEmployeeContractAlert } from "../lib/policyRules";
import { CardActionMenu } from "../components/ui/CardActionMenu";
import {
  AreaChart,
  Area,
  XAxis,
  YAxis,
  CartesianGrid,
  ResponsiveContainer,
} from "recharts";
import { cn } from "@/src/lib/utils";
import { useNavigate, useParams, useSearchParams, Navigate } from "react-router-dom";
import {
  getCollection,
  saveCollection,
  initialEmployees,
  generateInitialsAvatarDataUri,
  Employee,
  AttendanceRecord,
  LeaveActivityItem,
} from "../lib/db";
import { useAuth } from "../context/AuthContext";
import {
  canLeadOutrankMember,
  getOrgRole,
  getOrgRoles,
  type OrgRoleDefinition,
  type OrgRoleId,
} from "../lib/rbac";
import { getVisibleNames, matchesVisibleName, ROLE_IDENTITY } from "../lib/roleScope";
import {
  getAuditLogs,
  getDirectReportEmployees,
  getUserGovernanceMap,
  logAuditEvent,
  setEmployeeManager,
  toggleUserTwoFactor,
  updateUserGovernanceRole,
  wouldCreateReportingCycle,
} from "../lib/auditLog";
import { AssignTeamModal } from "../components/admin/AssignTeamModal";
import {
  ReportsToSelectDropdown,
  StyledSelectDropdown,
} from "../components/admin/AdminSelectDropdowns";
import { TeamHubSelect } from "../components/ui/TeamHubSelect";
import { EmployeePhotoUploader } from "../components/onboarding/EmployeePhotoUploader";
import { MobileQuickActionBar } from "../components/layout/MobileQuickActionBar";
import { OnboardingComplianceAccordion } from "../components/onboarding/OnboardingComplianceAccordion";
import {
  computeLifecycleFromOnboarding,
  createComplianceReviewChecklist,
  getExpiredDocuments,
  getProfileOnboardingPhase,
  isChecklistItemComplete,
  waiveChecklistItem,
  type DocumentRecordMeta,
  type OnboardingChecklistItem,
} from "../lib/onboardingLifecycle";
import { getOperationalDateConfig } from "../lib/onboardingPresets";
import { parseNumericMoney } from "../lib/onboardingValidation";
import { LiveEmployeeDetailsView } from "./people/LiveEmployeeDetailsView";

export default function EmployeeDetailsPage({
  selfProfileMode = false,
}: {
  selfProfileMode?: boolean;
}) {
  const { isApiMode } = useAuth();
  if (isApiMode) return <LiveEmployeeDetailsView selfProfileMode={selfProfileMode} />;
  return <DemoEmployeeDetailsPage selfProfileMode={selfProfileMode} />;
}

// Social media icon for X
function XLogo({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" fill="currentColor" className={className}>
      <path d="M18.244 2.25h3.308l-7.227 8.26 8.502 11.24H16.17l-5.214-6.817L4.99 21.75H1.68l7.73-8.835L1.254 2.25H8.08l4.713 6.231zm-1.161 17.52h1.833L7.084 4.126H5.117z" />
    </svg>
  );
}

interface PerformanceRecord {
  month: string;
  score: number;
  date?: string;
  notes?: string;
}

interface HoursRecord {
  day: string; // "M" | "T" | "W" | "T" | "F" | "S" | "S"
  time: string; // "8:00"
  fillHeight: string; // "100%"
  isThu?: boolean;
}

interface DocumentItem {
  name: string;
  size: string;
  date?: string;
  status?: string;
}

interface NoteItem {
  title: string;
  date: string;
  desc: string;
}

interface PayrollConfig {
  salary: string;
  allowances: { label: string; amount: number }[];
  benefits: { label: string; amount: number }[];
}

function DemoEmployeeDetailsPage({
  selfProfileMode = false,
}: {
  selfProfileMode?: boolean;
}) {
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();
  const { id } = useParams<{ id: string }>();
  const { user, canView, canManage } = useAuth();

  // Load employee dynamically from localStorage database
  const [employeeStore, setEmployeeStore] = React.useState<Employee[]>(() => {
    return getCollection<Employee[]>("db_employees", initialEmployees);
  });

  const selfIdentity = user ? ROLE_IDENTITY[user.roleId] : null;

  const employee = React.useMemo(() => {
    const targetId = selfProfileMode ? selfIdentity?.employeeId : id;
    if (targetId) {
      const byId = employeeStore.find((e) => e.id === targetId);
      if (byId) return byId;
    }
    if (selfProfileMode && selfIdentity?.employeeName) {
      const byName = employeeStore.find(
        (e) => e.name.toLowerCase() === selfIdentity.employeeName.toLowerCase()
      );
      if (byName) return byName;
    }
    return (
      initialEmployees.find((e) => e.id === (targetId || "EMP-0289")) ||
      initialEmployees.find((e) => e.id === "EMP-0289") ||
      initialEmployees[0]
    );
  }, [employeeStore, id, selfProfileMode, selfIdentity]);

  const isViewingOwnProfile = Boolean(
    selfProfileMode ||
      (selfIdentity &&
        (employee?.id === selfIdentity.employeeId ||
          employee?.name?.toLowerCase() === selfIdentity.employeeName.toLowerCase()))
  );

  // Block opening profiles outside role scope, while allowing users to open their own profile
  const canOpenThisProfile = React.useMemo(() => {
    if (!user) return false;
    if (isViewingOwnProfile && canView("profile")) return true;
    if (!canView("employees")) return false;
    const visible = getVisibleNames(user.roleId, "employees");
    return matchesVisibleName(employee?.name, visible);
  }, [user, employee?.name, canView, isViewingOwnProfile]);

  // Toast message & unobtrusive completion notification
  const [toastMessage, setToastMessage] = React.useState<string | null>(null);
  const [completionNotice, setCompletionNotice] = React.useState<{
    title: string;
    description: string;
  } | null>(null);
  React.useEffect(() => {
    if (toastMessage) {
      const timer = setTimeout(() => setToastMessage(null), 3000);
      return () => clearTimeout(timer);
    }
  }, [toastMessage]);
  React.useEffect(() => {
    if (completionNotice) {
      const timer = setTimeout(() => setCompletionNotice(null), 6000);
      return () => clearTimeout(timer);
    }
  }, [completionNotice]);

  // Dropdown menus states for "..." buttons
  const [activeMenu, setActiveMenu] = React.useState<string | null>(null);
  const [activePicker, setActivePicker] = React.useState<string | null>(null);

  // Filter pickers
  const [performanceRange, setPerformanceRange] = React.useState("Last Year");
  const [hoursRange, setHoursRange] = React.useState("This Week");

  // Calendar month state
  const [calendarMonth, setCalendarMonth] = React.useState("June 2035");

  const isSeededHistoricalEmployee = React.useMemo(
    () =>
      initialEmployees.some((e) => e.id === employee.id) &&
      !employee.onboardingSource &&
      employee.status !== "Scheduled" &&
      employee.status !== "Draft",
    [employee]
  );

  // Default baseline data ONLY for historical seeded employees
  const defaultPerformanceData: PerformanceRecord[] = React.useMemo(
    () =>
      isSeededHistoricalEmployee
        ? [
            { month: "Jan", score: 70 },
            { month: "Feb", score: 79 },
            { month: "Mar", score: 84 },
            { month: "Apr", score: 74 },
            { month: "May", score: 68 },
            { month: "Jun", score: 64 },
            { month: "Jul", score: 58 },
            { month: "Aug", score: 67 },
            { month: "Sep", score: 80.5 },
            { month: "Oct", score: 74 },
            { month: "Nov", score: 82 },
            { month: "Dec", score: 86.75 },
          ]
        : [],
    [isSeededHistoricalEmployee]
  );

  const defaultHoursData: HoursRecord[] = React.useMemo(
    () =>
      isSeededHistoricalEmployee
        ? [
            { day: "M", time: "8:00", fillHeight: "100%", isThu: false },
            { day: "T", time: "7:30", fillHeight: "94%", isThu: false },
            { day: "W", time: "4:00", fillHeight: "50%", isThu: false },
            { day: "T", time: "8:00", fillHeight: "100%", isThu: true },
            { day: "F", time: "7:00", fillHeight: "88%", isThu: false },
            { day: "S", time: "0:00", fillHeight: "0%", isThu: false },
            { day: "S", time: "0:00", fillHeight: "0%", isThu: false },
          ]
        : [],
    [isSeededHistoricalEmployee]
  );

  const defaultDocuments: DocumentItem[] = React.useMemo(() => {
    if (isSeededHistoricalEmployee) {
      return [
        { name: "Performance Evaluation...", size: "1.24 MB", status: "Verified" },
        { name: "Contract Agreement.pdf", size: "895 KB", status: "Verified" },
        { name: "Curriculum Vitae.pdf", size: "1.27 MB", status: "Verified" },
        { name: "Portfolio.pdf", size: "3.68 MB", status: "Verified" },
      ];
    }
    return Object.values(employee.uploadedDocs || {}).map((d) => ({
      name: d.name || d.label,
      size: d.size || "0 KB",
      status: d.state,
    }));
  }, [employee.uploadedDocs, isSeededHistoricalEmployee]);

  const defaultNotes: NoteItem[] = React.useMemo(
    () =>
      isSeededHistoricalEmployee
        ? [
            {
              title: "Promotion Feedback",
              date: "10 January 2035",
              desc: "Promoted from HR Assistant to HR Officer due to consistent performance and leadership in onboarding initiatives.",
            },
            {
              title: "Employee Appreciation",
              date: "02 May 2035",
              desc: "Recognized by the Head of HR for successfully leading the Q2 training rollout with a 98% participation rate.",
            },
          ]
        : [],
    [isSeededHistoricalEmployee]
  );

  const defaultPayrollConfig: PayrollConfig = React.useMemo(() => {
    if (isSeededHistoricalEmployee) {
      return {
        salary: employee.id === "EMP-0178" ? "3,100" : "3,200",
        allowances: [
          { label: "Transportation", amount: 120 },
          { label: "Meal", amount: 110 },
          { label: "Internet (Hybrid)", amount: 70 },
        ],
        benefits: [
          { label: "Health Insurance", amount: 120 },
          { label: "Life Insurance", amount: 40 },
          { label: "Company Device", amount: 65 },
          { label: "Training Program", amount: 80 },
          { label: "Fitness Membership", amount: 50 },
        ],
      };
    }
    const parsedSalary = parseNumericMoney(employee.salary || "");
    const allowances: { label: string; amount: number }[] = [];
    if (employee.allowanceTrans) allowances.push({ label: "Transportation", amount: 120 });
    if (employee.allowanceMeal) allowances.push({ label: "Meal", amount: 110 });
    if (employee.allowanceInternet) allowances.push({ label: "Internet (Hybrid)", amount: 70 });
    const benefits: { label: string; amount: number }[] = [];
    if (employee.benefitHealth) benefits.push({ label: "Health Insurance", amount: 120 });
    if (employee.benefitLife) benefits.push({ label: "Life Insurance", amount: 40 });
    if (employee.benefitDevice) benefits.push({ label: "Company Device", amount: 65 });
    if (employee.benefitTraining) benefits.push({ label: "Training Program", amount: 80 });
    if (employee.benefitTuition) benefits.push({ label: "Tuition Support", amount: 100 });
    if (employee.benefitFitness) benefits.push({ label: "Fitness Membership", amount: 50 });
    if (employee.benefitMental) benefits.push({ label: "Mental Health Support", amount: 45 });
    return {
      salary: parsedSalary > 0 ? parsedSalary.toLocaleString() : "0",
      allowances,
      benefits,
    };
  }, [employee, isSeededHistoricalEmployee]);

  // Persistent per-employee datasets
  const perfStorageKey = `db_employee_perf_${employee.id}`;
  const hoursStorageKey = `db_employee_hours_${employee.id}`;
  const docsStorageKey = `db_employee_docs_${employee.id}`;
  const notesStorageKey = `db_employee_notes_${employee.id}`;
  const payrollStorageKey = `db_employee_payroll_${employee.id}`;

  const [performanceData, setPerformanceData] = React.useState<PerformanceRecord[]>(() => {
    return getCollection<PerformanceRecord[]>(perfStorageKey, defaultPerformanceData);
  });

  const [hoursData, setHoursData] = React.useState<HoursRecord[]>(() => {
    return getCollection<HoursRecord[]>(hoursStorageKey, defaultHoursData);
  });

  const [documents, setDocuments] = React.useState<DocumentItem[]>(() => {
    return getCollection<DocumentItem[]>(docsStorageKey, defaultDocuments);
  });

  const [notes, setNotes] = React.useState<NoteItem[]>(() => {
    return getCollection<NoteItem[]>(notesStorageKey, defaultNotes);
  });

  const [payrollConfig, setPayrollConfig] = React.useState<PayrollConfig>(() => {
    return getCollection<PayrollConfig>(payrollStorageKey, defaultPayrollConfig);
  });

  // Re-read storage whenever the active employee changes
  React.useEffect(() => {
    setPerformanceData(getCollection<PerformanceRecord[]>(`db_employee_perf_${employee.id}`, defaultPerformanceData));
    setHoursData(getCollection<HoursRecord[]>(`db_employee_hours_${employee.id}`, defaultHoursData));
    setDocuments(getCollection<DocumentItem[]>(`db_employee_docs_${employee.id}`, defaultDocuments));
    setNotes(getCollection<NoteItem[]>(`db_employee_notes_${employee.id}`, defaultNotes));
    setPayrollConfig(getCollection<PayrollConfig>(`db_employee_payroll_${employee.id}`, defaultPayrollConfig));
  }, [
    employee.id,
    defaultPerformanceData,
    defaultHoursData,
    defaultDocuments,
    defaultNotes,
    defaultPayrollConfig,
  ]);

  // Leaves real-time dataset from db_leaves
  const [leavesStore] = React.useState<LeaveActivityItem[]>(() => {
    return getCollection<LeaveActivityItem[]>("db_leaves", []);
  });

  const userLeaves = React.useMemo(() => {
    return leavesStore.filter(
      (l) => l.id === employee.id || l.name?.toLowerCase() === employee.name?.toLowerCase()
    );
  }, [leavesStore, employee]);

  // Attendance real-time dataset from db_attendance
  const [attendanceStore, setAttendanceStore] = React.useState<AttendanceRecord[]>(() => {
    return getCollection<AttendanceRecord[]>("db_attendance", []);
  });

  const userAttendance = React.useMemo(() => {
    return attendanceStore.filter(
      (a) => a.id === employee.id || a.name?.toLowerCase() === employee.name?.toLowerCase()
    );
  }, [attendanceStore, employee]);

  // Modals state
  const [modalType, setModalType] = React.useState<
    | "edit-personal"
    | "add-doc"
    | "add-note"
    | "edit-payroll"
    | "log-performance"
    | "log-hours"
    | "log-attendance"
    | null
  >(null);

  const buildPersonalFormState = React.useCallback(
    () => ({
      gender:
        employee.gender ||
        (isSeededHistoricalEmployee
          ? employee.id === "EMP-0178"
            ? "Male"
            : "Female"
          : "Not specified"),
      birthDate:
        employee.birthDate ||
        (isSeededHistoricalEmployee ? "28 March 1993" : "Not provided"),
      email:
        employee.email ||
        (isSeededHistoricalEmployee
          ? employee.id === "EMP-0289"
            ? "mia.torres@company.com"
            : `${employee.name.toLowerCase().replace(/\s+/g, ".")}@teamhub.io`
          : "Not provided"),
      phone:
        employee.phone ||
        (isSeededHistoricalEmployee
          ? employee.id === "EMP-0289"
            ? "+62 812-3456-7890"
            : "+1 (555) 762-3391"
          : "Not provided"),
      address:
        employee.address ||
        employee.location ||
        employee.officeLocation ||
        (isSeededHistoricalEmployee
          ? employee.id === "EMP-0289"
            ? "Jl. Melati No. 45, Sleman, Yogyakarta, Indonesia"
            : "Chicago, IL, United States"
          : "Not provided"),
    }),
    [employee, isSeededHistoricalEmployee]
  );

  // Form states for modals
  const [editPersonalForm, setEditPersonalForm] = React.useState(buildPersonalFormState);
  const [renewContractOpen, setRenewContractOpen] = React.useState(false);
  const [renewContractDate, setRenewContractDate] = React.useState("2036-06-30");

  // Sync personal form when employee changes
  React.useEffect(() => {
    setEditPersonalForm(buildPersonalFormState());
  }, [buildPersonalFormState]);

  const [newDocForm, setNewDocForm] = React.useState({
    name: "",
    size: "1.2 MB",
  });

  const [newNoteForm, setNewNoteForm] = React.useState({
    title: "",
    desc: "",
  });

  const [newPerfForm, setNewPerfForm] = React.useState({
    month: "Jun",
    score: "85",
    notes: "Quarterly performance evaluation",
  });

  const [newHoursForm, setNewHoursForm] = React.useState({
    day: "M",
    hours: "8",
    minutes: "00",
  });

  const [newAttendanceForm, setNewAttendanceForm] = React.useState({
    day: 19,
    status: "Present", // "Present" | "Late" | "On Leave" | "Absent"
  });

  const [payrollSalary, setPayrollSalary] = React.useState(payrollConfig.salary);

  React.useEffect(() => {
    setPayrollSalary(payrollConfig.salary);
  }, [payrollConfig.salary]);

  // Close menus on outside click
  React.useEffect(() => {
    function handleClickOutside(e: MouseEvent) {
      const target = e.target as HTMLElement;
      if (!target.closest("[data-menu-container]")) {
        setActiveMenu(null);
      }
      if (!target.closest("[data-picker-container]")) {
        setActivePicker(null);
      }
    }
    document.addEventListener("mousedown", handleClickOutside);
    return () => document.removeEventListener("mousedown", handleClickOutside);
  }, []);

  // Performance calculations
  const performanceAverage = React.useMemo(() => {
    if (performanceData.length === 0) return null;
    const lastItem = performanceData[performanceData.length - 1];
    return Number(lastItem.score || 0).toFixed(2);
  }, [performanceData]);

  // Hours logged calculations
  const totalLoggedMinutes = React.useMemo(() => {
    if (hoursData.length === 0) return 0;
    return hoursData.reduce((acc, curr) => {
      const [h, m] = (curr.time || "0:00").split(":").map(Number);
      return acc + (h || 0) * 60 + (m || 0);
    }, 0);
  }, [hoursData]);

  const formattedTotalHours = React.useMemo(() => {
    const hours = Math.floor(totalLoggedMinutes / 60);
    const mins = totalLoggedMinutes % 60;
    return { hours, mins };
  }, [totalLoggedMinutes]);

  // Calendar cells generation
  const calendarCells = React.useMemo(() => {
    const hasCustomAttendance = userAttendance.length > 0;

    const baseShiftTypes: Record<number, "present" | "late" | "on-leave" | "absent"> = {
      1: "on-leave",
      4: "late",
      5: "present",
      6: "present",
      7: "present",
      8: "present",
      11: "present",
      12: "present",
      13: "absent",
      14: "present",
      15: "late",
      18: "present",
      19: "present",
      20: "late",
      21: "late",
      22: "present",
      25: "present",
      26: "on-leave",
      28: "late",
      29: "present",
    };

    const cells = [];
    // Previous month trailing muted days (27, 28, 29, 30, 31)
    for (let d = 27; d <= 31; d++) {
      cells.push({ day: d, isMuted: true, type: undefined });
    }
    // Days 1 through 30 for June 2035
    for (let d = 1; d <= 30; d++) {
      let type: "present" | "late" | "on-leave" | "absent" | undefined = undefined;

      if (hasCustomAttendance) {
        const dateStr1 = `${d} Jun 2035`;
        const dateStr2 = `0${d} Jun 2035`;
        const match = userAttendance.find(
          (a) => a.date === dateStr1 || a.date === dateStr2 || a.date?.includes(`${d} Jun`)
        );
        if (match) {
          if (match.status === "On-Time" || match.status === "Present") type = "present";
          else if (match.status === "Late") type = "late";
          else if (match.status === "On Leave") type = "on-leave";
          else if (match.status === "Absent") type = "absent";
        }
      } else if (isSeededHistoricalEmployee) {
        type = baseShiftTypes[d];
      }

      cells.push({ day: d, isMuted: false, type });
    }
    return cells;
  }, [isSeededHistoricalEmployee, userAttendance]);

  // Counts for attendance legend
  const attendanceCounts = React.useMemo(() => {
    let present = 0, late = 0, onLeave = 0, absent = 0;
    calendarCells.forEach((c) => {
      if (!c.isMuted) {
        if (c.type === "present") present++;
        else if (c.type === "late") late++;
        else if (c.type === "on-leave") onLeave++;
        else if (c.type === "absent") absent++;
      }
    });
    return { present, late, onLeave, absent };
  }, [calendarCells]);

  // Leaves metrics
  const leavesStats = React.useMemo(() => {
    const annualTaken = userLeaves
      .filter((l) => l.type?.toLowerCase().includes("annual"))
      .reduce((acc, l) => acc + (parseInt(l.duration) || 1), 0);
    const casualTaken = userLeaves
      .filter((l) => l.type?.toLowerCase().includes("casual"))
      .reduce((acc, l) => acc + (parseInt(l.duration) || 1), 0);
    const sickTaken = userLeaves
      .filter((l) => l.type?.toLowerCase().includes("sick"))
      .reduce((acc, l) => acc + (parseInt(l.duration) || 1), 0);

    const anyRealLeaves = annualTaken > 0 || casualTaken > 0 || sickTaken > 0;
    return [
      {
        title: "All Leaves",
        val: anyRealLeaves
          ? annualTaken + casualTaken + sickTaken
          : isSeededHistoricalEmployee
            ? 14
            : 0,
        total: 20,
        unit: "Days",
        color: "#0E4D41",
        bgColor: "bg-white",
        strokeColor: "#0E4D41",
        baseStroke: "#E4F2D3",
      },
      {
        title: "Annual Leaves",
        val: annualTaken > 0 ? annualTaken : isSeededHistoricalEmployee ? 10 : 0,
        total: 15,
        unit: "Days",
        color: "#0E4D41",
        bgColor: "bg-white",
        strokeColor: "#35BFA3",
        baseStroke: "#E4F2D3",
      },
      {
        title: "Casual Leaves",
        val: casualTaken > 0 ? casualTaken : isSeededHistoricalEmployee ? 8 : 0,
        total: 24,
        unit: "Hours",
        color: "#0E4D41",
        bgColor: "bg-white",
        strokeColor: "#35BFA3",
        baseStroke: "#E4F2D3",
      },
      {
        title: "Sick Leaves",
        val: sickTaken > 0 ? sickTaken : isSeededHistoricalEmployee ? 3 : 0,
        total: 4,
        unit: "Days",
        color: "#0E4D41",
        bgColor: "bg-white",
        strokeColor: "#35BFA3",
        baseStroke: "#E4F2D3",
      },
    ];
  }, [isSeededHistoricalEmployee, userLeaves]);

  // Actions handlers
  const handleSavePersonal = (e: React.FormEvent) => {
    e.preventDefault();
    const updated = employeeStore.map((emp) =>
      emp.id === employee.id
        ? {
            ...emp,
            gender: editPersonalForm.gender,
            birthDate: editPersonalForm.birthDate,
            email: editPersonalForm.email,
            phone: editPersonalForm.phone,
            location: editPersonalForm.address,
            address: editPersonalForm.address,
          }
        : emp
    );
    setEmployeeStore(updated);
    saveCollection("db_employees", updated);
    setModalType(null);
    setToastMessage("Personal information updated successfully!");
  };

  const handleAddDocument = (e: React.FormEvent) => {
    e.preventDefault();
    if (!newDocForm.name.trim()) return;
    const docName = newDocForm.name.endsWith(".pdf")
      ? newDocForm.name
      : `${newDocForm.name}.pdf`;
    const updated = [
      {
        name: docName,
        size: newDocForm.size || "1.2 MB",
        status: "Selected Locally (Demo Metadata Only)",
      },
      ...documents,
    ];
    setDocuments(updated);
    saveCollection(docsStorageKey, updated);
    setNewDocForm({ name: "", size: "1.2 MB" });
    setModalType(null);
    setToastMessage("Document metadata saved locally (Demo Mode).");
  };

  const handleAddNote = (e: React.FormEvent) => {
    e.preventDefault();
    if (!newNoteForm.title.trim()) return;
    const updated = [
      {
        title: newNoteForm.title,
        date: "Today, Just now",
        desc: newNoteForm.desc || "Note added by HR admin.",
      },
      ...notes,
    ];
    setNotes(updated);
    saveCollection(notesStorageKey, updated);
    setNewNoteForm({ title: "", desc: "" });
    setModalType(null);
    setToastMessage("Internal note added successfully!");
  };

  const handleLogPerformance = (e: React.FormEvent) => {
    e.preventDefault();
    const scoreVal = Math.min(100, Math.max(0, parseFloat(newPerfForm.score) || 0));
    const updated = [
      ...performanceData,
      {
        month: newPerfForm.month,
        score: scoreVal,
        notes: newPerfForm.notes,
        date: "June 2035",
      },
    ];
    setPerformanceData(updated);
    saveCollection(perfStorageKey, updated);
    setModalType(null);
    setToastMessage(`Performance score of ${scoreVal}% recorded for ${newPerfForm.month}!`);
  };

  const handleLogHours = (e: React.FormEvent) => {
    e.preventDefault();
    const hrs = Math.max(0, parseInt(newHoursForm.hours) || 0);
    const mins = Math.max(0, parseInt(newHoursForm.minutes) || 0);
    const timeStr = `${hrs}:${mins < 10 ? "0" + mins : mins}`;
    const fillPercent = Math.min(100, Math.round(((hrs * 60 + mins) / 480) * 100));

    const existingIdx = hoursData.findIndex((h) => h.day === newHoursForm.day);
    let updated: HoursRecord[];
    if (existingIdx >= 0) {
      updated = [...hoursData];
      updated[existingIdx] = {
        day: newHoursForm.day,
        time: timeStr,
        fillHeight: `${fillPercent}%`,
        isThu: newHoursForm.day === "T" && existingIdx === 3,
      };
    } else {
      updated = [
        ...hoursData,
        {
          day: newHoursForm.day,
          time: timeStr,
          fillHeight: `${fillPercent}%`,
          isThu: newHoursForm.day === "T",
        },
      ];
    }
    setHoursData(updated);
    saveCollection(hoursStorageKey, updated);
    setModalType(null);
    setToastMessage(`Timesheet updated: ${timeStr} hours logged for ${newHoursForm.day}!`);
  };

  const handleLogAttendance = (e: React.FormEvent) => {
    e.preventDefault();
    const day = Number(newAttendanceForm.day);
    const dateStr = `${day} Jun 2035`;
    const newRecord: AttendanceRecord = {
      id: employee.id,
      name: employee.name,
      role: employee.role,
      subRole: employee.role,
      dept: employee.dept,
      date: dateStr,
      model: employee.model || "Hybrid",
      in: newAttendanceForm.status === "Absent" || newAttendanceForm.status === "On Leave" ? "--" : "09:00 AM",
      out: newAttendanceForm.status === "Absent" || newAttendanceForm.status === "On Leave" ? "--" : "05:00 PM",
      duration: newAttendanceForm.status === "Absent" || newAttendanceForm.status === "On Leave" ? "0h" : "8h 00m",
      overtime: "--",
      status: newAttendanceForm.status === "Present" ? "On-Time" : newAttendanceForm.status,
      avatar: employee.avatar,
      correctionRequestsThisMonth: 0,
      comment: "",
      forwardedTo: "",
      forwardedStatus: "None",
      hrApprovalStatus: "Approved",
    };

    const existingIdx = attendanceStore.findIndex(
      (a) =>
        (a.id === employee.id || a.name === employee.name) &&
        (a.date === dateStr || a.date === `0${day} Jun 2035`)
    );

    let updated: AttendanceRecord[];
    if (existingIdx >= 0) {
      updated = [...attendanceStore];
      updated[existingIdx] = newRecord;
    } else {
      updated = [newRecord, ...attendanceStore];
    }

    setAttendanceStore(updated);
    saveCollection("db_attendance", updated);
    setModalType(null);
    setToastMessage(`Attendance for ${dateStr} marked as ${newAttendanceForm.status}!`);
  };

  const handleSavePayroll = (e: React.FormEvent) => {
    e.preventDefault();
    const cleanSalary = payrollSalary.replace(/[^0-9.]/g, "") || "0";
    const newConfig: PayrollConfig = {
      salary: Number(cleanSalary).toLocaleString(),
      allowances: payrollConfig.allowances,
      benefits: payrollConfig.benefits,
    };
    setPayrollConfig(newConfig);
    saveCollection(payrollStorageKey, newConfig);
    setModalType(null);
    setToastMessage("Payroll configured and saved successfully!");
  };

  const totalAllowances = React.useMemo(() => {
    return payrollConfig.allowances.reduce((acc, a) => acc + a.amount, 0);
  }, [payrollConfig.allowances]);

  const totalBenefits = React.useMemo(() => {
    return payrollConfig.benefits.reduce((acc, b) => acc + b.amount, 0);
  }, [payrollConfig.benefits]);

  const totalMonthlyValue = React.useMemo(() => {
    const base = parseInt(payrollConfig.salary.replace(/,/g, "")) || 0;
    return base + totalAllowances;
  }, [payrollConfig.salary, totalAllowances]);

  const canSeeSalary = canView("payroll");
  const canEditEmployee = canManage("employees");
  const isSystemAdmin = user?.roleId === "system_admin";
  const canEditPersonal = canEditEmployee || (isViewingOwnProfile && canView("profile"));
  const canAccessEmployeeDirectory = canView("employees");
  const backTarget = selfProfileMode || !canAccessEmployeeDirectory ? "/" : "/employees";
  const [governanceMap, setGovernanceMap] = React.useState(() => getUserGovernanceMap());
  const [orgRoles, setOrgRoles] = React.useState<OrgRoleDefinition[]>(() => getOrgRoles());
  const [accountAuditLogs, setAccountAuditLogs] = React.useState(() => getAuditLogs());
  const [isAssignTeamOpen, setIsAssignTeamOpen] = React.useState(false);

  const [waiveTargetId, setWaiveTargetId] = React.useState<string | null>(null);
  const [waiveReason, setWaiveReason] = React.useState("");
  const [waiveError, setWaiveError] = React.useState<string | null>(null);
  const [bankInputTargetId, setBankInputTargetId] = React.useState<string | null>(null);
  const [bankFormName, setBankFormName] = React.useState("");
  const [bankFormAccount, setBankFormAccount] = React.useState("");
  const [bankFormError, setBankFormError] = React.useState<string | null>(null);
  const [showOnboardingHistoryModal, setShowOnboardingHistoryModal] = React.useState(false);

  const operationalDateISO = getOperationalDateConfig().operationalTodayISO;
  const onboardingPhase = React.useMemo(
    () => getProfileOnboardingPhase(employee, operationalDateISO),
    [employee, operationalDateISO]
  );
  const expiredDocs = React.useMemo(
    () => getExpiredDocuments(employee.uploadedDocs || {}, operationalDateISO),
    [employee.uploadedDocs, operationalDateISO]
  );

  // Onboarding accordion collapsed by default; resets when switching employees unless ?focus= is supplied
  const focusParam = searchParams.get("focus");
  const [isAccordionExpanded, setIsAccordionExpanded] = React.useState<boolean>(() =>
    Boolean(focusParam)
  );
  const prevEmpIdRef = React.useRef(employee.id);
  React.useEffect(() => {
    if (prevEmpIdRef.current !== employee.id) {
      prevEmpIdRef.current = employee.id;
      setIsAccordionExpanded(Boolean(searchParams.get("focus")));
      setBankInputTargetId(null);
      setWaiveTargetId(null);
      setCompletionNotice(null);
    }
  }, [employee.id, searchParams]);

  // Support deep linking from OnboardingConfirmationView next-step cards (?focus=checklist|payroll|policy)
  React.useEffect(() => {
    if (!focusParam) return;
    setIsAccordionExpanded(true);
    const isContractor = employee.type === "Contract" || employee.type === "Freelance";
    if (focusParam === "payroll" && !employee.bankAccount && !isContractor) {
      setBankInputTargetId("chk-payroll-bank");
      setBankFormName(employee.bankName || "");
      setBankFormAccount("");
      setBankFormError(null);
    }
    const timer = window.setTimeout(() => {
      const firstBlocker = (employee.onboardingChecklist || []).find(
        (item) =>
          (item.tier === "required_before_activation" ||
            item.tier === "required_before_creation") &&
          !isChecklistItemComplete(
            item,
            employee.uploadedDocs || {},
            !employee.bankAccount && !isContractor
          )
      );
      const targetEl =
        focusParam === "payroll"
          ? document.getElementById("checklist-row-chk-payroll-bank") ||
            document.getElementById("onboarding-readiness-section")
          : focusParam === "policy"
            ? document.getElementById("checklist-row-chk-ack-handbook") ||
              document.getElementById("onboarding-readiness-section")
            : focusParam === "checklist" && firstBlocker
              ? document.getElementById(`checklist-row-${firstBlocker.id}`) ||
                document.getElementById("onboarding-readiness-section")
              : document.getElementById("onboarding-readiness-section");
      if (targetEl) {
        targetEl.scrollIntoView({ behavior: "smooth", block: "center" });
        targetEl.classList.add("ring-2", "ring-[#0E4D41]/40", "ring-offset-1");
        const primaryBtn = targetEl.querySelector<HTMLButtonElement>(
          'button[data-row-primary="true"]'
        );
        if (focusParam !== "payroll" && primaryBtn) {
          primaryBtn.focus({ preventScroll: true });
        }
        window.setTimeout(() => {
          targetEl.classList.remove("ring-2", "ring-[#0E4D41]/40", "ring-offset-1");
        }, 1600);
      }
      const nextParams = new URLSearchParams(searchParams);
      nextParams.delete("focus");
      setSearchParams(nextParams, { replace: true });
    }, 220);
    return () => window.clearTimeout(timer);
  }, [
    focusParam,
    employee.bankAccount,
    employee.bankName,
    employee.type,
    employee.onboardingChecklist,
    employee.uploadedDocs,
    searchParams,
    setSearchParams,
  ]);

  const handleAvatarChange = (nextDataUrl: string) => {
    const resolvedAvatar = nextDataUrl || generateInitialsAvatarDataUri(employee.name);
    const updatedEmployees = employeeStore.map((emp) =>
      emp.id === employee.id ? { ...emp, avatar: resolvedAvatar } : emp
    );
    setEmployeeStore(updatedEmployees);
    saveCollection("db_employees", updatedEmployees);

    if (isViewingOwnProfile) {
      try {
        const savedInfo = JSON.parse(localStorage.getItem("db_personal_info") || "{}");
        if (savedInfo && typeof savedInfo === "object") {
          savedInfo.profileImage = nextDataUrl;
          localStorage.setItem("db_personal_info", JSON.stringify(savedInfo));
        }
      } catch {
        // ignore storage errors
      }
    }

    window.dispatchEvent(new Event("db_updated"));
    window.dispatchEvent(new Event("storage"));
    setToastMessage(nextDataUrl ? "Employee photo updated." : "Reverted to initials avatar.");
  };

  const persistOnboardingUpdate = (
    nextChecklist: OnboardingChecklistItem[],
    nextUploadedDocs: Record<string, DocumentRecordMeta>,
    actionSummary: string,
    empPatch?: Partial<Employee>
  ) => {
    const opDate = getOperationalDateConfig().operationalTodayISO;
    const mergedEmployee: Employee = { ...employee, ...(empPatch || {}) };
    const isContractor =
      mergedEmployee.type === "Contract" || mergedEmployee.type === "Freelance";
    const bankMissingHold = !mergedEmployee.bankAccount && !isContractor;
    const baseSalaryNum =
      parseNumericMoney(mergedEmployee.salary || "") ||
      parseNumericMoney(payrollConfig.salary) ||
      0;

    const nextLifecycle = computeLifecycleFromOnboarding({
      joinDateISO: mergedEmployee.joinDateISO || opDate,
      operationalDateISO: opDate,
      empActive: mergedEmployee.empActive !== false && mergedEmployee.status !== "Suspended",
      baseSalary: baseSalaryNum,
      salaryPendingFinanceApproval:
        mergedEmployee.salaryBandStatus === "Pending Finance Approval",
      bankMissingHold,
      inviteRequested: false,
      checklist: nextChecklist,
      uploadedDocs: nextUploadedDocs,
      isCancelled:
        mergedEmployee.status === "Cancelled" ||
        mergedEmployee.lifecycle?.recordStatus === "Cancelled",
      hasWorkEmail: Boolean(mergedEmployee.email),
    });

    const completedTimestamp =
      nextLifecycle.onboardingStatus === "Completed"
        ? mergedEmployee.onboardingCompletedAt || new Date().toISOString()
        : mergedEmployee.onboardingCompletedAt;

    const updatedEmployees = employeeStore.map((emp) =>
      emp.id === employee.id
        ? {
            ...emp,
            ...(empPatch || {}),
            status: nextLifecycle.recordStatus,
            lifecycle: nextLifecycle,
            onboardingChecklist: nextChecklist,
            uploadedDocs: nextUploadedDocs,
            onboardingCompletedAt: completedTimestamp,
          }
        : emp
    );
    setEmployeeStore(updatedEmployees);
    saveCollection("db_employees", updatedEmployees);
    window.dispatchEvent(new Event("db_updated"));

    const docsList: DocumentItem[] = Object.values(nextUploadedDocs).map((d) => ({
      name: d.name || d.label,
      size: d.size || "0 KB",
      status: d.state,
    }));
    if (docsList.length > 0) {
      setDocuments(docsList);
      saveCollection(docsStorageKey, docsList);
    }

    const mandatoryItems = nextChecklist.filter((c) => c.tier !== "optional");
    const allMandatoryResolved =
      (mandatoryItems.length > 0 &&
        mandatoryItems.every((c) =>
          isChecklistItemComplete(c, nextUploadedDocs, bankMissingHold)
        )) ||
      (mandatoryItems.length === 0 && nextChecklist.length > 0 && !bankMissingHold);
    const hasExpiredAfter = getExpiredDocuments(nextUploadedDocs, opDate).length > 0;
    const completedFinalStep =
      allMandatoryResolved &&
      !hasExpiredAfter &&
      nextLifecycle.complianceReadiness !== "Restricted (Blocked)" &&
      onboardingPhase === "in_progress";

    logAuditEvent({
      actor: user?.name || "HR Manager",
      actorRole: user?.roleId || "hr_manager",
      category: "employees",
      action: "Onboarding Compliance Update",
      target: `${employee.name} (${employee.id})`,
      details: `${actionSummary} · Status: ${nextLifecycle.recordStatus} · Compliance: ${nextLifecycle.complianceReadiness}`,
      severity: "info",
    });

    if (completedFinalStep) {
      setToastMessage(null);
      setCompletionNotice({
        title: "Onboarding requirements completed.",
        description:
          nextLifecycle.recordStatus === "Scheduled"
            ? `All applicable mandatory onboarding requirements have been resolved. Profile remains Scheduled until ${mergedEmployee.joinDate}.`
            : "All applicable mandatory onboarding requirements have been resolved.",
      });
    } else {
      setToastMessage(`${actionSummary} — Status: ${nextLifecycle.recordStatus}`);
    }
  };

  const handleCompleteOrVerifyItem = (item: OnboardingChecklistItem) => {
    // Bank requirement cannot be falsely checked off while disbursement bank details are missing
    const isContractor = employee.type === "Contract" || employee.type === "Freelance";
    if (item.id === "chk-payroll-bank" && !employee.bankAccount && !isContractor) {
      setBankInputTargetId((curr) => (curr === item.id ? null : item.id));
      setBankFormName(employee.bankName || "");
      setBankFormAccount("");
      setBankFormError(null);
      return;
    }

    const now = new Date().toISOString();
    const actor = user?.name || "HR Manager";
    const nextChecklist = (employee.onboardingChecklist || []).map((c) =>
      c.id === item.id
        ? { ...c, completed: true, completedAt: now, completedBy: actor }
        : c
    );
    const nextDocs = { ...(employee.uploadedDocs || {}) };
    if (item.docSlotId) {
      const existingDoc = nextDocs[item.docSlotId];
      nextDocs[item.docSlotId] = {
        slotId: item.docSlotId,
        label: existingDoc?.label || item.label,
        name:
          existingDoc?.name ||
          `${item.label.toLowerCase().replace(/[^a-z0-9]+/g, "_")}_verified_demo.pdf`,
        size: existingDoc?.size || "420 KB",
        mimeType: existingDoc?.mimeType || "application/pdf",
        state: "Verified",
        tier: item.tier,
        localDemoOnly: true,
        verifiedBy: actor,
        updatedAt: now,
        expiresAt:
          existingDoc?.expiresAt && existingDoc.expiresAt < operationalDateISO
            ? undefined
            : existingDoc?.expiresAt,
        statutoryLocked: item.statutoryLocked,
      };
    }
    persistOnboardingUpdate(nextChecklist, nextDocs, `Verified "${item.label}"`);
  };

  const handleSaveInlineBankDetails = (item: OnboardingChecklistItem) => {
    const trimmedBank = bankFormName.trim();
    const cleanDigits = bankFormAccount.replace(/\s+/g, "");
    if (trimmedBank.length < 2) {
      setBankFormError("Enter the bank or financial institution name.");
      return;
    }
    if (cleanDigits.length < 4) {
      setBankFormError("Enter at least the last 4 account characters/digits.");
      return;
    }
    const now = new Date().toISOString();
    const maskedAccount = `•••• ${cleanDigits.slice(-4)}`;
    const nextChecklist = (employee.onboardingChecklist || []).map((c) =>
      c.id === item.id
        ? { ...c, completed: true, completedAt: now, completedBy: user?.name || "HR Manager" }
        : c
    );
    setBankInputTargetId(null);
    setBankFormName("");
    setBankFormAccount("");
    setBankFormError(null);

    persistOnboardingUpdate(
      nextChecklist,
      employee.uploadedDocs || {},
      `Added masked disbursement bank (${trimmedBank} ${maskedAccount})`,
      {
        bankName: trimmedBank,
        bankAccount: maskedAccount,
        payrollBankVerifiedAt: now,
      }
    );
  };

  const handleAttachDocToChecklistItem = (
    item: OnboardingChecklistItem,
    file: File
  ) => {
    if (!item.docSlotId) return;
    const now = new Date().toISOString();
    const sizeLabel =
      file.size >= 1024 * 1024
        ? `${(file.size / (1024 * 1024)).toFixed(1)} MB`
        : `${Math.max(1, Math.round(file.size / 1024))} KB`;
    const nextChecklist = (employee.onboardingChecklist || []).map((c) =>
      c.id === item.id ? { ...c, completed: false, waived: false } : c
    );
    const nextDocs: Record<string, DocumentRecordMeta> = {
      ...(employee.uploadedDocs || {}),
      [item.docSlotId]: {
        slotId: item.docSlotId,
        label: item.label,
        name: file.name,
        size: sizeLabel,
        mimeType: file.type || "application/pdf",
        state: "Selected Locally",
        tier: item.tier,
        localDemoOnly: true,
        updatedAt: now,
        statutoryLocked: item.statutoryLocked,
      },
    };
    persistOnboardingUpdate(
      nextChecklist,
      nextDocs,
      `Attached "${file.name}" for ${item.label} (awaiting verification)`
    );
  };

  const handleDeferChecklistItem = (item: OnboardingChecklistItem) => {
    if (
      !item.docSlotId ||
      item.tier === "required_before_activation" ||
      item.tier === "required_before_creation"
    ) {
      return;
    }
    const now = new Date().toISOString();
    const existing = employee.uploadedDocs?.[item.docSlotId];
    const nextChecklist = (employee.onboardingChecklist || []).map((c) =>
      c.id === item.id ? { ...c, completed: false } : c
    );
    const nextDocs: Record<string, DocumentRecordMeta> = {
      ...(employee.uploadedDocs || {}),
      [item.docSlotId]: {
        slotId: item.docSlotId,
        label: existing?.label || item.label,
        name: existing?.name || "Deferred for post-start collection",
        size: existing?.size || "0 KB",
        state: "Completed Later",
        tier: item.tier,
        localDemoOnly: true,
        updatedAt: now,
        statutoryLocked: item.statutoryLocked,
      },
    };
    persistOnboardingUpdate(
      nextChecklist,
      nextDocs,
      `Deferred "${item.label}" for follow-up`
    );
  };

  const handleRecordPolicyBriefing = (item: OnboardingChecklistItem) => {
    const now = new Date().toISOString();
    const actor = user?.name || "HR Manager";
    const nextChecklist = (employee.onboardingChecklist || []).map((c) =>
      c.id === item.id
        ? { ...c, completed: true, completedAt: now, completedBy: actor }
        : c
    );
    const existingAcks = employee.policyAcknowledgements || [];
    const hasHandbookAck = existingAcks.some((a) => a.id === "ack-handbook");
    const nextAcks = hasHandbookAck
      ? existingAcks.map((a) =>
          a.id === "ack-handbook"
            ? {
                ...a,
                acknowledged: true,
                acknowledgedAt: now,
                acknowledgedBy: actor,
                acknowledgementScope: "hr_recorded" as const,
              }
            : a
        )
      : [
          ...existingAcks,
          {
            id: "ack-handbook",
            title: "Employee Handbook & Privacy Policy",
            acknowledged: true,
            acknowledgedAt: now,
            acknowledgedBy: actor,
            acknowledgementScope: "hr_recorded" as const,
          },
        ];
    persistOnboardingUpdate(
      nextChecklist,
      employee.uploadedDocs || {},
      `Recorded HR briefing for "${item.label}"`,
      { policyAcknowledgements: nextAcks }
    );
  };

  const handleStartComplianceReview = () => {
    const actor = user?.name || "HR Manager";
    const now = new Date().toISOString();
    const reviewChecklist = createComplianceReviewChecklist(employee, operationalDateISO);
    persistOnboardingUpdate(
      reviewChecklist,
      employee.uploadedDocs || {},
      "Started compliance review",
      {
        complianceReviewStartedAt: now,
        complianceReviewStartedBy: actor,
        onboardingSummaryDismissed: false,
      }
    );
  };

  const handleConfirmWaive = (itemId: string) => {
    const res = waiveChecklistItem(
      employee.onboardingChecklist || [],
      employee.uploadedDocs || {},
      itemId,
      waiveReason,
      user?.name || "HR Manager"
    );
    if (!res.ok) {
      setWaiveError(res.error || "Unable to waive item.");
      return;
    }
    setWaiveTargetId(null);
    setWaiveReason("");
    setWaiveError(null);
    persistOnboardingUpdate(res.checklist, res.uploadedDocs, "Waived onboarding requirement");
  };

  React.useEffect(() => {
    const syncGov = () => {
      setEmployeeStore(getCollection<Employee[]>("db_employees", initialEmployees));
      setGovernanceMap(getUserGovernanceMap());
      setOrgRoles(getOrgRoles());
      setAccountAuditLogs(getAuditLogs());
    };
    window.addEventListener("db_updated", syncGov);
    window.addEventListener("storage", syncGov);
    return () => {
      window.removeEventListener("db_updated", syncGov);
      window.removeEventListener("storage", syncGov);
    };
  }, []);

  if (!canOpenThisProfile) {
    return <Navigate to={canAccessEmployeeDirectory ? "/employees" : "/"} replace />;
  }

  return (
    <AppLayout
      title={selfProfileMode ? "My Profile" : "Employees"}
      breadcrumbs={
        selfProfileMode || !canAccessEmployeeDirectory
          ? [
              { label: "Dashboard", href: "/" },
              { label: "My Profile" },
            ]
          : [
              { label: "Dashboard", href: "/" },
              { label: "Employees", href: "/employees" },
              { label: "Employee Details" },
            ]
      }
    >
      <div className="space-y-4 sm:space-y-5 pb-16 sm:pb-0">
        {/* Toast Feedback */}
        {toastMessage && (
          <div className="fixed bottom-16 sm:bottom-6 left-4 right-4 sm:left-auto sm:right-6 z-50 bg-[#0E4D41] text-white text-xs font-semibold px-4 py-2.5 rounded-xl shadow-xl flex items-center justify-center sm:justify-start gap-2 animate-in fade-in slide-in-from-bottom-2">
            <Check className="h-4 w-4 text-[#35BFA3] shrink-0" />
            <span>{toastMessage}</span>
          </div>
        )}

        {/* Unobtrusive Completion Notification when final mandatory requirement is resolved */}
        {completionNotice && (
          <div
            role="status"
            aria-live="polite"
            className="fixed bottom-16 sm:bottom-6 left-4 right-4 sm:left-auto sm:right-6 z-50 max-w-md bg-white border border-[#CFE5C6] text-[#203430] px-4 py-3 rounded-xl shadow-lg flex items-start gap-3 animate-fade-up"
          >
            <div className="h-8 w-8 rounded-lg bg-[#E4F2D3] text-[#0E4D41] flex items-center justify-center shrink-0 mt-0.5">
              <CheckCircle2 className="h-4.5 w-4.5" />
            </div>
            <div className="min-w-0 flex-1">
              <p className="text-xs font-semibold text-[#203430]">
                {completionNotice.title}
              </p>
              <p className="text-[11.5px] text-[#5F6F6B] mt-0.5 leading-snug">
                {completionNotice.description}
              </p>
            </div>
            <button
              type="button"
              onClick={() => setCompletionNotice(null)}
              aria-label="Dismiss completion notification"
              className="p-1 rounded-md text-[#63716E] hover:bg-[#F4F6F5] cursor-pointer shrink-0"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </div>
        )}

        {/* Top Header Row */}
        <div className="flex items-center gap-3">
          <button
            type="button"
            onClick={() => navigate(backTarget)}
            className="h-8 w-8 rounded-lg bg-white border border-[#E5E6E6] flex items-center justify-center text-[#203430] hover:bg-[#F7F7F7] transition-colors cursor-pointer"
            title={backTarget === "/" ? "Back to dashboard" : "Back to employee list"}
          >
            <ArrowLeft className="h-4 w-4" />
          </button>
          <div>
            <h1 className="font-display text-[20px] sm:text-[24px] font-bold text-[#203430] leading-tight">
              {selfProfileMode ? "My Employee Profile" : employee.name}
            </h1>
            {!selfProfileMode && (
              <p className="text-xs text-[#63716E] mt-0.5">
                {employee.role} · {employee.dept} · {employee.id}
              </p>
            )}
            <div className="flex items-center gap-1.5 text-[11px] text-[#63716E] mt-0.5">
              <span
                onClick={() => navigate("/")}
                className="text-[#0E4D41] hover:underline cursor-pointer font-medium"
              >
                Dashboard
              </span>
              {canAccessEmployeeDirectory && !selfProfileMode && (
                <>
                  <span>/</span>
                  <span
                    onClick={() => navigate("/employees")}
                    className="text-[#0E4D41] hover:underline cursor-pointer font-medium"
                  >
                    Employees
                  </span>
                </>
              )}
              <span>/</span>
              <span className="text-[#203430] font-medium">
                {selfProfileMode ? "My Profile" : "Employee Details"}
              </span>
            </div>
          </div>
        </div>

        {!isSystemAdmin &&
          (canEditEmployee || isViewingOwnProfile) &&
          (() => {
            const contractAlert = canEditEmployee ? getEmployeeContractAlert(employee, 60) : null;
            if (!contractAlert) return null;
            return (
              <section
                aria-label="Contract Expiry Alert"
                className="bg-amber-50/70 rounded-2xl px-5 py-3.5 border border-amber-200 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
              >
                <div className="flex items-center gap-3">
                  <div className="h-9 w-9 rounded-xl bg-amber-100 text-amber-900 flex items-center justify-center shrink-0">
                    <Clock className="h-4.5 w-4.5" />
                  </div>
                  <div>
                    <h2 className="text-[14px] font-semibold text-[#203430]">
                      {contractAlert.daysRemaining < 0
                        ? "Yearly Contract Expired"
                        : `Contract Expiring in ${contractAlert.daysRemaining} Day(s)`}
                    </h2>
                    <p className="text-xs text-[#63716E]">
                      Current {employee.type} contract end date: {contractAlert.endDateISO}. Schedule renewal or update employment terms.
                    </p>
                  </div>
                </div>
                {renewContractOpen ? (
                  <div className="flex flex-wrap items-center gap-2 shrink-0">
                    <input
                      type="date"
                      value={renewContractDate}
                      onChange={(e) => setRenewContractDate(e.target.value)}
                      className="h-9 px-2.5 rounded-xl border border-amber-300 bg-white text-xs text-[#203430] outline-none"
                    />
                    <button
                      type="button"
                      onClick={() => {
                        if (!renewContractDate) return;
                        const updated = employeeStore.map((emp) =>
                          emp.id === employee.id ? { ...emp, contractEndDate: renewContractDate } : emp
                        );
                        setEmployeeStore(updated);
                        saveCollection("db_employees", updated);
                        setRenewContractOpen(false);
                        setToastMessage(`Contract renewed through ${renewContractDate}.`);
                      }}
                      className="h-9 px-3.5 rounded-xl bg-[#0E4D41] hover:bg-[#0B3C32] text-white text-xs font-semibold cursor-pointer"
                    >
                      Save Renewal
                    </button>
                    <button
                      type="button"
                      onClick={() => setRenewContractOpen(false)}
                      className="h-9 px-3 rounded-xl bg-white border border-[#DCE2E0] text-xs font-semibold text-[#203430] cursor-pointer"
                    >
                      Cancel
                    </button>
                  </div>
                ) : (
                  <button
                    type="button"
                    onClick={() => {
                      const yr = Number(contractAlert.endDateISO.slice(0, 4)) + 1;
                      setRenewContractDate(`${yr}${contractAlert.endDateISO.slice(4)}`);
                      setRenewContractOpen(true);
                    }}
                    className="h-9 px-3.5 rounded-xl bg-[#0E4D41] hover:bg-[#0B3C32] text-white text-xs font-semibold cursor-pointer shrink-0"
                  >
                    Renew / Update Contract
                  </button>
                )}
              </section>
            );
          })()}

        {/* Lifecycle-Aware Conditional Onboarding & Compliance Readiness */}
        {!isSystemAdmin &&
          (canEditEmployee || isViewingOwnProfile) &&
          onboardingPhase === "compliance_alert" && (
            <section
              aria-label="Compliance Alert"
              className="bg-amber-50/60 rounded-2xl px-5 py-4 border border-amber-200 flex flex-col sm:flex-row sm:items-center justify-between gap-4"
            >
              <div className="flex items-start sm:items-center gap-3.5">
                <div className="h-10 w-10 rounded-xl bg-amber-100 text-amber-900 flex items-center justify-center shrink-0">
                  <AlertTriangle className="h-5 w-5" />
                </div>
                <div className="space-y-0.5">
                  <h2 className="text-[15px] font-semibold text-[#203430]">
                    Document Renewal Needed ({expiredDocs.length})
                  </h2>
                  <p className="text-xs text-[#63716E] leading-relaxed">
                    {expiredDocs
                      .map((d) => `${d.label}${d.expiresAt ? ` (expired ${d.expiresAt})` : ""}`)
                      .join(" · ")}
                    . Completed onboarding history remains preserved.
                  </p>
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-2 shrink-0">
                <button
                  type="button"
                  onClick={() => setShowOnboardingHistoryModal(true)}
                  className="h-9 px-3.5 rounded-xl bg-white border border-[#DCE2E0] hover:bg-[#F7F9F8] text-xs font-semibold text-[#203430] inline-flex items-center gap-1.5 cursor-pointer"
                >
                  <History className="h-3.5 w-3.5 text-[#0E4D41]" />
                  View Onboarding History
                </button>
                {canEditEmployee && expiredDocs[0] && (
                  <button
                    type="button"
                    onClick={() => {
                      const doc = expiredDocs[0];
                      const nextDocs = { ...(employee.uploadedDocs || {}) };
                      nextDocs[doc.slotId] = {
                        ...doc,
                        state: "Verified",
                        expiresAt: undefined,
                        verifiedBy: user?.name || "HR Manager",
                        updatedAt: new Date().toISOString(),
                      };
                      persistOnboardingUpdate(
                        employee.onboardingChecklist || [],
                        nextDocs,
                        `Renewed "${doc.label}" (Demo)`
                      );
                    }}
                    className="h-9 px-3.5 rounded-xl bg-[#0E4D41] hover:bg-[#0B3C32] text-white text-xs font-semibold cursor-pointer"
                  >
                    Mark Renewed (Demo)
                  </button>
                )}
              </div>
            </section>
          )}

        {!isSystemAdmin &&
          (canEditEmployee || isViewingOwnProfile) &&
          onboardingPhase === "in_progress" && (
            <OnboardingComplianceAccordion
              employee={employee}
              operationalDateISO={operationalDateISO}
              canEditEmployee={canEditEmployee}
              isExpanded={isAccordionExpanded}
              onToggleExpand={() => setIsAccordionExpanded((prev) => !prev)}
              onCompleteOrVerifyItem={handleCompleteOrVerifyItem}
              onAttachDoc={handleAttachDocToChecklistItem}
              onDeferItem={handleDeferChecklistItem}
              onRecordPolicyBriefing={handleRecordPolicyBriefing}
              bankInputTargetId={bankInputTargetId}
              bankFormName={bankFormName}
              bankFormAccount={bankFormAccount}
              bankFormError={bankFormError}
              onBankFormNameChange={(val) => {
                setBankFormName(val);
                setBankFormError(null);
              }}
              onBankFormAccountChange={(val) => {
                setBankFormAccount(val);
                setBankFormError(null);
              }}
              onSaveInlineBankDetails={handleSaveInlineBankDetails}
              onCloseBankForm={() => {
                setBankInputTargetId(null);
                setBankFormError(null);
              }}
              waiveTargetId={waiveTargetId}
              waiveReason={waiveReason}
              waiveError={waiveError}
              onStartWaive={(itemId) => {
                setWaiveTargetId(itemId);
                setWaiveReason("");
                setWaiveError(null);
              }}
              onWaiveReasonChange={(val) => {
                setWaiveReason(val);
                setWaiveError(null);
              }}
              onConfirmWaive={handleConfirmWaive}
              onOpenHistory={() => setShowOnboardingHistoryModal(true)}
              onResumeDraft={(draftId) =>
                navigate(`/employees/new?draftId=${encodeURIComponent(draftId)}`)
              }
            />
          )}

        {/* 3-Column Layout: Left (Col-3), Center (Col-6), Right (Col-3)
            Using items-stretch & h-full so all 3 columns align at the bottom with ZERO whitespace gaps */}
        <div className="grid grid-cols-1 xl:grid-cols-12 gap-5 items-stretch">
          {/* =========================================================================
              LEFT COLUMN: Profile Card & Personal Info Card (fills vertical height)
              ========================================================================= */}
          <div className="xl:col-span-3 flex flex-col gap-4 sm:gap-5 h-full">
            {/* Employment Info Card */}
            <div className="bg-white rounded-2xl p-4 sm:p-5 border border-[#EBECEB] shadow-2xs flex flex-col items-center text-center shrink-0">
              {/* Avatar in Neutral Container */}
              <div className="w-24 h-24 sm:w-[140px] sm:h-[140px] rounded-2xl bg-[#F7F9F8] border border-[#DCE2E0] p-1 flex items-center justify-center overflow-hidden mb-2.5 shadow-2xs">
                {employee.avatar ? (
                  <img
                    src={employee.avatar}
                    alt={employee.name}
                    className="w-full h-full rounded-[14px] object-cover"
                    referrerPolicy="no-referrer"
                  />
                ) : (
                  <div className="w-full h-full rounded-[14px] bg-[#E4F2D3] text-[#0E4D41] flex items-center justify-center font-display text-3xl font-bold">
                    {employee.name
                      .split(/\s+/)
                      .filter(Boolean)
                      .slice(0, 2)
                      .map((p) => p[0])
                      .join("")
                      .toUpperCase() || "NE"}
                  </div>
                )}
              </div>

              {canEditPersonal && (
                <div className="mb-3">
                  <EmployeePhotoUploader
                    variant="inline-button"
                    shape="rounded"
                    value={employee.avatar}
                    employeeName={employee.name}
                    label="Update Employee Photo"
                    onChange={handleAvatarChange}
                  />
                </div>
              )}

              {/* Name */}
              <h2 className="font-display text-lg font-bold text-[#203430] mb-0.5">
                {employee.name}
              </h2>

              {/* Role & Dept */}
              <p className="text-xs text-[#63716E] mb-3">
                {employee.role} • {employee.dept}
              </p>

              {/* Tag ID & Status */}
              <div className="flex items-center justify-center gap-2 mb-4">
                <span className="px-3 py-1 bg-[#F2F4F3] text-[#203430] text-xs font-semibold rounded-full tabular-nums">
                  {employee.id}
                </span>
                <span
                  className={cn(
                    "px-3 py-1 text-xs font-semibold rounded-full",
                    employee.status === "Active"
                      ? "bg-[#E4F2D3] text-[#0E4D41]"
                      : employee.status === "On Leave"
                      ? "bg-[#F2F4F3] text-[#63716E]"
                      : "bg-[#0E4D41] text-white"
                  )}
                >
                  {employee.status || "Active"}
                </span>
              </div>

              {/* Info Table Box */}
              <div className="w-full bg-[#F7F7F7] rounded-xl overflow-hidden border border-[#E5E6E6]/60 text-xs text-left mb-4">
                <div className="flex justify-between items-center px-3.5 py-3 border-b border-[#E5E6E6]">
                  <span className="text-[#63716E]">Employment Type</span>
                  <span className="font-semibold text-[#203430]">
                    {employee.type || "Full-Time"}
                  </span>
                </div>
                <div className="flex justify-between items-center px-3.5 py-3 border-b border-[#E5E6E6]">
                  <span className="text-[#63716E]">Work Model</span>
                  <span className="font-semibold text-[#203430]">
                    {employee.model || "Hybrid"}
                  </span>
                </div>
                <div className="flex justify-between items-center px-3.5 py-3">
                  <span className="text-[#63716E]">Join Date</span>
                  <span className="font-semibold text-[#203430]">
                    {employee.joinDate || "14 February 2033"}
                  </span>
                </div>
              </div>

              {/* Social Media Row */}
              <div className="flex items-center justify-between w-full pt-1 text-xs text-[#63716E]">
                <span>Social Media:</span>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      navigator.clipboard.writeText(`https://linkedin.com/in/${employee.name.toLowerCase().replace(/\s+/g, "")}`);
                      setToastMessage("LinkedIn profile link copied!");
                    }}
                    className="h-7 w-7 rounded-lg bg-white border border-[#DCE2E0] text-[#203430] hover:bg-[#F7F9F8] flex items-center justify-center transition-colors cursor-pointer"
                    title="LinkedIn"
                  >
                    <Linkedin className="h-3.5 w-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      navigator.clipboard.writeText(`https://x.com/${employee.name.toLowerCase().replace(/\s+/g, "")}`);
                      setToastMessage("X handle copied!");
                    }}
                    className="h-7 w-7 rounded-lg bg-white border border-[#DCE2E0] text-[#203430] hover:bg-[#F7F9F8] flex items-center justify-center transition-colors cursor-pointer"
                    title="X"
                  >
                    <XLogo className="h-3 w-3" />
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      navigator.clipboard.writeText(`https://instagram.com/${employee.name.toLowerCase().replace(/\s+/g, "")}`);
                      setToastMessage("Instagram link copied!");
                    }}
                    className="h-7 w-7 rounded-lg bg-white border border-[#DCE2E0] text-[#203430] hover:bg-[#F7F9F8] flex items-center justify-center transition-colors cursor-pointer"
                    title="Instagram"
                  >
                    <Instagram className="h-3.5 w-3.5" />
                  </button>
                </div>
              </div>
            </div>

            {/* Personal Info Card (FLEX-1: fills bottom with ZERO empty space, perfectly aligning with center and right columns) */}
            <div className="bg-white rounded-2xl p-4 sm:p-5 border border-[#EBECEB] shadow-2xs flex-1 flex flex-col justify-between">
              <div>
                <div className="flex items-center justify-between mb-4 relative" data-menu-container>
                  <h3 className="text-base font-bold text-[#203430]">Personal Info</h3>
                  <CardActionMenu
                    open={activeMenu === "personal"}
                    onOpenChange={(next) => setActiveMenu(next ? "personal" : null)}
                    title="Personal Info"
                    subtitle={employee.name}
                    desktopMenuWidthClass="w-56"
                    triggerClassName="text-slate-400 hover:text-slate-600 p-1 rounded-lg hover:bg-slate-50"
                    actions={[
                      {
                        label: "Edit Personal Info",
                        description: "Update phone, email, or address",
                        icon: <Edit className="h-3.5 w-3.5" />,
                        hidden: !canEditPersonal,
                        tone: "primary",
                        onClick: () => setModalType("edit-personal"),
                      },
                      {
                        label: "Start Compliance Review",
                        description: "Initiate verification checklist",
                        icon: <ShieldCheck className="h-3.5 w-3.5" />,
                        hidden: !canEditEmployee || onboardingPhase !== "none",
                        onClick: handleStartComplianceReview,
                      },
                      {
                        label: "View Onboarding History",
                        description: "Verified records & policy history",
                        icon: <History className="h-3.5 w-3.5" />,
                        hidden:
                          onboardingPhase === "none" &&
                          !(employee.onboardingChecklist && employee.onboardingChecklist.length > 0),
                        onClick: () => setShowOnboardingHistoryModal(true),
                      },
                      {
                        label: "Copy Contact Info",
                        description: "Copy email, phone & address",
                        icon: <Copy className="h-3.5 w-3.5" />,
                        onClick: () => {
                          navigator.clipboard.writeText(
                            `Email: ${editPersonalForm.email}\nPhone: ${editPersonalForm.phone}\nAddress: ${editPersonalForm.address}`
                          );
                          setToastMessage("Contact details copied to clipboard!");
                        },
                      },
                      {
                        label: "Print Profile",
                        icon: <Printer className="h-3.5 w-3.5" />,
                        onClick: () => window.print(),
                      },
                    ]}
                  />
                </div>

                <div className="space-y-4">
                  {/* Gender */}
                  <div className="flex items-center gap-3">
                    <div className="h-10 w-10 rounded-xl bg-[#F8FCF3] text-[#35BFA3] flex items-center justify-center shrink-0">
                      <User className="h-5 w-5" />
                    </div>
                    <div className="min-w-0">
                      <p className="text-xs text-[#63716E]">Gender</p>
                      <p className="text-sm font-semibold text-[#203430]">
                        {editPersonalForm.gender}
                      </p>
                    </div>
                  </div>

                  {/* Date of Birth */}
                  <div className="flex items-center gap-3">
                    <div className="h-10 w-10 rounded-xl bg-[#F8FCF3] text-[#35BFA3] flex items-center justify-center shrink-0">
                      <CalendarIcon className="h-5 w-5" />
                    </div>
                    <div className="min-w-0">
                      <p className="text-xs text-[#63716E]">Date of Birth</p>
                      <p className="text-sm font-semibold text-[#203430]">
                        {editPersonalForm.birthDate}
                      </p>
                    </div>
                  </div>

                  {/* Email Address */}
                  <div className="flex items-center gap-3">
                    <div className="h-10 w-10 rounded-xl bg-[#F8FCF3] text-[#35BFA3] flex items-center justify-center shrink-0">
                      <Mail className="h-5 w-5" />
                    </div>
                    <div className="min-w-0">
                      <p className="text-xs text-[#63716E]">Email Address</p>
                      <p className="text-sm font-semibold text-[#203430] truncate">
                        {editPersonalForm.email}
                      </p>
                    </div>
                  </div>

                  {/* Phone */}
                  <div className="flex items-center gap-3">
                    <div className="h-10 w-10 rounded-xl bg-[#F8FCF3] text-[#35BFA3] flex items-center justify-center shrink-0">
                      <Phone className="h-5 w-5" />
                    </div>
                    <div className="min-w-0">
                      <p className="text-xs text-[#63716E]">Phone</p>
                      <p className="text-sm font-semibold text-[#203430]">
                        {editPersonalForm.phone}
                      </p>
                    </div>
                  </div>

                  {/* Address */}
                  <div className="flex items-start gap-3">
                    <div className="h-10 w-10 rounded-xl bg-[#F8FCF3] text-[#35BFA3] flex items-center justify-center shrink-0 mt-0.5">
                      <MapPin className="h-5 w-5" />
                    </div>
                    <div className="min-w-0">
                      <p className="text-xs text-[#63716E]">Address</p>
                      <p className="text-sm font-semibold text-[#203430] leading-snug">
                        {editPersonalForm.address}
                      </p>
                    </div>
                  </div>

                  {(employee.emergencyName || employee.emergencyPhone) && (
                    <div className="flex items-start gap-3">
                      <div className="h-10 w-10 rounded-xl bg-[#F8FCF3] text-[#35BFA3] flex items-center justify-center shrink-0 mt-0.5">
                        <Phone className="h-5 w-5" />
                      </div>
                      <div className="min-w-0">
                        <p className="text-xs text-[#63716E]">Emergency Contact</p>
                        <p className="text-sm font-semibold text-[#203430] leading-snug">
                          {employee.emergencyName || "Contact"}
                          {employee.emergencyPhone ? ` · ${employee.emergencyPhone}` : ""}
                        </p>
                      </div>
                    </div>
                  )}
                </div>
              </div>

              {/* Bottom Identity & Compliance Status Block */}
              <div className="pt-4 mt-4 border-t border-[#EBECEB] flex items-center justify-between text-[11px] text-[#63716E]">
                <div className="flex items-center gap-1.5 font-medium text-[#0E4D41]">
                  <ShieldCheck className="h-4 w-4 text-[#35BFA3]" />
                  <span>
                    {employee.lifecycle?.complianceReadiness === "Restricted (Blocked)"
                      ? "Verification Pending"
                      : "HR Ledger Verified"}
                  </span>
                </div>
                <span
                  className={cn(
                    "px-2 py-0.5 rounded-full text-[10px] font-bold",
                    employee.status === "Active"
                      ? "bg-[#E4F2D3] text-[#0E4D41]"
                      : "bg-[#F2F4F3] text-[#63716E]"
                  )}
                >
                  {employee.status || "Active"}
                </span>
              </div>
            </div>
          </div>

          {isSystemAdmin ? (
            <div className="xl:col-span-9 flex flex-col gap-5 min-w-0">
              {/* Privacy Rules Notice */}
              <div className="rounded-2xl border border-[#35BFA3]/30 bg-[#F8FCF3] p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div className="flex items-start gap-3">
                  <div className="h-9 w-9 rounded-xl bg-[#E4F2D3] text-[#0E4D41] flex items-center justify-center shrink-0">
                    <Lock className="h-4.5 w-4.5" />
                  </div>
                  <div>
                    <h3 className="text-sm font-bold text-[#0E4D41]">
                      Admin Account View — Privacy Rules Active
                    </h3>
                    <p className="text-xs text-[#63716E] mt-0.5 leading-relaxed">
                      You can manage role access, reporting manager, team members, 2-step sign-in,
                      and active status for this person. Pay, leave balances, attendance, and
                      performance reviews remain private.
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => navigate("/audit-logs")}
                  className="h-9 px-3.5 rounded-xl bg-white border border-[#DCE2E0] hover:bg-[#F7F9F8] text-[#203430] text-xs font-semibold inline-flex items-center gap-1.5 shrink-0 cursor-pointer self-start sm:self-center"
                >
                  <FileClock className="h-3.5 w-3.5 text-[#0E4D41]" />
                  <span>View Activity History</span>
                </button>
              </div>

              {/* Role, Team & Account Access */}
              {(() => {
                const gov = governanceMap[employee.id];
                const assignedRole = gov?.assignedRoleId ?? "employee";
                const roleMeta = getOrgRole(assignedRole);
                const parentMeta = roleMeta.parentRoleId ? getOrgRole(roleMeta.parentRoleId) : null;
                const twoFA = gov?.twoFactorEnabled !== false;
                const isArchived = employee.status === "Archived";
                const isSelfAccount =
                  employee.id === (ROLE_IDENTITY.system_admin.employeeId || "EMP-0312");
                const currentManagerId = gov?.reportsToEmployeeId || "";
                const directReports = getDirectReportEmployees(
                  employee.id,
                  employeeStore,
                  governanceMap
                );
                const eligibleManagers = employeeStore.filter((candidate) => {
                  if (candidate.id === employee.id || candidate.status === "Archived") return false;
                  const candRoleId = governanceMap[candidate.id]?.assignedRoleId ?? "employee";
                  const rankOk = canLeadOutrankMember(candRoleId, assignedRole).allowed;
                  if (!rankOk) return false;
                  return !wouldCreateReportingCycle(employee.id, candidate.id, governanceMap);
                });
                const matchingLogs = accountAuditLogs
                  .filter(
                    (l) =>
                      l.target.includes(employee.id) ||
                      l.target.toLowerCase().includes(employee.name.toLowerCase()) ||
                      l.actor.toLowerCase() === employee.name.toLowerCase()
                  )
                  .slice(0, 5);

                return (
                  <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
                    <div className="bg-white rounded-2xl p-5 border border-[#EBECEB] shadow-2xs space-y-4">
                      <h3 className="text-base font-bold text-[#203430] flex items-center gap-2">
                        <ShieldCheck className="h-4.5 w-4.5 text-[#35BFA3]" />
                        <span>Role, Team & Account Access</span>
                      </h3>

                      <div className="space-y-3">
                        <div className="p-3.5 rounded-xl bg-[#F8F9F8] border border-[#EBECEB] space-y-1.5">
                          <label className="text-[11px] font-bold uppercase tracking-wider text-[#63716E] block">
                            Access Role
                          </label>
                          <StyledSelectDropdown
                            value={assignedRole}
                            onChange={(val) => {
                              const nextRole = val as OrgRoleId;
                              const res = updateUserGovernanceRole(
                                employee,
                                nextRole,
                                user?.name || "Lina Armand",
                                user?.roleLabel || "System admin"
                              );
                              setGovernanceMap(res.map);
                              setAccountAuditLogs(getAuditLogs());
                              const nextMeta = getOrgRole(nextRole);
                              const extras = [
                                res.clearedManagerName
                                  ? `Cleared previous manager (${res.clearedManagerName}) due to higher rank.`
                                  : "",
                                res.clearedReportsCount > 0
                                  ? `Updated ${res.clearedReportsCount} team link(s).`
                                  : "",
                              ]
                                .filter(Boolean)
                                .join(" ");
                              setToastMessage(
                                `Assigned ${nextMeta.label} to ${employee.name}${extras ? `. ${extras}` : ""}`
                              );
                            }}
                            ariaLabel="Access Role"
                            size="md"
                            variant="default"
                            searchable={orgRoles.length > 8}
                            searchPlaceholder="Search roles..."
                            className="w-full"
                            options={orgRoles.map((r) => {
                              const parent = r.parentRoleId
                                ? getOrgRole(r.parentRoleId)
                                : null;
                              return {
                                value: r.id,
                                label: r.label,
                                subtitle: r.scope,
                                badge: parent
                                  ? `Under ${parent.label}`
                                  : r.canManageTeam
                                  ? "Leads Team"
                                  : undefined,
                              };
                            })}
                          />
                          {parentMeta && (
                            <p className="text-[11px] text-[#63716E]">
                              Sub-role under <strong className="text-[#0E4D41]">{parentMeta.label}</strong> ·{" "}
                              {roleMeta.inheritanceMode === "all"
                                ? "Uses all parent permissions"
                                : "Uses selected parent permissions"}
                            </p>
                          )}
                        </div>

                        <div className="p-3.5 rounded-xl bg-[#F8F9F8] border border-[#EBECEB] space-y-1.5">
                          <label className="text-[11px] font-bold uppercase tracking-wider text-[#63716E] block">
                            Reports To (Manager)
                          </label>
                          <ReportsToSelectDropdown
                            value={currentManagerId}
                            candidates={eligibleManagers}
                            governanceMap={governanceMap}
                            onChange={(val) => {
                              const nextMgrId = val || undefined;
                              const res = setEmployeeManager(
                                employee,
                                nextMgrId,
                                user?.name || "Lina Armand",
                                user?.roleLabel || "System admin"
                              );
                              if (!res.ok) {
                                setToastMessage(res.error || "Cannot set that manager.");
                                return;
                              }
                              setGovernanceMap(res.map);
                              setAccountAuditLogs(getAuditLogs());
                              const mgr = employeeStore.find((item) => item.id === nextMgrId);
                              setToastMessage(
                                mgr
                                  ? `${employee.name} now reports to ${mgr.name}`
                                  : `Cleared manager for ${employee.name}`
                              );
                            }}
                            ariaLabel="Reports To Manager"
                            size="md"
                            showPrefix={false}
                            emptyLabel={
                              eligibleManagers.length === 0
                                ? "Top level — no higher role above this person"
                                : "No direct manager"
                            }
                            className="w-full"
                          />
                          <p className="text-[11px] text-[#63716E]">
                            Only higher-ranking leaders can be chosen as manager.
                          </p>
                        </div>

                        {roleMeta.canManageTeam && (
                          <div className="p-3.5 rounded-xl bg-[#F8FCF3] border border-[#35BFA3]/30 space-y-2.5">
                            <div className="flex items-center justify-between gap-2">
                              <div>
                                <p className="text-xs font-bold text-[#0E4D41] flex items-center gap-1.5">
                                  <Users className="h-3.5 w-3.5 text-[#28C2A9]" />
                                  <span>Team Members ({directReports.length})</span>
                                </p>
                                <p className="text-[11px] text-[#63716E]">
                                  {directReports.length === 0
                                    ? "No team members assigned yet. Add people who report to this leader."
                                    : "Staff members directly reporting to this leader."}
                                </p>
                              </div>
                              <button
                                type="button"
                                onClick={() => setIsAssignTeamOpen(true)}
                                className="h-8 px-3 rounded-xl bg-[#0E4D41] hover:bg-[#0B3C32] text-white text-[11px] font-semibold inline-flex items-center gap-1.5 shrink-0 cursor-pointer"
                              >
                                <UserPlus2 className="h-3.5 w-3.5 text-white" />
                                <span>{directReports.length === 0 ? "Assign Team" : "Edit Team"}</span>
                              </button>
                            </div>
                            {directReports.length > 0 && (
                              <div className="flex flex-wrap gap-1.5">
                                {directReports.map((member) => {
                                  const mRole = getOrgRole(
                                    governanceMap[member.id]?.assignedRoleId ?? "employee"
                                  );
                                  return (
                                    <span
                                      key={member.id}
                                      className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-white border border-[#EBECEB] text-[11px] font-semibold text-[#203430]"
                                    >
                                      <img
                                        src={member.avatar}
                                        alt={member.name}
                                        className="h-4 w-4 rounded-full object-cover"
                                      />
                                      <span>{member.name}</span>
                                      <span className="text-[10px] text-[#63716E]">· {mRole.label}</span>
                                    </span>
                                  );
                                })}
                              </div>
                            )}
                          </div>
                        )}

                        <div className="p-3.5 rounded-xl bg-[#F8F9F8] border border-[#EBECEB] flex items-center justify-between gap-3">
                          <div>
                            <p className="text-xs font-bold text-[#203430]">2-Step Sign-In</p>
                            <p className="text-[11px] text-[#63716E]">
                              Last active: {gov?.lastLogin || "Today, 09:14 AM"}
                            </p>
                          </div>
                          <button
                            type="button"
                            onClick={() => {
                              const nextMap = toggleUserTwoFactor(
                                employee,
                                !twoFA,
                                user?.name || "Lina Armand",
                                user?.roleLabel || "System admin"
                              );
                              setGovernanceMap(nextMap);
                              setAccountAuditLogs(getAuditLogs());
                              setToastMessage(
                                `${employee.name}: 2-step sign-in ${!twoFA ? "turned on" : "turned off"}`
                              );
                            }}
                            className={cn(
                              "px-3 py-1.5 rounded-xl text-xs font-semibold cursor-pointer border transition-colors",
                              twoFA
                                ? "bg-white border-[#0E4D41] text-[#0E4D41]"
                                : "bg-white border-[#DCE2E0] text-[#63716E]"
                            )}
                          >
                            {twoFA ? "Protected" : "Off"}
                          </button>
                        </div>

                        <div className="p-3.5 rounded-xl bg-[#F8F9F8] border border-[#EBECEB] flex items-center justify-between gap-3">
                          <div>
                            <p className="text-xs font-bold text-[#203430]">Account Status</p>
                            <p className="text-[11px] text-[#63716E]">
                              Current status:{" "}
                              <strong className="text-[#0E4D41]">
                                {isArchived ? "Deactivated" : employee.status}
                              </strong>
                            </p>
                          </div>
                          <button
                            type="button"
                            disabled={isSelfAccount}
                            onClick={() => {
                              if (isSelfAccount) return;
                              const all = getCollection<Employee[]>(
                                "db_employees",
                                initialEmployees
                              );
                              const nextStatus = isArchived ? "Active" : "Archived";
                              const nextAll = all.map((item) =>
                                item.id === employee.id ? { ...item, status: nextStatus } : item
                              );
                              saveCollection("db_employees", nextAll);
                              logAuditEvent({
                                actor: user?.name || "Lina Armand",
                                actorRole: user?.roleLabel || "System admin",
                                category: "archive",
                                action: isArchived
                                  ? "Restored Account"
                                  : "Deactivated Account",
                                target: `${employee.id} · ${employee.name}`,
                                details: `${isArchived ? "Restored" : "Deactivated"} account from staff profile.`,
                                severity: isArchived ? "info" : "warning",
                              });
                              setAccountAuditLogs(getAuditLogs());
                              setToastMessage(
                                `${employee.name} ${isArchived ? "restored to Active" : "deactivated"}`
                              );
                            }}
                            className={cn(
                              "h-9 px-3.5 rounded-xl text-xs font-semibold inline-flex items-center gap-1.5 transition-colors",
                              isSelfAccount
                                ? "bg-slate-200 text-slate-400 cursor-not-allowed"
                                : isArchived
                                ? "bg-[#0E4D41] hover:bg-[#0B3C32] text-white cursor-pointer"
                                : "bg-white border border-[#DCE2E0] hover:bg-[#F7F9F8] text-[#203430] cursor-pointer"
                            )}
                          >
                            {isArchived ? (
                              <>
                                <RotateCcw className="h-3.5 w-3.5" />
                                <span>Restore Account</span>
                              </>
                            ) : (
                              <>
                                <Archive className="h-3.5 w-3.5" />
                                <span>{isSelfAccount ? "Current Admin" : "Deactivate Account"}</span>
                              </>
                            )}
                          </button>
                        </div>
                      </div>
                    </div>

                    <div className="bg-white rounded-2xl p-5 border border-[#EBECEB] shadow-2xs space-y-4">
                      <div className="flex items-center justify-between">
                        <h3 className="text-base font-bold text-[#203430] flex items-center gap-2">
                          <FileClock className="h-4.5 w-4.5 text-[#35BFA3]" />
                          <span>Recent Account Activity</span>
                        </h3>
                        <button
                          type="button"
                          onClick={() => navigate("/audit-logs")}
                          className="text-xs font-bold text-[#0E4D41] hover:underline cursor-pointer"
                        >
                          All Activity →
                        </button>
                      </div>

                      {matchingLogs.length === 0 ? (
                        <div className="py-10 text-center text-xs text-[#63716E] bg-[#F8F9F8] rounded-xl border border-slate-100">
                          No recent activity recorded for {employee.name}.
                        </div>
                      ) : (
                        <div className="space-y-2.5">
                          {matchingLogs.map((log) => (
                            <div
                              key={log.id}
                              className="p-3 rounded-xl bg-[#F8F9F8] border border-slate-100 space-y-1"
                            >
                              <div className="flex items-center justify-between gap-2">
                                <span className="text-[10px] font-bold uppercase px-2 py-0.5 rounded-md bg-[#E4F2D3] text-[#0E4D41]">
                                  {log.category === "roles"
                                    ? "Roles & Teams"
                                    : log.category === "archive"
                                    ? "Account Status"
                                    : log.category}
                                </span>
                                <span className="text-[10px] text-[#63716E]">{log.timestamp}</span>
                              </div>
                              <p className="text-xs font-bold text-[#203430]">{log.action}</p>
                              <p className="text-[11px] text-[#63716E]">{log.details}</p>
                            </div>
                          ))}
                        </div>
                      )}
                    </div>
                  </div>
                );
              })()}
            </div>
          ) : (
          <>
          {/* =========================================================================
              CENTER COLUMN: Leaves, Performance, Hours Logged, Documents, Notes
              ========================================================================= */}
          <div className="xl:col-span-6 flex flex-col gap-5 min-w-0 h-full justify-between">
            {/* Top Leaves Metrics (4 Cards) */}
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 sm:gap-3.5">
              {leavesStats.map((item) => (
                <div
                  key={item.title}
                  className={cn(
                    "rounded-2xl p-3 sm:p-4 flex flex-col items-center text-center border border-[#EBECEB] shadow-2xs transition-all",
                    item.bgColor
                  )}
                >
                  <p className="text-xs font-semibold text-[#203430] mb-3">
                    {item.title}
                  </p>

                  {/* Circular Gauge */}
                  <div className="relative w-20 h-20 mb-1 flex items-center justify-center">
                    <svg className="w-20 h-20 -rotate-90">
                      <circle
                        cx="40"
                        cy="40"
                        r="32"
                        stroke={item.baseStroke}
                        strokeWidth="6"
                        fill="none"
                      />
                      <circle
                        cx="40"
                        cy="40"
                        r="32"
                        stroke={item.strokeColor}
                        strokeWidth="6"
                        fill="none"
                        strokeDasharray={201}
                        strokeDashoffset={201 * (1 - Math.min(1, item.val / item.total))}
                        strokeLinecap="round"
                      />
                    </svg>
                    <div className="absolute inset-0 flex flex-col items-center justify-center">
                      <div className="flex items-baseline tabular-nums">
                        <span className="text-lg font-bold text-[#0E4D41]">
                          {item.val}
                        </span>
                        <span className="text-[11px] font-normal text-[#63716E]">
                          /{item.total}
                        </span>
                      </div>
                      <span className="text-[9px] text-[#63716E] -mt-0.5">
                        {item.unit}
                      </span>
                    </div>
                  </div>
                </div>
              ))}
            </div>

            {/* Performance Overview (Stepped Area Chart matching Screenshot 2) */}
            <div className="bg-white rounded-2xl p-4 sm:p-5 border border-[#EBECEB] shadow-2xs">
              <div className="flex items-center justify-between mb-4 relative" data-picker-container>
                <h3 className="text-base font-bold text-[#203430]">
                  Performance Overview
                </h3>

                <div className="flex items-center gap-2">
                  <div className="relative">
                    <button
                      type="button"
                      onClick={() => setActivePicker(activePicker === "perf" ? null : "perf")}
                      className="h-8 px-3 rounded-lg bg-white border border-[#DCE2E0] text-[#203430] text-xs font-semibold flex items-center gap-1.5 hover:bg-[#F7F9F8] cursor-pointer"
                    >
                      <span>{performanceRange}</span>
                      <ChevronDown className="h-3.5 w-3.5 text-[#63716E]" />
                    </button>

                    {activePicker === "perf" && (
                      <div className="absolute right-0 top-full mt-1 w-32 bg-white rounded-xl shadow-xl border border-slate-100 p-1 z-50 animate-in fade-in">
                        {["Last Year", "This Year", "Last 6 Months"].map((opt) => (
                          <button
                            key={opt}
                            type="button"
                            onClick={() => {
                              setPerformanceRange(opt);
                              setActivePicker(null);
                            }}
                            className={cn(
                              "w-full text-left px-2.5 py-1.5 rounded-lg text-xs font-medium cursor-pointer",
                              performanceRange === opt
                                ? "bg-[#E4F2D3] text-[#0E4D41] font-bold"
                                : "text-[#203430] hover:bg-slate-50"
                            )}
                          >
                            {opt}
                          </button>
                        ))}
                      </div>
                    )}
                  </div>

                  {/* "..." Action Menu */}
                  <div data-menu-container>
                    <CardActionMenu
                      open={activeMenu === "perf-menu"}
                      onOpenChange={(next) => setActiveMenu(next ? "perf-menu" : null)}
                      title="Performance Score"
                      subtitle={performanceRange}
                      desktopMenuWidthClass="w-48"
                      triggerClassName="text-slate-400 hover:text-slate-600 p-1 rounded-lg hover:bg-slate-50"
                      actions={[
                        {
                          label: "Log Evaluation Score",
                          description: "Record new appraisal rating",
                          icon: <Award className="h-3.5 w-3.5" />,
                          hidden: !canEditEmployee,
                          tone: "primary",
                          onClick: () => setModalType("log-performance"),
                        },
                        {
                          label: "Export Report",
                          description: "Download performance summary",
                          icon: <Download className="h-3.5 w-3.5" />,
                          onClick: () => setToastMessage("Performance evaluation report exported!"),
                        },
                      ]}
                    />
                  </div>
                </div>
              </div>

              {performanceData.length === 0 || performanceAverage === null ? (
                <div className="py-10 px-4 text-center rounded-xl bg-[#FAFBFB] border border-dashed border-[#E5E6E6]">
                  <p className="text-xs font-semibold text-[#203430]">
                    No performance evaluations yet
                  </p>
                  <p className="text-[11px] text-[#63716E] mt-1">
                    Evaluation scores and trend history will appear after the first review cycle.
                  </p>
                </div>
              ) : (
                <>
                  {/* Big Score & Trend */}
                  <div className="mb-4">
                    <div className="text-2xl font-bold text-[#203430] mb-1 tabular-nums">
                      {performanceAverage}%
                    </div>
                    <div className="flex items-center gap-2">
                      <span className="px-1.5 py-0.5 rounded-md bg-[#E4F2D3] text-[#0E4D41] text-[11px] font-bold flex items-center gap-0.5">
                        <TrendingUp className="h-3 w-3" /> +2.05%
                      </span>
                      <span className="text-xs text-[#63716E]">
                        Increased by last year
                      </span>
                    </div>
                  </div>

                  {/* Stepped Area Chart */}
                  <div className="h-[155px] w-full relative">
                    <div className="absolute right-[22%] top-[34px] -translate-x-1/2 flex flex-col items-center z-10 pointer-events-none">
                      <div className="bg-white px-2.5 py-1 rounded-lg shadow-md border border-slate-100/90 text-center">
                        <p className="text-[9px] text-[#63716E]">Sept 2035</p>
                        <p className="text-xs font-bold text-[#0E4D41]">80.5%</p>
                      </div>
                      <div className="h-2.5 w-2.5 rounded-full bg-[#35BFA3] border-2 border-white shadow-xs -mt-1" />
                    </div>

                    <ResponsiveContainer width="100%" height="100%">
                      <AreaChart data={performanceData}>
                        <defs>
                          <linearGradient id="stepGradient" x1="0" y1="0" x2="0" y2="1">
                            <stop offset="0%" stopColor="#35BFA3" stopOpacity={0.25} />
                            <stop offset="100%" stopColor="#35BFA3" stopOpacity={0.02} />
                          </linearGradient>
                        </defs>
                        <CartesianGrid
                          strokeDasharray="3 3"
                          vertical={false}
                          stroke="#F0F1F0"
                        />
                        <XAxis
                          dataKey="month"
                          axisLine={false}
                          tickLine={false}
                          tick={{ fontSize: 10, fill: "#63716E" }}
                          dy={5}
                        />
                        <YAxis
                          axisLine={false}
                          tickLine={false}
                          tick={{ fontSize: 9, fill: "#63716E" }}
                          domain={[0, 100]}
                          ticks={[0, 25, 50, 75, 100]}
                          tickFormatter={(v) => `${v}%`}
                          width={32}
                        />
                        <Area
                          type="stepAfter"
                          dataKey="score"
                          stroke="#0E4D41"
                          strokeWidth={2}
                          fillOpacity={1}
                          fill="url(#stepGradient)"
                        />
                      </AreaChart>
                    </ResponsiveContainer>
                  </div>
                </>
              )}
            </div>

            {/* Row 3: Hours Logged & Documents (Equal height, tight bounds, ZERO dead space) */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 items-stretch">
              {/* Hours Logged Card */}
              <div className="bg-white rounded-2xl p-4 sm:p-5 border border-[#EBECEB] shadow-2xs flex flex-col justify-between h-full">
                <div>
                  <div className="flex items-center justify-between mb-2 relative" data-picker-container>
                    <h3 className="text-base font-bold text-[#203430]">
                      Hours Logged
                    </h3>

                    <div className="flex items-center gap-2">
                      <div className="relative">
                        <button
                          type="button"
                          onClick={() => setActivePicker(activePicker === "hours" ? null : "hours")}
                          className="h-8 px-3 rounded-lg bg-white border border-[#DCE2E0] text-[#203430] text-xs font-semibold flex items-center gap-1.5 hover:bg-[#F7F9F8] cursor-pointer"
                        >
                          <span>{hoursRange}</span>
                          <ChevronDown className="h-3.5 w-3.5 text-[#63716E]" />
                        </button>

                        {activePicker === "hours" && (
                          <div className="absolute right-0 top-full mt-1 w-32 bg-white rounded-xl shadow-xl border border-slate-100 p-1 z-50 animate-in fade-in">
                            {["This Week", "Last Week", "This Month"].map((opt) => (
                              <button
                                key={opt}
                                type="button"
                                onClick={() => {
                                  setHoursRange(opt);
                                  setActivePicker(null);
                                }}
                                className={cn(
                                  "w-full text-left px-2.5 py-1.5 rounded-lg text-xs font-medium cursor-pointer",
                                  hoursRange === opt
                                    ? "bg-[#E4F2D3] text-[#0E4D41] font-bold"
                                    : "text-[#203430] hover:bg-slate-50"
                                )}
                              >
                                {opt}
                              </button>
                            ))}
                          </div>
                        )}
                      </div>

                      {/* "..." Action Menu */}
                      <div data-menu-container>
                        <CardActionMenu
                          open={activeMenu === "hours-menu"}
                          onOpenChange={(next) => setActiveMenu(next ? "hours-menu" : null)}
                          title="Hours Logged"
                          subtitle={hoursRange}
                          desktopMenuWidthClass="w-44"
                          triggerClassName="text-slate-400 hover:text-slate-600 p-1 rounded-lg hover:bg-slate-50"
                          actions={[
                            {
                              label: "Log Work Hours",
                              description: "Add daily time entry",
                              icon: <Clock className="h-3.5 w-3.5" />,
                              hidden: !canEditEmployee,
                              tone: "primary",
                              onClick: () => setModalType("log-hours"),
                            },
                            {
                              label: "Export Timesheet",
                              description: "Download CSV timesheet",
                              icon: <Download className="h-3.5 w-3.5" />,
                              onClick: () => setToastMessage("Timesheet exported to CSV!"),
                            },
                          ]}
                        />
                      </div>
                    </div>
                  </div>

                  <div className="mb-3 tabular-nums">
                    <span className="text-2xl font-bold text-[#203430]">
                      {formattedTotalHours.hours}
                    </span>
                    <span className="text-xs text-[#63716E] ml-1 mr-2">h</span>
                    <span className="text-2xl font-bold text-[#203430]">
                      {formattedTotalHours.mins}
                    </span>
                    <span className="text-xs text-[#63716E] ml-1">m</span>
                  </div>
                </div>

                {hoursData.length === 0 ? (
                  <div className="py-8 px-3 text-center rounded-xl bg-[#FAFBFB] border border-dashed border-[#E5E6E6]">
                    <p className="text-xs font-semibold text-[#203430]">No timesheet hours logged</p>
                    <p className="text-[11px] text-[#63716E] mt-0.5">
                      Daily time entries appear after onboarding starts.
                    </p>
                  </div>
                ) : (
                  <div className="flex items-end justify-between gap-2 sm:gap-2.5 h-[160px] pt-1">
                    {hoursData.map((d, idx) => (
                      <div
                        key={idx}
                        onClick={() => {
                          if (!canEditEmployee) return;
                          setNewHoursForm((prev) => ({ ...prev, day: d.day }));
                          setModalType("log-hours");
                        }}
                        className={cn(
                          "flex-1 flex flex-col items-center justify-end h-full gap-1.5 group",
                          canEditEmployee ? "cursor-pointer" : "cursor-default"
                        )}
                        title={canEditEmployee ? `Click to adjust hours for ${d.day}` : `${d.day}: ${d.time}`}
                      >
                        <span
                          className={cn(
                            "text-[10px]",
                            d.isThu
                              ? "font-bold text-[#0E4D41]"
                              : "font-normal text-[#63716E]"
                          )}
                        >
                          {d.time}
                        </span>

                        <div className="w-full bg-[#E4F2D3] rounded-md h-[115px] relative overflow-hidden flex flex-col justify-end group-hover:opacity-90">
                          <div
                            className={cn(
                              "w-full rounded-md transition-all duration-300",
                              d.isThu ? "bg-[#0E4D41]" : "bg-[#35BFA3]"
                            )}
                            style={{ height: d.fillHeight }}
                          />
                        </div>

                        <span className="text-xs text-[#63716E] font-medium">
                          {d.day}
                        </span>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              {/* Documents Card matching Screenshot 2 */}
              <div className="bg-white rounded-2xl p-4 sm:p-5 border border-[#EBECEB] shadow-2xs flex flex-col justify-between h-full">
                <div>
                  <div className="flex items-center justify-between mb-3.5 relative" data-menu-container>
                    <h3 className="text-base font-bold text-[#203430]">Documents</h3>

                    <CardActionMenu
                      open={activeMenu === "docs"}
                      onOpenChange={(next) => setActiveMenu(next ? "docs" : null)}
                      title="Documents"
                      ariaLabel="Documents options"
                      subtitle={`${documents.length} files stored`}
                      desktopMenuWidthClass="w-48"
                      triggerClassName="text-slate-400 hover:text-slate-600 p-1 rounded-lg hover:bg-slate-50"
                      actions={[
                        {
                          label: "Upload Document",
                          description: "Attach new employee file",
                          icon: <Upload className="h-3.5 w-3.5" />,
                          tone: "primary",
                          onClick: () => setModalType("add-doc"),
                        },
                        {
                          label: "View Onboarding History",
                          description: "Verified records & policy history",
                          icon: <History className="h-3.5 w-3.5" />,
                          hidden:
                            onboardingPhase === "none" &&
                            !(employee.onboardingChecklist && employee.onboardingChecklist.length > 0),
                          onClick: () => setShowOnboardingHistoryModal(true),
                        },
                        {
                          label: "Download All (ZIP)",
                          icon: <Download className="h-3.5 w-3.5" />,
                          onClick: () =>
                            setToastMessage(`Downloading archive with ${documents.length} files (.zip)...`),
                        },
                        {
                          label: "Share Documents",
                          icon: <Share2 className="h-3.5 w-3.5" />,
                          onClick: () => {
                            navigator.clipboard.writeText(window.location.href);
                            setToastMessage("Document share link copied to clipboard!");
                          },
                        },
                      ]}
                    />
                  </div>

                  <div className="space-y-3">
                    {documents.length === 0 ? (
                      <div className="py-8 text-center rounded-xl bg-[#F8F9F8] border border-dashed border-[#E5E6E6]">
                        <p className="text-xs font-semibold text-[#203430]">No documents uploaded</p>
                        <p className="text-[11px] text-[#63716E] mt-0.5">Upload employment contracts or certifications.</p>
                      </div>
                    ) : (
                      documents.slice(0, 4).map((doc) => (
                        <div
                          key={doc.name}
                          onClick={() => setToastMessage(`Opening ${doc.name}...`)}
                          className="flex items-center gap-3 p-1 rounded-xl hover:bg-[#F7F7F7] transition-colors cursor-pointer group"
                        >
                          <div className="h-10 w-10 rounded-lg bg-[#E4F2D3] text-[#0E4D41] flex items-center justify-center shrink-0">
                            <FileText className="h-5 w-5" />
                          </div>
                          <div className="min-w-0 flex-1">
                            <p className="text-xs font-bold text-[#203430] group-hover:text-[#0E4D41] transition-colors truncate">
                              {doc.name}
                            </p>
                            <p className="text-[10px] text-[#63716E] tabular-nums">
                              {doc.size}
                              {doc.status ? ` · ${doc.status}` : ""}
                            </p>
                          </div>
                        </div>
                      ))
                    )}
                  </div>
                </div>

                <div className="pt-2 text-right">
                  <button
                    type="button"
                    onClick={() => setModalType("add-doc")}
                    className="text-[11px] font-semibold text-[#0E4D41] hover:underline cursor-pointer"
                  >
                    + Upload New File
                  </button>
                </div>
              </div>
            </div>

            {/* Internal Notes Card matching Screenshot 2 */}
            <div className="bg-white rounded-2xl p-4 sm:p-5 border border-[#EBECEB] shadow-2xs">
              <div className="flex items-center justify-between mb-3.5 relative" data-menu-container>
                <h3 className="text-base font-bold text-[#203430]">
                  Internal Notes
                </h3>

                <CardActionMenu
                  open={activeMenu === "notes"}
                  onOpenChange={(next) => setActiveMenu(next ? "notes" : null)}
                  title="Internal Notes"
                  subtitle={`${notes.length} recorded note(s)`}
                  desktopMenuWidthClass="w-44"
                  triggerClassName="text-slate-400 hover:text-slate-600 p-1 rounded-lg hover:bg-slate-50"
                  actions={[
                    {
                      label: "Add New Note",
                      description: "Write private HR/manager note",
                      icon: <Plus className="h-3.5 w-3.5" />,
                      hidden: !canEditEmployee,
                      tone: "primary",
                      onClick: () => setModalType("add-note"),
                    },
                    {
                      label: "Export Notes",
                      icon: <Download className="h-3.5 w-3.5" />,
                      onClick: () => setToastMessage("Exported notes to file!"),
                    },
                  ]}
                />
              </div>

              {/* 2 Note Cards side by side matching Screenshot 2 */}
              {notes.length === 0 ? (
                <div className="py-8 text-center rounded-xl bg-[#F8F9F8] border border-dashed border-[#E5E6E6]">
                  <p className="text-xs font-semibold text-[#203430]">No internal notes yet</p>
                  <p className="text-[11px] text-[#63716E] mt-0.5">Add evaluation notes or recognition updates from the menu.</p>
                </div>
              ) : (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                  {notes.slice(0, 2).map((n, i) => (
                    <div
                      key={i}
                      className="p-3.5 rounded-xl bg-[#F8FCF3] border border-[#E9F3E3] text-xs flex flex-col justify-between"
                    >
                      <div>
                        <h4 className="font-bold text-[#203430] mb-0.5">{n.title}</h4>
                        <p className="text-[9px] text-[#63716E] mb-2">{n.date}</p>
                        <p className="text-[11px] text-[#63716E] leading-relaxed">
                          {n.desc}
                        </p>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>

          {/* =========================================================================
              RIGHT COLUMN: Attendance Calendar & Payroll Summary (fills vertical height)
              ========================================================================= */}
          <div className="xl:col-span-3 flex flex-col gap-4 sm:gap-5 h-full">
            {/* Calendar Card matching Screenshot 1 */}
            <div className="bg-white rounded-2xl p-4 sm:p-5 border border-[#EBECEB] shadow-2xs shrink-0">
              {/* Month Picker Header */}
              <div className="flex items-center justify-between mb-4">
                <div className="flex items-center gap-1 font-bold text-[#203430] text-sm">
                  <span>{calendarMonth}</span>
                  <ChevronDown className="h-4 w-4 text-[#63716E]" />
                </div>
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => {
                      setCalendarMonth(calendarMonth === "June 2035" ? "May 2035" : "June 2035");
                      setToastMessage("Navigated to previous month");
                    }}
                    className="h-8 w-8 rounded-lg bg-white border border-[#DCE2E0] text-[#203430] hover:bg-[#F7F9F8] flex items-center justify-center transition-colors cursor-pointer"
                    title="Previous month"
                  >
                    <ChevronLeft className="h-4 w-4" />
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setCalendarMonth(calendarMonth === "June 2035" ? "July 2035" : "June 2035");
                      setToastMessage("Navigated to next month");
                    }}
                    className="h-8 w-8 rounded-lg bg-white border border-[#DCE2E0] text-[#203430] hover:bg-[#F7F9F8] flex items-center justify-center transition-colors cursor-pointer"
                    title="Next month"
                  >
                    <ChevronRight className="h-4 w-4" />
                  </button>

                  {/* Calendar "..." Menu */}
                  <div data-menu-container>
                    <CardActionMenu
                      open={activeMenu === "cal-menu"}
                      onOpenChange={(next) => setActiveMenu(next ? "cal-menu" : null)}
                      title="Attendance Calendar"
                      subtitle={calendarMonth}
                      desktopMenuWidthClass="w-48"
                      triggerClassName="h-8 w-8 rounded-lg bg-white border border-[#E5E6E6] text-slate-400 hover:text-slate-600 flex items-center justify-center p-0"
                      actions={[
                        {
                          label: "Mark Attendance Day",
                          description: "Set present, late, or leave status",
                          icon: <Plus className="h-3.5 w-3.5" />,
                          hidden: !canEditEmployee,
                          tone: "primary",
                          onClick: () => setModalType("log-attendance"),
                        },
                        {
                          label: "Export Month Log",
                          icon: <Download className="h-3.5 w-3.5" />,
                          onClick: () => setToastMessage("Attendance log exported!"),
                        },
                      ]}
                    />
                  </div>
                </div>
              </div>

              {/* Day of Week Labels */}
              <div className="grid grid-cols-7 text-center text-xs text-[#63716E] mb-2">
                {["S", "M", "T", "W", "T", "F", "S"].map((d, i) => (
                  <span key={i} className="py-1 font-medium">
                    {d}
                  </span>
                ))}
              </div>

              {/* Calendar Grid with Continuous Square Cells matching Screenshot 1 */}
              <div className="grid grid-cols-7 text-center gap-[2px] text-xs">
                {calendarCells.map((cell, idx) => (
                  <button
                    key={idx}
                    type="button"
                    onClick={() => {
                      if (!cell.isMuted && canEditEmployee) {
                        setNewAttendanceForm((prev) => ({ ...prev, day: cell.day }));
                        setModalType("log-attendance");
                      }
                    }}
                    className={cn(
                      "h-8 w-8 mx-auto flex items-center justify-center font-medium text-xs transition-colors rounded-sm cursor-pointer",
                      cell.isMuted && "text-[#A4ACAB] hover:bg-slate-50 cursor-default",
                      !cell.isMuted && !cell.type && "text-[#203430] hover:bg-[#F7F7F7]",
                      cell.type === "on-leave" && "bg-[#0E4D41] text-white font-bold hover:bg-[#0c4036]",
                      cell.type === "late" && "bg-[#35BFA3] text-white font-bold hover:bg-[#2fa890]",
                      cell.type === "present" && "bg-[#E4F2D3] text-[#203430] font-bold hover:bg-[#d8e8c5]",
                      cell.type === "absent" && "bg-[#E5E6E6] text-[#203430] font-bold hover:bg-[#d5d7d7]"
                    )}
                    title={
                      !cell.isMuted
                        ? `Click to edit attendance for June ${cell.day}`
                        : undefined
                    }
                  >
                    {cell.day}
                  </button>
                ))}
              </div>

              {/* Legend with vertical indicator bars matching Screenshot 1 */}
              <div className="grid grid-cols-2 sm:flex sm:items-center sm:justify-between gap-2.5 mt-4 sm:mt-5 pt-3.5 border-t border-[#EBECEB] text-left">
                <div className="flex items-center gap-1.5">
                  <div className="w-1.5 h-6 rounded-full bg-[#E4F2D3]" />
                  <div>
                    <p className="text-[10px] text-[#63716E]">Present</p>
                    <p className="text-xs font-bold text-[#203430]">{attendanceCounts.present}</p>
                  </div>
                </div>

                <div className="flex items-center gap-1.5">
                  <div className="w-1.5 h-6 rounded-full bg-[#35BFA3]" />
                  <div>
                    <p className="text-[10px] text-[#63716E]">Late</p>
                    <p className="text-xs font-bold text-[#203430]">{attendanceCounts.late}</p>
                  </div>
                </div>

                <div className="flex items-center gap-1.5">
                  <div className="w-1.5 h-6 rounded-full bg-[#0E4D41]" />
                  <div>
                    <p className="text-[10px] text-[#63716E]">On Leave</p>
                    <p className="text-xs font-bold text-[#203430]">{attendanceCounts.onLeave}</p>
                  </div>
                </div>

                <div className="flex items-center gap-1.5">
                  <div className="w-1.5 h-6 rounded-full bg-[#E5E6E6]" />
                  <div>
                    <p className="text-[10px] text-[#63716E]">Absent</p>
                    <p className="text-xs font-bold text-[#203430]">{attendanceCounts.absent}</p>
                  </div>
                </div>
              </div>
              {!isSeededHistoricalEmployee && userAttendance.length === 0 && (
                <p className="mt-2.5 text-[11px] text-[#63716E]">
                  No attendance records logged yet.
                </p>
              )}
            </div>

            {/* Payroll Summary — only if role can view payroll/salary */}
            {canSeeSalary ? (
            <div className="bg-white rounded-2xl p-4 sm:p-5 border border-[#EBECEB] shadow-2xs flex-1 flex flex-col justify-between">
              <div>
                <div className="flex items-center justify-between mb-3.5 relative" data-menu-container>
                  <h3 className="text-base font-bold text-[#203430]">
                    Payroll Summary
                  </h3>

                  <CardActionMenu
                    open={activeMenu === "payroll"}
                    onOpenChange={(next) => setActiveMenu(next ? "payroll" : null)}
                    title="Payroll Summary"
                    subtitle={`Base: ${employee.currency || "USD"} ${payrollConfig.salary}/mo`}
                    desktopMenuWidthClass="w-48"
                    triggerClassName="text-slate-400 hover:text-slate-600 p-1 rounded-lg hover:bg-slate-50"
                    actions={[
                      {
                        label: "Adjust Base Salary",
                        description: "Modify compensation package",
                        icon: <Edit className="h-3.5 w-3.5" />,
                        hidden: !canManage("payroll"),
                        tone: "primary",
                        onClick: () => setModalType("edit-payroll"),
                      },
                      {
                        label: "Download Payslip (PDF)",
                        icon: <Download className="h-3.5 w-3.5" />,
                        onClick: () =>
                          setToastMessage(
                            `Generating Payslip PDF for ${getOperationalDateConfig().cycleLabel}...`
                          ),
                      },
                    ]}
                  />
                </div>

                <div className="rounded-xl overflow-hidden border border-[#EBECEB] text-xs">
                  {/* Header Row */}
                  <div className="bg-[#F7F7F7] px-3.5 py-2.5 flex justify-between items-center text-[10px] text-[#63716E]">
                    <span>Description</span>
                    <div className="text-right">
                      <span>Amount</span>
                      <span className="block text-[8px] text-[#A4ACAB]">
                        {employee.currency || "USD"}/
                        {employee.payFrequency === "Hourly"
                          ? "hr"
                          : employee.payFrequency === "Bi-Weekly"
                            ? "bi-wk"
                            : "month"}
                      </span>
                    </div>
                  </div>

                  {/* Base Salary */}
                  <div className="px-3.5 py-2.5 flex justify-between items-center border-b border-[#EBECEB] bg-white font-bold text-[#203430] tabular-nums">
                    <span>Base Salary</span>
                    <span>
                      {employee.currency || "USD"} {payrollConfig.salary}
                    </span>
                  </div>

                  {payrollConfig.allowances.length > 0 && (
                    <>
                      <div className="px-3.5 py-1.5 bg-[#FBFBFB] text-[10px] font-bold text-[#63716E] uppercase tracking-wider border-b border-[#EBECEB]">
                        Cash Allowances
                      </div>
                      {payrollConfig.allowances.map((a, i) => (
                        <div
                          key={i}
                          className="px-3.5 py-2 flex justify-between text-[#63716E] border-b border-[#EBECEB] bg-white tabular-nums"
                        >
                          <span>{a.label}</span>
                          <span className="font-bold text-[#203430]">+${a.amount.toLocaleString()}</span>
                        </div>
                      ))}
                    </>
                  )}

                  {/* Gross Monthly Cash Earnings */}
                  <div className="px-3.5 py-3 flex justify-between items-center gap-2 bg-[#F7F7F7] text-xs font-bold text-[#203430]">
                    <span>Gross Monthly Cash</span>
                    <span className="text-sm font-bold text-[#0E4D41] tabular-nums whitespace-nowrap shrink-0">
                      {employee.currency || "USD"} {totalMonthlyValue.toLocaleString()}
                    </span>
                  </div>

                  {payrollConfig.benefits.length > 0 && (
                    <>
                      <div className="px-3.5 py-1.5 bg-[#FBFBFB] text-[10px] font-bold text-[#63716E] uppercase tracking-wider border-t border-b border-[#EBECEB] flex items-center justify-between gap-2">
                        <span>Non-Cash Benefits (Employer-Funded)</span>
                        <span className="whitespace-nowrap shrink-0">
                          Est. {employee.currency || "USD"} {totalBenefits.toLocaleString()}/mo
                        </span>
                      </div>
                      {payrollConfig.benefits.map((b, i) => (
                        <div
                          key={i}
                          className="px-3.5 py-2 flex justify-between text-[#63716E] border-b last:border-b-0 border-[#EBECEB] bg-white tabular-nums"
                        >
                          <span>{b.label}</span>
                          <span className="font-medium text-[#63716E]">Included coverage</span>
                        </div>
                      ))}
                    </>
                  )}
                </div>
              </div>

              {(employee.bankName || employee.bankAccount || employee.taxId || employee.salaryOverrideJustification) && (
                <div className="mt-3 p-2.5 rounded-xl bg-[#FAFBFB] border border-[#EBECEB] text-[11px] text-[#63716E] space-y-1">
                  {(employee.bankName || employee.bankAccount) && (
                    <p>
                      Payout (Masked):{" "}
                      <strong className="text-[#203430]">
                        {employee.bankName || "Bank"} {employee.bankAccount || ""}
                      </strong>
                    </p>
                  )}
                  {employee.taxId && (
                    <p>
                      Tax ID (Masked): <strong className="text-[#203430]">{employee.taxId}</strong>
                    </p>
                  )}
                  {employee.salaryBandStatus && employee.salaryBandStatus !== "Within Band" && (
                    <p>
                      Compensation Review:{" "}
                      <strong className="text-[#203430]">{employee.salaryBandStatus}</strong>
                      {employee.salaryOverrideJustification
                        ? ` — ${employee.salaryOverrideJustification}`
                        : ""}
                    </p>
                  )}
                </div>
              )}

              {/* Status footer for payroll schedule */}
              <div className="pt-3.5 mt-3 border-t border-[#EBECEB] flex items-center justify-between text-[11px] text-[#63716E]">
                <span>Pay Cycle: {getOperationalDateConfig().cycleLabel}</span>
                <span className="font-semibold text-[#0E4D41]">
                  {employee.lifecycle?.payrollReadiness || "Disbursement Ready"}
                </span>
              </div>
            </div>
            ) : (
            <div className="bg-white rounded-2xl p-4 sm:p-5 border border-[#EBECEB] shadow-2xs flex-1 flex flex-col items-center justify-center text-center gap-2">
              <ShieldCheck className="h-8 w-8 text-slate-300" />
              <p className="text-sm font-bold text-slate-700">Salary hidden</p>
              <p className="text-xs text-slate-500 max-w-[220px]">
                Your role does not include payroll / salary access for this profile.
              </p>
            </div>
            )}
          </div>
          </>
          )}
        </div>

        {/* Footer Row matching Screenshot 4 */}
        <div className="pt-6 border-t border-[#EBECEB] flex flex-col sm:flex-row items-center justify-between gap-3 text-xs text-[#63716E]">
          <div className="flex flex-wrap items-center justify-center gap-3 sm:gap-4">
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
            INTERACTIVE MODALS FOR "..." ACTIONS
            ========================================================================= */}
        {modalType && (
          <div className="fixed inset-0 z-50 bg-black/40 backdrop-blur-xs flex items-end sm:items-center justify-center p-0 sm:p-4 animate-in fade-in">
            <div className="bg-white rounded-t-2xl sm:rounded-2xl border border-slate-100 shadow-2xl w-full max-w-md max-h-[92dvh] sm:max-h-[90vh] overflow-hidden flex flex-col text-left">
              <div className="sm:hidden flex justify-center pt-2 pb-1 shrink-0">
                <div className="w-9 h-1 rounded-full bg-slate-300" />
              </div>
              {/* Modal Header */}
              <div className="flex items-center justify-between px-3.5 sm:px-5 py-2.5 sm:py-3.5 border-b border-slate-100 shrink-0">
                <h3 className="font-bold text-sm text-[#203430]">
                  {modalType === "edit-personal" && "Edit Personal Information"}
                  {modalType === "add-doc" && "Upload Document"}
                  {modalType === "add-note" && "Add Internal Note"}
                  {modalType === "edit-payroll" && "Adjust Base Salary"}
                  {modalType === "log-performance" && "Log Evaluation Score"}
                  {modalType === "log-hours" && "Log Work Timesheet Hours"}
                  {modalType === "log-attendance" && "Mark Attendance Record"}
                </h3>
                <button
                  type="button"
                  onClick={() => setModalType(null)}
                  className="p-1.5 rounded-lg hover:bg-slate-100 text-slate-400 hover:text-slate-600 cursor-pointer"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>

              <div className="p-3.5 sm:p-5 overflow-y-auto overflow-x-hidden flex-1 min-h-0">
              {/* Edit Personal Info Form */}
              {modalType === "edit-personal" && (
                <form onSubmit={handleSavePersonal} className="space-y-3 text-xs">
                  <div>
                    <label className="font-bold text-[#63716E] block mb-1">
                      Phone Number
                    </label>
                    <input
                      type="text"
                      value={editPersonalForm.phone}
                      onChange={(e) =>
                        setEditPersonalForm((f) => ({ ...f, phone: e.target.value }))
                      }
                      className="w-full h-9 px-3 rounded-xl border border-[#E5E6E6] focus:border-[#35BFA3] outline-none"
                    />
                  </div>
                  <div>
                    <label className="font-bold text-[#63716E] block mb-1">
                      Email Address
                    </label>
                    <input
                      type="email"
                      value={editPersonalForm.email}
                      onChange={(e) =>
                        setEditPersonalForm((f) => ({ ...f, email: e.target.value }))
                      }
                      className="w-full h-9 px-3 rounded-xl border border-[#E5E6E6] focus:border-[#35BFA3] outline-none"
                    />
                  </div>
                  <div>
                    <label className="font-bold text-[#63716E] block mb-1">
                      Address
                    </label>
                    <textarea
                      rows={2}
                      value={editPersonalForm.address}
                      onChange={(e) =>
                        setEditPersonalForm((f) => ({ ...f, address: e.target.value }))
                      }
                      className="w-full p-2.5 rounded-xl border border-[#E5E6E6] focus:border-[#35BFA3] outline-none resize-none"
                    />
                  </div>
                  <div className="flex justify-end gap-2 pt-2">
                    <button
                      type="button"
                      onClick={() => setModalType(null)}
                      className="px-3.5 py-2 rounded-xl bg-white border border-[#DCE2E0] hover:bg-[#F7F9F8] text-[#203430] font-semibold cursor-pointer"
                    >
                      Cancel
                    </button>
                    <button
                      type="submit"
                      className="px-4 py-2 rounded-xl bg-[#0E4D41] hover:bg-[#0B3C32] text-white font-semibold cursor-pointer"
                    >
                      Save Changes
                    </button>
                  </div>
                </form>
              )}

              {/* Upload Document Form */}
              {modalType === "add-doc" && (
                <form onSubmit={handleAddDocument} className="space-y-3.5 text-xs">
                  <div>
                    <label className="font-bold text-[#63716E] block mb-1">
                      Document Title
                    </label>
                    <input
                      type="text"
                      placeholder="e.g. Employment Contract 2035"
                      value={newDocForm.name}
                      onChange={(e) =>
                        setNewDocForm((f) => ({ ...f, name: e.target.value }))
                      }
                      className="w-full h-9 px-3 rounded-xl border border-[#E5E6E6] focus:border-[#35BFA3] outline-none"
                      required
                    />
                  </div>
                  <div>
                    <label className="font-bold text-[#63716E] block mb-1">
                      File Size
                    </label>
                    <input
                      type="text"
                      value={newDocForm.size}
                      onChange={(e) =>
                        setNewDocForm((f) => ({ ...f, size: e.target.value }))
                      }
                      className="w-full h-9 px-3 rounded-xl border border-[#E5E6E6] focus:border-[#35BFA3] outline-none"
                    />
                  </div>
                  <div className="flex justify-end gap-2 pt-2">
                    <button
                      type="button"
                      onClick={() => setModalType(null)}
                      className="px-3.5 py-2 rounded-xl bg-white border border-[#DCE2E0] hover:bg-[#F7F9F8] text-[#203430] font-semibold cursor-pointer"
                    >
                      Cancel
                    </button>
                    <button
                      type="submit"
                      className="px-4 py-2 rounded-xl bg-[#0E4D41] hover:bg-[#0B3C32] text-white font-semibold cursor-pointer"
                    >
                      Upload File
                    </button>
                  </div>
                </form>
              )}

              {/* Add Internal Note Form */}
              {modalType === "add-note" && (
                <form onSubmit={handleAddNote} className="space-y-3.5 text-xs">
                  <div>
                    <label className="font-bold text-[#63716E] block mb-1">
                      Note Subject
                    </label>
                    <input
                      type="text"
                      placeholder="e.g. Q3 Performance Check-in"
                      value={newNoteForm.title}
                      onChange={(e) =>
                        setNewNoteForm((f) => ({ ...f, title: e.target.value }))
                      }
                      className="w-full h-9 px-3 rounded-xl border border-[#E5E6E6] focus:border-[#35BFA3] outline-none"
                      required
                    />
                  </div>
                  <div>
                    <label className="font-bold text-[#63716E] block mb-1">
                      Note Details
                    </label>
                    <textarea
                      rows={3}
                      placeholder="Write evaluation or administrative notes here..."
                      value={newNoteForm.desc}
                      onChange={(e) =>
                        setNewNoteForm((f) => ({ ...f, desc: e.target.value }))
                      }
                      className="w-full p-2.5 rounded-xl border border-[#E5E6E6] focus:border-[#35BFA3] outline-none resize-none"
                      required
                    />
                  </div>
                  <div className="flex justify-end gap-2 pt-2">
                    <button
                      type="button"
                      onClick={() => setModalType(null)}
                      className="px-3.5 py-2 rounded-xl bg-white border border-[#DCE2E0] hover:bg-[#F7F9F8] text-[#203430] font-semibold cursor-pointer"
                    >
                      Cancel
                    </button>
                    <button
                      type="submit"
                      className="px-4 py-2 rounded-xl bg-[#0E4D41] hover:bg-[#0B3C32] text-white font-semibold cursor-pointer"
                    >
                      Add Note
                    </button>
                  </div>
                </form>
              )}

              {/* Log Performance Evaluation Form */}
              {modalType === "log-performance" && (
                <form onSubmit={handleLogPerformance} className="space-y-3.5 text-xs">
                  <div>
                    <label className="font-bold text-[#63716E] block mb-1">
                      Month / Period
                    </label>
                    <TeamHubSelect
                      value={newPerfForm.month}
                      onChange={(val) => setNewPerfForm((f) => ({ ...f, month: val }))}
                      ariaLabel="Performance Month"
                      size="sm"
                      options={["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"].map(
                        (m) => ({ value: m, label: `${m} 2035` })
                      )}
                    />
                  </div>
                  <div>
                    <label className="font-bold text-[#63716E] block mb-1">
                      Evaluation Score (0% - 100%)
                    </label>
                    <input
                      type="number"
                      min="0"
                      max="100"
                      step="0.5"
                      value={newPerfForm.score}
                      onChange={(e) => setNewPerfForm((f) => ({ ...f, score: e.target.value }))}
                      className="w-full h-9 px-3 rounded-xl border border-[#E5E6E6] focus:border-[#35BFA3] outline-none font-bold"
                      required
                    />
                  </div>
                  <div>
                    <label className="font-bold text-[#63716E] block mb-1">
                      Evaluation Notes
                    </label>
                    <input
                      type="text"
                      placeholder="e.g. Exceeded Q2 project deliverables"
                      value={newPerfForm.notes}
                      onChange={(e) => setNewPerfForm((f) => ({ ...f, notes: e.target.value }))}
                      className="w-full h-9 px-3 rounded-xl border border-[#E5E6E6] focus:border-[#35BFA3] outline-none"
                    />
                  </div>
                  <div className="flex justify-end gap-2 pt-2">
                    <button
                      type="button"
                      onClick={() => setModalType(null)}
                      className="px-3.5 py-2 rounded-xl bg-white border border-[#DCE2E0] hover:bg-[#F7F9F8] text-[#203430] font-semibold cursor-pointer"
                    >
                      Cancel
                    </button>
                    <button
                      type="submit"
                      className="px-4 py-2 rounded-xl bg-[#0E4D41] hover:bg-[#0B3C32] text-white font-semibold cursor-pointer"
                    >
                      Record Score
                    </button>
                  </div>
                </form>
              )}

              {/* Log Working Hours Form */}
              {modalType === "log-hours" && (
                <form onSubmit={handleLogHours} className="space-y-3.5 text-xs">
                  <div>
                    <label className="font-bold text-[#63716E] block mb-1">
                      Day of Week
                    </label>
                    <TeamHubSelect
                      value={newHoursForm.day}
                      onChange={(val) => setNewHoursForm((f) => ({ ...f, day: val }))}
                      ariaLabel="Day of week"
                      size="sm"
                      options={[
                        { value: "M", label: "Monday (M)" },
                        { value: "T", label: "Tuesday (T)" },
                        { value: "W", label: "Wednesday (W)" },
                        { value: "T", label: "Thursday (T)" },
                        { value: "F", label: "Friday (F)" },
                        { value: "S", label: "Saturday (S)" },
                      ]}
                    />
                  </div>
                  <div className="grid grid-cols-2 gap-3">
                    <div>
                      <label className="font-bold text-[#63716E] block mb-1">
                        Hours
                      </label>
                      <input
                        type="number"
                        min="0"
                        max="24"
                        value={newHoursForm.hours}
                        onChange={(e) => setNewHoursForm((f) => ({ ...f, hours: e.target.value }))}
                        className="w-full h-9 px-3 rounded-xl border border-[#E5E6E6] focus:border-[#35BFA3] outline-none font-bold"
                        required
                      />
                    </div>
                    <div>
                      <label className="font-bold text-[#63716E] block mb-1">
                        Minutes
                      </label>
                      <input
                        type="number"
                        min="0"
                        max="59"
                        step="15"
                        value={newHoursForm.minutes}
                        onChange={(e) => setNewHoursForm((f) => ({ ...f, minutes: e.target.value }))}
                        className="w-full h-9 px-3 rounded-xl border border-[#E5E6E6] focus:border-[#35BFA3] outline-none font-bold"
                        required
                      />
                    </div>
                  </div>
                  <div className="flex justify-end gap-2 pt-2">
                    <button
                      type="button"
                      onClick={() => setModalType(null)}
                      className="px-3.5 py-2 rounded-xl bg-white border border-[#DCE2E0] hover:bg-[#F7F9F8] text-[#203430] font-semibold cursor-pointer"
                    >
                      Cancel
                    </button>
                    <button
                      type="submit"
                      className="px-4 py-2 rounded-xl bg-[#0E4D41] hover:bg-[#0B3C32] text-white font-semibold cursor-pointer"
                    >
                      Save Timesheet
                    </button>
                  </div>
                </form>
              )}

              {/* Mark Attendance Day Form */}
              {modalType === "log-attendance" && (
                <form onSubmit={handleLogAttendance} className="space-y-3.5 text-xs">
                  <div>
                    <label className="font-bold text-[#63716E] block mb-1">
                      Day of Month (June 2035)
                    </label>
                    <input
                      type="number"
                      min="1"
                      max="30"
                      value={newAttendanceForm.day}
                      onChange={(e) => setNewAttendanceForm((f) => ({ ...f, day: Number(e.target.value) }))}
                      className="w-full h-9 px-3 rounded-xl border border-[#E5E6E6] focus:border-[#35BFA3] outline-none font-bold"
                      required
                    />
                  </div>
                  <div>
                    <label className="font-bold text-[#63716E] block mb-1">
                      Attendance Status
                    </label>
                    <TeamHubSelect
                      value={newAttendanceForm.status}
                      onChange={(val) => setNewAttendanceForm((f) => ({ ...f, status: val }))}
                      ariaLabel="Attendance Status"
                      size="sm"
                      options={[
                        { value: "Present", label: "Present (Light Green)" },
                        { value: "Late", label: "Late (Teal)" },
                        { value: "On Leave", label: "On Leave (Dark Green)" },
                        { value: "Absent", label: "Absent (Light Gray)" },
                      ]}
                    />
                  </div>
                  <div className="flex justify-end gap-2 pt-2">
                    <button
                      type="button"
                      onClick={() => setModalType(null)}
                      className="px-3.5 py-2 rounded-xl bg-white border border-[#DCE2E0] hover:bg-[#F7F9F8] text-[#203430] font-semibold cursor-pointer"
                    >
                      Cancel
                    </button>
                    <button
                      type="submit"
                      className="px-4 py-2 rounded-xl bg-[#0E4D41] hover:bg-[#0B3C32] text-white font-semibold cursor-pointer"
                    >
                      Save Attendance
                    </button>
                  </div>
                </form>
              )}

              {/* Adjust Payroll Salary */}
              {modalType === "edit-payroll" && (
                <form onSubmit={handleSavePayroll} className="space-y-3.5 text-xs">
                  <div>
                    <label className="font-bold text-[#63716E] block mb-1">
                      Base Salary ({employee.currency || "USD"}/
                      {employee.payFrequency === "Hourly"
                        ? "hr"
                        : employee.payFrequency === "Bi-Weekly"
                          ? "bi-wk"
                          : "month"}
                      )
                    </label>
                    <input
                      type="text"
                      placeholder="e.g. 3,200"
                      value={payrollSalary}
                      onChange={(e) => setPayrollSalary(e.target.value)}
                      className="w-full h-9 px-3 rounded-xl border border-[#E5E6E6] focus:border-[#0E4D41] outline-none font-bold"
                      required
                    />
                  </div>
                  <p className="text-[11px] text-[#63716E]">
                    Existing configured allowances and corporate employer benefits remain preserved on update.
                  </p>
                  <div className="flex justify-end gap-2 pt-2">
                    <button
                      type="button"
                      onClick={() => setModalType(null)}
                      className="h-9 px-3.5 rounded-xl bg-white border border-[#DCE2E0] hover:bg-[#F7F9F8] text-[#203430] font-semibold cursor-pointer"
                    >
                      Cancel
                    </button>
                    <button
                      type="submit"
                      className="h-9 px-4 rounded-xl bg-[#0E4D41] hover:bg-[#0B3C32] text-white font-semibold cursor-pointer"
                    >
                      Save Salary Adjustment
                    </button>
                  </div>
                </form>
              )}
              </div>
            </div>
          </div>
        )}
      </div>

      <MobileQuickActionBar
        actions={[
          {
            id: "back",
            label: backTarget === "/" ? "Home" : "Back",
            icon: <ArrowLeft className="h-3.5 w-3.5" />,
            onClick: () => navigate(backTarget),
            variant: "neutral",
          },
          ...(canEditPersonal
            ? [
                {
                  id: "edit-info",
                  label: "Edit Info",
                  icon: <Edit className="h-3.5 w-3.5" />,
                  onClick: () => setModalType("edit-personal"),
                  variant: "neutral" as const,
                },
              ]
            : [
                {
                  id: "copy-info",
                  label: "Copy Info",
                  icon: <Copy className="h-3.5 w-3.5" />,
                  onClick: () => {
                    navigator.clipboard.writeText(
                      `Email: ${editPersonalForm.email}\nPhone: ${editPersonalForm.phone}\nAddress: ${editPersonalForm.address}`
                    );
                    setToastMessage("Contact details copied!");
                  },
                  variant: "neutral" as const,
                },
              ]),
          ...(isSystemAdmin
            ? [
                {
                  id: "admin-roles",
                  label: "Roles & Teams",
                  icon: <Lock className="h-3.5 w-3.5" />,
                  onClick: () => navigate("/settings/roles"),
                  variant: "forest" as const,
                },
              ]
            : canEditEmployee
            ? [
                {
                  id: "log-hours",
                  label: "Log Hours",
                  icon: <Clock className="h-3.5 w-3.5" />,
                  onClick: () => setModalType("log-hours"),
                  variant: "forest" as const,
                },
              ]
            : [
                {
                  id: "upload-doc",
                  label: "Upload Doc",
                  icon: <Upload className="h-3.5 w-3.5" />,
                  onClick: () => setModalType("add-doc"),
                  variant: "forest" as const,
                },
              ]),
        ]}
      />

      {showOnboardingHistoryModal && (
        <div className="fixed inset-0 z-[1400] bg-black/45 backdrop-blur-xs flex items-center justify-center p-4">
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="onboarding-history-title"
            className="w-full max-w-2xl bg-white rounded-2xl border border-[#EBECEB] shadow-2xl overflow-hidden flex flex-col max-h-[85vh] text-left"
          >
            <div className="px-5 py-4 border-b border-[#EBECEB] flex items-center justify-between bg-[#FAFBFB]">
              <div className="flex items-center gap-2.5">
                <div className="h-8 w-8 rounded-lg bg-[#E4F2D3] text-[#0E4D41] flex items-center justify-center">
                  <History className="h-4 w-4" />
                </div>
                <div>
                  <h3 id="onboarding-history-title" className="text-sm font-bold text-[#203430]">
                    Onboarding &amp; Compliance History — {employee.name}
                  </h3>
                  <p className="text-[11px] text-[#63716E]">
                    Source: {employee.onboardingSource || "Direct Registration"}
                    {employee.onboardingCompletedAt
                      ? ` · Completed ${new Date(employee.onboardingCompletedAt).toLocaleString()}`
                      : ""}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setShowOnboardingHistoryModal(false)}
                aria-label="Close onboarding history"
                className="p-1.5 rounded-lg text-[#63716E] hover:bg-white cursor-pointer"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="p-5 space-y-4 overflow-y-auto">
              <div>
                <h4 className="text-xs font-bold uppercase tracking-wider text-[#63716E] mb-2">
                  Checklist Requirements ({(employee.onboardingChecklist || []).length})
                </h4>
                <div className="divide-y divide-[#EBECEB] rounded-xl border border-[#EBECEB] overflow-hidden">
                  {(employee.onboardingChecklist || []).map((item) => {
                    const doc = item.docSlotId ? employee.uploadedDocs?.[item.docSlotId] : undefined;
                    const done = item.waived || item.completed || doc?.state === "Verified" || doc?.state === "Waived";
                    return (
                      <div key={item.id} className="px-4 py-2.5 bg-white flex items-start justify-between gap-3">
                        <div className="min-w-0">
                          <p className="text-xs font-semibold text-[#203430]">{item.label}</p>
                          <p className="text-[11px] text-[#63716E]">
                            {item.waived
                              ? `Waived by ${item.waivedBy || "HR"}: ${item.waiverReason || "Policy exception"}`
                              : doc
                                ? `${doc.name} · ${doc.state}${doc.verifiedBy ? ` by ${doc.verifiedBy}` : ""}`
                                : item.completed
                                  ? `Completed${item.completedBy ? ` by ${item.completedBy}` : ""}`
                                  : "Pending"}
                          </p>
                        </div>
                        <span
                          className={cn(
                            "text-[11px] font-semibold shrink-0",
                            item.waived ? "text-[#63716E]" : done ? "text-[#0E4D41]" : "text-amber-800"
                          )}
                        >
                          {item.waived ? "Waived" : done ? "Verified" : "Pending"}
                        </span>
                      </div>
                    );
                  })}
                </div>
              </div>

              {employee.policyAcknowledgements && employee.policyAcknowledgements.length > 0 && (
                <div>
                  <h4 className="text-xs font-bold uppercase tracking-wider text-[#63716E] mb-2">
                    Policy Acknowledgements
                  </h4>
                  <div className="rounded-xl border border-[#EBECEB] divide-y divide-[#EBECEB] overflow-hidden">
                    {employee.policyAcknowledgements.map((ack) => (
                      <div key={ack.id} className="px-4 py-2.5 flex items-center justify-between text-xs">
                        <span className="font-medium text-[#203430]">{ack.title}</span>
                        <span className="text-[#0E4D41] font-semibold">
                          {ack.acknowledgementScope === "hr_recorded"
                            ? "HR-Recorded Review"
                            : ack.acknowledged
                              ? "Acknowledged"
                              : "Pending"}
                        </span>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>

            <div className="px-5 py-3.5 border-t border-[#EBECEB] bg-[#FAFBFB] flex justify-end">
              <button
                type="button"
                onClick={() => setShowOnboardingHistoryModal(false)}
                className="h-9 px-4 rounded-lg bg-[#0E4D41] hover:bg-[#0B3C32] text-white text-xs font-semibold cursor-pointer"
              >
                Close
              </button>
            </div>
          </div>
        </div>
      )}

      <AssignTeamModal
        isOpen={isAssignTeamOpen}
        leader={employee}
        employees={employeeStore}
        governanceMap={governanceMap}
        actorName={user?.name || "Lina Armand"}
        actorRole={user?.roleLabel || "System admin"}
        onClose={() => setIsAssignTeamOpen(false)}
        onSaved={(nextMap, selectedCount) => {
          setGovernanceMap(nextMap);
          setAccountAuditLogs(getAuditLogs());
          setIsAssignTeamOpen(false);
          setToastMessage(
            `Updated team for ${employee.name} (${selectedCount} member${
              selectedCount === 1 ? "" : "s"
            })`
          );
        }}
      />
    </AppLayout>
  );
}
