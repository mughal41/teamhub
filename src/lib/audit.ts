/**
 * Append-only audit trail for finance actions (who did what, when).
 * The actor is read from the active session, so callers only describe the action.
 */

import { getCollection, saveCollection } from "./db";
import { ROLE_MAP, type RoleId } from "./rbac";
import { ROLE_IDENTITY } from "./roleScope";

export const AUDIT_KEY = "db_audit_log";
const SESSION_KEY = "teamhub_auth_session";
const MAX_ENTRIES = 1000;

export type AuditModule =
  | "Payroll"
  | "Increments"
  | "Medical"
  | "Loans"
  | "Reports"
  | "Compensation"
  | "Access";

export interface AuditEntry {
  id: string;
  at: string; // ISO timestamp
  actor: string;
  actorRole: string;
  module: AuditModule;
  action: string; // e.g. "Approved increment"
  target: string; // e.g. "INC-1007 · Ethan Ray"
  /** Money involved — hidden from roles without salary access */
  amount?: number;
  note?: string;
}

function currentActor(): { name: string; role: string } {
  try {
    const raw = localStorage.getItem(SESSION_KEY);
    const roleId = raw ? (JSON.parse(raw).roleId as RoleId) : undefined;
    if (roleId && ROLE_MAP[roleId]) {
      return { name: ROLE_IDENTITY[roleId].employeeName, role: ROLE_MAP[roleId].label };
    }
  } catch {
    /* fall through */
  }
  return { name: "System", role: "System" };
}

export function getAuditLog(): AuditEntry[] {
  return getCollection<AuditEntry[]>(AUDIT_KEY, []);
}

export function logAudit(entry: Omit<AuditEntry, "id" | "at" | "actor" | "actorRole">): void {
  const actor = currentActor();
  const list = getAuditLog();
  const full: AuditEntry = {
    id: `AUD-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`,
    at: new Date().toISOString(),
    actor: actor.name,
    actorRole: actor.role,
    ...entry,
  };
  saveCollection(AUDIT_KEY, [full, ...list].slice(0, MAX_ENTRIES));
}
