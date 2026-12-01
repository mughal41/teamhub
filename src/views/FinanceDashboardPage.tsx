import * as React from "react";
import { Link } from "react-router-dom";
import {
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import {
  CircleDollarSign,
  ClipboardCheck,
  HeartPulse,
  TrendingUp,
  Wallet,
  Layers,
  UserCheck,
  ChevronRight,
  CheckCircle2,
  Circle,
} from "lucide-react";
import { AppLayout } from "../components/layout/AppLayout";
import { Card } from "../components/ui/LayoutAddons";
import { RoleScopeBanner } from "../components/auth/RoleScopeBanner";
import { useAuth } from "../context/AuthContext";
import { useCurrency } from "../lib/utils";
import { cn } from "@/src/lib/utils";
import {
  CURRENT_CYCLE,
  getEmployees,
  getIncrements,
  getMedicalClaims,
  getMedicalLimit,
  getMedicalUsed,
  getPayrollSummary,
  incrementPercent,
} from "../lib/finance";
import {
  EmployeeCell,
  FinanceStatCard,
  StatusPill,
  useDbRefresh,
} from "../components/finance/FinanceUI";

function greeting() {
  const h = new Date().getHours();
  return h < 12 ? "Good Morning" : h < 17 ? "Good Afternoon" : "Good Evening";
}

export default function FinanceDashboardPage() {
  const { user, canView } = useAuth();
  const { format } = useCurrency();

  const payroll = useDbRefresh(getPayrollSummary);
  const increments = useDbRefresh(getIncrements);
  const claims = useDbRefresh(getMedicalClaims);
  const employees = useDbRefresh(getEmployees);
  const empById = React.useMemo(() => new Map(employees.map((e) => [e.id, e])), [employees]);

  const pendingInc = increments.filter((r) => r.status === "Pending");
  const pendingClaims = claims.filter((c) => c.status === "Pending");
  const toPay = claims.filter((c) => c.status === "Approved");
  const medLimit = employees.reduce((s, e) => s + getMedicalLimit(e.type), 0);
  const medUsed = employees.reduce((s, e) => s + getMedicalUsed(e.id, claims), 0);
  const payrollDone = payroll.notProcessed === 0 && payroll.pending === 0;

  const responsibilities = [
    {
      title: `Run ${CURRENT_CYCLE} payroll`,
      detail: payrollDone
        ? `All ${payroll.headcount} employees paid`
        : `${payroll.paid} paid · ${payroll.pending} pending · ${payroll.notProcessed} not processed`,
      done: payrollDone,
      href: "/payroll",
      icon: CircleDollarSign,
    },
    {
      title: "Approve salary increments",
      detail: pendingInc.length ? `${pendingInc.length} request(s) waiting` : "No requests waiting",
      done: pendingInc.length === 0,
      href: "/increments",
      icon: TrendingUp,
    },
    {
      title: "Review medical claims",
      detail: pendingClaims.length ? `${pendingClaims.length} claim(s) to check` : "No claims waiting",
      done: pendingClaims.length === 0,
      href: "/benefits",
      icon: HeartPulse,
    },
    {
      title: "Pay out approved claims",
      detail: toPay.length
        ? `${toPay.length} claim(s) · ${format(toPay.reduce((s, c) => s + (c.approvedAmount ?? c.amount), 0))}`
        : "Nothing to pay out",
      done: toPay.length === 0,
      href: "/benefits",
      icon: Wallet,
    },
    {
      title: "Maintain pay structures",
      detail: "Allowances, deductions and overrides",
      done: null,
      href: "/payroll/pay-structures",
      icon: Layers,
    },
    ...(canView("attendance")
      ? [
          {
            title: "Check attendance before payroll",
            detail: "View-only — late and absence deductions",
            done: null,
            href: "/attendance",
            icon: UserCheck,
          },
        ]
      : []),
  ];

  const queue = [
    ...pendingInc.map((r) => ({
      key: r.id,
      employeeId: r.employeeId,
      kind: "Increment",
      summary: `${r.type} · +${incrementPercent(r).toFixed(1)}% → ${format(r.proposedSalary)}`,
      date: r.submittedOn,
      href: "/increments",
    })),
    ...pendingClaims.map((c) => ({
      key: c.id,
      employeeId: c.employeeId,
      kind: "Medical",
      summary: `${c.category} · ${format(c.amount)} · ${c.provider}`,
      date: c.submittedOn,
      href: "/benefits",
    })),
  ];

  const decisions = [
    ...increments
      .filter((r) => r.status !== "Pending")
      .map((r) => ({ key: r.id, employeeId: r.employeeId, label: `${r.type} increment`, status: r.status, on: r.reviewedOn || "" })),
    ...claims
      .filter((c) => c.status !== "Pending")
      .map((c) => ({ key: c.id, employeeId: c.employeeId, label: `${c.category} claim`, status: c.status, on: c.reimbursedOn || c.reviewedOn || "" })),
  ]
    .sort((a, b) => new Date(b.on).getTime() - new Date(a.on).getTime())
    .slice(0, 5);

  return (
    <AppLayout title="Dashboard" breadcrumbs={[{ label: "Finance overview" }]}>
      <div className="space-y-5">
        <div>
          <p className="text-[14px] text-[#63716E]">Hello {user?.name.split(" ")[0]}!</p>
          <h2 className="text-[24px] font-bold text-[#203430] tracking-[-0.03em]">{greeting()}</h2>
          <p className="text-[12px] text-[#63716E]">
            Viewing as <span className="font-bold text-[#0E4D41]">{user?.roleLabel}</span> · payroll cycle {CURRENT_CYCLE}
          </p>
        </div>

        <RoleScopeBanner module="payroll" />

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-5">
          <FinanceStatCard
            label={`Net Payroll (${CURRENT_CYCLE})`}
            value={format(payroll.totalNet)}
            chip={`${payroll.records} payslips`}
            chipNote={`${format(payroll.totalDeductions)} deductions`}
            icon={CircleDollarSign}
            highlight
          />
          <FinanceStatCard
            label="Payroll Status"
            value={`${payroll.paid}/${payroll.headcount}`}
            chip={payrollDone ? "Completed" : `${payroll.pending + payroll.notProcessed} open`}
            chipNote="employees paid"
            icon={ClipboardCheck}
          />
          <FinanceStatCard
            label="Waiting for You"
            value={String(queue.length)}
            chip={`${pendingInc.length} increments`}
            chipNote={`${pendingClaims.length} medical claims`}
            icon={TrendingUp}
          />
          <FinanceStatCard
            label="Medical Budget Used"
            value={`${medLimit ? ((medUsed / medLimit) * 100).toFixed(1) : "0"}%`}
            chip={`${format(medUsed)} of ${format(medLimit)}`}
            icon={HeartPulse}
          />
        </div>

        <div className="grid grid-cols-1 xl:grid-cols-[380px_minmax(0,1fr)] gap-5">
          <Card className="p-4 border border-[#EBECEB] rounded-[16px] bg-white shadow-2xs">
            <h3 className="text-[16px] font-bold text-[#203430]">My Responsibilities</h3>
            <p className="text-[11px] text-[#63716E] mb-3">What the Finance manager owns this cycle</p>
            <div className="space-y-2">
              {responsibilities.map((r) => (
                <Link
                  key={r.title}
                  to={r.href}
                  className="group flex items-center gap-3 p-2.5 rounded-xl border border-[#EBECEB] hover:bg-[#F8FCF3] transition-colors"
                >
                  <div className="w-9 h-9 rounded-xl bg-[#E4F2D3] text-[#006B5F] flex items-center justify-center shrink-0">
                    <r.icon className="h-4 w-4" />
                  </div>
                  <div className="min-w-0 flex-1">
                    <p className="text-[12px] font-bold text-[#203430] truncate">{r.title}</p>
                    <p className="text-[10px] text-[#63716E] truncate">{r.detail}</p>
                  </div>
                  {r.done === true ? (
                    <CheckCircle2 className="h-4 w-4 text-[#35BFA3] shrink-0" />
                  ) : r.done === false ? (
                    <Circle className="h-4 w-4 text-[#F8C947] shrink-0" />
                  ) : (
                    <ChevronRight className="h-4 w-4 text-[#A4ACAB] group-hover:text-[#203430] shrink-0" />
                  )}
                </Link>
              ))}
            </div>
          </Card>

          <Card className="p-4 border border-[#EBECEB] rounded-[16px] bg-white shadow-2xs min-w-0 flex flex-col">
            <div className="flex items-center justify-between mb-1">
              <h3 className="text-[16px] font-bold text-[#203430]">Payroll Cost by Department</h3>
              <span className="h-[34px] px-3 bg-[#E4F2D3] text-[#0E4D41] rounded-[8px] text-[12px] font-bold flex items-center">
                {CURRENT_CYCLE}
              </span>
            </div>
            <p className="text-[11px] text-[#63716E] mb-3">Net pay per department from processed payslips</p>
            <div className="flex-1 min-h-[260px]">
              {payroll.byDept.length === 0 ? (
                <div className="h-full flex items-center justify-center text-[12px] text-[#63716E]">
                  No payslips processed for this cycle yet.
                </div>
              ) : (
                <ResponsiveContainer width="100%" height={340}>
                  <BarChart data={payroll.byDept} margin={{ top: 8, right: 8, left: 0, bottom: 0 }}>
                    <CartesianGrid vertical={false} stroke="#E5E6E6" />
                    <XAxis
                      dataKey="dept"
                      tick={{ fontSize: 10, fill: "#63716E" }}
                      axisLine={false}
                      tickLine={false}
                      interval={0}
                      tickFormatter={(v: string) => (v.length > 9 ? v.slice(0, 8) + "…" : v)}
                    />
                    <YAxis
                      tick={{ fontSize: 10, fill: "#63716E" }}
                      axisLine={false}
                      tickLine={false}
                      width={56}
                      tickFormatter={(v: number) => format(v)}
                    />
                    <Tooltip
                      cursor={{ fill: "#F8FCF3" }}
                      formatter={(v) => [format(Number(v)), "Net pay"]}
                      contentStyle={{ borderRadius: 12, border: "1px solid #EBECEB", fontSize: 11 }}
                    />
                    <Bar dataKey="amount" fill="#35BFA3" radius={[6, 6, 0, 0]} maxBarSize={44} />
                  </BarChart>
                </ResponsiveContainer>
              )}
            </div>
          </Card>
        </div>

        <div className="grid grid-cols-1 xl:grid-cols-2 gap-5">
          <Card className="p-4 border border-[#EBECEB] rounded-[16px] bg-white shadow-2xs">
            <div className="flex items-center justify-between mb-3">
              <h3 className="text-[16px] font-bold text-[#203430]">Approval Queue</h3>
              <span className="px-2 py-0.5 rounded-full bg-[#F8C947] text-[10px] font-bold text-[#203430]">
                {queue.length} waiting
              </span>
            </div>
            {queue.length === 0 ? (
              <p className="text-[12px] text-[#63716E] py-8 text-center">You're all caught up.</p>
            ) : (
              <div className="divide-y divide-[#E5E6E6]">
                {queue.map((q) => (
                  <div key={q.key} className="flex items-center gap-3 py-2.5">
                    <div className="w-[150px] shrink-0">
                      <EmployeeCell employee={empById.get(q.employeeId)} fallbackId={q.employeeId} />
                    </div>
                    <div className="min-w-0 flex-1">
                      <span
                        className={cn(
                          "px-2 py-0.5 rounded-full text-[10px] font-bold",
                          q.kind === "Increment" ? "bg-[#E4F2D3] text-[#0E4D41]" : "bg-[#FFF8E7] text-[#203430]"
                        )}
                      >
                        {q.kind}
                      </span>
                      <p className="text-[11px] text-[#203430] truncate mt-0.5">{q.summary}</p>
                    </div>
                    <Link
                      to={q.href}
                      className="h-7 px-3 rounded-[8px] bg-[#35BFA3] hover:bg-[#28C2A9] text-white text-[11px] font-bold flex items-center shrink-0 transition-colors"
                    >
                      Review
                    </Link>
                  </div>
                ))}
              </div>
            )}
          </Card>

          <Card className="p-4 border border-[#EBECEB] rounded-[16px] bg-white shadow-2xs">
            <h3 className="text-[16px] font-bold text-[#203430] mb-3">Recent Finance Decisions</h3>
            {decisions.length === 0 ? (
              <p className="text-[12px] text-[#63716E] py-8 text-center">No decisions yet.</p>
            ) : (
              <div className="divide-y divide-[#E5E6E6]">
                {decisions.map((d) => (
                  <div key={d.key} className="flex items-center gap-3 py-2.5">
                    <div className="w-[150px] shrink-0">
                      <EmployeeCell employee={empById.get(d.employeeId)} fallbackId={d.employeeId} />
                    </div>
                    <div className="min-w-0 flex-1">
                      <p className="text-[11px] font-semibold text-[#203430] truncate">
                        {d.label} <span className="text-[#A4ACAB] font-normal">· {d.key}</span>
                      </p>
                      <p className="text-[10px] text-[#63716E]">{d.on}</p>
                    </div>
                    <StatusPill status={d.status} />
                  </div>
                ))}
              </div>
            )}
          </Card>
        </div>
      </div>
    </AppLayout>
  );
}
import * as React from "react";
import { Link } from "react-router-dom";
import {
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import {
  CircleDollarSign,
  ClipboardCheck,
  HeartPulse,
  TrendingUp,
  Wallet,
  Layers,
  UserCheck,
  ChevronRight,
  CheckCircle2,
  Circle,
  HandCoins,
  FileBarChart,
} from "lucide-react";
import { AppLayout } from "../components/layout/AppLayout";
import { Card } from "../components/ui/LayoutAddons";
import { RoleScopeBanner } from "../components/auth/RoleScopeBanner";
import { useAuth } from "../context/AuthContext";
import { useCurrency } from "../lib/utils";
import { cn } from "@/src/lib/utils";
import {
  CURRENT_CYCLE,
  getEmployees,
  getIncrements,
  getMedicalClaims,
  getMedicalLimit,
  getMedicalUsed,
  getPayrollSummary,
  canDecideFor,
  incrementPercent,
} from "../lib/finance";
import { getRun } from "../lib/payrollRun";
import { lastPaidPeriodKey } from "../lib/cycle";
import { periodLabel } from "../lib/loans";
import { getLoans, isActive, outstanding } from "../lib/loans";
import {
  EmployeeCell,
  FinanceStatCard,
  StatusPill,
  useDbRefresh,
} from "../components/finance/FinanceUI";

function greeting() {
  const h = new Date().getHours();
  return h < 12 ? "Good Morning" : h < 17 ? "Good Afternoon" : "Good Evening";
}

export default function FinanceDashboardPage() {
  const { user, canView, canManage } = useAuth();
  // Only items this user may decide (own salary / claims go to the HR manager)
  const mine = (employeeId: string, module: "compensation" | "benefits") =>
    canDecideFor(user?.roleId, canManage(module), employeeId);
  const { format } = useCurrency();

  const payroll = useDbRefresh(getPayrollSummary);
  // Chart: current cycle if it has payslips, otherwise the last paid month
  const lastPaid = lastPaidPeriodKey();
  const chartPeriod = payroll.byDept.length === 0 && lastPaid ? periodLabel(lastPaid) : CURRENT_CYCLE();
  const chartData = chartPeriod === CURRENT_CYCLE() ? payroll.byDept : getPayrollSummary(chartPeriod).byDept;
  const increments = useDbRefresh(getIncrements);
  const claims = useDbRefresh(getMedicalClaims);
  const employees = useDbRefresh(getEmployees);
  const empById = React.useMemo(() => new Map(employees.map((e) => [e.id, e])), [employees]);

  const pendingInc = increments.filter((r) => r.status === "Pending" && mine(r.employeeId, "compensation"));
  const pendingClaims = claims.filter((c) => c.status === "Pending" && mine(c.employeeId, "benefits"));
  const toPay = claims.filter((c) => c.status === "Approved" && !c.includedInPayroll);
  const medLimit = employees.reduce((s, e) => s + getMedicalLimit(e.type), 0);
  const medUsed = employees.reduce((s, e) => s + getMedicalUsed(e.id, claims), 0);
  // The payroll run (prepare → HR approval → pay & lock) decides whether payroll is done
  const run = getRun(CURRENT_CYCLE());
  const payrollDone = run.status === "Paid";
  const loans = useDbRefresh(getLoans);
  const activeLoans = loans.filter(isActive);

  const responsibilities = [
    {
      title: `Run ${CURRENT_CYCLE()} payroll`,
      detail: payrollDone
        ? `Paid and locked · ${payroll.headcount} employees`
        : run.status === "Submitted"
        ? "Waiting for HR manager approval"
        : run.status === "Approved"
        ? "Approved — download bank file and disburse"
        : `${payroll.notProcessed + payroll.pending} payslip(s) to finalize, then submit`,
      done: payrollDone,
      href: "/payroll",
      icon: CircleDollarSign,
    },
    {
      title: "Approve salary increments",
      detail: pendingInc.length ? `${pendingInc.length} request(s) waiting` : "No requests waiting",
      done: pendingInc.length === 0,
      href: "/increments",
      icon: TrendingUp,
    },
    {
      title: "Review medical claims",
      detail: pendingClaims.length ? `${pendingClaims.length} claim(s) to check` : "No claims waiting",
      done: pendingClaims.length === 0,
      href: "/benefits",
      icon: HeartPulse,
    },
    {
      title: "Pay approved claims via payroll",
      detail: toPay.length
        ? `${toPay.length} claim(s) · ${format(toPay.reduce((s, c) => s + (c.approvedAmount ?? c.amount), 0))}`
        : "No approved claims waiting",
      done: toPay.length === 0,
      href: "/payroll",
      icon: Wallet,
    },
    {
      title: "Track loans & advances",
      detail: activeLoans.length
        ? `${activeLoans.length} active · ${format(activeLoans.reduce((s, l) => s + outstanding(l), 0))} outstanding`
        : "No active loans",
      done: null,
      href: "/loans",
      icon: HandCoins,
    },
    {
      title: "Maintain pay structures",
      detail: "Allowances, deductions and overrides",
      done: null,
      href: "/payroll/pay-structures",
      icon: Layers,
    },
    {
      title: "Reports & audit trail",
      detail: "Department cost, tax withholding, activity log",
      done: null,
      href: "/reports",
      icon: FileBarChart,
    },
    ...(canView("attendance")
      ? [
          {
            title: "Check attendance before payroll",
            detail: "View-only — late and absence deductions",
            done: null,
            href: "/attendance",
            icon: UserCheck,
          },
        ]
      : []),
  ];

  const queue = [
    ...pendingInc.map((r) => ({
      key: r.id,
      employeeId: r.employeeId,
      kind: "Increment",
      summary: `${r.type} · +${incrementPercent(r).toFixed(1)}% → ${format(r.proposedSalary)}`,
      date: r.submittedOn,
      href: "/increments",
    })),
    ...pendingClaims.map((c) => ({
      key: c.id,
      employeeId: c.employeeId,
      kind: "Medical",
      summary: `${c.category} · ${format(c.amount)} · ${c.provider}`,
      date: c.submittedOn,
      href: "/benefits",
    })),
  ];

  const decisions = [
    ...increments
      .filter((r) => r.status !== "Pending")
      .map((r) => ({ key: r.id, employeeId: r.employeeId, label: `${r.type} increment`, status: r.status, on: r.reviewedOn || "" })),
    ...claims
      .filter((c) => c.status !== "Pending")
      .map((c) => ({ key: c.id, employeeId: c.employeeId, label: `${c.category} claim`, status: c.status, on: c.reimbursedOn || c.reviewedOn || "" })),
  ]
    .sort((a, b) => new Date(b.on).getTime() - new Date(a.on).getTime())
    .slice(0, 5);

  return (
    <AppLayout title="Dashboard" breadcrumbs={[{ label: "Finance overview" }]}>
      <div className="space-y-5">
        <div>
          <p className="text-[14px] text-[#63716E]">Hello {user?.name.split(" ")[0]}!</p>
          <h2 className="text-[24px] font-bold text-[#203430] tracking-[-0.03em]">{greeting()}</h2>
          <p className="text-[12px] text-[#63716E]">
            Viewing as <span className="font-bold text-[#0E4D41]">{user?.roleLabel}</span> · payroll cycle {CURRENT_CYCLE()}
          </p>
        </div>

        <RoleScopeBanner module="payroll" />

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-5">
          <FinanceStatCard
            label={`Net Payroll (${CURRENT_CYCLE()})`}
            value={format(payroll.totalNet)}
            chip={`${payroll.records} payslips`}
            chipNote={`${format(payroll.totalDeductions)} deductions`}
            icon={CircleDollarSign}
            highlight
          />
          <FinanceStatCard
            label="Payroll Status"
            value={`${payroll.paid}/${payroll.headcount}`}
            chip={payrollDone ? "Completed" : `Run: ${run.status}`}
            chipNote="employees paid"
            icon={ClipboardCheck}
          />
          <FinanceStatCard
            label="Waiting for You"
            value={String(queue.length)}
            chip={`${pendingInc.length} increments`}
            chipNote={`${pendingClaims.length} medical claims`}
            icon={TrendingUp}
          />
          <FinanceStatCard
            label="Medical Budget Used"
            value={`${medLimit ? ((medUsed / medLimit) * 100).toFixed(1) : "0"}%`}
            chip={`${format(medUsed)} of ${format(medLimit)}`}
            icon={HeartPulse}
          />
        </div>

        <div className="grid grid-cols-1 xl:grid-cols-[380px_minmax(0,1fr)] gap-5">
          <Card className="p-4 border border-[#EBECEB] rounded-[16px] bg-white shadow-2xs">
            <h3 className="text-[16px] font-bold text-[#203430]">My Responsibilities</h3>
            <p className="text-[11px] text-[#63716E] mb-3">What the Finance manager owns this cycle</p>
            <div className="space-y-2">
              {responsibilities.map((r) => (
                <Link
                  key={r.title}
                  to={r.href}
                  className="group flex items-center gap-3 p-2.5 rounded-xl border border-[#EBECEB] hover:bg-[#F8FCF3] transition-colors"
                >
                  <div className="w-9 h-9 rounded-xl bg-[#E4F2D3] text-[#006B5F] flex items-center justify-center shrink-0">
                    <r.icon className="h-4 w-4" />
                  </div>
                  <div className="min-w-0 flex-1">
                    <p className="text-[12px] font-bold text-[#203430] truncate">{r.title}</p>
                    <p className="text-[10px] text-[#63716E] truncate">{r.detail}</p>
                  </div>
                  {r.done === true ? (
                    <CheckCircle2 className="h-4 w-4 text-[#35BFA3] shrink-0" />
                  ) : r.done === false ? (
                    <Circle className="h-4 w-4 text-[#F8C947] shrink-0" />
                  ) : (
                    <ChevronRight className="h-4 w-4 text-[#A4ACAB] group-hover:text-[#203430] shrink-0" />
                  )}
                </Link>
              ))}
            </div>
          </Card>

          <Card className="p-4 border border-[#EBECEB] rounded-[16px] bg-white shadow-2xs min-w-0 flex flex-col">
            <div className="flex items-center justify-between mb-1">
              <h3 className="text-[16px] font-bold text-[#203430]">Payroll Cost by Department</h3>
              <span className="h-[34px] px-3 bg-[#E4F2D3] text-[#0E4D41] rounded-[8px] text-[12px] font-bold flex items-center">
                {chartPeriod}
              </span>
            </div>
            <p className="text-[11px] text-[#63716E] mb-3">{chartPeriod === CURRENT_CYCLE() ? "Net pay per department from processed payslips" : `No payslips yet for ${CURRENT_CYCLE()} — showing the last paid month`}</p>
            <div className="flex-1 min-h-[260px]">
              {chartData.length === 0 ? (
                <div className="h-full flex items-center justify-center text-[12px] text-[#63716E]">
                  No payslips processed for this cycle yet.
                </div>
              ) : (
                <ResponsiveContainer width="100%" height={340}>
                  <BarChart data={chartData} margin={{ top: 8, right: 8, left: 0, bottom: 0 }}>
                    <CartesianGrid vertical={false} stroke="#E5E6E6" />
                    <XAxis
                      dataKey="dept"
                      tick={{ fontSize: 10, fill: "#63716E" }}
                      axisLine={false}
                      tickLine={false}
                      interval={0}
                      tickFormatter={(v: string) => (v.length > 9 ? v.slice(0, 8) + "…" : v)}
                    />
                    <YAxis
                      tick={{ fontSize: 10, fill: "#63716E" }}
                      axisLine={false}
                      tickLine={false}
                      width={56}
                      tickFormatter={(v: number) => format(v)}
                    />
                    <Tooltip
                      cursor={{ fill: "#F8FCF3" }}
                      formatter={(v) => [format(Number(v)), "Net pay"]}
                      contentStyle={{ borderRadius: 12, border: "1px solid #EBECEB", fontSize: 11 }}
                    />
                    <Bar dataKey="amount" fill="#35BFA3" radius={[6, 6, 0, 0]} maxBarSize={44} />
                  </BarChart>
                </ResponsiveContainer>
              )}
            </div>
          </Card>
        </div>

        <div className="grid grid-cols-1 xl:grid-cols-2 gap-5">
          <Card className="p-4 border border-[#EBECEB] rounded-[16px] bg-white shadow-2xs">
            <div className="flex items-center justify-between mb-3">
              <h3 className="text-[16px] font-bold text-[#203430]">Approval Queue</h3>
              <span className="px-2 py-0.5 rounded-full bg-[#F8C947] text-[10px] font-bold text-[#203430]">
                {queue.length} waiting
              </span>
            </div>
            {queue.length === 0 ? (
              <p className="text-[12px] text-[#63716E] py-8 text-center">You're all caught up.</p>
            ) : (
              <div className="divide-y divide-[#E5E6E6]">
                {queue.map((q) => (
                  <div key={q.key} className="flex items-center gap-3 py-2.5">
                    <div className="w-[150px] shrink-0">
                      <EmployeeCell employee={empById.get(q.employeeId)} fallbackId={q.employeeId} />
                    </div>
                    <div className="min-w-0 flex-1">
                      <span
                        className={cn(
                          "px-2 py-0.5 rounded-full text-[10px] font-bold",
                          q.kind === "Increment" ? "bg-[#E4F2D3] text-[#0E4D41]" : "bg-[#FFF8E7] text-[#203430]"
                        )}
                      >
                        {q.kind}
                      </span>
                      <p className="text-[11px] text-[#203430] truncate mt-0.5">{q.summary}</p>
                    </div>
                    <Link
                      to={q.href}
                      className="h-7 px-3 rounded-[8px] bg-[#35BFA3] hover:bg-[#28C2A9] text-white text-[11px] font-bold flex items-center shrink-0 transition-colors"
                    >
                      Review
                    </Link>
                  </div>
                ))}
              </div>
            )}
          </Card>

          <Card className="p-4 border border-[#EBECEB] rounded-[16px] bg-white shadow-2xs">
            <h3 className="text-[16px] font-bold text-[#203430] mb-3">Recent Finance Decisions</h3>
            {decisions.length === 0 ? (
              <p className="text-[12px] text-[#63716E] py-8 text-center">No decisions yet.</p>
            ) : (
              <div className="divide-y divide-[#E5E6E6]">
                {decisions.map((d) => (
                  <div key={d.key} className="flex items-center gap-3 py-2.5">
                    <div className="w-[150px] shrink-0">
                      <EmployeeCell employee={empById.get(d.employeeId)} fallbackId={d.employeeId} />
                    </div>
                    <div className="min-w-0 flex-1">
                      <p className="text-[11px] font-semibold text-[#203430] truncate">
                        {d.label} <span className="text-[#A4ACAB] font-normal">· {d.key}</span>
                      </p>
                      <p className="text-[10px] text-[#63716E]">{d.on}</p>
                    </div>
                    <StatusPill status={d.status} />
                  </div>
                ))}
              </div>
            )}
          </Card>
        </div>
      </div>
    </AppLayout>
  );
}
