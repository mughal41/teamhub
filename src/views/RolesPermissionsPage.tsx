import * as React from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { AppLayout } from "../components/layout/AppLayout";
import { StepUpMfaModal } from "../components/auth/StepUpMfaModal";
import { apiRequest, ApiError } from "../api/client";
import { queryKeys } from "../api/queryKeys";
import type { components } from "../api/generated";
import { MobileQuickActionBar } from "../components/layout/MobileQuickActionBar";
import { AssignTeamModal } from "../components/admin/AssignTeamModal";
import { SubRoleModal } from "../components/admin/SubRoleModal";
import { CardActionMenu } from "../components/ui/CardActionMenu";
import { MobileCardon } from "../components/ui/MobileCardon";
import { MobileEmployeeCard } from "../components/ui/MobileEmployeeCard";
import {
  ReportsToSelectDropdown,
  StyledSelectDropdown,
} from "../components/admin/AdminSelectDropdowns";
import {
  Archive,
  CheckCircle2,
  ChevronDown,
  Clock,
  Edit3,
  FileClock,
  Layers,
  Lock,
  Plus,
  RotateCcw,
  Search,
  ShieldCheck,
  UserCog,
  Users,
} from "lucide-react";
import {
  ACCESS_LEVEL_META,
  canLeadOutrankMember,
  getOrgRole,
  getOrgRoles,
  MODULE_LABELS,
  saveOrgRoles,
  type AccessLevel,
  type ModuleKey,
  type OrgRoleDefinition,
  type OrgRoleId,
} from "../lib/rbac";
import { useAuth } from "../context/AuthContext";
import { cn } from "@/src/lib/utils";
import { useNavigate } from "react-router-dom";
import {
  Employee,
  getCollection,
  initialEmployees,
  saveCollection,
} from "../lib/db";
import {
  getDirectReportEmployees,
  getSystemPunchMode,
  getUserGovernanceMap,
  logAuditEvent,
  setEmployeeManager,
  setSystemPunchMode,
  updateUserGovernanceRole,
  UserGovernanceRecord,
  wouldCreateReportingCycle,
} from "../lib/auditLog";
import { ROLE_IDENTITY } from "../lib/roleScope";

const MODULE_ORDER: ModuleKey[] = [
  "profile",
  "attendance",
  "leave",
  "timesheet",
  "payroll",
  "compensation",
  "benefits",
  "employees",
  "reports",
  "roles",
  "delete",
];

function AccessBadge({ level }: { level: AccessLevel }) {
  const meta = ACCESS_LEVEL_META[level];
  return (
    <span
      className="inline-flex items-center px-2 py-0.5 rounded-md text-[10px] font-bold tracking-wide whitespace-nowrap shrink-0"
      style={{ backgroundColor: meta.bg, color: meta.color }}
    >
      {meta.label}
    </span>
  );
}

type RoleTemplateListResponse = components["schemas"]["RoleTemplateListResponse"];

export default function RolesPermissionsPage() {
  const navigate = useNavigate();
  const { user, canManage, isApiMode, activeOrgId, hasCapability } = useAuth();
  const qc = useQueryClient();
  const canEdit = isApiMode ? hasCapability("admin.roles.manage") : canManage("roles");
  const selfId = ROLE_IDENTITY.system_admin.employeeId || "EMP-0312";
  const actorName = user?.name || "Lina Armand";
  const actorRole = user?.roleLabel || "System Admin";

  const [activeTab, setActiveTab] = React.useState<
    "assign" | "subroles" | "guide" | "system"
  >(isApiMode ? "subroles" : canEdit ? "assign" : "guide");
  const [search, setSearch] = React.useState("");
  const [employees, setEmployees] = React.useState<Employee[]>(() => {
    if (isApiMode) return [];
    const stored = getCollection<Employee[]>("db_employees", initialEmployees);
    return stored.length > 0 ? stored : initialEmployees;
  });
  const [orgRoles, setOrgRoles] = React.useState<OrgRoleDefinition[]>(() =>
    getOrgRoles()
  );
  const [governanceMap, setGovernanceMap] = React.useState<
    Record<string, UserGovernanceRecord>
  >(() => (isApiMode ? {} : getUserGovernanceMap()));
  const [punchMode, setPunchModeState] = React.useState<"2-punch" | "4-punch">(
    () => (isApiMode ? "2-punch" : getSystemPunchMode())
  );

  const rolesQuery = useQuery({
    queryKey:
      isApiMode && activeOrgId && user?.id
        ? queryKeys.roles(activeOrgId, user.id)
        : ["disabled", "roles"],
    enabled: Boolean(isApiMode && activeOrgId && user?.id),
    queryFn: () =>
      apiRequest<RoleTemplateListResponse>(`/orgs/${activeOrgId}/settings/roles`),
  });

  const [apiRoleError, setApiRoleError] = React.useState<string | null>(null);
  const [stepUpOpen, setStepUpOpen] = React.useState(false);
  const [pendingRoleAction, setPendingRoleAction] = React.useState<
    (() => Promise<void>) | null
  >(null);

  const [assignTeamLeader, setAssignTeamLeader] =
    React.useState<Employee | null>(null);
  const [subRoleModalOpen, setSubRoleModalOpen] = React.useState(false);
  const [editingSubRole, setEditingSubRole] =
    React.useState<OrgRoleDefinition | null>(null);
  const [pendingTeamPromptEmp, setPendingTeamPromptEmp] =
    React.useState<Employee | null>(null);
  const [openStaffMenuId, setOpenStaffMenuId] = React.useState<string | null>(
    null
  );
  const [toastMsg, setToastMsg] = React.useState<string | null>(null);

  const triggerToast = (msg: string) => {
    setToastMsg(msg);
    window.setTimeout(() => setToastMsg(null), 3500);
  };

  React.useEffect(() => {
    if (isApiMode) return;
    const sync = () => {
      const emps = getCollection<Employee[]>("db_employees", initialEmployees);
      const list = emps.length > 0 ? emps : initialEmployees;
      setEmployees(list);
      setOrgRoles(getOrgRoles());
      setGovernanceMap(getUserGovernanceMap(list));
      setPunchModeState(getSystemPunchMode());
    };
    window.addEventListener("db_updated", sync);
    window.addEventListener("storage", sync);
    return () => {
      window.removeEventListener("db_updated", sync);
      window.removeEventListener("storage", sync);
    };
  }, []);

  const filteredUsers = React.useMemo(() => {
    const q = search.trim().toLowerCase();
    return employees.filter((emp) => {
      if (!q) return true;
      const rLabel = getOrgRole(governanceMap[emp.id]?.assignedRoleId).label;
      return (
        emp.name.toLowerCase().includes(q) ||
        emp.id.toLowerCase().includes(q) ||
        emp.dept.toLowerCase().includes(q) ||
        rLabel.toLowerCase().includes(q)
      );
    });
  }, [employees, governanceMap, search]);

  const getEligibleManagers = (emp: Employee) => {
    const memberRoleId = governanceMap[emp.id]?.assignedRoleId ?? "employee";
    return employees.filter((candidate) => {
      if (candidate.id === emp.id || candidate.status === "Archived")
        return false;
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

  const handleRoleChange = (emp: Employee, nextRoleId: OrgRoleId) => {
    if (!canEdit) return;
    const res = updateUserGovernanceRole(
      emp,
      nextRoleId,
      actorName,
      actorRole
    );
    setGovernanceMap(res.map);
    const roleObj = getOrgRole(nextRoleId);
    if (roleObj.canManageTeam) {
      setPendingTeamPromptEmp(emp);
    } else if (pendingTeamPromptEmp?.id === emp.id) {
      setPendingTeamPromptEmp(null);
    }
    triggerToast(
      `Updated ${emp.name} to ${roleObj.label}${
        res.clearedManagerName
          ? ` (removed ${res.clearedManagerName} as manager)`
          : ""
      }`
    );
  };

  const handleManagerChange = (emp: Employee, managerId: string) => {
    if (!canEdit) return;
    const res = setEmployeeManager(
      emp,
      managerId || undefined,
      actorName,
      actorRole
    );
    if (!res.ok) {
      triggerToast(res.error || "Higher roles cannot report to lower roles.");
      return;
    }
    setGovernanceMap(res.map);
    const mgrName = managerId
      ? employees.find((e) => e.id === managerId)?.name
      : null;
    triggerToast(
      mgrName
        ? `${emp.name} now reports to ${mgrName}`
        : `Cleared manager for ${emp.name}`
    );
  };

  const handleArchiveToggle = (emp: Employee) => {
    if (!canEdit || emp.id === selfId) return;
    const wasDeactivated = emp.status === "Archived";
    const nextStatus = wasDeactivated ? "Active" : "Archived";
    const nextList = employees.map((e) =>
      e.id === emp.id ? { ...e, status: nextStatus } : e
    );
    saveCollection("db_employees", nextList);
    setEmployees(nextList);
    logAuditEvent({
      actor: actorName,
      actorRole,
      category: "archive",
      action: wasDeactivated
        ? "Restored Staff Account"
        : "Deactivated Staff Account",
      target: `${emp.id} · ${emp.name}`,
      details: `${
        wasDeactivated ? "Restored" : "Deactivated"
      } account from Roles & Team Setup.`,
      severity: wasDeactivated ? "info" : "warning",
    });
    triggerToast(
      `${emp.name} ${wasDeactivated ? "restored" : "deactivated"}`
    );
  };

  const handlePunchSwitch = (mode: "2-punch" | "4-punch") => {
    if (!canEdit || mode === punchMode) return;
    setSystemPunchMode(mode, actorName, actorRole);
    setPunchModeState(mode);
    triggerToast(
      `Daily check-in mode set to ${
        mode === "4-punch" ? "With Breaks" : "In & Out Only"
      }`
    );
  };

  const createApiCustomRole = async (role: OrgRoleDefinition) => {
    if (!activeOrgId || !user?.id) return;
    setApiRoleError(null);
    const slug = role.label
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "_")
      .replace(/^_+|_+$/g, "")
      .slice(0, 64) || `custom_${Date.now()}`;
    const caps: Record<string, "self" | "assigned_juniors" | "team" | "org"> = {
      "employees.directory.read": "org",
    };
    if (role.permissions.roles !== "none") {
      caps["admin.roles.manage"] = "org";
    }
    if (role.permissions.reports !== "none") {
      caps["reports.finance.read"] = "org";
    }
    if (role.permissions.payroll !== "none") {
      caps["compensation.payroll.manage"] = "org";
    }
    try {
      await apiRequest(`/orgs/${activeOrgId}/settings/roles`, {
        method: "POST",
        body: {
          slug,
          name: role.label,
          capabilities: caps,
        },
      });
      await qc.invalidateQueries({ queryKey: queryKeys.roles(activeOrgId, user.id) });
      triggerToast(`Created delegated role "${role.label}"`);
    } catch (err) {
      if (err instanceof ApiError && err.code === "step_up_required") {
        setPendingRoleAction(() => () => createApiCustomRole(role));
        setStepUpOpen(true);
      } else if (err instanceof ApiError) {
        setApiRoleError(err.message);
        triggerToast(err.message);
      } else {
        setApiRoleError("Failed to create role.");
      }
    }
  };

  const handleSaveSubRole = (role: OrgRoleDefinition, isNew: boolean) => {
    if (isApiMode) {
      void createApiCustomRole(role);
      return;
    }
    const nextRoles = isNew
      ? [...orgRoles, role]
      : orgRoles.map((r) => (r.id === role.id ? role : r));
    const sorted = [...nextRoles].sort((a, b) => b.rank - a.rank);
    saveOrgRoles(sorted);
    setOrgRoles(sorted);

    const parentLabel =
      orgRoles.find((p) => p.id === role.parentRoleId)?.label || "Parent Role";
    logAuditEvent({
      actor: actorName,
      actorRole,
      category: "roles",
      action: isNew ? "Created Sub-Role" : "Updated Sub-Role Permissions",
      target: role.label,
      details: `${
        isNew ? "Created" : "Updated"
      } sub-role under ${parentLabel} (${
        role.inheritanceMode === "all"
          ? "copies all parent permissions"
          : "limited subset of parent permissions"
      }).`,
      severity: "warning",
    });
    triggerToast(
      isNew
        ? `Created "${role.label}" under ${parentLabel}`
        : `Saved permissions for "${role.label}"`
    );
  };

  const parentRolesWithChildren = React.useMemo(() => {
    const parents = orgRoles.filter(
      (r) =>
        r.id === "hr_manager" ||
        r.id === "finance_manager" ||
        r.id === "team_lead" ||
        r.id === "cto" ||
        r.id === "ceo"
    );
    return parents.map((parent) => ({
      parent,
      children: orgRoles.filter((r) => r.parentRoleId === parent.id),
    }));
  }, [orgRoles]);

  return (
    <AppLayout
      title="Roles & Teams"
      breadcrumbs={[
        { label: "Admin Home", href: "/" },
        { label: "Roles & Teams" },
      ]}
    >
      <div className="mx-auto w-full max-w-7xl space-y-5 pb-16 sm:pb-12">
        <div className="flex flex-col md:flex-row md:items-end justify-between gap-3 sm:gap-4 bg-white rounded-[16px] border border-slate-100 p-4 sm:p-5 shadow-2xs">
          <div className="space-y-1">
            <h1 className="font-display text-[20px] sm:text-[24px] font-bold text-[#203430] tracking-tight">
              Roles, Sub-Roles & Team Reporting
            </h1>
            <p className="text-xs sm:text-sm text-[#63716E] max-w-2xl">
              Assign staff roles, build teams under Team Leads or Managers, and set up associate or
              assistant roles under HR and Finance. Higher-ranked leaders can never report to
              lower-ranked staff.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            {canEdit && (
              <button
                type="button"
                onClick={() => {
                  setEditingSubRole(null);
                  setSubRoleModalOpen(true);
                }}
                className="h-9 px-3.5 rounded-xl bg-[#0E4D41] hover:bg-[#0B3C32] text-white text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer transition-colors"
              >
                <Plus className="h-3.5 w-3.5" />
                <span>Create Sub-Role</span>
              </button>
            )}
            <button
              type="button"
              onClick={() => navigate("/audit-logs")}
              className="h-9 px-3.5 rounded-xl bg-white border border-[#DCE2E0] hover:bg-[#F7F9F8] text-[#203430] text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer transition-colors"
            >
              <FileClock className="h-3.5 w-3.5 text-[#63716E]" />
              <span>Activity History</span>
            </button>
          </div>
        </div>

        {/* Helpful Prompt after promoting someone to Team Lead / Manager */}
        {pendingTeamPromptEmp && (
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 rounded-xl border border-[#28C2A9] bg-white px-4 py-3 shadow-sm">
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
                  Assign team members who should report to{" "}
                  {pendingTeamPromptEmp.name}.
                </p>
              </div>
            </div>
            <div className="flex items-center gap-2 self-end sm:self-center">
              <button
                type="button"
                onClick={() => setPendingTeamPromptEmp(null)}
                className="h-8 px-3 rounded-lg border border-slate-200 text-xs font-semibold text-[#63716E] cursor-pointer"
              >
                Dismiss
              </button>
              <button
                type="button"
                onClick={() => {
                  const target = pendingTeamPromptEmp;
                  setPendingTeamPromptEmp(null);
                  setAssignTeamLeader(target);
                }}
                className="h-8 px-3.5 rounded-lg bg-[#0E4D41] hover:bg-[#0B3C32] text-white text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer transition-colors"
              >
                <Users className="h-3.5 w-3.5" />
                <span>Assign Team Members</span>
              </button>
            </div>
          </div>
        )}

        {/* Plain-English Tabs */}
        <div className="flex items-center gap-1 bg-[#F2F4F3] p-1 rounded-[12px] w-full sm:w-fit overflow-x-auto no-scrollbar">
          {canEdit && (
            <button
              type="button"
              onClick={() => setActiveTab("assign")}
              className={cn(
                "px-3.5 py-2 rounded-[9px] text-xs whitespace-nowrap transition-all cursor-pointer flex items-center gap-1.5",
                activeTab === "assign"
                  ? "bg-white text-[#0E4D41] font-bold shadow-xs"
                  : "bg-transparent text-[#63716E] hover:text-[#203430] font-semibold"
              )}
            >
              <UserCog className="h-3.5 w-3.5" />
              <span>Assign Roles & Teams ({employees.length})</span>
            </button>
          )}
          {canEdit && (
            <button
              type="button"
              onClick={() => setActiveTab("subroles")}
              className={cn(
                "px-3.5 py-2 rounded-[9px] text-xs whitespace-nowrap transition-all cursor-pointer flex items-center gap-1.5",
                activeTab === "subroles"
                  ? "bg-white text-[#0E4D41] font-bold shadow-xs"
                  : "bg-transparent text-[#63716E] hover:text-[#203430] font-semibold"
              )}
            >
              <Layers className="h-3.5 w-3.5" />
              <span>Sub-Roles & Inheritance</span>
            </button>
          )}
          <button
            type="button"
            onClick={() => setActiveTab("guide")}
            className={cn(
              "px-3.5 py-2 rounded-[9px] text-xs whitespace-nowrap transition-all cursor-pointer flex items-center gap-1.5",
              activeTab === "guide"
                ? "bg-white text-[#0E4D41] font-bold shadow-xs"
                : "bg-transparent text-[#63716E] hover:text-[#203430] font-semibold"
            )}
          >
            <ShieldCheck className="h-3.5 w-3.5" />
            <span>What Each Role Can Do</span>
          </button>
          {canEdit && (
            <button
              type="button"
              onClick={() => setActiveTab("system")}
              className={cn(
                "px-3.5 py-2 rounded-[9px] text-xs whitespace-nowrap transition-all cursor-pointer flex items-center gap-1.5",
                activeTab === "system"
                  ? "bg-white text-[#0E4D41] font-bold shadow-xs"
                  : "bg-transparent text-[#63716E] hover:text-[#203430] font-semibold"
              )}
            >
              <Clock className="h-3.5 w-3.5" />
              <span>Clock-In Settings</span>
            </button>
          )}
        </div>

        {/* Tab 1: Assign Roles, Managers & Team Members */}
        {activeTab === "assign" && canEdit && (
          <section className="bg-white rounded-[16px] border border-slate-100 shadow-2xs overflow-hidden">
            <div className="p-4 sm:p-5 border-b border-slate-100 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div>
                <h3 className="text-sm font-bold text-[#203430]">
                  Staff Roles & Team Setup
                </h3>
                <p className="text-xs text-[#63716E]">
                  Pick who leads whom. CEO, CTO, and Managers can never be placed under lower-level
                  staff.
                </p>
              </div>
              <div className="relative w-full sm:w-72">
                <Search className="h-3.5 w-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder="Search name, role, or department..."
                  className="w-full h-9 pl-8 pr-3 rounded-xl bg-[#F8F9F8] border border-slate-100 text-xs focus:outline-none focus:border-[#28C2A9] focus:bg-white"
                />
              </div>
            </div>

            {/* Mobile Progressive-Disclosure Staff Cards (< 640px) */}
            <div className="sm:hidden p-3 space-y-2.5 bg-[#F8FAF9]">
              <div className="flex items-center justify-between px-1 text-[11px] text-[#63716E]">
                <span>Tap <strong className="text-[#0E4D41]">Details</strong> to edit role &amp; manager</span>
                <span className="font-semibold text-[#0E4D41]">Auto-saves</span>
              </div>
              {filteredUsers.length === 0 ? (
                <div className="py-10 px-4 text-center rounded-2xl bg-white border border-[#EBECEB] space-y-2">
                  <Users className="h-7 w-7 mx-auto text-[#A4ACAB]" />
                  <p className="text-[12.5px] font-bold text-[#203430]">No staff members found</p>
                  <p className="text-[11px] text-[#63716E]">
                    {search ? `No records match "${search}".` : "No staff records available."}
                  </p>
                  {search && (
                    <button
                      type="button"
                      onClick={() => setSearch("")}
                      className="h-8 px-3 rounded-lg bg-white border border-[#DCE2E0] hover:bg-[#F7F9F8] text-[#203430] text-[11px] font-semibold cursor-pointer"
                    >
                      Clear Search
                    </button>
                  )}
                </div>
              ) : (
                filteredUsers.map((emp) => {
                  const gov = governanceMap[emp.id];
                  const roleId = gov?.assignedRoleId ?? "employee";
                  const roleObj = getOrgRole(roleId);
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

                  return (
                    <MobileEmployeeCard
                      key={`mob-rp-${emp.id}`}
                      eyebrow={emp.role || roleObj.label}
                      status={{
                        label: isDeactivated ? "Deactivated" : emp.status,
                        tone: isDeactivated ? "slate" : "teal",
                      }}
                      menuSlot={
                        <CardActionMenu
                          open={openStaffMenuId === emp.id}
                          onOpenChange={(next) =>
                            setOpenStaffMenuId(next ? emp.id : null)
                          }
                          title={emp.name}
                          subtitle={`${roleObj.label} · ${emp.dept}`}
                          actions={[
                            {
                              label: isDeactivated ? "Restore Account" : "Deactivate Account",
                              description: isSelf
                                ? "You cannot deactivate your own active session"
                                : isDeactivated
                                ? "Restore sign-in access for this employee"
                                : "Pause account access without deleting history",
                              icon: isDeactivated ? (
                                <RotateCcw className="h-4 w-4" />
                              ) : (
                                <Archive className="h-4 w-4" />
                              ),
                              tone: isDeactivated ? "primary" : "danger",
                              disabled: isSelf,
                              onClick: () => handleArchiveToggle(emp),
                            },
                          ]}
                        />
                      }
                      title={emp.name}
                      subtitle={`${emp.dept} · ${roleObj.label}`}
                      metaLine={
                        managerEmp
                          ? `Reports to ${managerEmp.name}`
                          : eligibleHeads.length === 0
                            ? "Top level"
                            : "No manager assigned"
                      }
                      chips={[
                        { label: emp.id, tone: "neutral" },
                        { label: roleObj.label, tone: "sage" },
                        ...(roleObj.canManageTeam
                          ? [{ label: `Team (${directReports.length})`, tone: "teal" as const }]
                          : []),
                      ]}
                      avatarSrc={emp.avatar}
                      avatarAlt={emp.name}
                      avatarFallback={emp.name}
                      expandAriaLabel={`Edit role for ${emp.name}`}
                      actionsSlot={
                        roleObj.canManageTeam ? (
                          <button
                            type="button"
                            onClick={() => setAssignTeamLeader(emp)}
                            className="h-9 px-3.5 rounded-xl bg-white border border-[#DCE2E0] hover:bg-[#F7F9F8] text-[#203430] text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
                          >
                            <Users className="h-3.5 w-3.5 text-[#0E4D41]" />
                            <span>Manage Team ({directReports.length})</span>
                          </button>
                        ) : (
                          <span className="text-[11px] text-[#63716E] truncate">
                            {roleObj.parentRoleId
                              ? `Under ${getOrgRole(roleObj.parentRoleId).label}`
                              : roleObj.scope}
                          </span>
                        )
                      }
                    >
                      <div className="space-y-2.5">
                        <div>
                          <label className="text-[10px] font-bold uppercase tracking-wide text-[#63716E] block mb-1">
                            Access Role
                          </label>
                          <StyledSelectDropdown
                            value={roleId}
                            onChange={(val) => handleRoleChange(emp, val as OrgRoleId)}
                            ariaLabel={`Assign role for ${emp.name}`}
                            size="xs"
                            variant="sage"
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
                                : r.canManageTeam
                                ? "Leads Team"
                                : undefined,
                            }))}
                          />
                          <p className="text-[10.5px] text-[#63716E] mt-1 leading-snug">
                            Scope: <span className="font-medium text-[#203430]">{roleObj.scope}</span>
                          </p>
                        </div>

                        <div>
                          <label className="text-[10px] font-bold uppercase tracking-wide text-[#63716E] block mb-1">
                            Reports To (Higher Rank Only)
                          </label>
                          <ReportsToSelectDropdown
                            value={gov?.reportsToEmployeeId || ""}
                            candidates={eligibleHeads}
                            governanceMap={governanceMap}
                            onChange={(mgrId) => handleManagerChange(emp, mgrId)}
                            ariaLabel={`Manager for ${emp.name}`}
                            size="xs"
                            showPrefix={false}
                            className="w-full"
                          />
                        </div>
                      </div>
                    </MobileEmployeeCard>
                  );
                })
              )}
            </div>

            {/* Desktop Staff Table (unchanged >= 640px) */}
            <div className="hidden sm:block divide-y divide-slate-100">
              {filteredUsers.length === 0 ? (
                <div className="py-12 px-6 text-center space-y-2">
                  <Users className="h-8 w-8 mx-auto text-[#A4ACAB]" />
                  <p className="text-sm font-bold text-[#203430]">No staff members found</p>
                  <p className="text-xs text-[#63716E]">
                    {search ? `No records match "${search}".` : "No staff records available."}
                  </p>
                  {search && (
                    <button
                      type="button"
                      onClick={() => setSearch("")}
                      className="h-8 px-3 rounded-lg bg-white border border-[#DCE2E0] hover:bg-[#F7F9F8] text-[#203430] text-xs font-semibold cursor-pointer"
                    >
                      Clear Search
                    </button>
                  )}
                </div>
              ) : (
                filteredUsers.map((emp) => {
                  const gov = governanceMap[emp.id];
                  const roleId = gov?.assignedRoleId ?? "employee";
                  const roleObj = getOrgRole(roleId);
                  const directReports = getDirectReportEmployees(
                    emp.id,
                    employees,
                    governanceMap
                  );
                  const eligibleHeads = getEligibleManagers(emp);
                  const isDeactivated = emp.status === "Archived";
                  const isSelf = emp.id === selfId;

                  return (
                    <div
                      key={emp.id}
                      className="p-4 flex flex-col lg:flex-row lg:items-center justify-between gap-3 hover:bg-[#FAFCF9]"
                    >
                      <div className="flex items-center gap-3 min-w-0">
                        <img
                          src={emp.avatar}
                          alt={emp.name}
                          className="h-9 w-9 rounded-full object-cover shrink-0"
                        />
                        <div className="min-w-0">
                          <div className="flex items-center gap-2 flex-wrap">
                            <p className="text-xs font-bold text-[#203430] truncate">
                              {emp.name}
                            </p>
                            <span
                              className={cn(
                                "px-2 py-0.5 rounded-full text-[10px] font-bold",
                                isDeactivated
                                  ? "bg-slate-200 text-slate-700"
                                  : "bg-[#E4F2D3] text-[#0E4D41]"
                              )}
                            >
                              {isDeactivated ? "Deactivated" : emp.status}
                            </span>
                            {roleObj.parentRoleId && (
                              <span className="px-2 py-0.5 rounded-md bg-slate-100 text-[#63716E] text-[10px] font-semibold">
                                Under {getOrgRole(roleObj.parentRoleId).label}
                              </span>
                            )}
                          </div>
                          <p className="text-[11px] text-[#63716E] truncate">
                            {emp.id} · {emp.dept}
                          </p>
                        </div>
                      </div>

                      <div className="flex flex-wrap items-center gap-2 lg:shrink-0">
                        <StyledSelectDropdown
                          value={roleId}
                          onChange={(val) => handleRoleChange(emp, val as OrgRoleId)}
                          ariaLabel={`Assign role for ${emp.name}`}
                          size="sm"
                          variant="sage"
                          minMenuWidth={250}
                          searchable={orgRoles.length > 8}
                          searchPlaceholder="Search roles..."
                          className="min-w-[155px]"
                          options={orgRoles.map((r) => ({
                            value: r.id,
                            label: r.label,
                            subtitle: r.scope,
                            badge: r.parentRoleId
                              ? `Under ${getOrgRole(r.parentRoleId).label}`
                              : r.canManageTeam
                              ? "Leads Team"
                              : undefined,
                          }))}
                        />

                        <ReportsToSelectDropdown
                          value={gov?.reportsToEmployeeId || ""}
                          candidates={eligibleHeads}
                          governanceMap={governanceMap}
                          onChange={(mgrId) => handleManagerChange(emp, mgrId)}
                          ariaLabel={`Manager for ${emp.name}`}
                          size="sm"
                          showPrefix={true}
                          className="min-w-[205px] max-w-[250px]"
                        />

                        {roleObj.canManageTeam && (
                          <button
                            type="button"
                            onClick={() => setAssignTeamLeader(emp)}
                            className="h-9 px-3 rounded-xl bg-white border border-[#DCE2E0] hover:bg-[#F7F9F8] text-[#203430] text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer transition-colors"
                          >
                            <Users className="h-3.5 w-3.5 text-[#63716E]" />
                            <span>
                              {directReports.length > 0
                                ? `Assign Team (${directReports.length})`
                                : "Assign Team"}
                            </span>
                          </button>
                        )}

                        <button
                          type="button"
                          disabled={isSelf}
                          onClick={() => handleArchiveToggle(emp)}
                          className={cn(
                            "h-9 px-3 rounded-xl text-xs font-semibold inline-flex items-center gap-1.5 transition-colors",
                            isSelf
                              ? "bg-slate-100 text-slate-400 cursor-not-allowed"
                              : isDeactivated
                              ? "bg-[#0E4D41] hover:bg-[#0B3C32] text-white cursor-pointer"
                              : "bg-white border border-[#DCE2E0] hover:bg-[#F7F9F8] text-[#203430] cursor-pointer"
                          )}
                        >
                          {isDeactivated ? (
                            <>
                              <RotateCcw className="h-3.5 w-3.5" />
                              <span>Restore</span>
                            </>
                          ) : (
                            <>
                              <Archive className="h-3.5 w-3.5 text-[#63716E]" />
                              <span>{isSelf ? "You" : "Deactivate"}</span>
                            </>
                          )}
                        </button>
                      </div>
                    </div>
                  );
                })
              )}
            </div>
          </section>
        )}

        {/* Tab 2: Sub-Roles & Parent Permission Inheritance */}
        {activeTab === "subroles" && canEdit && (
          <div className="space-y-4">
            {isApiMode && (
              <section className="bg-white rounded-2xl border border-[#DCE2E0] p-4 sm:p-5 shadow-2xs space-y-3">
                <div className="flex items-center justify-between gap-3 flex-wrap">
                  <div>
                    <h3 className="text-sm font-bold text-[#0E4D41]">
                      Organization Role Templates (Server-Enforced Ceilings)
                    </h3>
                    <p className="text-xs text-[#63716E]">
                      Loaded from /api/v1/orgs/{activeOrgId}/settings/roles. Custom sub-roles cannot exceed your delegation ceiling.
                    </p>
                  </div>
                  {rolesQuery.isLoading && (
                    <span className="text-xs text-[#63716E]">Loading roles...</span>
                  )}
                </div>
                {apiRoleError && (
                  <div className="p-3 rounded-xl bg-red-50 border border-red-200 text-xs font-semibold text-[#B42318]">
                    {apiRoleError}
                  </div>
                )}
                <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
                  {(rolesQuery.data?.items ?? []).map((item) => (
                    <div
                      key={item.version_id}
                      className="rounded-xl border border-slate-200 bg-[#F9FAFB] p-3.5 space-y-2"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-xs font-bold text-[#203430]">{item.name}</span>
                        <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-[#E4F2D3] text-[#0E4D41]">
                          {item.is_system ? "System" : "Custom"} · v{item.version_number}
                        </span>
                      </div>
                      <p className="text-[11px] font-mono text-[#63716E]">{item.slug}</p>
                      <div className="flex flex-wrap gap-1">
                        {Object.entries(item.capabilities).slice(0, 6).map(([cap, scope]) => (
                          <span
                            key={cap}
                            className="px-1.5 py-0.5 rounded bg-white border border-slate-200 text-[10px] text-[#203430]"
                          >
                            {cap}:{scope}
                          </span>
                        ))}
                      </div>
                    </div>
                  ))}
                </div>
              </section>
            )}
            <div className="bg-[#F8FCF3] border border-[#35BFA3]/30 rounded-2xl p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div>
                <h3 className="text-sm font-bold text-[#0E4D41]">
                  Associate & Assistant Roles Under Parent Departments
                </h3>
                <p className="text-xs text-[#63716E] mt-0.5">
                  Sub-roles like <strong>HR Associate</strong>,{" "}
                  <strong>HR Assistant</strong>,{" "}
                  <strong>Senior Finance</strong>, and{" "}
                  <strong>Finance Associate</strong> can inherit all or part of their parent
                  role&apos;s permissions.
                </p>
              </div>
              <button
                type="button"
                onClick={() => {
                  setEditingSubRole(null);
                  setSubRoleModalOpen(true);
                }}
                className="h-9 px-3.5 rounded-xl bg-[#0E4D41] text-white text-xs font-bold inline-flex items-center gap-1.5 shrink-0 cursor-pointer"
              >
                <Plus className="h-3.5 w-3.5 text-[#35BFA3]" />
                <span>Add Sub-Role</span>
              </button>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {parentRolesWithChildren.map(({ parent, children }) => (
                <div
                  key={parent.id}
                  className="bg-white rounded-2xl border border-slate-100 p-4 sm:p-5 shadow-2xs space-y-3.5"
                >
                  <div className="flex items-start justify-between gap-2 pb-3 border-b border-slate-100">
                    <div>
                      <span className="text-[10px] font-bold uppercase tracking-wider text-[#28C2A9]">
                        Parent Role
                      </span>
                      <h4 className="text-base font-bold text-[#203430]">
                        {parent.label}
                      </h4>
                      <p className="text-[11px] text-[#63716E]">
                        {parent.scope}
                      </p>
                    </div>
                    <span className="px-2.5 py-1 rounded-lg bg-[#E4F2D3] text-[#0E4D41] text-[10.5px] font-bold">
                      {children.length} Sub-Role{children.length === 1 ? "" : "s"}
                    </span>
                  </div>

                  {children.length === 0 ? (
                    <div className="p-4 rounded-xl bg-[#F8F9F8] text-xs text-[#63716E] text-center">
                      No sub-roles added under {parent.label} yet.
                    </div>
                  ) : (
                    <div className="space-y-2.5">
                      {children.map((child) => (
                        <div
                          key={child.id}
                          className="p-3 rounded-xl bg-[#F8F9F8] border border-slate-100 space-y-2"
                        >
                          <div className="flex items-start justify-between gap-2">
                            <div>
                              <p className="text-xs font-bold text-[#203430]">
                                {child.label}
                              </p>
                              <p className="text-[11px] text-[#63716E]">
                                {child.inheritanceMode === "all"
                                  ? `Has all permissions of ${parent.label}`
                                  : `Has selected permissions under ${parent.label}`}
                              </p>
                            </div>
                            <button
                              type="button"
                              onClick={() => {
                                setEditingSubRole(child);
                                setSubRoleModalOpen(true);
                              }}
                              className="h-7 px-2.5 rounded-lg bg-white border border-slate-200 hover:bg-slate-50 text-[11px] font-bold text-[#0E4D41] inline-flex items-center gap-1 cursor-pointer shrink-0"
                            >
                              <Edit3 className="h-3 w-3" />
                              <span>Edit</span>
                            </button>
                          </div>
                          <div className="flex flex-wrap gap-1.5">
                            {MODULE_ORDER.filter(
                              (m) => child.permissions[m] !== "none"
                            ).map((m) => (
                              <span
                                key={m}
                                className="px-2 py-0.5 rounded-md bg-white border border-slate-200 text-[10px] font-semibold text-[#203430]"
                              >
                                {MODULE_LABELS[m]}:{" "}
                                <strong className="text-[#0E4D41]">
                                  {ACCESS_LEVEL_META[child.permissions[m]].label}
                                </strong>
                              </span>
                            ))}
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              ))}
            </div>
          </div>
        )}

        {/* Tab 3: Plain-English Guide — What Each Role Can Do */}
        {activeTab === "guide" && (
          <div className="space-y-5">
            <div className="flex flex-wrap gap-2">
              {(Object.keys(ACCESS_LEVEL_META) as AccessLevel[]).map(
                (level) => (
                  <AccessBadge key={level} level={level} />
                )
              )}
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-5">
              {orgRoles.map((role) => {
                const isCurrent = user?.roleId === role.id;
                return (
                  <div
                    key={role.id}
                    className={cn(
                      "bg-white rounded-2xl border shadow-sm overflow-hidden flex flex-col",
                      isCurrent
                        ? "border-[#35BFA3] ring-2 ring-[#35BFA3]/20"
                        : "border-slate-100"
                    )}
                  >
                    <div className="px-4 sm:px-5 py-3.5 sm:py-4 border-b border-slate-100 bg-slate-50/50">
                      <div className="flex items-start justify-between gap-2">
                        <div>
                          <h3 className="text-base font-bold text-slate-900 flex items-center gap-2">
                            <ShieldCheck className="h-4 w-4 text-[#35BFA3]" />
                            {role.label}
                          </h3>
                          <p className="text-[11px] font-semibold text-slate-500 mt-1">
                            {role.scope}
                          </p>
                        </div>
                        {isCurrent ? (
                          <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-[#E4F2D3] text-[#0E4D41]">
                            Your Role
                          </span>
                        ) : role.parentRoleId ? (
                          <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-slate-100 text-[#63716E]">
                            Sub-Role
                          </span>
                        ) : null}
                      </div>
                    </div>

                    <div className="px-4 sm:px-5 py-3.5 sm:py-4 space-y-2.5 flex-1">
                      {MODULE_ORDER.map((mod) => (
                        <div
                          key={mod}
                          className="flex items-center justify-between gap-3 text-xs"
                        >
                          <span className="font-medium text-slate-600">
                            {MODULE_LABELS[mod]}
                          </span>
                          <AccessBadge level={role.permissions[mod]} />
                        </div>
                      ))}
                    </div>

                    <div className="px-4 sm:px-5 py-3.5 sm:py-4 border-t border-slate-100 bg-slate-50/30 space-y-1.5">
                      <p className="text-[10px] font-bold uppercase tracking-wider text-slate-400">
                        Key Responsibilities
                      </p>
                      <ul className="space-y-1">
                        {role.notes.map((note) => (
                          <li
                            key={note}
                            className="text-[11px] text-slate-600 font-medium leading-snug"
                          >
                            • {note}
                          </li>
                        ))}
                      </ul>
                    </div>
                  </div>
                );
              })}
            </div>

            <section className="bg-white rounded-2xl border border-slate-100 shadow-sm overflow-hidden">
              <div className="px-4 sm:px-6 py-3.5 sm:py-4 border-b border-slate-100">
                <h3 className="text-sm font-bold text-slate-900">
                  Side-by-Side Access Comparison
                </h3>
                <p className="sm:hidden text-[11px] text-[#63716E] mt-0.5">
                  Tap any role below to inspect what areas it can view, approve, or manage.
                </p>
              </div>

              {/* Mobile Role Access Cardons (< 640px) — replaces wide comparison matrix */}
              <div className="sm:hidden p-3 space-y-2.5 bg-[#F8FAF9]">
                {orgRoles.map((r) => (
                  <MobileCardon
                    key={`mob-role-${r.id}`}
                    defaultExpanded={false}
                    title={r.label}
                    subtitle={r.scope}
                    badge={
                      <span className="px-2 py-0.5 rounded-full bg-[#E4F2D3] text-[#0E4D41] text-[10px] font-bold whitespace-nowrap">
                        {r.parentRoleId
                          ? `Under ${getOrgRole(r.parentRoleId).label}`
                          : r.canManageTeam
                          ? "Team Lead"
                          : "Core Role"}
                      </span>
                    }
                    expandLabel="Access"
                    collapseLabel="Hide"
                  >
                    <div className="divide-y divide-[#EBECEB] rounded-xl border border-[#EBECEB] bg-white px-3">
                      {MODULE_ORDER.map((mod) => (
                        <div
                          key={`${r.id}-${mod}`}
                          className="py-2 flex items-center justify-between gap-2"
                        >
                          <span className="text-[11.5px] font-semibold text-[#203430]">
                            {MODULE_LABELS[mod]}
                          </span>
                          <AccessBadge level={r.permissions[mod]} />
                        </div>
                      ))}
                    </div>
                  </MobileCardon>
                ))}
              </div>

              {/* Desktop Table (unchanged >= 640px) */}
              <div className="hidden sm:block overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead>
                    <tr className="bg-slate-50 border-b border-slate-100">
                      <th className="px-3 sm:px-4 py-3 font-bold text-slate-500 uppercase tracking-wider sticky left-0 bg-slate-50 max-w-[140px] sm:max-w-none z-10">
                        Area
                      </th>
                      {orgRoles.map((r) => (
                        <th
                          key={r.id}
                          className="px-3 py-3 font-bold text-slate-700 whitespace-nowrap"
                        >
                          {r.label}
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {MODULE_ORDER.map((mod) => (
                      <tr key={mod} className="hover:bg-slate-50/50">
                        <td className="px-3 sm:px-4 py-3 font-semibold text-slate-700 sticky left-0 bg-white max-w-[140px] sm:max-w-none truncate z-10 border-r border-slate-100 sm:border-r-0">
                          {MODULE_LABELS[mod]}
                        </td>
                        {orgRoles.map((r) => (
                          <td
                            key={r.id}
                            className="px-3 py-3 whitespace-nowrap"
                          >
                            <AccessBadge level={r.permissions[mod]} />
                          </td>
                        ))}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </section>
          </div>
        )}

        {/* Tab 4: Clock-In Settings */}
        {activeTab === "system" && canEdit && (
          <section className="bg-white rounded-[16px] border border-slate-100 p-5 shadow-2xs space-y-4">
            <div>
              <h3 className="text-base font-bold text-[#203430]">
                Daily Clock-In Mode
              </h3>
              <p className="text-xs text-[#63716E] mt-1">
                Choose how staff record their daily shifts across TeamHub.
              </p>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <button
                type="button"
                onClick={() => handlePunchSwitch("2-punch")}
                className={cn(
                  "p-4 rounded-2xl border text-left transition-all cursor-pointer space-y-2",
                  punchMode === "2-punch"
                    ? "border-[#28C2A9] bg-[#F8FCF3] ring-2 ring-[#28C2A9]/20"
                    : "border-slate-200 bg-white hover:bg-slate-50"
                )}
              >
                <div className="flex items-center justify-between">
                  <span className="text-sm font-bold text-[#0E4D41]">
                    Simple (In & Out Only)
                  </span>
                  {punchMode === "2-punch" && (
                    <CheckCircle2 className="h-4.5 w-4.5 text-[#28C2A9]" />
                  )}
                </div>
                <p className="text-xs text-[#63716E]">
                  Staff clock in when starting work and clock out when finished. Best for flexible
                  or salaried teams.
                </p>
              </button>

              <button
                type="button"
                onClick={() => handlePunchSwitch("4-punch")}
                className={cn(
                  "p-4 rounded-2xl border text-left transition-all cursor-pointer space-y-2",
                  punchMode === "4-punch"
                    ? "border-[#28C2A9] bg-[#F8FCF3] ring-2 ring-[#28C2A9]/20"
                    : "border-slate-200 bg-white hover:bg-slate-50"
                )}
              >
                <div className="flex items-center justify-between">
                  <span className="text-sm font-bold text-[#0E4D41]">
                    With Breaks (In, Break Out, Break In & Out)
                  </span>
                  {punchMode === "4-punch" && (
                    <CheckCircle2 className="h-4.5 w-4.5 text-[#28C2A9]" />
                  )}
                </div>
                <p className="text-xs text-[#63716E]">
                  Staff also clock out and back in for lunch or shift breaks. Best for hourly or
                  shift-based operations.
                </p>
              </button>
            </div>
          </section>
        )}
      </div>

      {/* Assign Team Members Modal */}
      <AssignTeamModal
        isOpen={Boolean(assignTeamLeader)}
        leader={assignTeamLeader}
        employees={employees}
        governanceMap={governanceMap}
        actorName={actorName}
        actorRole={actorRole}
        onClose={() => setAssignTeamLeader(null)}
        onSaved={(nextMap, count) => {
          setGovernanceMap(nextMap);
          triggerToast(
            `Updated team for ${assignTeamLeader?.name} (${count} member${
              count === 1 ? "" : "s"
            })`
          );
        }}
      />

      {/* Sub-Role Create / Edit Modal */}
      <SubRoleModal
        isOpen={subRoleModalOpen}
        editingRole={editingSubRole}
        allRoles={orgRoles}
        onClose={() => {
          setSubRoleModalOpen(false);
          setEditingSubRole(null);
        }}
        onSave={handleSaveSubRole}
      />

      {toastMsg && (
        <div className="fixed bottom-16 sm:bottom-6 right-4 z-[1500] bg-[#203430] text-white px-4 py-2.5 rounded-xl shadow-xl text-xs font-bold">
          {toastMsg}
        </div>
      )}

      <MobileQuickActionBar
        actions={[
          ...(canEdit
            ? [
                {
                  id: "rp-assign",
                  label: "Staff Setup",
                  icon: <UserCog className="h-3.5 w-3.5" />,
                  variant: activeTab === "assign" ? ("forest" as const) : ("neutral" as const),
                  onClick: () => setActiveTab("assign"),
                },
                {
                  id: "rp-subroles",
                  label: "Sub-Roles",
                  icon: <Layers className="h-3.5 w-3.5" />,
                  variant: activeTab === "subroles" ? ("forest" as const) : ("neutral" as const),
                  onClick: () => setActiveTab("subroles"),
                },
              ]
            : []),
          {
            id: "rp-guide",
            label: "Role Guide",
            icon: <ShieldCheck className="h-3.5 w-3.5" />,
            variant: activeTab === "guide" ? "forest" : "neutral",
            onClick: () => setActiveTab("guide"),
          },
        ]}
      />
      <StepUpMfaModal
        isOpen={stepUpOpen}
        onClose={() => {
          setStepUpOpen(false);
          setPendingRoleAction(null);
        }}
        onVerified={() => {
          const fn = pendingRoleAction;
          setPendingRoleAction(null);
          if (fn) void fn();
        }}
        actionLabel="creating a delegated role"
      />
    </AppLayout>
  );
}
