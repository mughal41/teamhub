import * as React from "react";
import { Link, useNavigate } from "react-router-dom";
import { motion } from "motion/react";
import {
  CircleDollarSign,
  HeartPulse,
  TrendingUp,
  ChevronRight,
  CheckCircle2,
  Circle,
  HandCoins,
  FileBarChart,
  type LucideIcon,
} from "lucide-react";
import { AppLayout } from "../components/layout/AppLayout";
import { MobileQuickActionBar } from "../components/layout/MobileQuickActionBar";
import { Card, TopStatScope } from "../components/ui/LayoutAddons";
import { TOP_STAT_TONE_SEQUENCE } from "../lib/topStatConfig";
import {
  staggerContainer,
  staggerItem,
  usePrefersReducedMotion,
} from "../components/dashboard/motion";
import { FinancePortalCharts } from "../components/finance/FinancePortalCharts";
import { useAuth } from "../context/AuthContext";
import { useCurrency } from "../lib/utils";
import { cn } from "@/src/lib/utils";
import {
  ANNUAL_INCREMENT_BUDGET,
  CURRENT_CYCLE,
  CLAIM_CATEGORIES,
  getEmployees,
  getIncrements,
  getMedicalClaims,
  getMedicalLimit,
  getMedicalUsed,
  getPayrollSummary,
  canDecideFor,
  incrementBudgetUsed,
  incrementPercent,
} from "../lib/finance";
import { getRun } from "../lib/payrollRun";
import { currentYear, lastPaidPeriodKey } from "../lib/cycle";
import { periodLabel } from "../lib/loans";
import { getLoans, isActive, outstanding } from "../lib/loans";
import { getCollection } from "../lib/db";
import type { PayStructure } from "../lib/db";
import { getMonthlyPayrollAnalytics } from "../lib/payrollResolver";
import { getVisibleCompensationTabs } from "../lib/compensationTabs";
import { canAccessNav } from "../lib/rbac";
import {
  EmployeeCell,
  FinanceStatCard,
  StatusPill,
  useDbRefresh,
} from "../components/finance/FinanceUI";

export default function FinanceDashboardPage() {
  const navigate = useNavigate();
  const { user, canManage } = useAuth();
  const prefersReducedMotion = usePrefersReducedMotion();
  const mine = (employeeId: string, module: "compensation" | "benefits") =>
    canDecideFor(user?.roleId, canManage(module), employeeId);
  const { format } = useCurrency();

  const payroll = useDbRefresh(getPayrollSummary);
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
  const medUtilPct = medLimit ? (medUsed / medLimit) * 100 : 0;

  const run = getRun(CURRENT_CYCLE());
  const payrollDone = run.status === "Paid";
  const loans = useDbRefresh(getLoans);
  const activeLoans = loans.filter(isActive);
  const loansOutstanding = activeLoans.reduce((s, l) => s + outstanding(l), 0);

  const year = currentYear();
  const budgetUsed = incrementBudgetUsed(increments, year);

  const structures = useDbRefresh(() => getCollection<PayStructure[]>("db_pay_structures", []));
  const payrollRows = useDbRefresh(() => getCollection<any[]>("db_payroll", []));
  const overrides = useDbRefresh(() => getCollection<any[]>("db_comp_overrides", []));

  const monthlyTrend = React.useMemo(
    () => getMonthlyPayrollAnalytics(year, payrollRows, employees, structures, overrides),
    [year, payrollRows, employees, structures, overrides]
  );

  const incrementStatus = React.useMemo(
    () => [
      { name: "Pending", value: increments.filter((r) => r.status === "Pending").length },
      { name: "Approved", value: increments.filter((r) => r.status === "Approved").length },
      { name: "Rejected", value: increments.filter((r) => r.status === "Rejected").length },
    ],
    [increments]
  );

  const medicalByCategory = React.useMemo(() => {
    const map = new Map<string, number>();
    for (const cat of CLAIM_CATEGORIES) map.set(cat, 0);
    for (const c of claims) {
      if (c.status === "Rejected") continue;
      const amt = c.approvedAmount ?? c.amount;
      map.set(c.category, (map.get(c.category) || 0) + amt);
    }
    return CLAIM_CATEGORIES.map((name) => ({ name, amount: map.get(name) || 0 })).filter((r) => r.amount > 0);
  }, [claims]);

  const loansByType = React.useMemo(() => {
    let loanAmt = 0;
    let advanceAmt = 0;
    for (const l of activeLoans) {
      const bal = outstanding(l);
      if (l.type === "Salary Advance") advanceAmt += bal;
      else loanAmt += bal;
    }
    return [
      { name: "Loan", amount: loanAmt },
      { name: "Salary Advance", amount: advanceAmt },
    ];
  }, [activeLoans]);

  const responsibilities = [
    {
      title: `Run ${CURRENT_CYCLE()} payroll`,
      detail: payrollDone
        ? `Paid and locked · ${payroll.headcount} employees`
        : run.status === "Submitted"
        ? "Waiting for HR manager approval"
        : run.status === "Approved"
        ? "Approved — download bank file and disburse"
        : toPay.length
        ? `${payroll.notProcessed + payroll.pending} to finalize · ${toPay.length} claim(s) to include`
        : `${payroll.notProcessed + payroll.pending} payslip(s) to finalize`,
      done: payrollDone,
      href: "/compensation/payroll",
      icon: CircleDollarSign,
      priority: payrollDone ? 2 : 0,
    },
    {
      title: "Approve increments",
      detail: pendingInc.length ? `${pendingInc.length} waiting` : "Caught up",
      done: pendingInc.length === 0,
      href: "/compensation/increments",
      icon: TrendingUp,
      priority: pendingInc.length ? 0 : 2,
    },
    {
      title: "Review medical claims",
      detail: pendingClaims.length
        ? `${pendingClaims.length} to check`
        : toPay.length
        ? `${toPay.length} ready for payroll`
        : "Caught up",
      done: pendingClaims.length === 0 && toPay.length === 0,
      href: "/compensation/benefits",
      icon: HeartPulse,
      priority: pendingClaims.length || toPay.length ? 0 : 2,
    },
    {
      title: "Track loans",
      detail: activeLoans.length ? `${activeLoans.length} active · ${format(loansOutstanding)}` : "None active",
      done: null as boolean | null,
      href: "/compensation/loans",
      icon: HandCoins,
      priority: 1,
    },
    {
      title: "Open reports",
      detail: "Cost, tax & utilisation",
      done: null as boolean | null,
      href: "/reports",
      icon: FileBarChart,
      priority: 2,
    },
  ].sort((a, b) => a.priority - b.priority);

  const queue = [
    ...pendingInc.map((r) => ({
      key: r.id,
      employeeId: r.employeeId,
      kind: "Increment" as const,
      summary: `${r.type} · +${incrementPercent(r).toFixed(1)}%`,
      date: r.submittedOn,
      href: "/compensation/increments",
    })),
    ...pendingClaims.map((c) => ({
      key: c.id,
      employeeId: c.employeeId,
      kind: "Medical" as const,
      summary: `${c.category} · ${format(c.amount)}`,
      date: c.submittedOn,
      href: "/compensation/benefits",
    })),
  ].sort((a, b) => new Date(b.date).getTime() - new Date(a.date).getTime());
  const queuePreview = queue.slice(0, 5);

  const decisions = [
    ...increments
      .filter((r) => r.status !== "Pending")
      .map((r) => ({
        key: r.id,
        employeeId: r.employeeId,
        label: `${r.type} increment`,
        status: r.status,
        on: r.reviewedOn || "",
      })),
    ...claims
      .filter((c) => c.status !== "Pending")
      .map((c) => ({
        key: c.id,
        employeeId: c.employeeId,
        label: `${c.category} claim`,
        status: c.status,
        on: c.reimbursedOn || c.reviewedOn || "",
      })),
  ]
    .sort((a, b) => new Date(b.on).getTime() - new Date(a.on).getTime())
    .slice(0, 5);

  const workspaceLinks = React.useMemo(() => {
    if (!user?.roleId) return [];
    type WorkspaceLink = {
      id: string;
      label: string;
      hint: string;
      path: string;
      icon: LucideIcon;
      badge: number;
    };
    const links: WorkspaceLink[] = getVisibleCompensationTabs(user.roleId).map((t) => ({
      id: t.id,
      label: t.shortLabel,
      hint: t.description,
      path: t.path,
      icon: t.icon,
      badge:
        t.id === "increments"
          ? pendingInc.length
          : t.id === "benefits"
          ? pendingClaims.length
          : t.id === "loans"
          ? activeLoans.length
          : t.id === "payroll" && !payrollDone
          ? payroll.notProcessed + payroll.pending
          : 0,
    }));
    if (canAccessNav(user.roleId, "reports")) {
      links.push({
        id: "reports",
        label: "Reports",
        hint: "Cost, tax & utilisation",
        path: "/reports",
        icon: FileBarChart,
        badge: 0,
      });
    }
    return links;
  }, [
    user?.roleId,
    pendingInc.length,
    pendingClaims.length,
    activeLoans.length,
    payrollDone,
    payroll.notProcessed,
    payroll.pending,
  ]);

  const chartPeriodNote =
    chartPeriod === CURRENT_CYCLE()
      ? "Net pay from processed payslips"
      : `Last paid · ${chartPeriod}`;

  return (
    <AppLayout title="Dashboard" breadcrumbs={[{ label: "Finance overview" }]}>
      <motion.div
        className="space-y-8 pb-16 sm:pb-2"
        variants={prefersReducedMotion ? undefined : staggerContainer}
        initial={prefersReducedMotion ? false : "hidden"}
        animate="show"
      >
        {/* KPIs */}
        <TopStatScope pageId="financeDashboard">
          <motion.div variants={staggerItem} className="grid grid-cols-2 xl:grid-cols-4 gap-4">
            {(
              [
                {
                  label: "Net payroll",
                  value: format(payroll.totalNet),
                  chip: CURRENT_CYCLE(),
                  chipNote: `${payroll.paid}/${payroll.headcount} paid`,
                  icon: CircleDollarSign,
                  highlight: true,
                },
                {
                  label: "Waiting on you",
                  value: String(queue.length),
                  chip: `${pendingInc.length} increments`,
                  chipNote: `${pendingClaims.length} claims`,
                  icon: TrendingUp,
                },
                {
                  label: "Medical used",
                  value: `${medUtilPct.toFixed(1)}%`,
                  chip: `${format(medUsed)} spent`,
                  icon: HeartPulse,
                },
                {
                  label: "Loans out",
                  value: format(loansOutstanding),
                  chip: `${activeLoans.length} active`,
                  chipNote: `${((budgetUsed / ANNUAL_INCREMENT_BUDGET) * 100).toFixed(0)}% raise budget`,
                  icon: HandCoins,
                },
              ] as const
            ).map((kpi, i) => (
              <motion.div
                key={kpi.label}
                initial={prefersReducedMotion ? false : { opacity: 0, y: 16 }}
                whileInView={{ opacity: 1, y: 0 }}
                viewport={{ once: true, amount: 0.4 }}
                transition={{ duration: 0.45, delay: i * 0.06, ease: [0.22, 1, 0.36, 1] }}
              >
                <FinanceStatCard
                  tone={TOP_STAT_TONE_SEQUENCE[i % TOP_STAT_TONE_SEQUENCE.length]}
                  label={kpi.label}
                  value={kpi.value}
                  chip={kpi.chip}
                  chipNote={"chipNote" in kpi ? kpi.chipNote : undefined}
                  icon={kpi.icon}
                  highlight={"highlight" in kpi ? kpi.highlight : false}
                  borderless
                />
              </motion.div>
            ))}
          </motion.div>
        </TopStatScope>

        {/* Charts */}
        <motion.div variants={staggerItem} className="space-y-3">
          <div className="flex items-end justify-between px-0.5">
            <div>
              <h2 className="text-[16px] font-bold text-[#203430]">Portal overview</h2>
              <p className="text-[12px] text-[#63716E] mt-0.5">Live picture across compensation</p>
            </div>
          </div>
          <FinancePortalCharts
            chartPeriod={chartPeriod}
            chartPeriodNote={chartPeriodNote}
            deptData={chartData}
            monthlyTrend={monthlyTrend}
            trendYear={year}
            incrementStatus={incrementStatus}
            budgetUsed={budgetUsed}
            budgetTotal={ANNUAL_INCREMENT_BUDGET}
            medicalByCategory={medicalByCategory}
            medUtilPct={medUtilPct}
            medUsedLabel={format(medUsed)}
            medLimitLabel={format(medLimit)}
            loansByType={loansByType}
            loansOutstandingLabel={format(loansOutstanding)}
            format={format}
          />
        </motion.div>

        {/* Queue + checklist */}
        <motion.div variants={staggerItem} className="grid grid-cols-1 lg:grid-cols-2 gap-5">
          <motion.div
            initial={prefersReducedMotion ? false : { opacity: 0, y: 18 }}
            whileInView={{ opacity: 1, y: 0 }}
            viewport={{ once: true, amount: 0.25 }}
            transition={{ duration: 0.5, ease: [0.22, 1, 0.36, 1] }}
          >
            <Card className="p-5 sm:p-6 border border-[#EBECEB] shadow-none rounded-[16px] bg-white h-full">
              <div className="flex items-center justify-between mb-4">
                <div>
                  <h3 className="text-[16px] font-bold text-[#203430]">Approval queue</h3>
                  <p className="text-[12px] text-[#63716E] mt-0.5">Newest first · max 5</p>
                </div>
                <span className="px-2.5 py-1 rounded-full bg-[#F8C947] text-[11px] font-bold text-[#203430] tabular-nums">
                  {queue.length}
                </span>
              </div>
              {queuePreview.length === 0 ? (
                <p className="text-[13px] text-[#63716E] py-10 text-center">You're all caught up.</p>
              ) : (
                <div className="divide-y divide-[#E5E6E6]">
                  {queuePreview.map((q) => (
                    <div key={q.key} className="flex items-center gap-3 py-3">
                      <div className="min-w-0 flex-1 space-y-1">
                        <EmployeeCell employee={empById.get(q.employeeId)} fallbackId={q.employeeId} />
                        <p className="text-[11px] text-[#63716E] truncate flex items-center gap-1.5">
                          <span
                            className={cn(
                              "px-1.5 py-0.5 rounded-full text-[10px] font-bold shrink-0",
                              q.kind === "Increment"
                                ? "bg-[#E4F2D3] text-[#0E4D41]"
                                : "bg-[#FFF8E7] text-[#203430]"
                            )}
                          >
                            {q.kind}
                          </span>
                          <span className="truncate">{q.summary}</span>
                        </p>
                      </div>
                      <Link
                        to={q.href}
                        className="h-8 px-3 rounded-[8px] bg-[#35BFA3] hover:bg-[#28C2A9] text-white text-[11px] font-bold flex items-center shrink-0 transition-colors"
                      >
                        Review
                      </Link>
                    </div>
                  ))}
                </div>
              )}
            </Card>
          </motion.div>

          <motion.div
            initial={prefersReducedMotion ? false : { opacity: 0, y: 18 }}
            whileInView={{ opacity: 1, y: 0 }}
            viewport={{ once: true, amount: 0.25 }}
            transition={{ duration: 0.5, delay: 0.06, ease: [0.22, 1, 0.36, 1] }}
          >
            <Card className="p-5 sm:p-6 border border-[#EBECEB] shadow-none rounded-[16px] bg-white flex flex-col h-full">
              <div className="flex items-center justify-between mb-4">
                <div>
                  <h3 className="text-[16px] font-bold text-[#203430]">This cycle</h3>
                  <p className="text-[12px] text-[#63716E] mt-0.5">Focus checklist</p>
                </div>
                <span className="text-[11px] font-bold text-[#A4ACAB] tabular-nums">
                  {responsibilities.filter((r) => r.done === false).length} open
                </span>
              </div>
              <div className="space-y-2 flex-1">
                {responsibilities.map((r) => (
                  <Link
                    key={r.title}
                    to={r.href}
                    className="group flex items-center gap-3 p-3 rounded-xl hover:bg-[#F8FCF3] transition-colors"
                  >
                    <div className="w-9 h-9 rounded-xl bg-[#E4F2D3] text-[#006B5F] flex items-center justify-center shrink-0">
                      <r.icon className="h-4 w-4" />
                    </div>
                    <div className="min-w-0 flex-1">
                      <p className="text-[13px] font-bold text-[#203430] truncate">{r.title}</p>
                      <p className="text-[11px] text-[#63716E] truncate">{r.detail}</p>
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

              {decisions.length > 0 && (
                <div className="mt-5 pt-4 border-t border-[#E5E6E6]">
                  <p className="text-[10px] font-black uppercase tracking-[0.06em] text-[#A4ACAB] mb-2.5">
                    Recent decisions
                  </p>
                  <div className="space-y-2">
                    {decisions.slice(0, 3).map((d) => (
                      <div key={d.key} className="flex items-center justify-between gap-2">
                        <p className="text-[11px] text-[#203430] truncate min-w-0">
                          {empById.get(d.employeeId)?.name || d.employeeId}
                          <span className="text-[#A4ACAB]"> · {d.label}</span>
                        </p>
                        <StatusPill status={d.status} />
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </Card>
          </motion.div>
        </motion.div>

        {/* Workspace */}
        <motion.div
          variants={staggerItem}
          initial={prefersReducedMotion ? false : { opacity: 0, y: 18 }}
          whileInView={{ opacity: 1, y: 0 }}
          viewport={{ once: true, amount: 0.2 }}
          transition={{ duration: 0.5, ease: [0.22, 1, 0.36, 1] }}
        >
          <div className="flex items-end justify-between gap-3 px-0.5 mb-3">
            <div>
              <h2 className="text-[16px] font-bold text-[#203430]">Compensation workspace</h2>
              <p className="text-[12px] text-[#63716E] mt-0.5">Jump into any finance module</p>
            </div>
            <span className="text-[10px] font-black uppercase tracking-[0.08em] text-[#A4ACAB] shrink-0">
              {workspaceLinks.length} areas
            </span>
          </div>
          <div className="bg-white border border-[#EBECEB] rounded-[16px] overflow-hidden">
            <div className="grid grid-cols-2 sm:grid-cols-3 xl:grid-cols-6 divide-x divide-y xl:divide-y-0 divide-[#E5E6E6]">
              {workspaceLinks.map((mod) => {
                const Icon = mod.icon;
                return (
                  <Link
                    key={mod.id}
                    to={mod.path}
                    className="group relative flex flex-col items-start gap-3 p-4 sm:p-5 hover:bg-[#F8FCF3] transition-colors min-h-[128px]"
                  >
                    <div className="flex w-full items-start justify-between gap-2">
                      <div className="w-10 h-10 rounded-xl bg-[#E4F2D3] text-[#006B5F] flex items-center justify-center group-hover:bg-[#35BFA3] group-hover:text-white transition-colors">
                        <Icon className="h-5 w-5" />
                      </div>
                      {mod.badge > 0 ? (
                        <span className="h-5 min-w-5 px-1.5 rounded-full bg-[#F8C947] text-[#203430] text-[10px] font-bold tabular-nums flex items-center justify-center">
                          {mod.badge}
                        </span>
                      ) : (
                        <ChevronRight className="h-4 w-4 text-[#A4ACAB] opacity-0 -translate-x-1 group-hover:opacity-100 group-hover:translate-x-0 transition-all" />
                      )}
                    </div>
                    <div className="min-w-0 mt-auto">
                      <p className="text-[13px] font-bold text-[#203430]">{mod.label}</p>
                      <p className="text-[11px] text-[#63716E] mt-0.5 leading-snug line-clamp-2">{mod.hint}</p>
                    </div>
                  </Link>
                );
              })}
            </div>
          </div>
        </motion.div>
      </motion.div>

      <MobileQuickActionBar
        actions={[
          {
            id: "fin-payroll",
            label: payrollDone ? "Payroll" : "Run Payroll",
            icon: <CircleDollarSign className="h-3.5 w-3.5" />,
            variant: "forest",
            onClick: () => navigate("/compensation/payroll"),
          },
          {
            id: "fin-inc",
            label: "Increments",
            icon: <TrendingUp className="h-3.5 w-3.5" />,
            badge: pendingInc.length,
            variant: "neutral",
            onClick: () => navigate("/compensation/increments"),
          },
          {
            id: "fin-claims",
            label: "Claims",
            icon: <HeartPulse className="h-3.5 w-3.5" />,
            badge: pendingClaims.length,
            variant: "neutral",
            onClick: () => navigate("/compensation/benefits"),
          },
        ]}
      />
    </AppLayout>
  );
}
