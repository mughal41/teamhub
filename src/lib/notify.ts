/**
 * Targeted in-app notifications on top of the existing `db_notifications` feed
 * (Header bell + Notifications page). Items may carry a recipient:
 *   - recipientRole        → everyone signed in with that role (e.g. HR manager)
 *   - recipientEmployeeId  → only the user whose employee record that is
 * Items without a recipient stay visible to everyone, as before.
 */

import { getCollection, saveCollection } from "./db";
import type { RoleId } from "./rbac";
import { ROLE_IDENTITY } from "./roleScope";

export const NOTIFICATIONS_KEY = "db_notifications";

export interface TargetedNotification {
  id: string;
  title: string;
  description: string;
  category: "payroll" | "requests" | "system" | "billing";
  time: string;
  createdAt: string;
  unread: boolean;
  actionText?: string;
  iconType?: "payroll" | "system" | "billing" | "document";
  /** In-app route opened when the notification is clicked */
  link?: string;
  recipientRole?: RoleId;
  recipientEmployeeId?: string;
}

export function notify(input: {
  title: string;
  description: string;
  category?: TargetedNotification["category"];
  link?: string;
  actionText?: string;
  recipientRole?: RoleId;
  recipientEmployeeId?: string;
}): void {
  const list = getCollection<any[]>(NOTIFICATIONS_KEY, []);
  const item: TargetedNotification = {
    id: `NTF-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`,
    title: input.title,
    description: input.description,
    category: input.category || "payroll",
    time: "Just now",
    createdAt: new Date().toISOString(),
    unread: true,
    actionText: input.actionText,
    iconType: input.category === "requests" ? "document" : "payroll",
    link: input.link,
    recipientRole: input.recipientRole,
    recipientEmployeeId: input.recipientEmployeeId,
  };
  saveCollection(NOTIFICATIONS_KEY, [item, ...list].slice(0, 300));
}

/** Notify the person behind an employee record (if that person has a login) */
export function notifyEmployee(employeeId: string, input: Omit<Parameters<typeof notify>[0], "recipientEmployeeId" | "recipientRole">) {
  notify({ ...input, recipientEmployeeId: employeeId });
}

/** Should this signed-in user see the notification? */
export function isNotificationFor(n: any, roleId: RoleId | undefined): boolean {
  if (!n.recipientRole && !n.recipientEmployeeId) return true;
  if (!roleId) return false;
  if (n.recipientRole && n.recipientRole === roleId) return true;
  if (n.recipientEmployeeId && ROLE_IDENTITY[roleId]?.employeeId === n.recipientEmployeeId) return true;
  return false;
}
