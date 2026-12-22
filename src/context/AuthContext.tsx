import * as React from "react";
import {
  type RoleId,
  type ModuleKey,
  type AccessLevel,
  ROLE_DEFINITIONS,
  getAccess,
  can,
  canView,
  canApprove,
  canManage,
  isOwnOnly,
  canAccessNav,
  canAccessPath,
  type NavModule,
} from "../lib/rbac";
import { API_MODE, DEMO_MODE } from "../lib/appConfig";
import { logAudit } from "../lib/audit";
import { apiRequest } from "../api/client";
import { queryClient } from "../api/queryClient";
import { queryKeys } from "../api/queryKeys";
import type { components } from "../api/generated";

const SESSION_KEY = "teamhub_auth_session";

export type ApiMembership = components["schemas"]["MembershipSummaryDTO"];
export type ApiOrgContext = components["schemas"]["OrgContextResponse"];
type ApiMeResponse = components["schemas"]["MeResponse"];
type ApiAuthSessionResponse = components["schemas"]["AuthSessionResponse"];
type ApiAuthSessionStatusResponse = components["schemas"]["AuthSessionStatusResponse"];

export interface AuthUser {
  id: string;
  name: string;
  email: string;
  roleId: RoleId;
  roleLabel: string;
  avatar: string;
  title: string;
  mfaEnabled?: boolean;
}

const DEFAULT_AVATAR =
  "https://lh3.googleusercontent.com/aida-public/AB6AXuDXcgEFuMNH2WfVpKSkgHkLECe1-hlQ0L9nl5ENytbZVUEW86K5l0_mna02bcC9tmRPbl-07SmLI5j_1r3ZHvrMBH6CD4kB-_5E-T2OAl45cTJ1qmSS_yuJ3xk82VJF17FliOHCnrOl_Q2p-mxWY0neh_xUDCcG4Qk1iJw5FWsQ8G6lPDt2cLc6wkE08FjkhU0qVbP3iVxOoM2oFtk1KBpMk_hkLr1VsbXccQdVkOlnRpK30VI7QYYr3xzhv_6-w2MHnuh5pjbwFSw";

/**
 * Static demo accounts — active ONLY when DEMO_MODE=true in development.
 */
export const DEMO_USERS: AuthUser[] = [
  {
    id: "u-employee",
    name: "Ethan Ray",
    email: "employee@teamhub.corp",
    roleId: "employee",
    roleLabel: "Employee",
    title: "UI Designer",
    avatar: DEFAULT_AVATAR,
  },
  {
    id: "u-senior",
    name: "Daniel Cheung",
    email: "senior@teamhub.corp",
    roleId: "senior",
    roleLabel: "Senior",
    title: "Senior Developer",
    avatar: DEFAULT_AVATAR,
  },
  {
    id: "u-lead",
    name: "Sara Kim",
    email: "lead@teamhub.corp",
    roleId: "team_lead",
    roleLabel: "Team lead",
    title: "Engineering Lead",
    avatar: DEFAULT_AVATAR,
  },
  {
    id: "u-hr",
    name: "Olivia Mason",
    email: "hr@teamhub.corp",
    roleId: "hr_manager",
    roleLabel: "HR manager",
    title: "HR Manager",
    avatar: DEFAULT_AVATAR,
  },
  {
    id: "u-finance",
    name: "Farah Nabila",
    email: "finance@teamhub.corp",
    roleId: "finance_manager",
    roleLabel: "Finance manager",
    title: "Finance Manager",
    avatar: DEFAULT_AVATAR,
  },
  {
    id: "u-admin",
    name: "Lina Armand",
    email: "admin@teamhub.corp",
    roleId: "system_admin",
    roleLabel: "System admin",
    title: "System Administrator",
    avatar: DEFAULT_AVATAR,
  },
];

interface SessionPayload {
  userId: string;
  email: string;
  roleId: RoleId;
  loggedInAt: string;
  rememberMe: boolean;
}

interface AuthContextValue {
  user: AuthUser | null;
  isAuthenticated: boolean;
  isReady: boolean;
  isApiMode: boolean;
  activeOrgId: string | null;
  memberships: ApiMembership[];
  orgContext: ApiOrgContext | null;
  login: (user: AuthUser, rememberMe?: boolean) => void;
  loginAsRole: (roleId: RoleId, rememberMe?: boolean) => void;
  loginWithCredentials: (
    email: string,
    password: string,
    orgId?: string
  ) => Promise<void>;
  switchOrg: (orgId: string) => Promise<void>;
  refreshSession: () => Promise<void>;
  logout: () => void;
  /** Switch role while staying logged in (development demo helper only) */
  switchRole: (roleId: RoleId) => void;
  hasCapability: (capability: string) => boolean;
  access: (module: ModuleKey) => AccessLevel;
  can: (module: ModuleKey, minLevel?: AccessLevel) => boolean;
  canView: (module: ModuleKey) => boolean;
  canApprove: (module: ModuleKey) => boolean;
  canManage: (module: ModuleKey) => boolean;
  isOwnOnly: (module: ModuleKey) => boolean;
  canAccessNav: (nav: NavModule) => boolean;
  canAccessPath: (pathname: string) => boolean;
  roles: typeof ROLE_DEFINITIONS;
}

const AuthContext = React.createContext<AuthContextValue | null>(null);

function inferShellRole(ctx: ApiOrgContext | null): {
  roleId: RoleId;
  roleLabel: string;
  title: string;
} {
  const caps = ctx?.capabilities ?? {};
  if (caps["admin.roles.manage"] || caps["audit.admin.read"] || caps["dashboard.admin.view"]) {
    return { roleId: "system_admin", roleLabel: "System admin", title: "System Administrator" };
  }
  if (caps["compensation.payroll.manage"] || caps["dashboard.finance.view"]) {
    return { roleId: "finance_manager", roleLabel: "Finance manager", title: "Finance Manager" };
  }
  if (caps["recruitment.manage"] || caps["dashboard.hr.view"]) {
    return { roleId: "hr_manager", roleLabel: "HR manager", title: "HR Manager" };
  }
  if (caps["dashboard.team_lead.view"]) {
    return { roleId: "team_lead", roleLabel: "Team lead", title: "Team Lead" };
  }
  if (caps["dashboard.senior.view"]) {
    return { roleId: "senior", roleLabel: "Senior", title: "Senior" };
  }
  return { roleId: "employee", roleLabel: "Employee", title: "Member" };
}

function canCapabilityAccessNav(caps: Record<string, string>, nav: NavModule): boolean {
  switch (nav) {
    case "dashboard":
      return true;
    case "inbox":
    case "calendar":
      return !caps["dashboard.admin.view"];
    case "employees":
      return Boolean(caps["employees.directory.read"]);
    case "attendance":
      return Boolean(caps["attendance.read"]);
    case "leave":
      return Boolean(caps["leave.read"]);
    case "performance":
      return Boolean(caps["performance.read"]);
    case "recruitment":
      return Boolean(caps["recruitment.read"] || caps["recruitment.manage"]);
    case "payroll":
      return Boolean(caps["compensation.payroll.manage"]);
    case "increments":
      return Boolean(caps["compensation.proposals.write"] || caps["compensation.payroll.manage"]);
    case "benefits":
      return Boolean(caps["compensation.claims.review"] || caps["compensation.payroll.manage"]);
    case "loans":
      return Boolean(caps["compensation.loans.manage"] || caps["compensation.payroll.manage"]);
    case "compensation":
      return Boolean(
        caps["compensation.payroll.manage"] ||
          caps["compensation.proposals.write"] ||
          caps["compensation.claims.review"] ||
          caps["compensation.loans.manage"]
      );
    case "my_pay":
      return Boolean(caps["compensation.own.read"]);
    case "reports":
      return Boolean(caps["reports.finance.read"]);
    case "audit":
      return Boolean(caps["audit.finance.read"]);
    case "audit_logs":
      return Boolean(caps["audit.admin.read"]);
    case "roles_settings":
      return Boolean(caps["admin.roles.manage"]);
    case "org_settings":
      return Boolean(caps["admin.org_settings.manage"]);
    case "billing":
      return Boolean(caps["admin.billing.manage"]);
    case "security":
      return true;
    default:
      return false;
  }
}

function canCapabilityAccessPath(caps: Record<string, string>, pathname: string): boolean {
  if (/^\/$/.test(pathname) || /^\/legacy-dashboard/.test(pathname)) return true;
  if (/^\/dashboard\/admin/.test(pathname)) return Boolean(caps["dashboard.admin.view"]);
  if (/^\/dashboard\/employee/.test(pathname)) return Boolean(caps["dashboard.employee.view"]);
  if (/^\/dashboard\/senior/.test(pathname)) return Boolean(caps["dashboard.senior.view"]);
  if (/^\/dashboard\/team-lead/.test(pathname)) return Boolean(caps["dashboard.team_lead.view"]);
  if (/^\/settings\/roles/.test(pathname)) return Boolean(caps["admin.roles.manage"]);
  if (/^\/settings\/organization/.test(pathname)) return Boolean(caps["admin.org_settings.manage"]);
  if (/^\/settings\/billing/.test(pathname)) return Boolean(caps["admin.billing.manage"]);
  if (/^\/audit-logs/.test(pathname)) return Boolean(caps["audit.admin.read"]);
  if (/^\/audit(\/|$)/.test(pathname)) return Boolean(caps["audit.finance.read"]);
  if (/^\/reports/.test(pathname)) return Boolean(caps["reports.finance.read"]);
  if (/^\/recruitment/.test(pathname)) {
    return Boolean(caps["recruitment.read"] || caps["recruitment.manage"]);
  }
  if (/^\/employees\/(new|batch)/.test(pathname)) {
    return Boolean(caps["employees.onboarding.manage"]);
  }
  if (/^\/employees\/[^/]+/.test(pathname)) {
    return Boolean(caps["employees.directory.read"] || caps["employees.profile.read"]);
  }
  if (/^\/employees/.test(pathname)) return Boolean(caps["employees.directory.read"]);
  if (/^\/attendance/.test(pathname)) return Boolean(caps["attendance.read"]);
  if (/^\/leave/.test(pathname)) return Boolean(caps["leave.read"]);
  if (/^\/performance/.test(pathname)) return Boolean(caps["performance.read"]);
  if (/^\/my-pay/.test(pathname)) return Boolean(caps["compensation.own.read"]);
  if (/^\/(my-profile|settings\/|notifications|inbox|calendar)/.test(pathname)) return true;
  if (/^\/(compensation|payroll|increments|benefits|loans)/.test(pathname)) {
    return canCapabilityAccessNav(caps, "compensation");
  }
  return false;
}

function readDemoSession(): AuthUser | null {
  if (!DEMO_MODE) return null;
  try {
    const raw = localStorage.getItem(SESSION_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as SessionPayload;
    const demo = DEMO_USERS.find(
      (u) => u.id === parsed.userId || u.roleId === parsed.roleId
    );
    if (demo) return demo;
    if (parsed.email) {
      const byEmail = DEMO_USERS.find(
        (u) => u.email.toLowerCase() === parsed.email.toLowerCase()
      );
      if (byEmail) return byEmail;
    }
    return DEMO_USERS.find((u) => u.roleId === "hr_manager") ?? null;
  } catch {
    return null;
  }
}

function writeDemoSession(user: AuthUser, rememberMe: boolean) {
  if (!DEMO_MODE) return;
  const payload: SessionPayload = {
    userId: user.id,
    email: user.email,
    roleId: user.roleId,
    loggedInAt: new Date().toISOString(),
    rememberMe,
  };
  localStorage.setItem(SESSION_KEY, JSON.stringify(payload));
  localStorage.setItem(
    "hrms_user_role",
    user.roleId === "hr_manager" || user.roleId === "system_admin"
      ? "admin"
      : user.roleId === "team_lead" || user.roleId === "senior"
        ? "supervisor"
        : "employee"
  );
}

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = React.useState<AuthUser | null>(null);
  const [isReady, setIsReady] = React.useState(false);
  const [activeOrgId, setActiveOrgId] = React.useState<string | null>(null);
  const [memberships, setMemberships] = React.useState<ApiMembership[]>([]);
  const [orgContext, setOrgContext] = React.useState<ApiOrgContext | null>(null);

  const hydrateFromApi = React.useCallback(async (mePayload?: ApiMeResponse | ApiAuthSessionResponse) => {
    let me: ApiMeResponse | ApiAuthSessionResponse;
    if (mePayload) {
      me = mePayload;
    } else {
      const statusResp = await queryClient.fetchQuery<ApiAuthSessionStatusResponse>({
        queryKey: queryKeys.me(),
        queryFn: () => apiRequest<ApiAuthSessionStatusResponse>("/auth/session"),
      });
      if (!statusResp?.authenticated || !statusResp.user || !statusResp.memberships || !statusResp.session_id) {
        setUser(null);
        setActiveOrgId(null);
        setMemberships([]);
        setOrgContext(null);
        return;
      }
      me = {
        user: statusResp.user,
        memberships: statusResp.memberships,
        active_org_id: statusResp.active_org_id ?? null,
        session_id: statusResp.session_id,
      };
    }

    const orgId = me.active_org_id ?? me.memberships[0]?.org_id ?? null;
    let ctx: ApiOrgContext | null = null;
    if (orgId) {
      ctx =
        (await queryClient.fetchQuery<ApiOrgContext>({
          queryKey: queryKeys.orgContext(orgId, me.user.id),
          queryFn: () => apiRequest<ApiOrgContext>(`/orgs/${orgId}/context`),
        })) ?? null;
    }
    const inferred = inferShellRole(ctx);
    setActiveOrgId(orgId);
    setMemberships(me.memberships);
    setOrgContext(ctx);
    setUser({
      id: me.user.id,
      email: me.user.email,
      name: me.user.full_name,
      roleId: inferred.roleId,
      roleLabel: inferred.roleLabel,
      title: inferred.title,
      avatar: DEFAULT_AVATAR,
      mfaEnabled: me.user.mfa_enabled,
    });
  }, []);

  const refreshSession = React.useCallback(async () => {
    if (!API_MODE) return;
    try {
      await hydrateFromApi();
    } catch {
      setUser(null);
      setActiveOrgId(null);
      setMemberships([]);
      setOrgContext(null);
    }
  }, [hydrateFromApi]);

  React.useEffect(() => {
    let active = true;
    if (DEMO_MODE) {
      setUser(readDemoSession());
      setIsReady(true);
      return;
    }

    hydrateFromApi()
      .catch(() => {
        if (!active) return;
        setUser(null);
        setActiveOrgId(null);
        setMemberships([]);
        setOrgContext(null);
      })
      .finally(() => {
        if (active) setIsReady(true);
      });

    return () => {
      active = false;
    };
  }, [hydrateFromApi]);

  const login = React.useCallback((next: AuthUser, rememberMe = false) => {
    if (!DEMO_MODE) return;
    writeDemoSession(next, rememberMe);
    setUser(next);
    logAudit({ module: "Access", action: "Signed in", target: `${next.name} · ${next.roleLabel}` });
  }, []);

  const loginAsRole = React.useCallback(
    (roleId: RoleId, rememberMe = false) => {
      if (!DEMO_MODE) return;
      const demo = DEMO_USERS.find((u) => u.roleId === roleId);
      if (demo) login(demo, rememberMe);
    },
    [login]
  );

  const loginWithCredentials = React.useCallback(
    async (email: string, password: string, orgId?: string) => {
      if (DEMO_MODE) {
        const matched = DEMO_USERS.find(
          (u) => u.email.toLowerCase() === email.trim().toLowerCase()
        );
        if (!matched) {
          throw new Error("No account found for this email address.");
        }
        login(matched, true);
        return;
      }

      await queryClient.cancelQueries();
      queryClient.clear();
      const sessionResp = await apiRequest<ApiAuthSessionResponse>("/auth/login", {
        method: "POST",
        body: { email, password, org_id: orgId ?? null },
      });
      await hydrateFromApi(sessionResp);
    },
    [hydrateFromApi, login]
  );

  const switchOrg = React.useCallback(
    async (orgId: string) => {
      if (!API_MODE) return;
      await queryClient.cancelQueries();
      queryClient.clear();
      await apiRequest("/auth/switch-org", {
        method: "POST",
        body: { org_id: orgId },
      });
      await hydrateFromApi();
    },
    [hydrateFromApi]
  );

  const logout = React.useCallback(() => {
    if (DEMO_MODE) {
      localStorage.removeItem(SESSION_KEY);
      localStorage.removeItem("hrms_user_role");
      setUser(null);
      return;
    }

    // Clear React auth state and cancel active queries before revoking server session
    // so in-flight refetches do not hit endpoints after cookie invalidation.
    setUser(null);
    setActiveOrgId(null);
    setMemberships([]);
    setOrgContext(null);
    void queryClient.cancelQueries();
    queryClient.clear();
    void apiRequest("/auth/logout", { method: "POST" });
  }, []);

  const switchRole = React.useCallback(
    (roleId: RoleId) => {
      if (!DEMO_MODE) return;
      const demo = DEMO_USERS.find((u) => u.roleId === roleId);
      if (demo && user) {
        const from = user;
        writeDemoSession(demo, true);
        setUser(demo);
        logAudit({
          module: "Access",
          action: "Switched role (demo mode)",
          target: `${from.name} · ${from.roleLabel} → ${demo.roleLabel}`,
        });
      }
    },
    [user]
  );

  const roleId = user?.roleId ?? "employee";
  const serverCaps = orgContext?.capabilities ?? {};

  const value = React.useMemo<AuthContextValue>(
    () => ({
      user,
      isAuthenticated: !!user,
      isReady,
      isApiMode: API_MODE,
      activeOrgId,
      memberships,
      orgContext,
      login,
      loginAsRole,
      loginWithCredentials,
      switchOrg,
      refreshSession,
      logout,
      switchRole,
      hasCapability: (capability) =>
        API_MODE ? Boolean(serverCaps[capability]) : canAccessNav(roleId, "dashboard"),
      access: (module) => getAccess(roleId, module),
      can: (module, min) => can(roleId, module, min ?? "view"),
      canView: (module) => canView(roleId, module),
      canApprove: (module) => canApprove(roleId, module),
      canManage: (module) => canManage(roleId, module),
      isOwnOnly: (module) => isOwnOnly(roleId, module),
      canAccessNav: (nav) =>
        API_MODE ? canCapabilityAccessNav(serverCaps, nav) : canAccessNav(roleId, nav),
      canAccessPath: (pathname) =>
        API_MODE ? canCapabilityAccessPath(serverCaps, pathname) : canAccessPath(roleId, pathname),
      roles: ROLE_DEFINITIONS,
    }),
    [
      user,
      isReady,
      activeOrgId,
      memberships,
      orgContext,
      login,
      loginAsRole,
      loginWithCredentials,
      switchOrg,
      refreshSession,
      logout,
      switchRole,
      roleId,
      serverCaps,
    ]
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthContextValue {
  const ctx = React.useContext(AuthContext);
  if (!ctx) {
    throw new Error("useAuth must be used within AuthProvider");
  }
  return ctx;
}
