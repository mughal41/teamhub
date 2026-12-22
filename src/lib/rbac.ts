/**
 * Role-Based Access & Hierarchy rules for TeamHub.
 * Supports core roles + child sub-roles (inheriting all or a subset of parent permissions)
 * and strict seniority rank enforcement for team reporting.
 */

export type AccessLevel = "full" | "approve" | "view" | "own" | "none";

export type ModuleKey =
  | "profile"
  | "attendance"
  | "leave"
  | "timesheet"
  | "payroll"
  | "compensation"
  | "benefits"
  | "employees"
  | "reports"
  | "roles"
  | "delete";

export type RoleId =
  | "employee"
  | "senior"
  | "team_lead"
  | "hr_manager"
  | "finance_manager"
  | "system_admin";

export type OrgRoleId = string;

export type RolePermissions = Record<ModuleKey, AccessLevel>;

export interface RoleDefinition {
  id: RoleId;
  label: string;
  scope: string;
  notes: string[];
  permissions: RolePermissions;
}

export interface OrgRoleDefinition {
  id: OrgRoleId;
  label: string;
  baseRoleId: RoleId;
  parentRoleId?: OrgRoleId;
  inheritanceMode: "standalone" | "all" | "subset";
  rank: number;
  canManageTeam: boolean;
  scope: string;
  notes: string[];
  permissions: RolePermissions;
  isBuiltin?: boolean;
}

export const ORG_ROLES_STORAGE_KEY = "db_org_roles_v1";

export const ACCESS_LEVEL_META: Record<
  AccessLevel,
  { label: string; color: string; bg: string }
> = {
  full: { label: "View & Edit", color: "#15803d", bg: "#dcfce7" },
  approve: { label: "Can Approve", color: "#1d4ed8", bg: "#dbeafe" },
  view: { label: "View Only", color: "#c2410c", bg: "#ffedd5" },
  own: { label: "Own Data Only", color: "#475569", bg: "#f1f5f9" },
  none: { label: "Hidden", color: "#64748b", bg: "#f1f5f9" },
};

export const MODULE_LABELS: Record<ModuleKey, string> = {
  profile: "Personal Profile",
  attendance: "Clock-In & Attendance",
  leave: "Time Off & Leave",
  timesheet: "Timesheets",
  payroll: "Payroll & Salary",
  compensation: "Salary Increments",
  benefits: "Medical & Benefits",
  employees: "Staff Directory",
  reports: "Company Reports",
  roles: "Roles, Teams & Settings",
  delete: "Deactivate Accounts",
};

export const ACCESS_RANK: Record<AccessLevel, number> = {
  none: 0,
  own: 1,
  view: 2,
  approve: 3,
  full: 4,
};

/** Core 6 role engines */
export const ROLE_DEFINITIONS: RoleDefinition[] = [
  {
    id: "employee",
    label: "Employee",
    scope: "Own data only",
    notes: [
      "Update own basic contact info",
      "Clock in/out and request time fixes",
      "Apply for time off",
      "Submit weekly timesheets",
      "View own payslips only",
    ],
    permissions: {
      profile: "own",
      attendance: "own",
      leave: "own",
      timesheet: "own",
      payroll: "own",
      compensation: "own",
      benefits: "own",
      employees: "none",
      reports: "none",
      roles: "none",
      delete: "none",
    },
  },
  {
    id: "senior",
    label: "Senior",
    scope: "Own data + assigned juniors",
    notes: [
      "First-step review on junior timesheets",
      "View assigned juniors' attendance and leave",
      "Final leave & punch sign-off goes to Team Lead",
    ],
    permissions: {
      profile: "own",
      attendance: "view",
      leave: "view",
      timesheet: "approve",
      payroll: "none",
      compensation: "own",
      benefits: "own",
      employees: "view",
      reports: "view",
      roles: "none",
      delete: "none",
    },
  },
  {
    id: "team_lead",
    label: "Team Lead",
    scope: "Assigned team",
    notes: [
      "Approve team attendance fix requests",
      "Approve team time-off requests",
      "Approve team timesheets",
      "View team reports",
      "Request salary increments for the team",
    ],
    permissions: {
      profile: "own",
      attendance: "approve",
      leave: "approve",
      timesheet: "approve",
      payroll: "none",
      compensation: "view",
      benefits: "own",
      employees: "view",
      reports: "view",
      roles: "none",
      delete: "none",
    },
  },
  {
    id: "hr_manager",
    label: "HR Manager",
    scope: "Whole company",
    notes: [
      "Hire, onboard, and update staff profiles",
      "Manage leave policies and company holidays",
      "Final sign-off on attendance fixes",
      "View salary summaries (cannot run payroll)",
    ],
    permissions: {
      profile: "full",
      attendance: "full",
      leave: "full",
      timesheet: "view",
      payroll: "view",
      compensation: "view",
      benefits: "view",
      employees: "full",
      reports: "full",
      roles: "none",
      delete: "none",
    },
  },
  {
    id: "finance_manager",
    label: "Finance Manager",
    scope: "Whole company",
    notes: [
      "Run monthly payroll and pay structures",
      "Manage deductions, allowances, and bonuses",
      "Approve salary increments and medical claims",
      "View attendance and leave for payroll prep",
      "Cannot deactivate staff accounts",
    ],
    permissions: {
      profile: "view",
      attendance: "view",
      leave: "view",
      timesheet: "view",
      payroll: "full",
      compensation: "full",
      benefits: "full",
      employees: "view",
      reports: "full",
      roles: "none",
      delete: "none",
    },
  },
  {
    id: "system_admin",
    label: "System Admin",
    scope: "Settings & teams only",
    notes: [
      "Assign staff roles and team reporting",
      "Manage company settings and activity history",
      "Deactivate or restore staff accounts",
      "Cannot view salary, leave, attendance, or reviews",
    ],
    permissions: {
      profile: "view",
      attendance: "none",
      leave: "none",
      timesheet: "none",
      payroll: "none",
      compensation: "none",
      benefits: "none",
      employees: "view",
      reports: "view",
      roles: "full",
      delete: "full",
    },
  },
];

export const ROLE_MAP: Record<RoleId, RoleDefinition> = Object.fromEntries(
  ROLE_DEFINITIONS.map((r) => [r.id, r])
) as Record<RoleId, RoleDefinition>;

/**
 * Full Organization Role Hierarchy including Executives and Associate/Assistant Sub-Roles.
 * Rank prevents lower-ranked staff from ever being assigned as head of higher-ranked staff.
 */
export const DEFAULT_ORG_ROLES: OrgRoleDefinition[] = [
  {
    id: "ceo",
    label: "CEO / Executive",
    baseRoleId: "hr_manager",
    inheritanceMode: "standalone",
    rank: 100,
    canManageTeam: true,
    scope: "Executive — whole company",
    notes: [
      "Top executive level — cannot report to lower-ranking staff",
      "Full company visibility across teams and reports",
      "Leads Department Managers, CTO, and Team Leads",
    ],
    permissions: {
      profile: "full",
      attendance: "approve",
      leave: "approve",
      timesheet: "approve",
      payroll: "view",
      compensation: "approve",
      benefits: "view",
      employees: "full",
      reports: "full",
      roles: "none",
      delete: "none",
    },
    isBuiltin: true,
  },
  {
    id: "cto",
    label: "CTO",
    baseRoleId: "team_lead",
    inheritanceMode: "standalone",
    rank: 95,
    canManageTeam: true,
    scope: "Technical leadership",
    notes: [
      "Executive technology leader — cannot report to lower-ranking staff",
      "Leads Team Leads, Seniors, and Engineering staff",
      "Approves engineering time off and timesheets",
    ],
    permissions: {
      profile: "own",
      attendance: "approve",
      leave: "approve",
      timesheet: "approve",
      payroll: "none",
      compensation: "own",
      benefits: "own",
      employees: "view",
      reports: "full",
      roles: "none",
      delete: "none",
    },
    isBuiltin: true,
  },
  {
    id: "system_admin",
    label: "System Admin",
    baseRoleId: "system_admin",
    inheritanceMode: "standalone",
    rank: 90,
    canManageTeam: false,
    scope: "Settings & teams only",
    notes: ROLE_MAP.system_admin.notes,
    permissions: ROLE_MAP.system_admin.permissions,
    isBuiltin: true,
  },
  {
    id: "hr_manager",
    label: "HR Manager",
    baseRoleId: "hr_manager",
    inheritanceMode: "standalone",
    rank: 80,
    canManageTeam: true,
    scope: "Whole company — HR Head",
    notes: [
      ...ROLE_MAP.hr_manager.notes,
      "Parent role for HR Associate and HR Assistant",
    ],
    permissions: ROLE_MAP.hr_manager.permissions,
    isBuiltin: true,
  },
  {
    id: "finance_manager",
    label: "Finance Manager",
    baseRoleId: "finance_manager",
    inheritanceMode: "standalone",
    rank: 80,
    canManageTeam: true,
    scope: "Whole company — Finance Head",
    notes: [
      ...ROLE_MAP.finance_manager.notes,
      "Parent role for Senior Finance and Finance Associate",
    ],
    permissions: ROLE_MAP.finance_manager.permissions,
    isBuiltin: true,
  },
  {
    id: "hr_associate",
    label: "HR Associate",
    baseRoleId: "hr_manager",
    parentRoleId: "hr_manager",
    inheritanceMode: "subset",
    rank: 65,
    canManageTeam: false,
    scope: "Under HR Manager (most HR permissions)",
    notes: [
      "Inherits staff directory, attendance & leave handling from HR Manager",
      "Can review & prepare records; reports to HR Manager",
      "Cannot alter salary records directly",
    ],
    permissions: {
      profile: "full",
      attendance: "full",
      leave: "approve",
      timesheet: "view",
      payroll: "none",
      compensation: "none",
      benefits: "view",
      employees: "full",
      reports: "view",
      roles: "none",
      delete: "none",
    },
    isBuiltin: true,
  },
  {
    id: "senior_finance",
    label: "Senior Finance",
    baseRoleId: "finance_manager",
    parentRoleId: "finance_manager",
    inheritanceMode: "all",
    rank: 65,
    canManageTeam: true,
    scope: "Under Finance Manager (full finance permissions)",
    notes: [
      "Inherits Finance Manager permissions for payroll runs and reports",
      "Can supervise Finance Associates",
      "Reports to Finance Manager or Executives",
    ],
    permissions: { ...ROLE_MAP.finance_manager.permissions },
    isBuiltin: true,
  },
  {
    id: "team_lead",
    label: "Team Lead",
    baseRoleId: "team_lead",
    inheritanceMode: "standalone",
    rank: 60,
    canManageTeam: true,
    scope: "Assigned team",
    notes: [
      ...ROLE_MAP.team_lead.notes,
      "Can have Seniors and Employees assigned to their team",
    ],
    permissions: ROLE_MAP.team_lead.permissions,
    isBuiltin: true,
  },
  {
    id: "hr_assistant",
    label: "HR Assistant",
    baseRoleId: "hr_manager",
    parentRoleId: "hr_manager",
    inheritanceMode: "subset",
    rank: 50,
    canManageTeam: false,
    scope: "Under HR Manager (view-only subset)",
    notes: [
      "Subset of HR Manager — view staff directory, attendance & leave schedules",
      "Helps coordinate onboarding paperwork without salary access",
      "Reports to HR Manager or HR Associate",
    ],
    permissions: {
      profile: "view",
      attendance: "view",
      leave: "view",
      timesheet: "view",
      payroll: "none",
      compensation: "none",
      benefits: "view",
      employees: "view",
      reports: "view",
      roles: "none",
      delete: "none",
    },
    isBuiltin: true,
  },
  {
    id: "finance_associate",
    label: "Finance Associate",
    baseRoleId: "finance_manager",
    parentRoleId: "finance_manager",
    inheritanceMode: "subset",
    rank: 50,
    canManageTeam: false,
    scope: "Under Finance Manager (view-only subset)",
    notes: [
      "Subset of Finance Manager — prepare & check timesheets and attendance inputs",
      "View-only on payroll drafts; cannot finalize payroll runs",
      "Reports to Finance Manager or Senior Finance",
    ],
    permissions: {
      profile: "own",
      attendance: "view",
      leave: "view",
      timesheet: "view",
      payroll: "view",
      compensation: "view",
      benefits: "view",
      employees: "view",
      reports: "view",
      roles: "none",
      delete: "none",
    },
    isBuiltin: true,
  },
  {
    id: "senior",
    label: "Senior",
    baseRoleId: "senior",
    inheritanceMode: "standalone",
    rank: 45,
    canManageTeam: true,
    scope: "Own data + assigned juniors",
    notes: ROLE_MAP.senior.notes,
    permissions: ROLE_MAP.senior.permissions,
    isBuiltin: true,
  },
  {
    id: "employee",
    label: "Employee",
    baseRoleId: "employee",
    inheritanceMode: "standalone",
    rank: 20,
    canManageTeam: false,
    scope: "Own data only",
    notes: ROLE_MAP.employee.notes,
    permissions: ROLE_MAP.employee.permissions,
    isBuiltin: true,
  },
];

export function capPermissionsToParent(
  childPermissions: RolePermissions,
  parentPermissions: RolePermissions
): RolePermissions {
  const keys = Object.keys(parentPermissions) as ModuleKey[];
  const result = { ...childPermissions };
  keys.forEach((key) => {
    const childLevel = result[key] ?? "none";
    const parentLevel = parentPermissions[key] ?? "none";
    if (ACCESS_RANK[childLevel] > ACCESS_RANK[parentLevel]) {
      result[key] = parentLevel;
    }
  });
  return result;
}

export function getOrgRoles(): OrgRoleDefinition[] {
  try {
    const raw = localStorage.getItem(ORG_ROLES_STORAGE_KEY);
    if (!raw) {
      localStorage.setItem(ORG_ROLES_STORAGE_KEY, JSON.stringify(DEFAULT_ORG_ROLES));
      return DEFAULT_ORG_ROLES;
    }
    const parsed = JSON.parse(raw) as OrgRoleDefinition[];
    if (!Array.isArray(parsed) || parsed.length === 0) {
      return DEFAULT_ORG_ROLES;
    }
    // Ensure built-ins are always present even if custom roles were added
    const byId = new Map(parsed.map((r) => [r.id, r]));
    const merged: OrgRoleDefinition[] = DEFAULT_ORG_ROLES.map((def) => byId.get(def.id) ?? def);
    parsed.forEach((item) => {
      if (!DEFAULT_ORG_ROLES.some((d) => d.id === item.id)) {
        merged.push(item);
      }
    });
    return merged.sort((a, b) => b.rank - a.rank);
  } catch {
    return DEFAULT_ORG_ROLES;
  }
}

export function saveOrgRoles(roles: OrgRoleDefinition[]): void {
  localStorage.setItem(ORG_ROLES_STORAGE_KEY, JSON.stringify(roles));
  queueMicrotask(() => {
    window.dispatchEvent(new Event("storage"));
    window.dispatchEvent(new Event("db_updated"));
  });
}

export function getOrgRole(orgRoleId?: string | null): OrgRoleDefinition {
  const all = getOrgRoles();
  const found = all.find((r) => r.id === orgRoleId);
  if (found) return found;
  return all.find((r) => r.id === "employee") ?? DEFAULT_ORG_ROLES[DEFAULT_ORG_ROLES.length - 1];
}

export function canLeadOutrankMember(
  leaderRoleId: OrgRoleId,
  memberRoleId: OrgRoleId
): { allowed: boolean; reason?: string } {
  const leader = getOrgRole(leaderRoleId);
  const member = getOrgRole(memberRoleId);

  if (!leader.canManageTeam && leader.rank < 60) {
    return {
      allowed: false,
      reason: `${leader.label} cannot manage a team directly`,
    };
  }
  if (member.rank >= leader.rank) {
    return {
      allowed: false,
      reason: `${member.label} cannot report to ${leader.label} (equal or higher rank)`,
    };
  }
  return { allowed: true };
}

export function getRole(roleId: RoleId): RoleDefinition {
  return ROLE_MAP[roleId];
}

export function getAccess(roleId: RoleId, module: ModuleKey): AccessLevel {
  return ROLE_MAP[roleId]?.permissions[module] ?? "none";
}

/** True if role has at least the required access level on a module */
export function can(
  roleId: RoleId,
  module: ModuleKey,
  minLevel: AccessLevel = "view"
): boolean {
  return ACCESS_RANK[getAccess(roleId, module)] >= ACCESS_RANK[minLevel];
}

export function canView(roleId: RoleId, module: ModuleKey): boolean {
  return getAccess(roleId, module) !== "none";
}

export function canApprove(roleId: RoleId, module: ModuleKey): boolean {
  return can(roleId, module, "approve");
}

export function canManage(roleId: RoleId, module: ModuleKey): boolean {
  return getAccess(roleId, module) === "full";
}

export function isOwnOnly(roleId: RoleId, module: ModuleKey): boolean {
  return getAccess(roleId, module) === "own";
}

/** Sidebar / route module keys used for nav filtering */
export type NavModule =
  | "dashboard"
  | "inbox"
  | "calendar"
  | "employees"
  | "attendance"
  | "performance"
  | "payroll"
  | "compensation"
  | "increments"
  | "benefits"
  | "loans"
  | "reports"
  | "audit"
  | "my_pay"
  | "leave"
  | "recruitment"
  | "roles_settings"
  | "audit_logs"
  | "org_settings"
  | "security"
  | "billing";

/** Active roles (except system_admin) can submit increment requests/recommendations; HR forwards to Finance. */
export function canProposeIncrement(roleId: RoleId): boolean {
  return roleId !== "system_admin";
}

/**
 * Which nav items each role can see.
 */
export function canAccessNav(roleId: RoleId, nav: NavModule): boolean {
  switch (nav) {
    case "dashboard":
      return true;
    case "inbox":
    case "calendar":
      return roleId !== "system_admin";
    case "employees":
      return canView(roleId, "employees");
    case "attendance":
      return canView(roleId, "attendance");
    case "performance":
      return (
        roleId !== "system_admin" &&
        (canView(roleId, "employees") || canView(roleId, "reports"))
      );
    case "payroll":
      return can(roleId, "payroll", "view");
    case "compensation":
      // Hub entry: any of the merged compensation modules
      return (
        canAccessNav(roleId, "payroll") ||
        canAccessNav(roleId, "increments") ||
        canAccessNav(roleId, "benefits") ||
        canAccessNav(roleId, "loans")
      );
    case "increments":
      return canView(roleId, "compensation");
    case "benefits":
      return canView(roleId, "benefits");
    case "my_pay":
      // Everyone sees their own payslips, loans and salary history
      return true;
    case "loans":
      // All non-admin staff can apply for loans & track own requests; HR forwards, Finance approves/issues
      return roleId !== "system_admin";
    case "reports":
      // Finance reports contain salary data
      return can(roleId, "payroll", "view") && canView(roleId, "reports");
    case "audit":
      // Finance audit requires explicit finance audit capability (denied to System Admin).
      return canManage(roleId, "payroll");
    case "leave":
      return canView(roleId, "leave");
    case "recruitment":
      return roleId === "hr_manager";
    case "roles_settings":
    case "audit_logs":
    case "org_settings":
    case "security":
    case "billing":
      return canManage(roleId, "roles");
    default:
      return false;
  }
}

/** Path → minimum module access for route guards */
export const ROUTE_ACCESS: {
  pattern: RegExp;
  module: ModuleKey | null;
  minLevel?: AccessLevel;
  nav?: NavModule;
  allowedRoles?: RoleId[];
}[] = [
  { pattern: /^\/$/, module: null, nav: "dashboard" },
  { pattern: /^\/legacy-dashboard/, module: null, nav: "dashboard" },
  { pattern: /^\/dashboard\/employee/, module: null, allowedRoles: ["employee"] },
  { pattern: /^\/dashboard\/senior/, module: null, allowedRoles: ["senior"] },
  { pattern: /^\/dashboard\/team-lead/, module: null, allowedRoles: ["team_lead"] },
  { pattern: /^\/dashboard\/admin/, module: "roles", minLevel: "full", allowedRoles: ["system_admin"] },
  { pattern: /^\/inbox/, module: null, nav: "inbox" },
  { pattern: /^\/calendar/, module: null, nav: "calendar" },
  { pattern: /^\/employees\/new/, module: "employees", minLevel: "full" },
  { pattern: /^\/employees/, module: "employees", nav: "employees" },
  { pattern: /^\/attendance/, module: "attendance", nav: "attendance" },
  { pattern: /^\/performance/, module: "employees", nav: "performance" },
  { pattern: /^\/compensation\/structures/, module: "payroll", minLevel: "full", nav: "payroll" },
  { pattern: /^\/compensation\/payroll/, module: "payroll", nav: "payroll" },
  { pattern: /^\/compensation\/increments/, module: "compensation", nav: "increments" },
  { pattern: /^\/compensation\/benefits/, module: "benefits", nav: "benefits" },
  { pattern: /^\/compensation\/loans/, module: null, nav: "loans" },
  { pattern: /^\/compensation/, module: null, nav: "compensation" },
  { pattern: /^\/payroll\/pay-structures/, module: "payroll", minLevel: "full" },
  { pattern: /^\/payroll/, module: "payroll", nav: "payroll" },
  { pattern: /^\/increments/, module: "compensation", nav: "increments" },
  { pattern: /^\/benefits/, module: "benefits", nav: "benefits" },
  { pattern: /^\/leave/, module: "leave", nav: "leave" },
  { pattern: /^\/loans/, module: null, nav: "loans" },
  { pattern: /^\/my-pay/, module: null, nav: "my_pay" },
  { pattern: /^\/reports/, module: "reports", nav: "reports" },
  // Exact /audit only — must not swallow the admin page /audit-logs
  { pattern: /^\/audit(\/|$)/, module: null, nav: "audit" },
  { pattern: /^\/recruitment/, module: "employees", nav: "recruitment" },
  { pattern: /^\/audit-logs/, module: "roles", minLevel: "full", nav: "audit_logs" },
  { pattern: /^\/my-profile/, module: "profile" },
  { pattern: /^\/settings\/roles/, module: "roles" },
  { pattern: /^\/settings\/organization/, module: "roles" },
  { pattern: /^\/settings\/billing/, module: "roles" },
  { pattern: /^\/settings\//, module: "profile" },
  { pattern: /^\/notifications/, module: null },
];

export function canAccessPath(roleId: RoleId, pathname: string): boolean {
  const match = ROUTE_ACCESS.find((r) => r.pattern.test(pathname));
  if (!match) return false;

  if (match.allowedRoles && !match.allowedRoles.includes(roleId)) return false;
  if (match.nav && !canAccessNav(roleId, match.nav)) return false;
  if (match.module) {
    if (match.minLevel) {
      if (!can(roleId, match.module, match.minLevel)) return false;
    } else if (!canView(roleId, match.module)) {
      return false;
    }
  }

  if (match.nav === "recruitment" && !canAccessNav(roleId, "recruitment")) {
    return false;
  }

  return true;
}
