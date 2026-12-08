import * as React from "react";
import { Area, AreaChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import {
  FileText,
  TrendingUp,
  HandCoins,
  Receipt,
  ChevronRight,
  Lock,
} from "lucide-react";
import { AppLayout } from "../components/layout/AppLayout";
import { MobileQuickActionBar } from "../components/layout/MobileQuickActionBar";
import { Card, StatSummaryGrid } from "../components/ui/LayoutAddons";
import { PayslipModal } from "../components/payroll/PayslipModal";
import { FilterTabs, FinanceStatCard, StatusPill, useDbRefresh } from "../components/finance/FinanceUI";
import { useAuth } from "../context/AuthContext";
import { useCurrency } from "../lib/utils";
import { cn } from "@/src/lib/utils";
import { buildPayslipView, getMyPayslips } from "../lib/payslip";
import { findEmployee, getCurrentBaseSalary, getIncrements, getOwnEmployeeId, incrementPercent } from "../lib/finance";
import { getLoans, isActive, outstanding, periodKey, periodLabel, repaidTotal } from "../lib/loans";
import { money } from "../lib/payrollRun";

type Tab = "Payslips" | "Salary history" | "Loans";
const TABS: Tab[] = ["Payslips", "Salary history", "Loans"];

export default function MyPayPage() {
  const { user } = useAuth();
  const { format } = useCurrency();
  const ownId = getOwnEmployeeId(user?.roleId);
  const me = ownId ? findEmployee(ownId) : undefined;

  const payroll = useDbRefresh(() => (ownId ? getMyPayslips(ownId) : []));
  const increments = useDbRefresh(getIncrements);
  const loans = useDbRefresh(getLoans);
  const [tab, setTab] = React.useState<Tab>("Payslips");
  const [open, setOpen] = React.useState<any | null>(null);

  if (!ownId || !me) {
    return (
      <AppLayout title="My Pay" breadcrumbs={[{ label: "Dashboard", href: "/" }, { label: "My Pay" }]}>
        <p className="text-[13px] text-[#63716E]">No employee record is linked to your account.</p>
      </AppLayout>
    );
  }

  const latest = payroll[0];
  const latestView = latest ? buildPayslipView(latest) : null;
  const year = latest ? periodKey(latest.date).slice(0, 4) : "";
  const thisYear = payroll.filter((p) => periodKey(p.date).startsWith(year));
  const netYtd = thisYear.reduce((s, p) => s + money(p.total), 0);
  const chart = [...payroll]
    .reverse()
    .map((p) => ({ month: periodLabel(periodKey(p.date)).slice(0, 3) + " " + periodKey(p.date).slice(2, 4), net: money(p.total) }));

  const myIncrements = increments
    .filter((r) => r.employeeId === ownId && r.status !== "Pending")
    .sort((a, b) => (b.reviewedOn || "").localeCompare(a.reviewedOn || ""));
  const pendingMine = increments.filter((r) => r.employeeId === ownId && r.status === "Pending").length;
  const myLoans = loans.filter((l) => l.employeeId === ownId);

  return (
    <AppLayout title="My Pay" breadcrumbs={[{ label: "Dashboard", href: "/" }, { label: "My Pay" }]}>
      <div className="space-y-5">
        <div className="flex items-center gap-2 rounded-xl border border-[#EBECEB] bg-white px-3.5 py-2.5 text-xs text-[#63716E]">
          <Lock className="h-3.5 w-3.5 shrink-0 text-[#006B5F]" />
          Only you can see this page. Payslips appear here once the month's payroll has been paid.
        </div>

        <StatSummaryGrid pageId="myPay">
          <FinanceStatCard
            tone="sage"
            label={latestView ? `Last Net Pay (${latestView.periodLabel})` : "Last Net Pay"}
            value={latestView ? format(latestView.net) : "—"}
            unit="Net Pay"
            chip={latestView ? `Paid ${latestView.payDate}` : "No payslip yet"}
            highlight
          />
          <FinanceStatCard
            tone="teal"
            label={`Net Earned ${year || ""}`.trim()}
            value={format(netYtd)}
            unit="YTD"
            chip={`${thisYear.length} payslip(s) issued`}
          />
          <FinanceStatCard
            tone="forest"
            label="Current Base Salary"
            value={format(getCurrentBaseSalary(me))}
            unit="Monthly"
            chip={pendingMine ? `${pendingMine} increment pending` : me.type}
          />
          <FinanceStatCard
            tone="slate"
            label="Loan Balance"
            value={format(myLoans.reduce((s, l) => s + outstanding(l), 0))}
            unit="Remaining"
            chip={myLoans.some(isActive) ? "Recovered via payroll" : "No active loan"}
          />
        </StatSummaryGrid>

        <FilterTabs<Tab> tabs={TABS} value={tab} onChange={setTab} />

        {tab === "Payslips" && (
          <div className="grid grid-cols-1 xl:grid-cols-[minmax(0,1fr)_380px] gap-5">
            <Card className="p-4 border border-[#EBECEB] rounded-[16px] bg-white shadow-2xs min-w-0">
              <h3 className="font-display text-[16px] font-bold text-[#203430]">Net Pay by Month</h3>
              <p className="text-[11px] text-[#63716E] mb-3">Take-home pay on each paid payslip</p>
              {chart.length === 0 ? (
                <p className="text-[12px] text-[#63716E] py-16 text-center">No paid payslips yet.</p>
              ) : (
                <ResponsiveContainer width="100%" height={260}>
                  <AreaChart data={chart} margin={{ top: 8, right: 8, left: 0, bottom: 0 }}>
                    <defs>
                      <linearGradient id="netFill" x1="0" y1="0" x2="0" y2="1">
                        <stop offset="0%" stopColor="#35BFA3" stopOpacity={0.35} />
                        <stop offset="100%" stopColor="#35BFA3" stopOpacity={0} />
                      </linearGradient>
                    </defs>
                    <CartesianGrid vertical={false} stroke="#E5E6E6" />
                    <XAxis dataKey="month" tick={{ fontSize: 10, fill: "#63716E" }} axisLine={false} tickLine={false} />
                    <YAxis tick={{ fontSize: 10, fill: "#63716E" }} axisLine={false} tickLine={false} width={56} tickFormatter={(v: number) => format(v)} />
                    <Tooltip
                      formatter={(v) => [format(Number(v)), "Net pay"]}
                      contentStyle={{ borderRadius: 12, border: "1px solid #EBECEB", fontSize: 11 }}
                    />
                    <Area type="monotone" dataKey="net" stroke="#35BFA3" strokeWidth={2} fill="url(#netFill)" dot={{ r: 3, fill: "#35BFA3" }} />
                  </AreaChart>
                </ResponsiveContainer>
              )}
            </Card>

            <Card className="p-4 border border-[#EBECEB] rounded-[16px] bg-white shadow-2xs">
              <h3 className="font-display text-[16px] font-bold text-[#203430] mb-3">My Payslips</h3>
              {payroll.length === 0 ? (
                <p className="text-[12px] text-[#63716E] py-8 text-center">Your first payslip appears after payday.</p>
              ) : (
                <div className="space-y-2">
                  {payroll.map((p, i) => {
                    const k = periodKey(p.date);
                    return (
                      <button
                        key={`${p.id}-${k}`}
                        type="button"
                        onClick={() => setOpen(p)}
                        className={cn(
                          "w-full flex items-center gap-3 p-3 rounded-xl border text-left transition-colors cursor-pointer",
                          i === 0 ? "border-[#0E4D41]/40 bg-[#F8FAF9]" : "border-[#EBECEB] hover:bg-[#F8FAF9]"
                        )}
                      >
                        <div className="w-10 h-10 rounded-xl bg-[#F2F4F3] text-[#0E4D41] flex items-center justify-center shrink-0">
                          <FileText className="h-4 w-4" />
                        </div>
                        <div className="min-w-0 flex-1">
                          <p className="text-[13px] font-bold text-[#203430]">{periodLabel(k)}</p>
                          <p className="text-[10px] text-[#63716E] tabular-nums">
                            Gross {format(money(p.total) + money(p.deduct))} · Deductions {format(money(p.deduct))}
                          </p>
                        </div>
                        <div className="text-right shrink-0">
                          <p className="text-[14px] font-bold text-[#0E4D41] tabular-nums">{format(money(p.total))}</p>
                          <p className="text-[10px] text-[#0E4D41] font-semibold flex items-center justify-end gap-0.5">
                            View <ChevronRight className="h-3 w-3" />
                          </p>
                        </div>
                      </button>
                    );
                  })}
                </div>
              )}
            </Card>
          </div>
        )}

        {tab === "Salary history" && (
          <Card className="p-4 border border-[#EBECEB] rounded-[16px] bg-white shadow-2xs">
            <h3 className="font-display text-[16px] font-bold text-[#203430]">Salary Revisions</h3>
            <p className="text-[11px] text-[#63716E] mb-4">Increments decided by Finance, newest first</p>
            {myIncrements.length === 0 ? (
              <p className="text-[12px] text-[#63716E] py-8 text-center">No salary revisions yet.</p>
            ) : (
              <ol className="relative border-l-2 border-[#E4F2D3] ml-2 space-y-4">
                {myIncrements.map((r) => (
                  <li key={r.id} className="pl-5 relative">
                    <span
                      className={cn(
                        "absolute -left-[7px] top-1.5 h-3 w-3 rounded-full border-2 border-white",
                        r.status === "Approved" ? "bg-[#35BFA3]" : "bg-[#E63D4B]"
                      )}
                    />
                    <div className="flex flex-wrap items-center gap-2">
                      <p className="text-[13px] font-bold text-[#203430]">
                        {r.type} · {format(r.currentSalary)} → {format(r.proposedSalary)}
                      </p>
                      <StatusPill status={r.status} />
                    </div>
                    <p className="text-[11px] text-[#63716E]">
                      {r.status === "Approved" ? `+${incrementPercent(r).toFixed(1)}% from ${r.effectiveDate}` : "Not approved"} · decided{" "}
                      {r.reviewedOn}
                    </p>
                    {r.financeComment && <p className="text-[11px] text-[#203430] mt-0.5">{r.financeComment}</p>}
                  </li>
                ))}
              </ol>
            )}
          </Card>
        )}

        {tab === "Loans" && (
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
            {myLoans.length === 0 ? (
              <Card className="p-6 border border-[#EBECEB] rounded-[16px] bg-white shadow-2xs text-[12px] text-[#63716E]">
                You have no loans or salary advances.
              </Card>
            ) : (
              myLoans.map((l) => {
                const pct = l.principal ? Math.min(100, (repaidTotal(l) / l.principal) * 100) : 0;
                return (
                  <Card key={l.id} className="p-4 border border-[#EBECEB] rounded-[16px] bg-white shadow-2xs space-y-3">
                    <div className="flex items-center justify-between">
                      <div>
                        <p className="text-[14px] font-bold text-[#203430]">
                          {l.type} {l.id}
                        </p>
                        <p className="text-[11px] text-[#63716E]">Issued {l.issuedOn} · {format(l.installment)}/month</p>
                      </div>
                      <StatusPill status={isActive(l) ? "Active" : "Closed"} />
                    </div>
                    <div>
                      <div className="flex justify-between text-[11px] mb-1">
                        <span className="text-[#63716E]">Repaid {format(repaidTotal(l))} of {format(l.principal)}</span>
                        <span className="font-bold text-[#0E4D41]">{pct.toFixed(0)}%</span>
                      </div>
                      <div className="h-2 rounded-full bg-[#F7F7F7] overflow-hidden">
                        <div className="h-full rounded-full bg-[#35BFA3]" style={{ width: `${pct}%` }} />
                      </div>
                    </div>
                    <div className="flex items-center justify-between rounded-xl bg-[#F8FCF3] px-3 py-2">
                      <span className="text-[11px] text-[#63716E] flex items-center gap-1.5">
                        <Receipt className="h-3.5 w-3.5 text-[#35BFA3]" /> Outstanding
                      </span>
                      <span className="text-[14px] font-bold text-[#0E4D41]">{format(outstanding(l))}</span>
                    </div>
                  </Card>
                );
              })
            )}
          </div>
        )}
      </div>

      <PayslipModal isOpen={!!open} onClose={() => setOpen(null)} employee={open} />
      <MobileQuickActionBar
        actions={[
          {
            id: "mypay-payslips",
            label: "Payslips",
            icon: <FileText className="h-3.5 w-3.5" />,
            variant: tab === "Payslips" ? "forest" : "neutral",
            onClick: () => setTab("Payslips"),
          },
          {
            id: "mypay-history",
            label: "Salary",
            icon: <TrendingUp className="h-3.5 w-3.5" />,
            variant: tab === "Salary history" ? "forest" : "neutral",
            onClick: () => setTab("Salary history"),
          },
          {
            id: "mypay-loans",
            label: "Loans",
            icon: <HandCoins className="h-3.5 w-3.5" />,
            variant: tab === "Loans" ? "forest" : "neutral",
            onClick: () => setTab("Loans"),
          },
        ]}
      />
    </AppLayout>
  );
}
