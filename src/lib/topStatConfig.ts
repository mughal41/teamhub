import * as React from "react";

export type TopStatVariant = "header-band" | "classic";
export type TopStatTone = "sage" | "teal" | "forest" | "slate";

export type TopStatPageId =
  | "dashboard"
  | "teamLeadDashboard"
  | "seniorDashboard"
  | "employeeDashboard"
  | "systemAdminDashboard"
  | "financeDashboard"
  | "calendar"
  | "leaveManagement"
  | "payroll"
  | "payStructures"
  | "loans"
  | "medicalBenefits"
  | "increments"
  | "myPay"
  | "financeReports"
  | "auditLogs"
  | "batchOnboarding"
  | "employeeList"
  | "recruitment";

/**
 * Global default style for top KPI summary bars across pages.
 * Change to "classic" to revert every page at once.
 */
export const DEFAULT_TOP_STAT_VARIANT: TopStatVariant = "header-band";

/**
 * Per-page reversible overrides.
 * Flip any individual page to "classic" to revert only that page.
 */
export const TOP_STAT_PAGE_VARIANTS: Record<TopStatPageId, TopStatVariant> = {
  dashboard: "header-band",
  teamLeadDashboard: "header-band",
  seniorDashboard: "header-band",
  employeeDashboard: "header-band",
  systemAdminDashboard: "header-band",
  financeDashboard: "header-band",
  calendar: "header-band",
  leaveManagement: "header-band",
  payroll: "header-band",
  payStructures: "header-band",
  loans: "header-band",
  medicalBenefits: "header-band",
  increments: "header-band",
  myPay: "header-band",
  financeReports: "header-band",
  auditLogs: "header-band",
  batchOnboarding: "header-band",
  employeeList: "header-band",
  recruitment: "header-band",
};

export const TOP_STAT_TONE_SEQUENCE: TopStatTone[] = [
  "sage",
  "teal",
  "forest",
  "slate",
];

export const TOP_STAT_STORAGE_KEY = "teamhub_top_stat_variants";
export const TOP_STAT_UPDATED_EVENT = "teamhub_top_stat_variants_updated";

export interface RuntimeTopStatOverrides {
  global?: TopStatVariant;
  pages?: Partial<Record<TopStatPageId, TopStatVariant>>;
}

export function readRuntimeTopStatOverrides(): RuntimeTopStatOverrides {
  if (typeof window === "undefined") return {};
  try {
    const raw = localStorage.getItem(TOP_STAT_STORAGE_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === "object" ? parsed : {};
  } catch {
    return {};
  }
}

export function resolveTopStatVariant(
  pageId?: TopStatPageId,
  explicitVariant?: TopStatVariant
): TopStatVariant {
  if (explicitVariant) return explicitVariant;
  const runtime = readRuntimeTopStatOverrides();
  if (pageId && runtime.pages?.[pageId]) {
    return runtime.pages[pageId] as TopStatVariant;
  }
  if (runtime.global) {
    return runtime.global;
  }
  if (pageId && TOP_STAT_PAGE_VARIANTS[pageId]) {
    return TOP_STAT_PAGE_VARIANTS[pageId];
  }
  return DEFAULT_TOP_STAT_VARIANT;
}

export function setRuntimeGlobalTopStatVariant(variant: TopStatVariant | null) {
  if (typeof window === "undefined") return;
  const current = readRuntimeTopStatOverrides();
  const next: RuntimeTopStatOverrides = { ...current };
  if (variant) {
    next.global = variant;
  } else {
    delete next.global;
  }
  if (!next.global && (!next.pages || Object.keys(next.pages).length === 0)) {
    localStorage.removeItem(TOP_STAT_STORAGE_KEY);
  } else {
    localStorage.setItem(TOP_STAT_STORAGE_KEY, JSON.stringify(next));
  }
  window.dispatchEvent(new Event(TOP_STAT_UPDATED_EVENT));
}

export function setRuntimePageTopStatVariant(
  pageId: TopStatPageId,
  variant: TopStatVariant | null
) {
  if (typeof window === "undefined") return;
  const current = readRuntimeTopStatOverrides();
  const nextPages = { ...(current.pages || {}) };
  if (variant) {
    nextPages[pageId] = variant;
  } else {
    delete nextPages[pageId];
  }
  const next: RuntimeTopStatOverrides = {
    ...current,
    pages: Object.keys(nextPages).length > 0 ? nextPages : undefined,
  };
  if (!next.global && !next.pages) {
    localStorage.removeItem(TOP_STAT_STORAGE_KEY);
  } else {
    localStorage.setItem(TOP_STAT_STORAGE_KEY, JSON.stringify(next));
  }
  window.dispatchEvent(new Event(TOP_STAT_UPDATED_EVENT));
}

export function resetRuntimeTopStatVariants() {
  if (typeof window === "undefined") return;
  localStorage.removeItem(TOP_STAT_STORAGE_KEY);
  window.dispatchEvent(new Event(TOP_STAT_UPDATED_EVENT));
}

export function useTopStatVariant(
  pageId?: TopStatPageId,
  explicitVariant?: TopStatVariant
): TopStatVariant {
  const [variant, setVariant] = React.useState<TopStatVariant>(() =>
    resolveTopStatVariant(pageId, explicitVariant)
  );

  React.useEffect(() => {
    const sync = () => setVariant(resolveTopStatVariant(pageId, explicitVariant));
    sync();
    window.addEventListener(TOP_STAT_UPDATED_EVENT, sync);
    window.addEventListener("storage", sync);
    return () => {
      window.removeEventListener(TOP_STAT_UPDATED_EVENT, sync);
      window.removeEventListener("storage", sync);
    };
  }, [pageId, explicitVariant]);

  return variant;
}
