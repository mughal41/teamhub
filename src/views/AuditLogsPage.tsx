import * as React from "react";
import { useQuery } from "@tanstack/react-query";
import { AppLayout } from "../components/layout/AppLayout";
import { MobileQuickActionBar } from "../components/layout/MobileQuickActionBar";
import { StyledSelectDropdown } from "../components/admin/AdminSelectDropdowns";
import { cn } from "@/src/lib/utils";
import { useAuth } from "../context/AuthContext";
import { apiRequest, ApiError } from "../api/client";
import { queryKeys } from "../api/queryKeys";
import type { components } from "../api/generated";
import {
  AuditCategory,
  AuditLogEntry,
  AuditSeverity,
  exportAuditLogsCsv,
  getAuditLogs,
} from "../lib/auditLog";
import {
  Archive,
  Download,
  FileClock,
  Lock,
  RotateCcw,
  Search,
  ShieldAlert,
  ShieldCheck,
} from "lucide-react";
import { useNavigate } from "react-router-dom";
import { MobileCardon } from "../components/ui/MobileCardon";
import { StatSummaryCard, StatSummaryGrid } from "../components/ui/LayoutAddons";

const CATEGORY_OPTIONS: { id: "all" | AuditCategory; label: string }[] = [
  { id: "all", label: "All Activity" },
  { id: "roles", label: "Roles & Teams" },
  { id: "archive", label: "Account Status" },
  { id: "security", label: "Security & Sign-In" },
  { id: "system", label: "Settings" },
  { id: "payroll", label: "Payroll" },
  { id: "leave", label: "Time Off" },
  { id: "attendance", label: "Attendance" },
  { id: "employees", label: "Staff Directory" },
];

const IMPACT_LABELS: Record<AuditSeverity, string> = {
  info: "Normal",
  warning: "Medium",
  critical: "High",
};

const CATEGORY_LABELS: Record<AuditCategory, string> = {
  roles: "Roles & Teams",
  archive: "Account Status",
  security: "Security & Sign-In",
  system: "Settings",
  payroll: "Payroll",
  leave: "Time Off",
  attendance: "Attendance",
  employees: "Staff Directory",
};

type AdminAuditListResponse = components["schemas"]["AdminAuditListResponse"];

export default function AuditLogsPage() {
  const navigate = useNavigate();
  const { user, isApiMode, activeOrgId } = useAuth();
  const [cursor, setCursor] = React.useState<string | undefined>(undefined);
  const [demoLogs, setDemoLogs] = React.useState<AuditLogEntry[]>(() =>
    isApiMode ? [] : getAuditLogs()
  );
  const [search, setSearch] = React.useState("");
  const [category, setCategory] = React.useState<"all" | AuditCategory>("all");
  const [severity, setSeverity] = React.useState<"all" | AuditSeverity>("all");
  const [toastMsg, setToastMsg] = React.useState<string | null>(null);

  const auditQuery = useQuery({
    queryKey:
      isApiMode && activeOrgId && user?.id
        ? queryKeys.adminAudit(activeOrgId, user.id, cursor)
        : ["disabled", "audit"],
    enabled: Boolean(isApiMode && activeOrgId && user?.id),
    queryFn: async () => {
      const params = new URLSearchParams({ limit: "50" });
      if (cursor) params.set("cursor", cursor);
      return apiRequest<AdminAuditListResponse>(
        `/orgs/${activeOrgId}/audit/events?${params.toString()}`
      );
    },
  });

  React.useEffect(() => {
    if (isApiMode) return;
    const syncLogs = () => setDemoLogs(getAuditLogs());
    window.addEventListener("db_updated", syncLogs);
    window.addEventListener("storage", syncLogs);
    return () => {
      window.removeEventListener("db_updated", syncLogs);
      window.removeEventListener("storage", syncLogs);
    };
  }, [isApiMode]);

  const logs: AuditLogEntry[] = React.useMemo(() => {
    if (!isApiMode) return demoLogs;
    return (auditQuery.data?.items ?? []).map((item) => ({
      id: item.id,
      timestamp: item.created_at,
      actor: item.actor_membership_id || item.actor_user_id || "System",
      actorRole: item.effective_capability,
      category: item.classification === "security" ? "security" : "roles",
      action: item.action,
      target: `${item.resource_type}:${item.resource_id}`,
      details: JSON.stringify(item.safe_changes),
      severity: item.classification === "security" ? "warning" : "info",
    }));
  }, [isApiMode, demoLogs, auditQuery.data]);

  const filteredLogs = React.useMemo(() => {
    const q = search.trim().toLowerCase();
    return logs.filter((item) => {
      if (category !== "all" && item.category !== category) return false;
      if (severity !== "all" && item.severity !== severity) return false;
      if (!q) return true;
      return (
        item.id.toLowerCase().includes(q) ||
        item.actor.toLowerCase().includes(q) ||
        item.actorRole.toLowerCase().includes(q) ||
        item.action.toLowerCase().includes(q) ||
        item.target.toLowerCase().includes(q) ||
        item.details.toLowerCase().includes(q)
      );
    });
  }, [logs, search, category, severity]);

  const roleSecurityCount = React.useMemo(
    () =>
      logs.filter(
        (l) => l.category === "roles" || l.category === "security" || l.category === "system"
      ).length,
    [logs]
  );
  const archiveCount = React.useMemo(
    () => logs.filter((l) => l.category === "archive").length,
    [logs]
  );
  const criticalCount = React.useMemo(
    () => logs.filter((l) => l.severity === "critical").length,
    [logs]
  );

  const handleExport = () => {
    exportAuditLogsCsv(filteredLogs);
    setToastMsg(`Downloaded ${filteredLogs.length} activity records to CSV.`);
    window.setTimeout(() => setToastMsg(null), 3000);
  };

  return (
    <AppLayout
      title="Activity History"
      breadcrumbs={[{ label: "Admin Home", href: "/" }, { label: "Activity History" }]}
    >
      <div className="mx-auto w-full max-w-[1440px] space-y-5 pb-20 lg:pb-8">
        {/* Header Card */}
        <section className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 bg-white rounded-[16px] border border-slate-100 p-4 sm:p-5 shadow-2xs">
          <div>
            <h1 className="text-lg sm:text-xl font-bold text-[#203430] flex items-center gap-2">
              <FileClock className="h-5 w-5 text-[#28C2A9]" />
              <span>System Activity History</span>
            </h1>
            <p className="text-xs sm:text-sm text-[#63716E] mt-0.5">
              Complete record of role changes, team updates, account status changes, and sign-in
              settings.
            </p>
          </div>

          <button
            type="button"
            onClick={handleExport}
            className="hidden sm:inline-flex h-10 px-4 rounded-xl bg-[#0E4D41] hover:bg-[#0B3C32] text-white text-xs font-bold items-center justify-center gap-2 transition-colors cursor-pointer shrink-0"
          >
            <Download className="h-4 w-4 text-white/90" />
            <span>Download CSV ({filteredLogs.length})</span>
          </button>
        </section>

        {/* Summary KPI Strip */}
        <StatSummaryGrid pageId="auditLogs" className="gap-3 sm:gap-4">
          <StatSummaryCard
            tone="sage"
            label="Total Activity"
            value={logs.length}
            unit="Events"
            summary="Recorded system & HR actions"
          />
          <StatSummaryCard
            tone="teal"
            label="Roles & Security"
            value={roleSecurityCount}
            unit="Events"
            summary="Permission & access updates"
          />
          <StatSummaryCard
            tone="forest"
            label="Account Status Changes"
            value={archiveCount}
            unit="Events"
            summary="Activation & archival events"
          />
          <StatSummaryCard
            tone="slate"
            label="High-Impact Changes"
            value={criticalCount}
            unit="Critical"
            summary="High-severity audit records"
          />
        </StatSummaryGrid>

        {/* Filter Bar */}
        <section className="bg-white rounded-[16px] border border-slate-100 p-4 shadow-2xs space-y-3">
          <div className="flex flex-col md:flex-row gap-3">
            <div className="relative flex-1">
              <Search className="h-4 w-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search person, staff name, action, or details..."
                className="w-full h-10 pl-9 pr-3 rounded-xl bg-[#F8F9F8] border border-slate-100 text-xs text-[#203430] focus:outline-none focus:border-[#28C2A9] focus:bg-white"
              />
            </div>

            <div className="flex items-center gap-2">
              <StyledSelectDropdown
                value={severity}
                onChange={(val) => setSeverity(val as "all" | AuditSeverity)}
                ariaLabel="Filter by impact level"
                size="md"
                minMenuWidth={185}
                className="min-w-[165px]"
                options={[
                  { value: "all", label: "All Impact Levels" },
                  { value: "info", label: "Normal" },
                  { value: "warning", label: "Medium" },
                  { value: "critical", label: "High" },
                ]}
              />

              {(search || category !== "all" || severity !== "all") && (
                <button
                  type="button"
                  onClick={() => {
                    setSearch("");
                    setCategory("all");
                    setSeverity("all");
                  }}
                  className="h-10 px-3 rounded-xl bg-white border border-[#DCE2E0] hover:bg-[#F7F9F8] text-[#203430] text-xs font-semibold inline-flex items-center gap-1 cursor-pointer shrink-0"
                >
                  <RotateCcw className="h-3.5 w-3.5" />
                  <span>Reset</span>
                </button>
              )}
            </div>
          </div>

          <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar pb-0.5 bg-[#F2F4F3] p-1 rounded-xl">
            {CATEGORY_OPTIONS.map((opt) => (
              <button
                key={opt.id}
                type="button"
                onClick={() => setCategory(opt.id)}
                className={cn(
                  "px-3 py-1.5 rounded-lg text-xs font-semibold whitespace-nowrap transition-all cursor-pointer",
                  category === opt.id
                    ? "bg-white text-[#0E4D41] font-bold shadow-xs"
                    : "bg-transparent text-[#63716E] hover:text-[#203430]"
                )}
              >
                {opt.label}
              </button>
            ))}
          </div>
        </section>

        {/* Audit Events Table / Mobile Cardons */}
        {isApiMode && auditQuery.isLoading && (
          <div className="bg-white rounded-[16px] border border-slate-100 p-6 text-xs text-[#63716E] font-medium">
            Loading administrative audit events...
          </div>
        )}
        {isApiMode && auditQuery.isError && (
          <div className="bg-red-50 rounded-[16px] border border-red-200 p-4 flex items-center justify-between gap-3 text-xs text-[#B42318] font-medium">
            <span>
              {auditQuery.error instanceof ApiError
                ? auditQuery.error.message
                : "Failed to load audit events."}
            </span>
            <button
              type="button"
              onClick={() => void auditQuery.refetch()}
              className="px-3 py-1.5 rounded-lg bg-white border border-red-200 font-semibold cursor-pointer"
            >
              Retry
            </button>
          </div>
        )}
        <section className="bg-white rounded-[16px] border border-slate-100 shadow-2xs overflow-hidden">
          <div className="md:hidden p-3 space-y-2.5 bg-[#FAFBFA]">
            {filteredLogs.length === 0 ? (
              <div className="p-10 text-center space-y-2.5 bg-white rounded-2xl border border-dashed border-[#DCE2E0]">
                <FileClock className="h-6 w-6 text-[#63716E] mx-auto" />
                <p className="text-xs font-bold text-[#203430]">No activity records found</p>
                <p className="text-[11px] text-[#63716E]">
                  No activity matches your current search or filters.
                </p>
                {(search || category !== "all" || severity !== "all") && (
                  <button
                    type="button"
                    onClick={() => {
                      setSearch("");
                      setCategory("all");
                      setSeverity("all");
                    }}
                    className="h-8 px-3 rounded-xl bg-white border border-[#DCE2E0] text-[#203430] text-[11px] font-semibold cursor-pointer"
                  >
                    Reset Filters
                  </button>
                )}
              </div>
            ) : (
              filteredLogs.map((entry) => (
                <MobileCardon
                  key={`m-${entry.id}`}
                  defaultExpanded={false}
                  title={entry.action}
                  subtitle={`${entry.actor} · ${entry.timestamp}`}
                  badge={
                    <span
                      className={cn(
                        "inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-semibold shrink-0",
                        entry.severity === "critical"
                          ? "bg-[#0E4D41] text-white"
                          : entry.severity === "warning"
                          ? "bg-[#FFF8E7] text-[#8C6400]"
                          : "bg-[#F2F4F3] text-[#63716E]"
                      )}
                    >
                      {IMPACT_LABELS[entry.severity]}
                    </span>
                  }
                  summarySlot={
                    <div className="flex items-center justify-between gap-2 text-[11px] text-[#63716E]">
                      <span className="font-medium text-[#0E4D41]">
                        {CATEGORY_LABELS[entry.category] || entry.category}
                      </span>
                      <span className="truncate max-w-[160px]">{entry.target}</span>
                    </div>
                  }
                  specs={[
                    { label: "Event ID", value: entry.id },
                    { label: "Actor Role", value: entry.actorRole },
                    { label: "Category", value: CATEGORY_LABELS[entry.category] || entry.category },
                    { label: "Target", value: entry.target },
                  ]}
                  note={entry.details}
                />
              ))
            )}
          </div>

          <div className="hidden md:block overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="bg-[#F8F9F8] text-[11px] font-semibold text-[#63716E] border-b border-slate-100">
                  <th className="py-3.5 pl-5 pr-3">ID</th>
                  <th className="py-3.5 px-3">Time</th>
                  <th className="py-3.5 px-3">Changed By</th>
                  <th className="py-3.5 px-3">Area</th>
                  <th className="py-3.5 px-3">What Changed</th>
                  <th className="py-3.5 px-3">Person / Item</th>
                  <th className="py-3.5 pl-3 pr-5 text-right">Impact</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filteredLogs.length === 0 ? (
                  <tr>
                    <td colSpan={7} className="py-12 text-center">
                      <div className="flex flex-col items-center justify-center space-y-2">
                        <FileClock className="h-6 w-6 text-[#63716E]" />
                        <p className="text-xs font-bold text-[#203430]">No activity records found</p>
                        <p className="text-[11px] text-[#63716E]">
                          No activity matches your current filters.
                        </p>
                      </div>
                    </td>
                  </tr>
                ) : (
                  filteredLogs.map((entry) => (
                    <tr key={entry.id} className="hover:bg-[#FAFCF9] transition-colors align-top">
                      <td className="py-3.5 pl-5 pr-3 font-mono text-[11px] font-semibold text-[#0E4D41] whitespace-nowrap">
                        {entry.id}
                      </td>
                      <td className="py-3.5 px-3 text-[#63716E] whitespace-nowrap">
                        {entry.timestamp}
                      </td>
                      <td className="py-3.5 px-3 whitespace-nowrap">
                        <p className="font-bold text-[#203430]">{entry.actor}</p>
                        <p className="text-[10.5px] text-[#63716E]">{entry.actorRole}</p>
                      </td>
                      <td className="py-3.5 px-3 whitespace-nowrap">
                        <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-md bg-[#E4F2D3] text-[#0E4D41] text-[10.5px] font-bold">
                          {CATEGORY_LABELS[entry.category] || entry.category}
                        </span>
                      </td>
                      <td className="py-3.5 px-3 max-w-md">
                        <p className="font-bold text-[#203430]">{entry.action}</p>
                        <p className="text-[11px] text-[#63716E] mt-0.5 leading-relaxed">
                          {entry.details}
                        </p>
                      </td>
                      <td className="py-3.5 px-3 font-medium text-[#203430] whitespace-nowrap">
                        {entry.target}
                      </td>
                      <td className="py-3.5 pl-3 pr-5 text-right whitespace-nowrap">
                        <span
                          className={cn(
                            "inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[10.5px] font-bold",
                            entry.severity === "critical"
                              ? "bg-[#0E4D41] text-white"
                              : entry.severity === "warning"
                              ? "bg-[#28C2A9]/15 text-[#0E4D41]"
                              : "bg-slate-100 text-[#63716E]"
                          )}
                        >
                          {entry.severity === "critical" ? (
                            <ShieldAlert className="h-3 w-3" />
                          ) : (
                            <ShieldCheck className="h-3 w-3" />
                          )}
                          {IMPACT_LABELS[entry.severity]}
                        </span>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </section>
        {isApiMode && (auditQuery.data?.next_cursor || cursor) && (
          <div className="flex justify-end gap-2">
            {cursor && (
              <button
                type="button"
                onClick={() => setCursor(undefined)}
                className="h-9 px-3.5 rounded-xl bg-white border border-[#DCE2E0] text-xs font-semibold text-[#203430] cursor-pointer"
              >
                Newest Page
              </button>
            )}
            {auditQuery.data?.next_cursor && (
              <button
                type="button"
                onClick={() => setCursor(auditQuery.data?.next_cursor ?? undefined)}
                className="h-9 px-3.5 rounded-xl bg-[#0E4D41] text-white text-xs font-semibold cursor-pointer"
              >
                Next Page
              </button>
            )}
          </div>
        )}
      </div>

      {toastMsg && (
        <div className="fixed bottom-16 sm:bottom-6 right-4 z-[1500] bg-[#203430] text-white px-4 py-2.5 rounded-xl shadow-xl text-xs font-bold">
          {toastMsg}
        </div>
      )}

      <MobileQuickActionBar
        actions={[
          {
            id: "audit-export",
            label: "Download CSV",
            icon: <Download className="h-3.5 w-3.5" />,
            variant: "forest",
            onClick: handleExport,
          },
          {
            id: "audit-roles",
            label: "Roles & Teams",
            icon: <Lock className="h-3.5 w-3.5" />,
            variant: "neutral",
            onClick: () => navigate("/settings/roles"),
          },
          {
            id: "audit-archive-filter",
            label: "Account Status",
            icon: <Archive className="h-3.5 w-3.5" />,
            variant: "neutral",
            onClick: () => setCategory(category === "archive" ? "all" : "archive"),
          },
        ]}
      />
    </AppLayout>
  );
}
