import * as React from "react";
import { formatDate } from "../lib/dates";
import { Search, ScrollText, Download, Lock } from "lucide-react";
import { AppLayout } from "../components/layout/AppLayout";
import { MobileQuickActionBar } from "../components/layout/MobileQuickActionBar";
import { Card } from "../components/ui/LayoutAddons";
import { MobileCardon } from "../components/ui/MobileCardon";
import { useAuth } from "../context/AuthContext";
import { useCurrency } from "../lib/utils";
import { cn } from "@/src/lib/utils";
import { type AuditModule, getAuditLog } from "../lib/audit";
import { downloadCSV } from "../lib/payrollRun";
import { FilterTabs, tableHead, thCell, useDbRefresh } from "../components/finance/FinanceUI";

type Tab = "All" | AuditModule;
const TABS: Tab[] = ["All", "Payroll", "Increments", "Compensation", "Medical", "Loans", "Reports", "Access"];

export default function AuditLogPage() {
  const { canView } = useAuth();
  // System admin owns audit logs but has no salary access — amounts stay hidden
  const showAmounts = canView("payroll");
  const { format } = useCurrency();
  const log = useDbRefresh(getAuditLog);
  const [tab, setTab] = React.useState<Tab>("All");
  const [query, setQuery] = React.useState("");

  const counts = TABS.reduce(
    (acc, t) => ({ ...acc, [t]: t === "All" ? log.length : log.filter((e) => e.module === t).length }),
    {} as Record<Tab, number>
  );
  const rows = log.filter((e) => {
    if (tab !== "All" && e.module !== tab) return false;
    if (!query.trim()) return true;
    const q = query.toLowerCase();
    return [e.actor, e.action, e.target, e.note || ""].some((s) => s.toLowerCase().includes(q));
  });

  const exportCsv = () =>
    downloadCSV(`audit_log_${new Date().toISOString().slice(0, 10)}.csv`, [
      ["Time", "Actor", "Role", "Module", "Action", "Target", ...(showAmounts ? ["Amount"] : []), "Note"],
      ...rows.map((e) => [
        new Date(e.at).toLocaleString("en-GB"),
        e.actor,
        e.actorRole,
        e.module,
        e.action,
        e.target,
        ...(showAmounts ? [e.amount ?? ""] : []),
        // Notes can mention salaries, so they follow the same rule as amounts
        showAmounts ? e.note || "" : "",
      ]),
    ]);

  return (
    <AppLayout title="Audit Log" breadcrumbs={[{ label: "Dashboard", href: "/" }, { label: "Audit Log" }]}>
      <div className="space-y-5">
        {!showAmounts && (
          <div className="flex items-center gap-2 rounded-xl border border-[#EBECEB] bg-white px-3.5 py-2.5 text-xs text-[#63716E]">
            <Lock className="h-3.5 w-3.5 shrink-0" />
            Amounts are hidden for your role (no salary data access).
          </div>
        )}
        <Card className="p-4 border border-[#EBECEB] rounded-[16px] bg-white shadow-2xs">
          <div className="flex flex-col gap-3 mb-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
              <div>
                <h3 className="font-display text-[16px] font-bold text-[#203430]">Finance Activity</h3>
                <p className="text-[11px] text-[#63716E]">
                  Every approval, rejection, payroll step and export — immutable log.
                </p>
              </div>
              <button
                type="button"
                onClick={exportCsv}
                disabled={rows.length === 0}
                className="hidden sm:inline-flex h-9 px-4 rounded-xl text-xs font-bold text-white bg-[#0E4D41] hover:bg-[#0B3C32] cursor-pointer disabled:opacity-50 items-center gap-1.5 shrink-0 shadow-xs transition-colors"
              >
                <Download className="h-3.5 w-3.5" /> Export CSV
              </button>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <FilterTabs<Tab> tabs={TABS} value={tab} onChange={setTab} counts={counts} />
              <div className="relative w-full sm:w-auto">
                <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-[#A4ACAB]" />
                <input
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                  placeholder="Search person, action, record"
                  className="h-9 w-full sm:w-60 pl-8 pr-3 bg-[#F7F9F8] border border-[#EBECEB] rounded-xl text-xs text-[#203430] outline-none focus:border-[#0E4D41]"
                />
              </div>
            </div>
          </div>

          {/* Mobile Finance Audit Cardons (< sm) */}
          <div className="sm:hidden space-y-2.5">
            {rows.length === 0 ? (
              <div className="px-4 py-10 text-center rounded-2xl border border-[#EBECEB] bg-[#F8FAF9]">
                <div className="h-10 w-10 bg-white border border-[#EBECEB] rounded-full flex items-center justify-center text-[#A4ACAB] mx-auto mb-2">
                  <ScrollText className="h-5 w-5" />
                </div>
                <p className="text-[13px] font-bold text-[#203430]">
                  {log.length > 0 ? "No matching activity" : "No activity recorded yet"}
                </p>
                <p className="text-[11px] text-[#63716E] mt-0.5">
                  {log.length > 0
                    ? "Try adjusting your search or selected module."
                    : "Approvals, payroll steps and exports appear here as they happen."}
                </p>
                {(query.trim() || tab !== "All") && (
                  <button
                    type="button"
                    onClick={() => {
                      setQuery("");
                      setTab("All");
                    }}
                    className="mt-3 h-8 px-3.5 rounded-lg bg-white border border-[#DCE2E0] text-xs font-bold text-[#203430] hover:bg-[#F7F9F8] cursor-pointer"
                  >
                    Reset Filters
                  </button>
                )}
              </div>
            ) : (
              rows.map((e) => (
                <MobileCardon
                  key={`mob-${e.id}`}
                  title={e.action}
                  subtitle={`${e.actor} (${e.actorRole})`}
                  badge={
                    <span className="px-2 py-0.5 rounded-full bg-[#E4F2D3] text-[10px] font-bold text-[#0E4D41] whitespace-nowrap">
                      {e.module}
                    </span>
                  }
                  summarySlot={
                    <div className="flex items-center justify-between gap-2 text-[11px] text-[#63716E]">
                      <span className="truncate font-medium text-[#203430]">{e.target}</span>
                      <span className="shrink-0 text-[10px]">
                        {formatDate(new Date(e.at))} ·{" "}
                        {new Date(e.at).toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit" })}
                      </span>
                    </div>
                  }
                  specs={[
                    { label: "Actor", value: `${e.actor} (${e.actorRole})`, fullWidth: true },
                    { label: "Module", value: e.module },
                    { label: "Record", value: e.target },
                    ...(showAmounts
                      ? [{ label: "Amount", value: e.amount !== undefined ? format(e.amount) : "—" }]
                      : []),
                    { label: "Date", value: formatDate(new Date(e.at)) },
                  ]}
                  note={showAmounts && e.note ? e.note : undefined}
                />
              ))
            )}
          </div>

          <div className="hidden sm:block overflow-x-auto">
            <table className="w-full text-left border-collapse min-w-[760px]">
              <thead className={tableHead}>
                <tr className="border-b border-[#EBECEB]">
                  <th className={thCell}>When</th>
                  <th className={thCell}>Who</th>
                  <th className={thCell}>Action</th>
                  <th className={thCell}>Record</th>
                  {showAmounts && <th className={thCell}>Amount</th>}
                  <th className={thCell}>Note</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E5E6E6] text-[11px]">
                {rows.length === 0 ? (
                  <tr>
                    <td colSpan={showAmounts ? 6 : 5} className="px-6 py-14 text-center">
                      <div className="flex flex-col items-center gap-2">
                        <div className="h-10 w-10 bg-[#F7F7F7] border border-[#EBECEB] rounded-full flex items-center justify-center text-[#A4ACAB]">
                          <ScrollText className="h-5 w-5" />
                        </div>
                        <p className="text-[13px] font-bold text-[#203430]">No activity recorded yet</p>
                        <p className="text-[11px] text-[#63716E]">Approvals, payroll steps and exports appear here as they happen.</p>
                      </div>
                    </td>
                  </tr>
                ) : (
                  rows.map((e) => (
                    <tr key={e.id} className="hover:bg-[#F8FAF9] transition-colors align-top">
                      <td className="px-4 py-3 whitespace-nowrap text-[#63716E] tabular-nums">
                        {formatDate(new Date(e.at))}
                        <p className="text-[10px] text-[#A4ACAB] tabular-nums">
                          {new Date(e.at).toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit" })}
                        </p>
                      </td>
                      <td className="px-4 py-3 whitespace-nowrap">
                        <p className="font-semibold text-[#203430]">{e.actor}</p>
                        <p className="text-[10px] text-[#A4ACAB]">{e.actorRole}</p>
                      </td>
                      <td className="px-4 py-3">
                        <span className="px-2 py-0.5 rounded-full bg-[#E4F2D3] text-[10px] font-bold text-[#0E4D41] mr-1.5">
                          {e.module}
                        </span>
                        <span className="text-[#203430]">{e.action}</span>
                      </td>
                      <td className="px-4 py-3 text-[#203430]">{e.target}</td>
                      {showAmounts && (
                        <td className={cn("px-4 py-3 whitespace-nowrap tabular-nums", e.amount !== undefined ? "font-bold text-[#0E4D41]" : "text-[#A4ACAB]")}>
                          {e.amount !== undefined ? format(e.amount) : "—"}
                        </td>
                      )}
                      <td className="px-4 py-3 text-[#63716E] max-w-[260px]">{showAmounts ? e.note || "—" : "—"}</td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </Card>
      </div>
      <MobileQuickActionBar
        actions={[
          {
            id: "audit-export",
            label: "Export CSV",
            icon: <Download className="h-3.5 w-3.5" />,
            variant: "forest",
            onClick: exportCsv,
          },
          {
            id: "audit-payroll",
            label: tab === "Payroll" ? "Show All" : "Payroll Only",
            variant: "neutral",
            onClick: () => setTab(tab === "Payroll" ? "All" : "Payroll"),
          },
        ]}
      />
    </AppLayout>
  );
}
