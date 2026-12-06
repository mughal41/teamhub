import type { LucideIcon } from "lucide-react";
import {
  CircleDollarSign,
  HandCoins,
  HeartPulse,
  Layers,
  TrendingUp,
} from "lucide-react";
import { canAccessNav, canManage, type NavModule, type RoleId } from "./rbac";

export type CompensationTabId =
  | "payroll"
  | "structures"
  | "increments"
  | "benefits"
  | "loans";

export type CompensationTabDef = {
  id: CompensationTabId;
  label: string;
  shortLabel: string;
  description: string;
  path: string;
  icon: LucideIcon;
  /** Legacy sidebar / route nav key used for access */
  nav: NavModule;
  /** Extra gate (e.g. pay structures need full payroll) */
  requiresFullPayroll?: boolean;
};

export const COMPENSATION_TABS: CompensationTabDef[] = [
  {
    id: "payroll",
    label: "Payroll Run",
    shortLabel: "Payroll",
    description: "Prepare → HR approve → pay",
    path: "/compensation/payroll",
    icon: CircleDollarSign,
    nav: "payroll",
  },
  {
    id: "structures",
    label: "Pay Structures",
    shortLabel: "Structures",
    description: "Salary templates & overrides",
    path: "/compensation/structures",
    icon: Layers,
    nav: "payroll",
    requiresFullPayroll: true,
  },
  {
    id: "increments",
    label: "Increments",
    shortLabel: "Increments",
    description: "Raises & revisions",
    path: "/compensation/increments",
    icon: TrendingUp,
    nav: "increments",
  },
  {
    id: "benefits",
    label: "Medical & Benefits",
    shortLabel: "Benefits",
    description: "Claims & yearly limits",
    path: "/compensation/benefits",
    icon: HeartPulse,
    nav: "benefits",
  },
  {
    id: "loans",
    label: "Loans & Advances",
    shortLabel: "Loans",
    description: "Issues & recoveries",
    path: "/compensation/loans",
    icon: HandCoins,
    nav: "loans",
  },
];

export function canAccessCompensationTab(roleId: RoleId, tab: CompensationTabDef): boolean {
  if (tab.requiresFullPayroll) return canManage(roleId, "payroll");
  return canAccessNav(roleId, tab.nav);
}

export function getVisibleCompensationTabs(roleId: RoleId): CompensationTabDef[] {
  return COMPENSATION_TABS.filter((t) => canAccessCompensationTab(roleId, t));
}

export function resolveCompensationTab(
  roleId: RoleId,
  raw?: string | null
): CompensationTabDef | null {
  const visible = getVisibleCompensationTabs(roleId);
  if (visible.length === 0) return null;
  if (!raw) return visible[0];
  const match = visible.find((t) => t.id === raw);
  return match ?? visible[0];
}

/** Legacy paths → hub tab paths */
export const COMPENSATION_LEGACY_REDIRECTS: Record<string, string> = {
  "/payroll": "/compensation/payroll",
  "/payroll/pay-structures": "/compensation/structures",
  "/increments": "/compensation/increments",
  "/benefits": "/compensation/benefits",
  "/loans": "/compensation/loans",
};
