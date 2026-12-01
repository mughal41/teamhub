import { Employee, getCollection, initialEmployees, saveCollection } from "./db";
import { canLeadOutrankMember, getOrgRole, type OrgRoleId } from "./rbac";

export type AuditCategory =
  | "roles"
  | "archive"
  | "security"
  | "payroll"
  | "leave"
  | "attendance"
  | "employees"
  | "system";

export type AuditSeverity = "info" | "warning" | "critical";

export interface AuditLogEntry {
  id: string;
  timestamp: string;
  actor: string;
  actorRole: string;
  category: AuditCategory;
  action: string;
  target: string;
  details: string;
  severity: AuditSeverity;
}

export interface UserGovernanceRecord {
  employeeId: string;
  assignedRoleId: OrgRoleId;
  reportsToEmployeeId?: string;
  twoFactorEnabled: boolean;
  lastLogin: string;
}

export const AUDIT_LOGS_STORAGE_KEY = "db_audit_logs";
export const USER_GOVERNANCE_STORAGE_KEY = "db_user_governance";
export const PUNCH_MODE_STORAGE_KEY = "hrms_punch_system";

export const DEFAULT_EMPLOYEE_ROLES: Record<string, OrgRoleId> = {
  "EMP-0234": "hr_manager",
  "EMP-0178": "employee",
  "EMP-0312": "system_admin",
  "EMP-0115": "employee",
  "EMP-0289": "hr_associate",
  "EMP-0356": "team_lead",
  "EMP-0291": "senior",
  "EMP-0275": "employee",
  "EMP-0159": "employee",
  "EMP-0320": "finance_manager",
};

export const DEFAULT_REPORTS_TO: Record<string, string | undefined> = {
  "EMP-0234": undefined,
  "EMP-0320": undefined,
  "EMP-0312": undefined,
  "EMP-0289": "EMP-0234", // HR Associate Mia Torres -> HR Manager Olivia Mason
  "EMP-0356": "EMP-0234", // Team Lead Sara Kim -> HR Manager Olivia Mason
  "EMP-0291": "EMP-0356", // Senior Daniel Cheung -> Team Lead Sara Kim
  "EMP-0178": "EMP-0291", // Employee Ethan Ray -> Senior Daniel Cheung
  "EMP-0159": "EMP-0291", // Employee Kelvin Yu -> Senior Daniel Cheung
  "EMP-0115": "EMP-0291", // Employee Jacob Yuen -> Senior Daniel Cheung
  "EMP-0275": "EMP-0356", // Employee Anya Rodriguez -> Team Lead Sara Kim
};

export const initialAuditLogs: AuditLogEntry[] = [
  {
    id: "AUD-1048",
    timestamp: "20 Jun 2035, 10:42 AM",
    actor: "Lina Armand",
    actorRole: "System Admin",
    category: "security",
    action: "Verified 2-Step Sign-In Policy",
    target: "Company Security",
    details: "Confirmed 2-step sign-in protection across manager and admin accounts.",
    severity: "info",
  },
  {
    id: "AUD-1047",
    timestamp: "20 Jun 2035, 09:18 AM",
    actor: "Farah Nabila",
    actorRole: "Finance Manager",
    category: "payroll",
    action: "Prepared June Payroll Cycle",
    target: "Payroll Batch #2035-06",
    details: "Prepared monthly pay schedule for 10 active staff accounts.",
    severity: "warning",
  },
  {
    id: "AUD-1046",
    timestamp: "19 Jun 2035, 05:35 PM",
    actor: "Olivia Mason",
    actorRole: "HR Manager",
    category: "leave",
    action: "Approved Time Off Request",
    target: "EMP-0115 · Jacob Yuen",
    details: "Approved 2-day Annual Leave request following Team Lead sign-off.",
    severity: "info",
  },
  {
    id: "AUD-1045",
    timestamp: "19 Jun 2035, 03:12 PM",
    actor: "Sara Kim",
    actorRole: "Team Lead",
    category: "attendance",
    action: "Forwarded Clock-In Correction",
    target: "EMP-0178 · Ethan Ray",
    details: "Approved clock-in fix for 19 Jun 2035 and forwarded to HR.",
    severity: "info",
  },
  {
    id: "AUD-1044",
    timestamp: "18 Jun 2035, 04:05 PM",
    actor: "Lina Armand",
    actorRole: "System Admin",
    category: "roles",
    action: "Updated Team Reporting",
    target: "EMP-0356 · Sara Kim",
    details: "Confirmed Team Lead reporting line for Customer Service & Operations team.",
    severity: "warning",
  },
  {
    id: "AUD-1043",
    timestamp: "18 Jun 2035, 11:20 AM",
    actor: "Lina Armand",
    actorRole: "System Admin",
    category: "system",
    action: "Updated Clock-In Mode",
    target: "Daily Check-In Mode",
    details: "Verified active daily check-in mode and synchronized terminal settings.",
    severity: "info",
  },
  {
    id: "AUD-1042",
    timestamp: "17 Jun 2035, 02:50 PM",
    actor: "Olivia Mason",
    actorRole: "HR Manager",
    category: "employees",
    action: "Updated Staff Profile",
    target: "EMP-0275 · Anya Rodriguez",
    details: "Verified remote work model and Marketing department details.",
    severity: "info",
  },
  {
    id: "AUD-1041",
    timestamp: "16 Jun 2035, 09:00 AM",
    actor: "Lina Armand",
    actorRole: "System Admin",
    category: "archive",
    action: "Reviewed Inactive Accounts",
    target: "Contractor Accounts",
    details: "Reviewed dormant contractor accounts; zero unauthorized logins found.",
    severity: "critical",
  },
];

function formatAuditTimestamp(date = new Date()): string {
  const months = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
  const day = String(date.getDate()).padStart(2, "0");
  const mon = months[date.getMonth()];
  const year = date.getFullYear();
  let hours = date.getHours();
  const mins = String(date.getMinutes()).padStart(2, "0");
  const ampm = hours >= 12 ? "PM" : "AM";
  hours = hours % 12 || 12;
  return `${day} ${mon} ${year}, ${String(hours).padStart(2, "0")}:${mins} ${ampm}`;
}

export function getAuditLogs(): AuditLogEntry[] {
  const stored = getCollection<AuditLogEntry[]>(AUDIT_LOGS_STORAGE_KEY, []);
  if (stored.length === 0) {
    try {
      localStorage.setItem(AUDIT_LOGS_STORAGE_KEY, JSON.stringify(initialAuditLogs));
    } catch {
      // ignore storage quota errors
    }
    return initialAuditLogs;
  }
  return stored;
}

export function logAuditEvent(
  entry: Omit<AuditLogEntry, "id" | "timestamp"> & { timestamp?: string }
): AuditLogEntry {
  const current = getAuditLogs();
  const nextEntry: AuditLogEntry = {
    id: `AUD-${Math.floor(1050 + Math.random() * 8900)}`,
    timestamp: entry.timestamp ?? formatAuditTimestamp(),
    actor: entry.actor,
    actorRole: entry.actorRole,
    category: entry.category,
    action: entry.action,
    target: entry.target,
    details: entry.details,
    severity: entry.severity,
  };
  saveCollection(AUDIT_LOGS_STORAGE_KEY, [nextEntry, ...current].slice(0, 200));
  return nextEntry;
}

export function exportAuditLogsCsv(logs: AuditLogEntry[], filename = "teamhub-activity-history.csv"): void {
  const escape = (val: string) => `"${String(val || "").replace(/"/g, '""')}"`;
  const headers = ["Event ID", "Timestamp", "Actor", "Role", "Category", "Impact", "Action", "Target", "Details"];
  const rows = logs.map((l) =>
    [l.id, l.timestamp, l.actor, l.actorRole, l.category, l.severity, l.action, l.target, l.details]
      .map(escape)
      .join(",")
  );
  const csv = [headers.join(","), ...rows].join("\n");
  const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}

export function getUserGovernanceMap(employees?: Employee[]): Record<string, UserGovernanceRecord> {
  const empList =
    employees && employees.length > 0
      ? employees
      : getCollection<Employee[]>("db_employees", initialEmployees);
  const stored = getCollection<Record<string, UserGovernanceRecord>>(USER_GOVERNANCE_STORAGE_KEY, {});
  let dirty = false;
  const merged: Record<string, UserGovernanceRecord> = { ...stored };

  empList.forEach((emp, idx) => {
    if (!merged[emp.id]) {
      merged[emp.id] = {
        employeeId: emp.id,
        assignedRoleId: DEFAULT_EMPLOYEE_ROLES[emp.id] ?? "employee",
        reportsToEmployeeId: DEFAULT_REPORTS_TO[emp.id],
        twoFactorEnabled: emp.id !== "EMP-0115" && emp.id !== "EMP-0275",
        lastLogin: idx % 2 === 0 ? "Today, 09:14 AM" : "Yesterday, 04:42 PM",
      };
      dirty = true;
    } else if (!("reportsToEmployeeId" in merged[emp.id])) {
      merged[emp.id] = {
        ...merged[emp.id],
        reportsToEmployeeId: DEFAULT_REPORTS_TO[emp.id],
      };
      dirty = true;
    }
  });

  // Migrate Mia Torres from hr_manager to hr_associate if still default seeded earlier
  if (merged["EMP-0289"]?.assignedRoleId === "hr_manager" && !localStorage.getItem("db_gov_hierarchy_v1")) {
    merged["EMP-0289"].assignedRoleId = "hr_associate";
    merged["EMP-0289"].reportsToEmployeeId = "EMP-0234";
    localStorage.setItem("db_gov_hierarchy_v1", "true");
    dirty = true;
  }

  if (dirty) {
    try {
      localStorage.setItem(USER_GOVERNANCE_STORAGE_KEY, JSON.stringify(merged));
    } catch {
      // ignore storage quota errors
    }
  }
  return merged;
}

/** Checks if `candidateAncestorId` is already reporting under `employeeId` (prevents reporting loops) */
export function wouldCreateReportingCycle(
  employeeId: string,
  proposedManagerId: string | undefined,
  govMap: Record<string, UserGovernanceRecord>
): boolean {
  if (!proposedManagerId) return false;
  if (proposedManagerId === employeeId) return true;
  const visited = new Set<string>([employeeId]);
  let curr: string | undefined = proposedManagerId;
  while (curr) {
    if (visited.has(curr)) return true;
    visited.add(curr);
    curr = govMap[curr]?.reportsToEmployeeId;
  }
  return false;
}

/** Cycle-safe list of direct reports for a leader/manager */
export function getDirectReportEmployees(
  leaderId: string,
  employees: Employee[],
  govMap: Record<string, UserGovernanceRecord>
): Employee[] {
  const leaderRole = getOrgRole(govMap[leaderId]?.assignedRoleId ?? "employee");
  return employees.filter((emp) => {
    if (emp.id === leaderId) return false;
    if (govMap[emp.id]?.reportsToEmployeeId !== leaderId) return false;
    const empRole = getOrgRole(govMap[emp.id]?.assignedRoleId ?? "employee");
    return empRole.rank < leaderRole.rank;
  });
}

/** Cycle-safe subtree (direct + indirect reports) strictly below leader's rank */
export function getSubtreeReportEmployees(
  leaderId: string,
  employees: Employee[],
  govMap: Record<string, UserGovernanceRecord>
): Employee[] {
  const leaderRole = getOrgRole(govMap[leaderId]?.assignedRoleId ?? "employee");
  const visited = new Set<string>([leaderId]);
  const queue = [leaderId];
  const result: Employee[] = [];

  while (queue.length > 0) {
    const currHead = queue.shift()!;
    for (const emp of employees) {
      if (visited.has(emp.id)) continue;
      if (govMap[emp.id]?.reportsToEmployeeId === currHead) {
        const empRole = getOrgRole(govMap[emp.id]?.assignedRoleId ?? "employee");
        if (empRole.rank < leaderRole.rank) {
          visited.add(emp.id);
          result.push(emp);
          queue.push(emp.id);
        }
      }
    }
  }
  return result;
}

export function updateUserGovernanceRole(
  employee: Employee,
  nextRoleId: OrgRoleId,
  actorName: string,
  actorRole: string
): {
  map: Record<string, UserGovernanceRecord>;
  clearedManagerName?: string;
  clearedReportsCount: number;
} {
  const allEmployees = getCollection<Employee[]>("db_employees", initialEmployees);
  const current = getUserGovernanceMap(allEmployees);
  const prevRoleId = current[employee.id]?.assignedRoleId ?? "employee";
  const prevRole = getOrgRole(prevRoleId);
  const nextRole = getOrgRole(nextRoleId);

  const nextMap: Record<string, UserGovernanceRecord> = {
    ...current,
    [employee.id]: {
      ...(current[employee.id] ?? {
        employeeId: employee.id,
        twoFactorEnabled: true,
        lastLogin: "Today, 09:00 AM",
      }),
      assignedRoleId: nextRoleId,
    },
  };

  let clearedManagerName: string | undefined;
  const currentManagerId = nextMap[employee.id].reportsToEmployeeId;
  if (currentManagerId) {
    const managerRoleId = nextMap[currentManagerId]?.assignedRoleId ?? "employee";
    const check = canLeadOutrankMember(managerRoleId, nextRoleId);
    if (!check.allowed) {
      const mgrEmp = allEmployees.find((e) => e.id === currentManagerId);
      clearedManagerName = mgrEmp?.name || currentManagerId;
      nextMap[employee.id] = {
        ...nextMap[employee.id],
        reportsToEmployeeId: undefined,
      };
    }
  }

  // Also ensure no existing direct reports now equal/outrank or report to a non-lead
  let clearedReportsCount = 0;
  Object.keys(nextMap).forEach((memberId) => {
    if (memberId === employee.id) return;
    if (nextMap[memberId]?.reportsToEmployeeId === employee.id) {
      const memberRoleId = nextMap[memberId].assignedRoleId;
      const check = canLeadOutrankMember(nextRoleId, memberRoleId);
      if (!check.allowed) {
        nextMap[memberId] = {
          ...nextMap[memberId],
          reportsToEmployeeId: undefined,
        };
        clearedReportsCount += 1;
      }
    }
  });

  saveCollection(USER_GOVERNANCE_STORAGE_KEY, nextMap);

  if (prevRoleId !== nextRoleId) {
    const extraNotes = [
      clearedManagerName
        ? `Removed previous manager (${clearedManagerName}) because ${nextRole.label} cannot report to a lower/equal role.`
        : "",
      clearedReportsCount > 0
        ? `Cleared ${clearedReportsCount} direct report(s) that no longer match hierarchy rank.`
        : "",
    ]
      .filter(Boolean)
      .join(" ");

    logAuditEvent({
      actor: actorName,
      actorRole,
      category: "roles",
      action: "Updated Staff Role",
      target: `${employee.id} · ${employee.name}`,
      details: `Changed role from "${prevRole.label}" to "${nextRole.label}". ${extraNotes}`.trim(),
      severity:
        nextRoleId === "system_admin" ||
        nextRoleId === "finance_manager" ||
        nextRoleId === "ceo" ||
        nextRoleId === "cto"
          ? "critical"
          : "warning",
    });
  }
  return { map: nextMap, clearedManagerName, clearedReportsCount };
}

export function setEmployeeManager(
  employee: Employee,
  managerId: string | undefined,
  actorName: string,
  actorRole: string
): {
  ok: boolean;
  error?: string;
  map: Record<string, UserGovernanceRecord>;
} {
  const allEmployees = getCollection<Employee[]>("db_employees", initialEmployees);
  const current = getUserGovernanceMap(allEmployees);
  const memberRoleId = current[employee.id]?.assignedRoleId ?? "employee";

  if (managerId) {
    const managerRoleId = current[managerId]?.assignedRoleId ?? "employee";
    const rankCheck = canLeadOutrankMember(managerRoleId, memberRoleId);
    if (!rankCheck.allowed) {
      return { ok: false, error: rankCheck.reason, map: current };
    }
    if (wouldCreateReportingCycle(employee.id, managerId, current)) {
      return {
        ok: false,
        error: "Cannot assign a team member as the manager of their own leader.",
        map: current,
      };
    }
  }

  const nextMap: Record<string, UserGovernanceRecord> = {
    ...current,
    [employee.id]: {
      ...(current[employee.id] ?? {
        employeeId: employee.id,
        assignedRoleId: memberRoleId,
        twoFactorEnabled: true,
        lastLogin: "Today, 09:00 AM",
      }),
      reportsToEmployeeId: managerId || undefined,
    },
  };
  saveCollection(USER_GOVERNANCE_STORAGE_KEY, nextMap);

  const mgrName = managerId
    ? allEmployees.find((e) => e.id === managerId)?.name || managerId
    : "No direct manager";
  logAuditEvent({
    actor: actorName,
    actorRole,
    category: "roles",
    action: "Updated Reporting Line",
    target: `${employee.id} · ${employee.name}`,
    details: managerId
      ? `Set ${employee.name} to report to ${mgrName}.`
      : `Cleared direct manager assignment for ${employee.name}.`,
    severity: "info",
  });

  return { ok: true, map: nextMap };
}

export function assignTeamMembersToLeader(
  leader: Employee,
  selectedMemberIds: string[],
  actorName: string,
  actorRole: string
): {
  ok: boolean;
  error?: string;
  map: Record<string, UserGovernanceRecord>;
} {
  const allEmployees = getCollection<Employee[]>("db_employees", initialEmployees);
  const current = getUserGovernanceMap(allEmployees);
  const leaderRoleId = current[leader.id]?.assignedRoleId ?? "employee";
  const leaderRole = getOrgRole(leaderRoleId);

  if (!leaderRole.canManageTeam) {
    return {
      ok: false,
      error: `${leaderRole.label} cannot manage a team directly.`,
      map: current,
    };
  }

  const selectedSet = new Set(selectedMemberIds);
  for (const memberId of selectedSet) {
    const memberRoleId = current[memberId]?.assignedRoleId ?? "employee";
    const rankCheck = canLeadOutrankMember(leaderRoleId, memberRoleId);
    if (!rankCheck.allowed) {
      const mem = allEmployees.find((e) => e.id === memberId);
      return {
        ok: false,
        error: `${mem?.name || memberId}: ${rankCheck.reason}`,
        map: current,
      };
    }
    if (wouldCreateReportingCycle(memberId, leader.id, current)) {
      const mem = allEmployees.find((e) => e.id === memberId);
      return {
        ok: false,
        error: `Cannot assign ${mem?.name || memberId} because they already supervise ${leader.name}.`,
        map: current,
      };
    }
  }

  const nextMap: Record<string, UserGovernanceRecord> = { ...current };
  allEmployees.forEach((emp) => {
    if (emp.id === leader.id) return;
    const rec = nextMap[emp.id] ?? {
      employeeId: emp.id,
      assignedRoleId: DEFAULT_EMPLOYEE_ROLES[emp.id] ?? "employee",
      twoFactorEnabled: true,
      lastLogin: "Today, 09:00 AM",
    };

    if (selectedSet.has(emp.id)) {
      nextMap[emp.id] = { ...rec, reportsToEmployeeId: leader.id };
    } else if (rec.reportsToEmployeeId === leader.id) {
      nextMap[emp.id] = { ...rec, reportsToEmployeeId: undefined };
    }
  });

  saveCollection(USER_GOVERNANCE_STORAGE_KEY, nextMap);

  const memberNames = allEmployees
    .filter((e) => selectedSet.has(e.id))
    .map((e) => e.name)
    .join(", ");
  logAuditEvent({
    actor: actorName,
    actorRole,
    category: "roles",
    action: "Assigned Team Members",
    target: `${leader.id} · ${leader.name} (${leaderRole.label})`,
    details:
      selectedSet.size > 0
        ? `Assigned ${selectedSet.size} direct team member(s): ${memberNames}.`
        : `Cleared direct team members under ${leader.name}.`,
    severity: "info",
  });

  return { ok: true, map: nextMap };
}

export function toggleUserTwoFactor(
  employee: Employee,
  enabled: boolean,
  actorName: string,
  actorRole: string
): Record<string, UserGovernanceRecord> {
  const current = getUserGovernanceMap();
  const nextMap: Record<string, UserGovernanceRecord> = {
    ...current,
    [employee.id]: {
      ...(current[employee.id] ?? {
        employeeId: employee.id,
        assignedRoleId: DEFAULT_EMPLOYEE_ROLES[employee.id] ?? "employee",
        lastLogin: "Today, 09:00 AM",
      }),
      twoFactorEnabled: enabled,
    },
  };
  saveCollection(USER_GOVERNANCE_STORAGE_KEY, nextMap);

  logAuditEvent({
    actor: actorName,
    actorRole,
    category: "security",
    action: enabled ? "Enabled 2-Step Sign-In" : "Disabled 2-Step Sign-In",
    target: `${employee.id} · ${employee.name}`,
    details: `2-step sign-in verification ${enabled ? "turned on" : "turned off"} for account.`,
    severity: enabled ? "info" : "warning",
  });
  return nextMap;
}

export function getSystemPunchMode(): "2-punch" | "4-punch" {
  const raw = localStorage.getItem(PUNCH_MODE_STORAGE_KEY);
  return raw === "4-punch" ? "4-punch" : "2-punch";
}

export function setSystemPunchMode(
  mode: "2-punch" | "4-punch",
  actorName: string,
  actorRole: string
): void {
  localStorage.setItem(PUNCH_MODE_STORAGE_KEY, mode);
  window.dispatchEvent(new Event("storage"));
  window.dispatchEvent(new Event("db_updated"));
  logAuditEvent({
    actor: actorName,
    actorRole,
    category: "system",
    action: "Changed Daily Check-In Mode",
    target: "Company Attendance Settings",
    details: `Switched daily check-in mode to ${
      mode === "4-punch" ? "With Breaks (In, Break & Out)" : "Simple (In & Out Only)"
    }.`,
    severity: "warning",
  });
}
