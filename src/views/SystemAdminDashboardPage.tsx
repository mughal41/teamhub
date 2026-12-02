import * as React from "react";
import { AppLayout } from "../components/layout/AppLayout";
import { MobileQuickActionBar } from "../components/layout/MobileQuickActionBar";
import { MobileCardon } from "../components/ui/MobileCardon";
import { AssignTeamModal } from "../components/admin/AssignTeamModal";
import { CardActionMenu } from "../components/ui/CardActionMenu";
import {
  ReportsToSelectDropdown,
  StyledSelectDropdown,
} from "../components/admin/AdminSelectDropdowns";
import { cn } from "@/src/lib/utils";
import { useNavigate } from "react-router-dom";
import { useAuth } from "../context/AuthContext";
import { useGlobalModals } from "../context/GlobalModalsContext";
import {
  Employee,
  getCollection,
  initialEmployees,
  saveCollection,
} from "../lib/db";
import {
  canLeadOutrankMember,
  getOrgRole,
  getOrgRoles,
  type OrgRoleDefinition,
  type OrgRoleId,
} from "../lib/rbac";
import { ROLE_IDENTITY } from "../lib/roleScope";
import {
  AuditCategory,
  AuditLogEntry,
  exportAuditLogsCsv,
  getAuditLogs,
  getDirectReportEmployees,
  getSystemPunchMode,
  getUserGovernanceMap,
  logAuditEvent,
  setEmployeeManager,
  setSystemPunchMode,
  toggleUserTwoFactor,
  updateUserGovernanceRole,
  UserGovernanceRecord,
  wouldCreateReportingCycle,
} from "../lib/auditLog";
import {
  Archive,
  ArrowUpRight,
  Building2,
  Check,
  CheckCircle2,
  ChevronDown,
  Clock,
  CreditCard,
  Download,
  FileClock,
  Lock,
  Plus,
  RotateCcw,
  Search,
  Shield,
  ShieldCheck,
  Trash2,
  UserCheck,
  UserCog,
  Users,
} from "lucide-react";
import type { SharedTaskItem } from "../components/tasks/AddTaskModal";

const ADMIN_TASKS_KEY = "db_admin_tasks_EMP-0312";

const DEFAULT_ADMIN_TASKS: SharedTaskItem[] = [
  {
    id: "adm-t-1",
    title: "Review role permissions for HR & Finance assistants",
    date: "20 June 2035",
    category: "Admin & HR",
    completed: false,
    priority: "High",
  },
  {
    id: "adm-t-2",
    title: "Check 2-step sign-in setup for remote staff",
    date: "22 June 2035",
    category: "Work",
    completed: false,
    priority: "Normal",
  },
  {
    id: "adm-t-3",
    title: "Download monthly activity history report",
    date: "28 June 2035",
    category: "Follow-Up",
    completed: true,
    priority: "Normal",
  },
];

const CATEGORY_LABELS: Record<AuditCategory, string> = {
  roles: "Roles & Teams",
  archive: "Account Status",
  security: "Security",
  payroll: "Payroll",
  leave: "Time Off",
  attendance: "Clock-In",
  employees: "Directory",
  system: "Settings",
};

export default function SystemAdminDashboardPage() {
  const navigate = useNavigate();
  const { user } = useAuth();
  const { openAddTask } = useGlobalModals();

  const identity = ROLE_IDENTITY.system_admin;
  const selfId = identity.employeeId || "EMP-0312";
  const selfName = user?.name || identity.employeeName;
  const selfRoleLabel = user?.roleLabel || "System Admin";

  const [employees, setEmployees] = React.useState<Employee[]>(() => {
    const stored = getCollection<Employee[]>("db_employees", initialEmployees);
    return stored.length > 0 ? stored : initialEmployees;
  });

  const [orgRoles, setOrgRoles] = React.useState<OrgRoleDefinition[]>(() =>
    getOrgRoles()
  );

  const [governanceMap, setGovernanceMap] = React.useState<
    Record<string, UserGovernanceRecord>
  >(() => getUserGovernanceMap());

  const [auditLogs, setAuditLogs] = React.useState<AuditLogEntry[]>(() =>
    getAuditLogs()
  );
  const [punchMode, setPunchModeState] = React.useState<"2-punch" | "4-punch">(
    () => getSystemPunchMode()
  );

  const [twoFactorEnforced, setTwoFactorEnforced] = React.useState<boolean>(
    () => {
      try {
        const sec = JSON.parse(
          localStorage.getItem("db_security_parameters") || "{}"
        );
        return Boolean(sec?.securityConfig?.isTwoFactorActive ?? true);
      } catch {
        return true;
      }
    }
  );

  const [currentPlan] = React.useState<string>(() => {
    return localStorage.getItem("db_currentPlan") || "pro";
  });

  const [tasks, setTasks] = React.useState<SharedTaskItem[]>(() => {
    const stored = getCollection<SharedTaskItem[]>(ADMIN_TASKS_KEY, []);
    if (stored.length === 0) {
      try {
        localStorage.setItem(ADMIN_TASKS_KEY, JSON.stringify(DEFAULT_ADMIN_TASKS));
      } catch {
        // ignore storage quota errors
      }
      return DEFAULT_ADMIN_TASKS;
    }
    return stored;
  });

  const [searchQuery, setSearchQuery] = React.useState("");
  const [statusFilter, setStatusFilter] = React.useState<
    "All" | "Active" | "Deactivated"
  >("All");
  const [deptFilter, setDeptFilter] = React.useState("All");
  const [auditFilter, setAuditFilter] = React.useState<
    "all" | "admin" | "operations"
  >("all");
  const [assignTeamLeader, setAssignTeamLeader] =
    React.useState<Employee | null>(null);
  const [pendingTeamPromptEmp, setPendingTeamPromptEmp] =
    React.useState<Employee | null>(null);
  const [openUserActionMenu, setOpenUserActionMenu] = React.useState<string | null>(
    null
  );
  const [expandedMobileStaffId, setExpandedMobileStaffId] = React.useState<
    string | null
  >(null);

  const [toast, setToast] = React.useState<{
    message: string;
    onUndo?: () => void;
  } | null>(null);
  const toastTimerRef = React.useRef<number | null>(null);

  const showToast = React.useCallback((message: string, onUndo?: () => void) => {
    if (toastTimerRef.current) window.clearTimeout(toastTimerRef.current);
    setToast({ message, onUndo });
    toastTimerRef.current = window.setTimeout(
      () => {
        setToast(null);
        toastTimerRef.current = null;
      },
      onUndo ? 6000 : 3500
    );
  }, []);

  React.useEffect(() => {
    const syncAll = () => {
      const emps = getCollection<Employee[]>("db_employees", initialEmployees);
      const list = emps.length > 0 ? emps : initialEmployees;
      setEmployees(list);
      setOrgRoles(getOrgRoles());
      setGovernanceMap(getUserGovernanceMap(list));
      setAuditLogs(getAuditLogs());
      setPunchModeState(getSystemPunchMode());
      const storedTasks = getCollection<SharedTaskItem[]>(ADMIN_TASKS_KEY, []);
      if (storedTasks.length > 0) setTasks(storedTasks);
    };
    window.addEventListener("db_updated", syncAll);
    window.addEventListener("storage", syncAll);
    return () => {
      window.removeEventListener("db_updated", syncAll);
      window.removeEventListener("storage", syncAll);
    };
  }, []);

  const departments = React.useMemo(() => {
    return Array.from(
      new Set(employees.map((e) => e.dept).filter(Boolean))
    ).sort();
  }, [employees]);

  const activeUsersCount = React.useMemo(
    () => employees.filter((e) => e.status !== "Archived").length,
    [employees]
  );
  const deactivatedUsersCount = React.useMemo(
    () => employees.filter((e) => e.status === "Archived").length,
    [employees]
  );
  const twoFactorCount = React.useMemo(
    () =>
      employees.filter((e) => governanceMap[e.id]?.twoFactorEnabled !== false)
        .length,
    [employees, governanceMap]
  );
  const twoFactorPct = employees.length
    ? Math.round((twoFactorCount / employees.length) * 100)
    : 100;

  const filteredAccounts = React.useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return employees.filter((emp) => {
      const isDeactivated = emp.status === "Archived";
      if (statusFilter === "Active" && isDeactivated) return false;
      if (statusFilter === "Deactivated" && !isDeactivated) return false;
      if (deptFilter !== "All" && emp.dept !== deptFilter) return false;
      if (!q) return true;
      const roleObj = getOrgRole(governanceMap[emp.id]?.assignedRoleId);
      return (
        emp.name.toLowerCase().includes(q) ||
        emp.id.toLowerCase().includes(q) ||
        (emp.email || "").toLowerCase().includes(q) ||
        emp.dept.toLowerCase().includes(q) ||
        roleObj.label.toLowerCase().includes(q)
      );
    });
  }, [employees, governanceMap, searchQuery, statusFilter, deptFilter]);

  const filteredAuditLogs = React.useMemo(() => {
    return auditLogs
      .filter((entry) => {
        if (auditFilter === "admin") {
          return (
            entry.category === "roles" ||
            entry.category === "archive" ||
            entry.category === "security" ||
            entry.category === "system"
          );
        }
        if (auditFilter === "operations") {
          return (
            entry.category === "payroll" ||
            entry.category === "leave" ||
            entry.category === "attendance" ||
            entry.category === "employees"
          );
        }
        return true;
      })
      .slice(0, 6);
  }, [auditLogs, auditFilter]);

  const getEligibleManagers = (emp: Employee) => {
    const memberRoleId = governanceMap[emp.id]?.assignedRoleId ?? "employee";
    return employees.filter((candidate) => {
      if (candidate.id === emp.id || candidate.status === "Archived") return false;
      const candidateRoleId =
        governanceMap[candidate.id]?.assignedRoleId ?? "employee";
      const rankCheck = canLeadOutrankMember(candidateRoleId, memberRoleId);
      if (!rankCheck.allowed) return false;
      if (wouldCreateReportingCycle(emp.id, candidate.id, governanceMap)) {
        return false;
      }
      return true;
    });
  };

  const handleAssignRole = (emp: Employee, nextRoleId: OrgRoleId) => {
    const res = updateUserGovernanceRole(
      emp,
      nextRoleId,
      selfName,
      selfRoleLabel
    );
    setGovernanceMap(res.map);
    setAuditLogs(getAuditLogs());
    const roleObj = getOrgRole(nextRoleId);

    if (roleObj.canManageTeam) {
      setPendingTeamPromptEmp(emp);
    } else if (pendingTeamPromptEmp?.id === emp.id) {
      setPendingTeamPromptEmp(null);
    }

    const extra = res.clearedManagerName
      ? ` · Removed ${res.clearedManagerName} as manager because ${roleObj.label} outranks them`
      : "";
    showToast(`Updated ${emp.name} to ${roleObj.label}${extra}`);
  };

  const handleManagerChange = (emp: Employee, managerId: string) => {
    const res = setEmployeeManager(
      emp,
      managerId || undefined,
      selfName,
      selfRoleLabel
    );
    if (!res.ok) {
      showToast(res.error || "Cannot assign that manager due to role level.");
      return;
    }
    setGovernanceMap(res.map);
    setAuditLogs(getAuditLogs());
    const mgrName = managerId
      ? employees.find((e) => e.id === managerId)?.name
      : null;
    showToast(
      mgrName
        ? `${emp.name} now reports to ${mgrName}`
        : `Cleared manager for ${emp.name}`
    );
  };

  const handleToggleDeactivate = (emp: Employee) => {
    if (emp.id === selfId) return;
    const wasDeactivated = emp.status === "Archived";
    const previousStatus = emp.status;
    const nextStatus = wasDeactivated ? "Active" : "Archived";
    const nextList = employees.map((item) =>
      item.id === emp.id ? { ...item, status: nextStatus } : item
    );
    saveCollection("db_employees", nextList);
    setEmployees(nextList);

    logAuditEvent({
      actor: selfName,
      actorRole: selfRoleLabel,
      category: "archive",
      action: wasDeactivated ? "Restored Staff Account" : "Deactivated Staff Account",
      target: `${emp.id} · ${emp.name}`,
      details: wasDeactivated
        ? `Restored sign-in access for ${emp.name} (${emp.dept}).`
        : `Deactivated ${emp.name} (${emp.dept}); past records kept safely.`,
      severity: wasDeactivated ? "info" : "warning",
    });
    setAuditLogs(getAuditLogs());

    showToast(
      wasDeactivated
        ? `${emp.name} restored to Active`
        : `${emp.name} deactivated`,
      () => {
        const latest = getCollection<Employee[]>(
          "db_employees",
          initialEmployees
        );
        const reverted = latest.map((item) =>
          item.id === emp.id ? { ...item, status: previousStatus } : item
        );
        saveCollection("db_employees", reverted);
        setEmployees(reverted);
        logAuditEvent({
          actor: selfName,
          actorRole: selfRoleLabel,
          category: "archive",
          action: "Undid Account Status Change",
          target: `${emp.id} · ${emp.name}`,
          details: `Restored account status back to "${previousStatus}".`,
          severity: "info",
        });
        setAuditLogs(getAuditLogs());
        showToast(`Reverted ${emp.name} back to ${previousStatus}`);
      }
    );
  };

  const handleToggleTwoFactorUser = (emp: Employee) => {
    const curr = governanceMap[emp.id]?.twoFactorEnabled !== false;
    const updated = toggleUserTwoFactor(emp, !curr, selfName, selfRoleLabel);
    setGovernanceMap(updated);
    setAuditLogs(getAuditLogs());
    showToast(`${emp.name}: 2-step sign-in ${!curr ? "turned on" : "turned off"}`);
  };

  const handlePunchModeSwitch = (nextMode: "2-punch" | "4-punch") => {
    if (nextMode === punchMode) return;
    setSystemPunchMode(nextMode, selfName, selfRoleLabel);
    setPunchModeState(nextMode);
    setAuditLogs(getAuditLogs());
    showToast(
      `Check-in mode set to ${
        nextMode === "4-punch" ? "With Breaks (In, Break & Out)" : "Simple (In & Out Only)"
      }`
    );
  };

  const handleGlobal2FAToggle = () => {
    const nextVal = !twoFactorEnforced;
    setTwoFactorEnforced(nextVal);
    try {
      const existing = JSON.parse(
        localStorage.getItem("db_security_parameters") || "{}"
      );
      saveCollection("db_security_parameters", {
        activeDevices: existing.activeDevices || [],
        loginHistory: existing.loginHistory || [],
        securityConfig: {
          profileVisibility: existing.securityConfig?.profileVisibility ?? true,
          dataSharing: existing.securityConfig?.dataSharing ?? false,
          isTwoFactorActive: nextVal,
        },
      });
    } catch {
      saveCollection("db_security_parameters", {
        activeDevices: [],
        loginHistory: [],
        securityConfig: {
          isTwoFactorActive: nextVal,
          profileVisibility: true,
          dataSharing: false,
        },
      });
    }
    logAuditEvent({
      actor: selfName,
      actorRole: selfRoleLabel,
      category: "security",
      action: nextVal
        ? "Required 2-Step Sign-In for All Staff"
        : "Made 2-Step Sign-In Optional",
      target: "Company Security Settings",
      details: `Company 2-step sign-in requirement set to ${
        nextVal ? "Required" : "Optional"
      }.`,
      severity: nextVal ? "info" : "critical",
    });
    setAuditLogs(getAuditLogs());
    showToast(`2-step sign-in requirement ${nextVal ? "turned on" : "turned off"}`);
  };

  const handleToggleTask = (taskId: string) => {
    const next = tasks.map((t) =>
      t.id === taskId ? { ...t, completed: !t.completed } : t
    );
    setTasks(next);
    saveCollection(ADMIN_TASKS_KEY, next);
  };

  const handleDeleteTask = (taskId: string) => {
    const next = tasks.filter((t) => t.id !== taskId);
    setTasks(next);
    saveCollection(ADMIN_TASKS_KEY, next);
  };

  return (
    <AppLayout
      title="Admin Home"
      breadcrumbs={[
        { label: "Admin Home", href: "/" },
        { label: "Overview" },
      ]}
    >
      <div className="mx-auto w-full max-w-[1440px] space-y-5 pb-20 lg:pb-8">
        {/* Hero Greeting Header */}
        <section className="flex flex-col md:flex-row md:items-center justify-between gap-3.5 sm:gap-4 bg-white rounded-[16px] border border-slate-100 p-3.5 sm:p-5 shadow-2xs">
          <div className="space-y-1 min-w-0">
            <div className="flex flex-wrap items-center gap-2 text-[11px] font-semibold text-[#63716E]">
              <span className="inline-flex items-center gap-1.5 text-[#0E4D41] font-bold">
                <span className="h-1.5 w-1.5 rounded-full bg-[#28C2A9]" />
                All Systems Normal
              </span>
              <span aria-hidden="true" className="text-slate-300">·</span>
              <span className="inline-flex items-center gap-1 text-[#203430]">
                <Clock className="h-3 w-3 text-[#35BFA3]" />
                {punchMode === "4-punch" ? "In, Break & Out" : "In & Out Only"}
              </span>
            </div>
            <h1 className="text-lg sm:text-2xl font-bold text-[#203430] tracking-tight">
              Admin Overview
            </h1>
            <p className="text-xs sm:text-sm text-[#63716E] leading-snug">
              Signed in as <strong className="text-[#0E4D41]">{selfName}</strong> ·{" "}
              {selfId} · Roles, reporting &amp; settings
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => navigate("/settings/roles")}
              className="hidden sm:inline-flex h-9 px-4 rounded-xl bg-[#0E4D41] hover:bg-[#0B3C32] text-white text-xs font-bold items-center justify-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap shadow-2xs"
            >
              <Lock className="h-3.5 w-3.5 shrink-0" />
              <span>Roles &amp; Sub-Roles</span>
            </button>
            <button
              type="button"
              onClick={() => {
                exportAuditLogsCsv(auditLogs);
                showToast(`Downloaded ${auditLogs.length} activity records`);
              }}
              className="h-8.5 sm:h-9 px-3 rounded-xl bg-white border border-[#DCE2E0] hover:bg-[#F7F9F8] text-[#203430] text-xs font-semibold flex items-center justify-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap"
            >
              <Download className="h-3.5 w-3.5 text-[#0E4D41] shrink-0" />
              <span>Export History</span>
            </button>
            <button
              type="button"
              onClick={() =>
                openAddTask({
                  storageKey: ADMIN_TASKS_KEY,
                  titleLabel: "Add Task",
                  subtitleLabel: "Create a reminder for role, team, or security checks",
                  onTaskAdded: (newTask) => {
                    const latest = getCollection<SharedTaskItem[]>(
                      ADMIN_TASKS_KEY,
                      []
                    );
                    setTasks(latest.length > 0 ? latest : [newTask, ...tasks]);
                    showToast(`Task "${newTask.title}" added`);
                  },
                })
              }
              className="h-8.5 sm:h-9 px-3 rounded-xl bg-white border border-[#DCE2E0] hover:bg-[#F7F9F8] text-[#203430] text-xs font-semibold flex items-center justify-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap"
            >
              <Plus className="h-3.5 w-3.5 text-[#0E4D41] shrink-0" />
              <span>Add Task</span>
            </button>
          </div>
        </section>

        {/* Privacy Notice Banner */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 rounded-xl border border-[#35BFA3]/30 bg-[#F8FCF3] px-3.5 sm:px-4 py-2 sm:py-2.5 text-[11.5px] sm:text-xs">
          <div className="flex items-start sm:items-center gap-2 text-[#0E4D41]">
            <ShieldCheck className="h-4 w-4 text-[#28C2A9] shrink-0 mt-0.5 sm:mt-0" />
            <span>
              <strong>Admin Scope:</strong> Roles, teams &amp; settings only. Pay, leave, and reviews stay private.
            </span>
          </div>
          <button
            type="button"
            onClick={() => navigate("/audit-logs")}
            className="text-[#0E4D41] font-bold hover:underline inline-flex items-center gap-1 shrink-0 cursor-pointer self-end sm:self-auto"
          >
            <span>Activity History</span>
            <ArrowUpRight className="h-3.5 w-3.5" />
          </button>
        </div>

        {/* Helpful Banner when a staff member is promoted to Team Lead / Manager */}
        {pendingTeamPromptEmp && (
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 rounded-xl border border-[#28C2A9] bg-white px-4 py-3 shadow-sm animate-in fade-in">
            <div className="flex items-center gap-3">
              <img
                src={pendingTeamPromptEmp.avatar}
                alt={pendingTeamPromptEmp.name}
                className="h-9 w-9 rounded-full object-cover shrink-0"
              />
              <div>
                <p className="text-xs font-bold text-[#0E4D41]">
                  {pendingTeamPromptEmp.name} is now a{" "}
                  {
                    getOrgRole(
                      governanceMap[pendingTeamPromptEmp.id]?.assignedRoleId
                    ).label
                  }
                </p>
                <p className="text-[11px] text-[#63716E]">
                  Would you like to assign team members to report to {pendingTeamPromptEmp.name}?
                </p>
              </div>
            </div>
            <div className="flex items-center gap-2 self-end sm:self-center">
              <button
                type="button"
                onClick={() => setPendingTeamPromptEmp(null)}
                className="h-8 px-3 rounded-lg border border-slate-200 text-xs font-semibold text-[#63716E] cursor-pointer"
              >
                Later
              </button>
              <button
                type="button"
                onClick={() => {
                  const target = pendingTeamPromptEmp;
                  setPendingTeamPromptEmp(null);
                  setAssignTeamLeader(target);
                }}
                className="h-8 px-3.5 rounded-lg bg-[#0E4D41] hover:bg-[#0B3C32] text-white text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
              >
                <Users className="h-3.5 w-3.5" />
                <span>Assign Team Members</span>
              </button>
            </div>
          </div>
        )}

        {/* 4 KPI Cards */}
        <section className="grid grid-cols-2 xl:grid-cols-4 gap-2.5 sm:gap-4">
          <button
            type="button"
            onClick={() => setStatusFilter("Active")}
            className="bg-white rounded-[16px] border border-slate-100 p-3 sm:p-4 text-left hover:border-[#35BFA3]/50 transition-all shadow-2xs cursor-pointer group"
          >
            <div className="flex items-center justify-between mb-1.5 sm:mb-2">
              <span className="text-[11px] sm:text-xs font-semibold text-[#63716E] truncate">Active Staff</span>
              <span className="h-7 w-7 sm:h-8 sm:w-8 rounded-lg sm:rounded-xl bg-[#E4F2D3] text-[#0E4D41] flex items-center justify-center shrink-0">
                <UserCheck className="h-3.5 w-3.5 sm:h-4 sm:w-4" />
              </span>
            </div>
            <p className="text-xl sm:text-2xl font-bold text-[#203430] tabular-nums">
              {activeUsersCount}
            </p>
            <p className="text-[10.5px] sm:text-[11px] text-[#63716E] mt-0.5 sm:mt-1 group-hover:text-[#0E4D41] transition-colors truncate">
              Of {employees.length} accounts
            </p>
          </button>

          <button
            type="button"
            onClick={() => setStatusFilter("Deactivated")}
            className="bg-white rounded-[16px] border border-slate-100 p-3 sm:p-4 text-left hover:border-[#35BFA3]/50 transition-all shadow-2xs cursor-pointer group"
          >
            <div className="flex items-center justify-between mb-1.5 sm:mb-2">
              <span className="text-[11px] sm:text-xs font-semibold text-[#63716E] truncate">
                Deactivated
              </span>
              <span className="h-7 w-7 sm:h-8 sm:w-8 rounded-lg sm:rounded-xl bg-slate-100 text-[#203430] flex items-center justify-center shrink-0">
                <Archive className="h-3.5 w-3.5 sm:h-4 sm:w-4" />
              </span>
            </div>
            <p className="text-xl sm:text-2xl font-bold text-[#203430] tabular-nums">
              {deactivatedUsersCount}
            </p>
            <p className="text-[10.5px] sm:text-[11px] text-[#63716E] mt-0.5 sm:mt-1 group-hover:text-[#0E4D41] transition-colors truncate">
              {deactivatedUsersCount === 0
                ? "All accounts active"
                : "Restorable anytime"}
            </p>
          </button>

          <button
            type="button"
            onClick={() => navigate("/audit-logs")}
            className="bg-white rounded-[16px] border border-slate-100 p-3 sm:p-4 text-left hover:border-[#35BFA3]/50 transition-all shadow-2xs cursor-pointer group"
          >
            <div className="flex items-center justify-between mb-1.5 sm:mb-2">
              <span className="text-[11px] sm:text-xs font-semibold text-[#63716E] truncate">
                Recent Changes
              </span>
              <span className="h-7 w-7 sm:h-8 sm:w-8 rounded-lg sm:rounded-xl bg-[#28C2A9]/15 text-[#0E4D41] flex items-center justify-center shrink-0">
                <FileClock className="h-3.5 w-3.5 sm:h-4 sm:w-4" />
              </span>
            </div>
            <p className="text-xl sm:text-2xl font-bold text-[#203430] tabular-nums">
              {auditLogs.length}
            </p>
            <p className="text-[10.5px] sm:text-[11px] text-[#63716E] mt-0.5 sm:mt-1 group-hover:text-[#0E4D41] transition-colors truncate">
              Activity log →
            </p>
          </button>

          <button
            type="button"
            onClick={() => navigate("/settings/security")}
            className="bg-white rounded-[16px] border border-slate-100 p-3 sm:p-4 text-left hover:border-[#35BFA3]/50 transition-all shadow-2xs cursor-pointer group"
          >
            <div className="flex items-center justify-between mb-1.5 sm:mb-2">
              <span className="text-[11px] sm:text-xs font-semibold text-[#63716E] truncate">
                2-Step Sign-In
              </span>
              <span className="h-7 w-7 sm:h-8 sm:w-8 rounded-lg sm:rounded-xl bg-[#0E4D41] text-white flex items-center justify-center shrink-0">
                <Shield className="h-3.5 w-3.5 sm:h-4 sm:w-4" />
              </span>
            </div>
            <p className="text-xl sm:text-2xl font-bold text-[#203430] tabular-nums">
              {twoFactorPct}%
            </p>
            <p className="text-[10.5px] sm:text-[11px] text-[#63716E] mt-0.5 sm:mt-1 group-hover:text-[#0E4D41] transition-colors truncate">
              {twoFactorCount}/{employees.length} ·{" "}
              {twoFactorEnforced ? "Required" : "Optional"}
            </p>
          </button>
        </section>

        {/* Main 12-Col Bento Grid */}
        <div className="grid grid-cols-1 xl:grid-cols-12 gap-5 items-start">
          {/* LEFT 8 COLS: Staff Roles, Team Reporting & Settings */}
          <div className="xl:col-span-8 space-y-5 min-w-0">
            <section className="bg-white rounded-[16px] border border-slate-100 shadow-2xs overflow-hidden">
              <div className="p-4 sm:p-5 border-b border-slate-100 space-y-3">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                  <div>
                    <h2 className="text-base font-bold text-[#203430] flex items-center gap-2">
                      <UserCog className="h-4.5 w-4.5 text-[#28C2A9]" />
                      <span>Staff Roles & Team Reporting</span>
                    </h2>
                    <p className="text-xs text-[#63716E] mt-0.5">
                      Pick each person&apos;s role, assign team members to Team Leads, and control
                      who reports to whom. Higher roles cannot report to lower roles.
                    </p>
                  </div>
                  <div className="flex items-center gap-1 bg-[#F2F4F3] p-1 rounded-[10px] self-start sm:self-auto">
                    {(["All", "Active", "Deactivated"] as const).map((tab) => (
                      <button
                        key={tab}
                        type="button"
                        onClick={() => setStatusFilter(tab)}
                        className={cn(
                          "px-2.5 py-1 rounded-[8px] text-[11px] transition-all cursor-pointer",
                          statusFilter === tab
                            ? "bg-white text-[#0E4D41] font-bold shadow-xs"
                            : "text-[#63716E] font-medium hover:text-[#203430]"
                        )}
                      >
                        {tab}
                      </button>
                    ))}
                  </div>
                </div>

                <div className="flex flex-col sm:flex-row gap-2">
                  <div className="relative flex-1">
                    <Search className="h-3.5 w-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                    <input
                      type="text"
                      value={searchQuery}
                      onChange={(e) => setSearchQuery(e.target.value)}
                      placeholder="Search staff by name, department, or role..."
                      className="w-full h-9 pl-8 pr-3 rounded-xl bg-[#F8F9F8] border border-slate-100 text-xs text-[#203430] placeholder:text-slate-400 focus:outline-none focus:border-[#28C2A9] focus:bg-white"
                    />
                  </div>
                  <StyledSelectDropdown
                    value={deptFilter}
                    onChange={(val) => setDeptFilter(val)}
                    ariaLabel="Filter staff by department"
                    size="sm"
                    minMenuWidth={200}
                    className="sm:w-44"
                    options={[
                      { value: "All", label: "All Departments" },
                      ...departments.map((d) => ({ value: d, label: d })),
                    ]}
                  />
                </div>
              </div>

              {/* Mobile Progressive-Disclosure Cardons (< md) */}
              <div className="md:hidden p-3 space-y-2.5 bg-[#F8FAF9]">
                {filteredAccounts.length === 0 ? (
                  <div className="p-8 text-center bg-white rounded-2xl border border-dashed border-[#DCE2E0] space-y-2">
                    <p className="text-xs font-bold text-[#203430]">No staff match your filters</p>
                    <p className="text-[11px] text-[#63716E]">Try clearing the search box or switching department.</p>
                    <button
                      type="button"
                      onClick={() => {
                        setSearchQuery("");
                        setStatusFilter("All");
                        setDeptFilter("All");
                      }}
                      className="h-8 px-3 rounded-lg bg-white border border-[#DCE2E0] text-[11px] font-semibold text-[#203430] cursor-pointer"
                    >
                      Reset Filters
                    </button>
                  </div>
                ) : (
                  filteredAccounts.map((emp) => {
                    const gov = governanceMap[emp.id];
                    const assignedRoleId = gov?.assignedRoleId ?? "employee";
                    const roleObj = getOrgRole(assignedRoleId);
                    const directReports = getDirectReportEmployees(
                      emp.id,
                      employees,
                      governanceMap
                    );
                    const eligibleHeads = getEligibleManagers(emp);
                    const managerEmp = gov?.reportsToEmployeeId
                      ? employees.find((e) => e.id === gov.reportsToEmployeeId)
                      : undefined;
                    const isDeactivated = emp.status === "Archived";
                    const isSelf = emp.id === selfId;
                    const twoFA = gov?.twoFactorEnabled !== false;

                    return (
                      <MobileCardon
                        key={`m-${emp.id}`}
                        avatar={
                          <img
                            src={emp.avatar}
                            alt={emp.name}
                            className="h-9 w-9 rounded-full object-cover border border-slate-100"
                          />
                        }
                        title={emp.name}
                        subtitle={`${emp.id} · ${emp.dept}`}
                        badge={
                          <span
                            className={cn(
                              "px-2 py-0.5 rounded-full text-[10px] font-bold shrink-0",
                              isDeactivated
                                ? "bg-slate-200 text-slate-700"
                                : "bg-[#E4F2D3] text-[#0E4D41]"
                            )}
                          >
                            {isDeactivated ? "Deactivated" : "Active"}
                          </span>
                        }
                        summarySlot={
                          <span className="text-[11px] text-[#63716E]">
                            <strong className="text-[#0E4D41] font-semibold">{roleObj.label}</strong>
                            {" · "}
                            {managerEmp ? `Reports to ${managerEmp.name}` : "Top level"}
                          </span>
                        }
                        specs={[
                          { label: "Access Role", value: roleObj.label },
                          { label: "Reports To", value: managerEmp ? managerEmp.name : "Top level" },
                          { label: "2-Step Login", value: twoFA ? "Enabled" : "Optional" },
                          { label: "Team", value: roleObj.canManageTeam ? `${directReports.length} direct` : "Individual" },
                        ]}
                        actionsSlot={
                          <div className="space-y-2.5 w-full pt-1">
                            <div>
                              <label className="text-[10px] font-bold uppercase tracking-wide text-[#63716E] block mb-1">
                                Access Role
                              </label>
                              <StyledSelectDropdown
                                value={assignedRoleId}
                                onChange={(val) => handleAssignRole(emp, val as OrgRoleId)}
                                ariaLabel={`Assign role for ${emp.name}`}
                                size="xs"
                                minMenuWidth={230}
                                searchable={orgRoles.length > 8}
                                searchPlaceholder="Search roles..."
                                className="w-full"
                                options={orgRoles.map((r) => ({
                                  value: r.id,
                                  label: r.label,
                                  subtitle: r.scope,
                                  badge: r.parentRoleId
                                    ? `Under ${getOrgRole(r.parentRoleId).label}`
                                    : undefined,
                                }))}
                              />
                            </div>

                            <div>
                              <label className="text-[10px] font-bold uppercase tracking-wide text-[#63716E] block mb-1">
                                Reports To
                              </label>
                              <ReportsToSelectDropdown
                                value={gov?.reportsToEmployeeId || ""}
                                candidates={eligibleHeads}
                                governanceMap={governanceMap}
                                onChange={(mgrId) => handleManagerChange(emp, mgrId)}
                                ariaLabel={`Reports to for ${emp.name}`}
                                size="xs"
                                showPrefix={false}
                                emptyLabel={
                                  eligibleHeads.length === 0
                                    ? "Top level (no higher head)"
                                    : "No direct manager"
                                }
                                className="w-full"
                              />
                            </div>

                            <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                              <div className="flex items-center gap-1.5">
                                {roleObj.canManageTeam && (
                                  <button
                                    type="button"
                                    onClick={() => setAssignTeamLeader(emp)}
                                    className="h-8 px-2.5 rounded-lg bg-white border border-[#DCE2E0] hover:bg-[#F7F9F8] text-[#203430] text-[11px] font-semibold inline-flex items-center gap-1 cursor-pointer whitespace-nowrap"
                                  >
                                    <Users className="h-3.5 w-3.5 text-[#0E4D41]" />
                                    <span>Manage Team ({directReports.length})</span>
                                  </button>
                                )}
                                <button
                                  type="button"
                                  onClick={() => handleToggleTwoFactorUser(emp)}
                                  className="h-8 px-2.5 rounded-lg bg-white border border-[#DCE2E0] hover:bg-[#F7F9F8] text-[#203430] text-[11px] font-semibold cursor-pointer whitespace-nowrap"
                                >
                                  2FA: {twoFA ? "On" : "Off"}
                                </button>
                              </div>
                              <CardActionMenu
                                open={openUserActionMenu === emp.id}
                                onOpenChange={(next) =>
                                  setOpenUserActionMenu(next ? emp.id : null)
                                }
                                title={emp.name}
                                subtitle={`${roleObj.label} · ${emp.dept}`}
                                ariaLabel={`Account actions for ${emp.name}`}
                                actions={[
                                  {
                                    label: "Open Full Staff Profile",
                                    description: "View full details, role, and team chain",
                                    icon: <ArrowUpRight className="h-4 w-4" />,
                                    tone: "primary",
                                    onClick: () => navigate(`/employees/${emp.id}`),
                                  },
                                  {
                                    label: twoFA ? "Turn Off 2-Step Login" : "Turn On 2-Step Login",
                                    icon: <Shield className="h-4 w-4" />,
                                    onClick: () => handleToggleTwoFactorUser(emp),
                                  },
                                  {
                                    label: isDeactivated ? "Restore Account" : "Deactivate Account",
                                    icon: isDeactivated ? (
                                      <RotateCcw className="h-4 w-4" />
                                    ) : (
                                      <Archive className="h-4 w-4" />
                                    ),
                                    tone: isDeactivated ? "primary" : "danger",
                                    disabled: isSelf,
                                    onClick: () => handleToggleDeactivate(emp),
                                  },
                                ]}
                              />
                            </div>
                          </div>
                        }
                      />
                    );
                  })
                )}
              </div>

              {/* Desktop Table (md+) */}
              <div className="hidden md:block overflow-x-auto">
                <table className="w-full text-left border-collapse text-xs">
                  <thead>
                    <tr className="bg-[#F8F9F8] text-[11px] font-semibold text-[#63716E] border-b border-slate-100">
                      <th className="py-3 pl-5 pr-3">Staff Member</th>
                      <th className="py-3 px-2.5">Role</th>
                      <th className="py-3 px-2.5">Reports To</th>
                      <th className="py-3 px-2.5">Team Members</th>
                      <th className="py-3 px-2.5">Status</th>
                      <th className="py-3 pl-2.5 pr-5 text-right">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {filteredAccounts.length === 0 ? (
                      <tr>
                        <td
                          colSpan={6}
                          className="py-10 text-center text-xs text-[#63716E]"
                        >
                          <div className="flex flex-col items-center gap-2">
                            <span>No staff match your filter criteria.</span>
                            <button
                              type="button"
                              onClick={() => {
                                setSearchQuery("");
                                setStatusFilter("All");
                                setDeptFilter("All");
                              }}
                              className="h-8 px-3 rounded-lg bg-white border border-[#DCE2E0] text-xs font-semibold text-[#203430] cursor-pointer"
                            >
                              Reset Filters
                            </button>
                          </div>
                        </td>
                      </tr>
                    ) : (
                      filteredAccounts.map((emp) => {
                        const gov = governanceMap[emp.id];
                        const assignedRoleId = gov?.assignedRoleId ?? "employee";
                        const roleObj = getOrgRole(assignedRoleId);
                        const directReports = getDirectReportEmployees(
                          emp.id,
                          employees,
                          governanceMap
                        );
                        const eligibleHeads = getEligibleManagers(emp);
                        const isDeactivated = emp.status === "Archived";
                        const isSelf = emp.id === selfId;

                        return (
                          <tr
                            key={emp.id}
                            className="hover:bg-[#FAFCF9] transition-colors"
                          >
                            <td className="py-3 pl-5 pr-3">
                              <div className="flex items-center gap-2.5">
                                <img
                                  src={emp.avatar}
                                  alt={emp.name}
                                  className="h-8 w-8 rounded-full object-cover shrink-0"
                                />
                                <div className="min-w-0">
                                  <button
                                    type="button"
                                    onClick={() =>
                                      navigate(`/employees/${emp.id}`)
                                    }
                                    className="font-bold text-[#203430] hover:text-[#28C2A9] hover:underline text-left cursor-pointer"
                                  >
                                    {emp.name}
                                  </button>
                                  <p className="text-[10.5px] text-[#63716E] truncate">
                                    {emp.id} · {emp.dept}
                                  </p>
                                </div>
                              </div>
                            </td>

                            <td className="py-3 px-2.5">
                              <StyledSelectDropdown
                                value={assignedRoleId}
                                onChange={(val) =>
                                  handleAssignRole(emp, val as OrgRoleId)
                                }
                                ariaLabel={`Role for ${emp.name}`}
                                size="xs"
                                variant="sage"
                                minMenuWidth={240}
                                searchable={orgRoles.length > 8}
                                searchPlaceholder="Search roles..."
                                className="w-[155px]"
                                options={orgRoles.map((r) => ({
                                  value: r.id,
                                  label: r.label,
                                  subtitle: r.scope,
                                  badge: r.parentRoleId
                                    ? `Under ${getOrgRole(r.parentRoleId).label}`
                                    : undefined,
                                }))}
                              />
                            </td>

                            <td className="py-3 px-2.5">
                              <ReportsToSelectDropdown
                                value={gov?.reportsToEmployeeId || ""}
                                candidates={eligibleHeads}
                                governanceMap={governanceMap}
                                onChange={(mgrId) =>
                                  handleManagerChange(emp, mgrId)
                                }
                                ariaLabel={`Reports to for ${emp.name}`}
                                size="xs"
                                showPrefix={false}
                                emptyLabel={
                                  eligibleHeads.length === 0
                                    ? "Top level"
                                    : "No manager"
                                }
                                className="w-[175px]"
                              />
                            </td>

                            <td className="py-3 px-2.5 whitespace-nowrap">
                              {roleObj.canManageTeam ? (
                                <button
                                  type="button"
                                  onClick={() => setAssignTeamLeader(emp)}
                                  className="h-8 px-2.5 rounded-lg bg-white border border-[#DCE2E0] hover:bg-[#F7F9F8] text-[#203430] text-[11px] font-semibold inline-flex items-center gap-1.5 transition-colors cursor-pointer"
                                >
                                  <Users className="h-3.5 w-3.5 text-[#0E4D41]" />
                                  <span>
                                    {directReports.length > 0
                                      ? `Team (${directReports.length})`
                                      : "Assign Team"}
                                  </span>
                                </button>
                              ) : (
                                <span className="text-[11px] text-slate-400">
                                  Individual
                                </span>
                              )}
                            </td>

                            <td className="py-3 px-2.5 whitespace-nowrap">
                              <span
                                className={cn(
                                  "inline-flex px-2.5 py-0.5 rounded-full text-[11px] font-bold",
                                  isDeactivated
                                    ? "bg-slate-200 text-slate-700"
                                    : "bg-[#E4F2D3] text-[#0E4D41]"
                                )}
                              >
                                {isDeactivated ? "Deactivated" : "Active"}
                              </span>
                            </td>

                            <td className="py-3 pl-2.5 pr-5 text-right whitespace-nowrap">
                              <button
                                type="button"
                                disabled={isSelf}
                                onClick={() => handleToggleDeactivate(emp)}
                                title={
                                  isSelf
                                    ? "Cannot deactivate your own active Admin account"
                                    : isDeactivated
                                    ? "Restore account"
                                    : "Deactivate account"
                                }
                                className={cn(
                                  "h-8 px-3 rounded-lg text-[11px] font-bold inline-flex items-center gap-1.5 transition-colors",
                                  isSelf
                                    ? "bg-slate-100 text-slate-400 cursor-not-allowed"
                                    : isDeactivated
                                    ? "bg-[#0E4D41] hover:bg-[#0B3C32] text-white cursor-pointer"
                                    : "bg-white border border-[#DCE2E0] hover:bg-[#F7F9F8] text-[#203430] cursor-pointer"
                                )}
                              >
                                {isDeactivated ? (
                                  <>
                                    <RotateCcw className="h-3 w-3" />
                                    <span>Restore</span>
                                  </>
                                ) : (
                                  <>
                                    <Archive className="h-3 w-3" />
                                    <span>{isSelf ? "You" : "Deactivate"}</span>
                                  </>
                                )}
                              </button>
                            </td>
                          </tr>
                        );
                      })
                    )}
                  </tbody>
                </table>
              </div>
            </section>

            {/* Company Clock-In Mode & Security Shortcuts */}
            <section className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div className="bg-white rounded-[16px] border border-slate-100 p-4 sm:p-5 shadow-2xs space-y-4">
                <div>
                  <h3 className="text-sm font-bold text-[#203430] flex items-center gap-2">
                    <Clock className="h-4 w-4 text-[#28C2A9]" />
                    <span>Daily Clock-In Mode</span>
                  </h3>
                  <p className="text-xs text-[#63716E] mt-1">
                    Choose whether staff record lunch/tea breaks when clocking in each day.
                  </p>
                </div>

                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() => handlePunchModeSwitch("2-punch")}
                    className={cn(
                      "p-3 rounded-xl border text-left transition-all cursor-pointer",
                      punchMode === "2-punch"
                        ? "border-[#28C2A9] bg-[#F8FCF3] ring-1 ring-[#28C2A9]/30"
                        : "border-slate-200 bg-white hover:bg-slate-50"
                    )}
                  >
                    <div className="flex items-center justify-between mb-1">
                      <span className="text-xs font-bold text-[#0E4D41]">
                        In & Out Only
                      </span>
                      {punchMode === "2-punch" && (
                        <CheckCircle2 className="h-3.5 w-3.5 text-[#28C2A9]" />
                      )}
                    </div>
                    <p className="text-[11px] text-[#63716E]">
                      Start & end of shift
                    </p>
                  </button>

                  <button
                    type="button"
                    onClick={() => handlePunchModeSwitch("4-punch")}
                    className={cn(
                      "p-3 rounded-xl border text-left transition-all cursor-pointer",
                      punchMode === "4-punch"
                        ? "border-[#28C2A9] bg-[#F8FCF3] ring-1 ring-[#28C2A9]/30"
                        : "border-slate-200 bg-white hover:bg-slate-50"
                    )}
                  >
                    <div className="flex items-center justify-between mb-1">
                      <span className="text-xs font-bold text-[#0E4D41]">
                        With Breaks
                      </span>
                      {punchMode === "4-punch" && (
                        <CheckCircle2 className="h-3.5 w-3.5 text-[#28C2A9]" />
                      )}
                    </div>
                    <p className="text-[11px] text-[#63716E]">
                      In, Break Out, Break In & Out
                    </p>
                  </button>
                </div>
              </div>

              <div className="bg-white rounded-[16px] border border-slate-100 p-4 sm:p-5 shadow-2xs space-y-3.5">
                <div className="flex items-center justify-between gap-3">
                  <div>
                    <h3 className="text-sm font-bold text-[#203430] flex items-center gap-2">
                      <Shield className="h-4 w-4 text-[#28C2A9]" />
                      <span>Company Security & Settings</span>
                    </h3>
                    <p className="text-xs text-[#63716E] mt-0.5">
                      Require 2-step sign-in, company profile, and plan.
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={handleGlobal2FAToggle}
                    aria-label="Toggle mandatory 2-step sign-in"
                    className={cn(
                      "relative inline-flex h-6 w-11 shrink-0 cursor-pointer rounded-full border-2 border-transparent transition-colors",
                      twoFactorEnforced ? "bg-[#0E4D41]" : "bg-slate-200"
                    )}
                  >
                    <span
                      className={cn(
                        "pointer-events-none inline-block h-5 w-5 transform rounded-full bg-white shadow-sm transition",
                        twoFactorEnforced ? "translate-x-5" : "translate-x-0"
                      )}
                    />
                  </button>
                </div>

                <div className="grid grid-cols-3 gap-2 pt-1">
                  <button
                    type="button"
                    onClick={() => navigate("/settings/organization")}
                    className="p-2.5 rounded-xl bg-slate-50 hover:bg-[#F2F4F3] text-left transition-colors cursor-pointer border border-slate-100"
                  >
                    <Building2 className="h-4 w-4 text-[#0E4D41] mb-1" />
                    <p className="text-[11px] font-bold text-[#203430]">
                      Company Info
                    </p>
                  </button>
                  <button
                    type="button"
                    onClick={() => navigate("/settings/security")}
                    className="p-2.5 rounded-xl bg-slate-50 hover:bg-[#F2F4F3] text-left transition-colors cursor-pointer border border-slate-100"
                  >
                    <ShieldCheck className="h-4 w-4 text-[#0E4D41] mb-1" />
                    <p className="text-[11px] font-bold text-[#203430]">
                      Security
                    </p>
                  </button>
                  <button
                    type="button"
                    onClick={() => navigate("/settings/billing")}
                    className="p-2.5 rounded-xl bg-slate-50 hover:bg-[#F2F4F3] text-left transition-colors cursor-pointer border border-slate-100"
                  >
                    <CreditCard className="h-4 w-4 text-[#0E4D41] mb-1" />
                    <p className="text-[11px] font-bold text-[#203430] capitalize">
                      {currentPlan} Plan
                    </p>
                  </button>
                </div>
              </div>
            </section>
          </div>

          {/* RIGHT 4 COLS: Activity History + Admin Tasks */}
          <div className="xl:col-span-4 space-y-5 min-w-0">
            <section className="bg-white rounded-[16px] border border-slate-100 p-4 sm:p-5 shadow-2xs space-y-4">
              <div className="flex items-center justify-between gap-2">
                <h2 className="text-base font-bold text-[#203430] flex items-center gap-2">
                  <FileClock className="h-4.5 w-4.5 text-[#28C2A9]" />
                  <span>Recent Activity</span>
                </h2>
                <button
                  type="button"
                  onClick={() => navigate("/audit-logs")}
                  className="text-xs font-bold text-[#0E4D41] hover:underline cursor-pointer"
                >
                  See All →
                </button>
              </div>

              <div className="flex gap-1 bg-slate-50 p-1 rounded-xl border border-slate-100">
                {(
                  [
                    { id: "all", label: "All" },
                    { id: "admin", label: "Roles & Setup" },
                    { id: "operations", label: "HR & Payroll" },
                  ] as const
                ).map((tab) => (
                  <button
                    key={tab.id}
                    type="button"
                    onClick={() => setAuditFilter(tab.id)}
                    className={cn(
                      "flex-1 py-1.5 rounded-lg text-[11px] font-bold transition-all cursor-pointer",
                      auditFilter === tab.id
                        ? "bg-white text-[#0E4D41] shadow-2xs"
                        : "text-[#63716E] hover:text-[#203430]"
                    )}
                  >
                    {tab.label}
                  </button>
                ))}
              </div>

              <div className="space-y-2.5">
                {filteredAuditLogs.map((entry) => (
                  <div
                    key={entry.id}
                    className="p-3 rounded-xl bg-[#FAFBFA] border border-slate-100 space-y-1.5"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="inline-flex items-center gap-1.5 text-[10px] font-bold uppercase tracking-wider text-[#0E4D41] bg-[#E4F2D3] px-2 py-0.5 rounded-md">
                        {CATEGORY_LABELS[entry.category]}
                      </span>
                      <span className="text-[10px] font-medium text-[#63716E]">
                        {entry.timestamp}
                      </span>
                    </div>
                    <p className="text-xs font-bold text-[#203430] leading-snug">
                      {entry.action}
                    </p>
                    <p className="text-[11px] text-[#63716E] leading-snug">
                      {entry.details}
                    </p>
                    <div className="flex items-center justify-between pt-1 text-[10px] text-slate-500">
                      <span className="font-semibold text-[#203430]">
                        {entry.actor} ({entry.actorRole})
                      </span>
                      <span className="truncate max-w-[140px]">
                        {entry.target}
                      </span>
                    </div>
                  </div>
                ))}
              </div>
            </section>

            {/* Admin Tasks */}
            <section className="bg-white rounded-[16px] border border-slate-100 p-4 sm:p-5 shadow-2xs space-y-3.5">
              <div className="flex items-center justify-between">
                <h2 className="text-base font-bold text-[#203430]">My Tasks</h2>
                <button
                  type="button"
                  onClick={() =>
                    openAddTask({
                      storageKey: ADMIN_TASKS_KEY,
                      titleLabel: "Add Task",
                      subtitleLabel:
                        "Create a reminder for role, team, or security checks",
                      onTaskAdded: (newTask) => {
                        const latest = getCollection<SharedTaskItem[]>(
                          ADMIN_TASKS_KEY,
                          []
                        );
                        setTasks(
                          latest.length > 0 ? latest : [newTask, ...tasks]
                        );
                        showToast(`Task "${newTask.title}" added`);
                      },
                    })
                  }
                  className="h-7 px-2.5 rounded-lg bg-white border border-[#DCE2E0] hover:bg-[#F7F9F8] text-[#203430] text-[11px] font-semibold inline-flex items-center gap-1 cursor-pointer"
                >
                  <Plus className="h-3 w-3 text-[#0E4D41]" />
                  <span>Add</span>
                </button>
              </div>

              <div className="space-y-2">
                {tasks.length === 0 ? (
                  <p className="text-xs text-[#63716E] py-4 text-center">
                    No tasks pending.
                  </p>
                ) : (
                  tasks.map((task) => (
                    <div
                      key={task.id}
                      className={cn(
                        "flex items-start justify-between gap-2.5 p-3 rounded-xl border transition-colors",
                        task.completed
                          ? "bg-slate-50/70 border-slate-100 opacity-75"
                          : "bg-white border-slate-100 hover:border-[#35BFA3]/40"
                      )}
                    >
                      <button
                        type="button"
                        onClick={() => handleToggleTask(task.id)}
                        className="flex items-start gap-2.5 text-left min-w-0 flex-1 cursor-pointer"
                      >
                        <span
                          className={cn(
                            "h-4 w-4 rounded-md mt-0.5 flex items-center justify-center shrink-0 border",
                            task.completed
                              ? "bg-[#0E4D41] border-[#0E4D41] text-white"
                              : "border-slate-300 bg-white"
                          )}
                        >
                          {task.completed && (
                            <Check className="h-3 w-3 stroke-[3]" />
                          )}
                        </span>
                        <div className="min-w-0">
                          <p
                            className={cn(
                              "text-xs font-semibold leading-snug",
                              task.completed
                                ? "line-through text-slate-400"
                                : "text-[#203430]"
                            )}
                          >
                            {task.title}
                          </p>
                          <p className="text-[10.5px] text-[#63716E] mt-0.5">
                            {task.category} · {task.date}
                          </p>
                        </div>
                      </button>
                      <button
                        type="button"
                        onClick={() => handleDeleteTask(task.id)}
                        aria-label={`Delete task ${task.title}`}
                        className="text-slate-400 hover:text-[#0E4D41] p-1 cursor-pointer shrink-0"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  ))
                )}
              </div>
            </section>
          </div>
        </div>
      </div>

      {/* Assign Team Members Modal */}
      <AssignTeamModal
        isOpen={Boolean(assignTeamLeader)}
        leader={assignTeamLeader}
        employees={employees}
        governanceMap={governanceMap}
        actorName={selfName}
        actorRole={selfRoleLabel}
        onClose={() => setAssignTeamLeader(null)}
        onSaved={(nextMap, count) => {
          setGovernanceMap(nextMap);
          setAuditLogs(getAuditLogs());
          showToast(
            `Updated team for ${assignTeamLeader?.name} (${count} member${
              count === 1 ? "" : "s"
            })`
          );
        }}
      />

      {/* Toast Feedback */}
      {toast && (
        <div className="fixed bottom-16 sm:bottom-6 right-3 sm:right-6 left-3 sm:left-auto z-[1500] bg-[#203430] text-white px-4 py-3 rounded-[14px] shadow-2xl flex items-center justify-between gap-3 border border-white/10">
          <div className="flex items-center gap-2 min-w-0">
            <span className="h-5 w-5 rounded-full bg-[#35BFA3] text-white flex items-center justify-center text-xs font-bold shrink-0">
              ✓
            </span>
            <span className="text-xs font-semibold truncate">
              {toast.message}
            </span>
          </div>
          {toast.onUndo && (
            <button
              type="button"
              onClick={() => {
                const fn = toast.onUndo;
                setToast(null);
                fn?.();
              }}
              className="px-2.5 py-1 rounded-lg bg-[#E4F2D3] text-[#0E4D41] text-[11px] font-bold inline-flex items-center gap-1 shrink-0 cursor-pointer"
            >
              <RotateCcw className="h-3 w-3" />
              <span>Undo</span>
            </button>
          )}
        </div>
      )}

      <MobileQuickActionBar
        actions={[
          {
            id: "admin-roles",
            label: "Roles & Teams",
            icon: <Lock className="h-3.5 w-3.5" />,
            variant: "forest",
            onClick: () => navigate("/settings/roles"),
          },
          {
            id: "admin-logs",
            label: "History",
            icon: <FileClock className="h-3.5 w-3.5" />,
            variant: "neutral",
            onClick: () => navigate("/audit-logs"),
          },
          {
            id: "admin-directory",
            label: "Staff",
            icon: <Users className="h-3.5 w-3.5" />,
            variant: "neutral",
            onClick: () => navigate("/employees"),
          },
        ]}
      />
    </AppLayout>
  );
}
