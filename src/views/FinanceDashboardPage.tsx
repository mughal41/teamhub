import * as React from "react";
import { Link, useNavigate } from "react-router-dom";
import { motion } from "motion/react";
import {
  CircleDollarSign,
  HeartPulse,
  TrendingUp,
  ChevronRight,
  CheckCircle2,
  ArrowUpRight,
  Download,
  Layers,
  SlidersHorizontal,
} from "lucide-react";
import { AppLayout } from "../components/layout/AppLayout";
import { MobileQuickActionBar } from "../components/layout/MobileQuickActionBar";
import { Card, StatSummaryCard, StatSummaryGrid } from "../components/ui/LayoutAddons";
import { RoleScopeBanner } from "../components/auth/RoleScopeBanner";
import { ROLE_IDENTITY } from "../lib/roleScope";
import { TOP_STAT_TONE_SEQUENCE } from "../lib/topStatConfig";
import { usePrefersReducedMotion } from "../components/dashboard/motion";
import {
  PayrollTrendCard,
  DepartmentPayrollCard,
  MedicalClaimsDonutCard,
  IncrementsLoansCard,
} from "../components/finance/FinancePortalCharts";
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
  isClaimPending,
  isIncrementPending,
} from "../lib/finance";
import { getRun, payrollNextStep, periodKey, runStatusLabel } from "../lib/payrollRun";
import { currentPeriodEnd, currentYear, lastPaidPeriodKey } from "../lib/cycle";
import { getLoanRequests, getLoans, installmentFor, isActive, outstanding, periodLabel } from "../lib/loans";
import { attendanceDeductions } from "../lib/attendancePay";
import { getCollection } from "../lib/db";
import type { PayStructure } from "../lib/db";
import {
  calculateEmployeePayrollBreakdown,
  getEmployeeOverride,
  getEmployeePayStructure,
  getMonthlyPayrollAnalytics,
} from "../lib/payrollResolver";
import { canAccessNav } from "../lib/rbac";
import { PolicyRulesModal } from "../components/finance/PolicyRulesModal";
import {
  EmployeeCell,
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
  const identity = ROLE_IDENTITY.finance_manager;
  const selfName = user?.name || identity.employeeName;
  const selfId = identity.employeeId || "EMP-0320";

  const payroll = useDbRefresh(getPayrollSummary);
  const lastPaid = lastPaidPeriodKey();
  const chartPeriod = payroll.byDept.length === 0 && lastPaid ? periodLabel(lastPaid) : CURRENT_CYCLE();
  const chartData = chartPeriod === CURRENT_CYCLE() ? payroll.byDept : getPayrollSummary(chartPeriod).byDept;
  const increments = useDbRefresh(getIncrements);
  const claims = useDbRefresh(getMedicalClaims);
  const employees = useDbRefresh(getEmployees);
  const empById = React.useMemo(() => new Map(employees.map((e) => [e.id, e])), [employees]);

  const [showPoliciesModal, setShowPoliciesModal] = React.useState(false);

  const pendingInc = increments.filter(
    (r) =>
      (r.status === "Pending Finance" || r.status === "Pending") &&
      mine(r.employeeId, "compensation")
  );
  const pendingClaims = claims.filter(
    (c) =>
      (c.status === "Pending Finance" || c.status === "Pending") &&
      mine(c.employeeId, "benefits")
  );
  const loanRequests = useDbRefresh(getLoanRequests);
  const pendingLoans = loanRequests.filter(
    (l) => l.status === "Pending Finance" && mine(l.employeeId, "compensation")
  );
  const toPay = claims.filter((c) => c.status === "Approved" && !c.includedInPayroll);
  const medLimit = employees.reduce((s, e) => s + getMedicalLimit(e.type), 0);
  const medUsed = employees.reduce((s, e) => s + getMedicalUsed(e.id, claims), 0);
  const medUtilPct = medLimit ? (medUsed / medLimit) * 100 : 0;

  const run = getRun(CURRENT_CYCLE());
  const payrollDone = run.status === "Paid";
  const loans = useDbRefresh(getLoans);
  const activeLoans = loans.filter(isActive);
  const loansOutstanding = activeLoans.reduce((s, l) => s + outstanding(l), 0);
  const monthlyEmiRecovery = React.useMemo(
    () => activeLoans.reduce((s, l) => s + Math.min(l.installment, outstanding(l)), 0),
    [activeLoans]
  );

  const year = currentYear();
  const budgetUsed = incrementBudgetUsed(increments, year);

  const structures = useDbRefresh(() => getCollection<PayStructure[]>("db_pay_structures", []));
  const payrollRows = useDbRefresh(() => getCollection<any[]>("db_payroll", []));
  const overrides = useDbRefresh(() => getCollection<any[]>("db_comp_overrides", []));
  const attendanceRecords = useDbRefresh(() => getCollection<any[]>("db_attendance", []));
  const cyclePayslips = payrollRows.filter((p) => periodKey(p.date) === periodKey(CURRENT_CYCLE()));
  const processedCount = cyclePayslips.filter((p) => p.status === "Processed" || p.status === "Paid").length;
  const remainingPayslips = Math.max(0, employees.length - processedCount);
  const nextPayrollStep = payrollNextStep({
    status: run.status,
    roleId: user?.roleId,
    remaining: remainingPayslips,
    headcount: employees.length,
    period: CURRENT_CYCLE(),
  });

  const monthlyTrend = React.useMemo(
    () => getMonthlyPayrollAnalytics(year, payrollRows, employees, structures, overrides),
    [year, payrollRows, employees, structures, overrides]
  );

  const incrementStatus = React.useMemo(
    () => [
      { name: "Pending", value: increments.filter((r) => isIncrementPending(r.status)).length },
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

  const cycleLedger = React.useMemo(() => {
    const cycle = CURRENT_CYCLE();
    const pEnd = currentPeriodEnd();
    let gross = 0;
    let statutory = 0;
    let attendance = 0;
    let lateFlags = 0;
    let loanEmi = 0;
    let loanStaff = 0;

    for (const emp of employees) {
      const struc = getEmployeePayStructure(emp.id, emp.dept, structures);
      const ov = getEmployeeOverride(emp.id, struc?.id, overrides);
      const baseOnly = calculateEmployeePayrollBreakdown({
        employee: emp,
        structure: struc,
        override: ov,
        periodEnd: pEnd,
      });
      const att = attendanceDeductions(emp.id, cycle, baseOnly.baseSalary, attendanceRecords);
      const emi = installmentFor(emp.id, cycle);
      const full = calculateEmployeePayrollBreakdown({
        employee: emp,
        structure: struc,
        override: ov,
        lateDeduction: att.lateDeduction,
        absenceDeduction: att.absenceDeduction,
        loanInstallment: emi,
        periodEnd: pEnd,
      });

      gross += full.grossEarnings;
      statutory += full.totalStatutoryDeductions;
      attendance += full.totalAttendanceDeductions;
      if (att.lateCount > 0) lateFlags += 1;
      loanEmi += full.loanInstallment;
      if (full.loanInstallment > 0) loanStaff += 1;
    }

    return { gross, statutory, attendance, lateFlags, loanEmi, loanStaff };
  }, [employees, structures, overrides, attendanceRecords]);

  const activeStructureCards = React.useMemo(() => {
    const enrolledCounts = new Map<string, number>();
    for (const emp of employees) {
      const matched = getEmployeePayStructure(emp.id, emp.dept, structures);
      if (matched) enrolledCounts.set(matched.id, (enrolledCounts.get(matched.id) || 0) + 1);
    }

    return structures
      .filter((s) => s.status === "Active")
      .map((s) => {
        const fixedAllowances = (s.earnings || [])
          .filter((e) => e.id !== "comp-base" && e.type !== "percentage")
          .reduce((sum, e) => sum + (e.defaultAmount || 0), 0);
        return {
          id: s.id,
          name: s.name,
          scope: s.applicableScope || s.assignedDepartments?.[0] || "Company-wide",
          fixedAllowances,
          deductionRules: (s.deductions || []).length,
          enrolled: enrolledCounts.get(s.id) || 0,
        };
      })
      .slice(0, 4);
  }, [employees, structures]);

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
    ...pendingLoans.map((l) => ({
      key: l.id,
      employeeId: l.employeeId,
      kind: "Loan" as const,
      summary: `${l.type} · ${format(l.principal)}`,
      date: l.submittedOn,
      href: "/compensation/loans",
    })),
  ].sort((a, b) => new Date(b.date).getTime() - new Date(a.date).getTime());
  const queuePreview = queue.slice(0, 5);

  const decisions = [
    ...increments
      .filter((r) => !isIncrementPending(r.status))
      .map((r) => ({
        key: r.id,
        employeeId: r.employeeId,
        label: `${r.type} increment`,
        status: r.status,
        on: r.reviewedOn || "",
      })),
    ...claims
      .filter((c) => !isClaimPending(c.status))
      .map((c) => ({
        key: c.id,
        employeeId: c.employeeId,
        label: `${c.category} claim`,
        status: c.status,
        on: c.reimbursedOn || c.reviewedOn || "",
      })),
    ...loanRequests
      .filter((l) => l.status === "Approved" || l.status === "Rejected")
      .map((l) => ({
        key: l.id,
        employeeId: l.employeeId,
        label: `${l.type} (${format(l.principal)})`,
        status: l.status,
        on: l.financeReviewedOn || l.submittedOn || "",
      })),
  ]
    .sort((a, b) => new Date(b.on).getTime() - new Date(a.on).getTime())
    .slice(0, 5);

  const chartPeriodNote =
    chartPeriod === CURRENT_CYCLE()
      ? "Net pay from processed payslips"
      : `Last paid · ${chartPeriod}`;

  return (
    <AppLayout title="Finance Dashboard" breadcrumbs={[]}>
      <div className="space-y-4 sm:space-y-5 pb-16 sm:pb-2">
        {/* Greeting + Finance quick controls */}
        <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-3">
          <div>
            <p className="text-[13px] sm:text-[14px] text-[#63716E]">
              Hello {selfName.split(" ")[0]}!
            </p>
            <div className="flex items-center gap-2.5 flex-wrap">
              <h1 className="text-[20px] sm:text-[24px] font-bold text-[#203430] tracking-tight">
                Payroll & Compensation Hub
              </h1>
              <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-[#0E4D41] bg-[#E4F2D3] px-2 py-0.5 rounded-[7px] tabular-nums">
                {CURRENT_CYCLE()} · {runStatusLabel(run.status)}
              </span>
            </div>
            <p className="text-[11.5px] sm:text-[12px] text-[#63716E] mt-0.5">
              Viewing as <span className="font-bold text-[#0E4D41]">Finance Manager</span> ·{" "}
              {identity.deptHint} ({selfId}) · {payroll.headcount} Employees on payroll
            </p>
          </div>

          <div className="hidden sm:flex items-center gap-2 flex-wrap">
            <button
              type="button"
              onClick={() => navigate("/compensation/payroll")}
              className="h-9 px-3.5 rounded-xl text-[12px] font-semibold flex items-center gap-1.5 cursor-pointer border-none bg-[#0E4D41] hover:bg-[#0B3C32] text-white transition-colors whitespace-nowrap"
            >
              <CircleDollarSign className="h-3.5 w-3.5" />
              <span>{nextPayrollStep.cta}</span>
            </button>
            <button
              type="button"
              onClick={() => navigate("/compensation/increments")}
              className="h-9 px-3.5 rounded-xl bg-white hover:bg-[#F7F9F8] text-[#203430] border border-[#DCE2E0] text-[12px] font-semibold flex items-center gap-1.5 cursor-pointer transition-colors whitespace-nowrap"
            >
              <TrendingUp className="h-3.5 w-3.5 text-[#0E4D41]" />
              <span>Increments{pendingInc.length ? ` (${pendingInc.length})` : ""}</span>
            </button>
            <button
              type="button"
              onClick={() => navigate("/compensation/benefits")}
              className="h-9 px-3.5 rounded-xl bg-white hover:bg-[#F7F9F8] text-[#203430] border border-[#DCE2E0] text-[12px] font-semibold flex items-center gap-1.5 cursor-pointer transition-colors whitespace-nowrap"
            >
              <HeartPulse className="h-3.5 w-3.5 text-[#0E4D41]" />
              <span>Medical Claims{pendingClaims.length ? ` (${pendingClaims.length})` : ""}</span>
            </button>
            {user?.roleId && canAccessNav(user.roleId, "reports") && (
              <button
                type="button"
                onClick={() => navigate("/reports")}
                className="h-9 px-3 rounded-xl bg-white hover:bg-[#F7F9F8] text-[#203430] border border-[#DCE2E0] text-[12px] font-semibold flex items-center gap-1.5 cursor-pointer transition-colors whitespace-nowrap"
              >
                <Download className="h-3.5 w-3.5 text-[#0E4D41]" />
                <span>Reports</span>
              </button>
            )}
          </div>
        </div>

        <RoleScopeBanner module="payroll" />

        <Card className="p-5 border border-[#EBECEB] rounded-[16px] bg-white shadow-2xs">
          <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
            <div className="min-w-0">
              <p className="text-[10px] font-black uppercase tracking-[0.08em] text-[#006B5F]">
                This month’s payroll
              </p>
              <h2 className="text-[18px] font-bold text-[#203430] mt-1">{nextPayrollStep.title}</h2>
              <p className="text-[12px] text-[#63716E] mt-1.5 leading-relaxed max-w-2xl">
                {nextPayrollStep.detail}
              </p>
              <p className="text-[12px] font-semibold text-[#0E4D41] mt-2">
                {processedCount} of {employees.length} payslips ready · {runStatusLabel(run.status)}
              </p>
            </div>
            <button
              type="button"
              onClick={() => navigate("/compensation/payroll")}
              className="h-9 px-5 rounded-xl text-xs font-bold text-white bg-[#35BFA3] hover:bg-[#28C2A9] shadow-2xs cursor-pointer whitespace-nowrap shrink-0 self-start lg:self-center"
            >
              {nextPayrollStep.cta}
            </button>
          </div>
        </Card>

        {/* 4 actionable finance KPIs */}
        <StatSummaryGrid pageId="financeDashboard">
          {[
            {
              id: "net",
              label: "Net Payroll",
              val: format(payroll.totalNet),
              unit: CURRENT_CYCLE(),
              sub: `${processedCount} of ${employees.length} payslips ready · ${runStatusLabel(run.status)}`,
              onClick: () => navigate("/compensation/payroll"),
            },
            {
              id: "queue",
              label: "Waiting On You",
              val: String(queue.length),
              unit: queue.length === 1 ? "Item" : "Items",
              sub: `${pendingInc.length} Inc · ${pendingClaims.length} Medical · ${pendingLoans.length} Loan`,
              onClick: () =>
                document.getElementById("finance-approvals-card")?.scrollIntoView({ behavior: "smooth" }),
            },
            {
              id: "medical",
              label: "Medical Used",
              val: `${medUtilPct.toFixed(1)}%`,
              unit: "of limit",
              sub: `${format(medUsed)} of ${format(medLimit)} · ${toPay.length} to pay`,
              onClick: () => navigate("/compensation/benefits"),
            },
            {
              id: "loans",
              label: "Loans Outstanding",
              val: format(loansOutstanding),
              unit: `${activeLoans.length} active`,
              sub: `${format(monthlyEmiRecovery)}/mo scheduled EMI recovery`,
              onClick: () => navigate("/compensation/loans"),
            },
          ].map((kpi, idx) => (
            <StatSummaryCard
              key={kpi.id}
              tone={TOP_STAT_TONE_SEQUENCE[idx % TOP_STAT_TONE_SEQUENCE.length]}
              label={kpi.label}
              value={kpi.val}
              unit={kpi.unit}
              summary={kpi.sub}
              onClick={kpi.onClick}
              className="border-none shadow-sm hover:shadow-md"
              actionSlot={<ArrowUpRight className="h-4 w-4 text-[#35BFA3] shrink-0" />}
            />
          ))}
        </StatSummaryGrid>

        {/* ROW 1: Balanced 8 / 4 Top Bento Row (Payroll Trend + Approval Queue) */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-stretch">
          <div className="lg:col-span-8 min-w-0">
            <PayrollTrendCard monthlyTrend={monthlyTrend} trendYear={year} format={format} />
          </div>

          <div id="finance-approvals-card" className="lg:col-span-4 min-w-0">
            <motion.div
              className="h-full"
              initial={prefersReducedMotion ? false : { opacity: 0, y: 16 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.45, delay: 0.08, ease: [0.22, 1, 0.36, 1] }}
            >
              <Card className="p-5 border-none shadow-sm rounded-[16px] bg-white h-full flex flex-col justify-between">
                <div>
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
                    <div className="py-12 px-4 text-center rounded-xl bg-[#F8FCF3] border border-[#E4F2D3] space-y-1.5">
                      <CheckCircle2 className="h-7 w-7 text-[#0E4D41] mx-auto" />
                      <p className="text-[13px] font-bold text-[#203430]">You're all caught up</p>
                      <p className="text-[11px] text-[#63716E]">
                        No pending increment or medical claim approvals waiting on Finance.
                      </p>
                    </div>
                  ) : (
                    <div className="divide-y divide-[#EEF1F0]">
                      {queuePreview.map((q) => (
                        <div key={q.key} className="flex items-center gap-3 py-2.5">
                          <div className="min-w-0 flex-1 space-y-1">
                            <EmployeeCell employee={empById.get(q.employeeId)} fallbackId={q.employeeId} />
                            <p className="text-[11px] text-[#63716E] truncate flex items-center gap-1.5">
                              <span
                                className={cn(
                                  "px-1.5 py-0.5 rounded-full text-[10px] font-bold shrink-0",
                                  q.kind === "Increment"
                                    ? "bg-[#E4F2D3] text-[#0E4D41]"
                                    : q.kind === "Medical"
                                    ? "bg-[#FFF8E7] text-[#203430]"
                                    : "bg-[#EDF5F3] text-[#0E4D41]"
                                )}
                              >
                                {q.kind}
                              </span>
                              <span className="truncate">{q.summary}</span>
                            </p>
                          </div>
                          <Link
                            to={q.href}
                            className="h-8 px-3 rounded-[8px] bg-[#0E4D41] hover:bg-[#0B3C32] text-white text-[11px] font-bold flex items-center shrink-0 transition-colors"
                          >
                            Review
                          </Link>
                        </div>
                      ))}
                    </div>
                  )}
                </div>

                <div className="pt-3 mt-3 border-t border-[#F0F2F1] flex items-center justify-between gap-2 text-[11.5px] font-bold">
                  <Link to="/compensation/increments" className="text-[#0E4D41] hover:text-[#35BFA3] transition-colors">
                    Increments →
                  </Link>
                  <Link to="/compensation/benefits" className="text-[#0E4D41] hover:text-[#35BFA3] transition-colors">
                    Claims →
                  </Link>
                  <Link to="/compensation/loans" className="text-[#0E4D41] hover:text-[#35BFA3] transition-colors">
                    Loans →
                  </Link>
                </div>
              </Card>
            </motion.div>
          </div>
        </div>

        {/* ROW 2: Balanced 3-Column Bento Grid (Department Payroll + Medical Donut + Increments & Loans) */}
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-12 gap-5 items-stretch">
          <div className="lg:col-span-4 min-w-0">
            <DepartmentPayrollCard
              chartPeriod={chartPeriod}
              chartPeriodNote={chartPeriodNote}
              deptData={chartData}
              format={format}
            />
          </div>
          <div className="lg:col-span-4 min-w-0">
            <MedicalClaimsDonutCard
              medicalByCategory={medicalByCategory}
              medUtilPct={medUtilPct}
              medUsedLabel={format(medUsed)}
              medLimitLabel={format(medLimit)}
              format={format}
            />
          </div>
          <div className="md:col-span-2 lg:col-span-4 min-w-0">
            <IncrementsLoansCard
              incrementStatus={incrementStatus}
              budgetUsed={budgetUsed}
              budgetTotal={ANNUAL_INCREMENT_BUDGET}
              loansByType={loansByType}
              loansOutstandingLabel={format(loansOutstanding)}
              format={format}
            />
          </div>
        </div>

        {/* ROW 3: Balanced 7 / 5 Bottom Bento Row (Cycle Deductions & Pay Structures + Recent Decisions) */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-stretch">
          <div className="lg:col-span-7 min-w-0">
            <Card className="p-5 border-none shadow-sm rounded-[16px] bg-white h-full flex flex-col justify-between">
              <div>
                <div className="flex items-start justify-between gap-3 mb-4">
                  <div>
                    <h3 className="text-[16px] font-bold text-[#203430]">
                      Deductions &amp; pay structures
                    </h3>
                    <p className="text-[12px] text-[#63716E] mt-0.5">
                      {CURRENT_CYCLE()} gross-to-net withholdings &amp; active salary templates
                    </p>
                  </div>
                  <Link
                    to="/compensation/structures"
                    className="text-[11.5px] font-bold text-[#0E4D41] hover:text-[#35BFA3] transition-colors shrink-0"
                  >
                    Pay structures →
                  </Link>
                </div>

                {/* Cycle withholdings strip */}
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 mb-4">
                  <div className="rounded-xl bg-[#F8FCF3] border border-[#E4F2D3] p-3">
                    <p className="text-[10.5px] font-semibold text-[#63716E]">Gross Earnings</p>
                    <p className="text-[15px] font-bold text-[#0E4D41] tabular-nums mt-0.5">
                      {format(cycleLedger.gross)}
                    </p>
                    <p className="text-[10px] text-[#63716E] mt-0.5">Base + allowances</p>
                  </div>
                  <div className="rounded-xl bg-[#F9FAFA] border border-[#EEF1F0] p-3">
                    <p className="text-[10.5px] font-semibold text-[#63716E]">Tax &amp; Statutory</p>
                    <p className="text-[15px] font-bold text-[#203430] tabular-nums mt-0.5">
                      -{format(cycleLedger.statutory)}
                    </p>
                    <p className="text-[10px] text-[#63716E] mt-0.5">Withholding &amp; funds</p>
                  </div>
                  <div className="rounded-xl bg-[#FFFDF4] border border-[#F3E9C6] p-3">
                    <p className="text-[10.5px] font-semibold text-[#63716E]">Late &amp; Absence</p>
                    <p className="text-[15px] font-bold text-[#8A5A00] tabular-nums mt-0.5">
                      -{format(cycleLedger.attendance)}
                    </p>
                    <p className="text-[10px] text-[#63716E] mt-0.5">
                      {cycleLedger.lateFlags} late arrival{cycleLedger.lateFlags === 1 ? "" : "s"}
                    </p>
                  </div>
                  <div className="rounded-xl bg-[#F9FAFA] border border-[#EEF1F0] p-3">
                    <p className="text-[10.5px] font-semibold text-[#63716E]">Loan EMI</p>
                    <p className="text-[15px] font-bold text-[#203430] tabular-nums mt-0.5">
                      -{format(cycleLedger.loanEmi)}
                    </p>
                    <p className="text-[10px] text-[#63716E] mt-0.5">
                      {cycleLedger.loanStaff} scheduled EMI
                    </p>
                  </div>
                </div>

                {/* Active pay structures coverage */}
                <div>
                  <div className="flex items-center justify-between mb-2">
                    <p className="text-[10.5px] font-bold uppercase tracking-[0.07em] text-[#63716E]">
                      Active pay templates
                    </p>
                    <span className="text-[11px] font-medium text-[#63716E] tabular-nums">
                      {activeStructureCards.length} active plan{activeStructureCards.length === 1 ? "" : "s"}
                    </span>
                  </div>

                  {activeStructureCards.length === 0 ? (
                    <div className="py-6 text-center rounded-xl bg-[#F9FAFA] border border-[#EEF1F0] text-[12px] text-[#63716E]">
                      No active pay structures configured yet.
                    </div>
                  ) : (
                    <div className="divide-y divide-[#EEF1F0]">
                      {activeStructureCards.map((s) => (
                        <Link
                          key={s.id}
                          to="/compensation/structures"
                          className="group flex items-center justify-between gap-3 py-2.5 hover:bg-[#F8FCF3]/70 -mx-2 px-2 rounded-lg transition-colors"
                        >
                          <div className="flex items-center gap-2.5 min-w-0">
                            <span className="h-8 w-8 rounded-lg bg-[#E4F2D3] text-[#0E4D41] flex items-center justify-center shrink-0">
                              <Layers className="h-4 w-4" />
                            </span>
                            <div className="min-w-0">
                              <p className="text-[13px] font-semibold text-[#203430] truncate">
                                {s.name}
                              </p>
                              <p className="text-[11px] text-[#63716E] truncate">
                                {s.scope} · +{format(s.fixedAllowances)}/mo allowances · {s.deductionRules} rules
                              </p>
                            </div>
                          </div>
                          <div className="flex items-center gap-2 shrink-0">
                            <span className="px-2.5 py-0.5 rounded-full bg-[#F4F6F5] text-[#203430] text-[11px] font-bold tabular-nums">
                              {s.enrolled} staff
                            </span>
                            <ChevronRight className="h-4 w-4 text-[#A4ACAB] group-hover:text-[#0E4D41] transition-colors" />
                          </div>
                        </Link>
                      ))}
                    </div>
                  )}
                </div>
              </div>

              <div className="pt-3 mt-3 border-t border-[#F0F2F1] flex flex-wrap items-center justify-between gap-2 text-[11.5px] font-bold">
                <button
                  type="button"
                  onClick={() => setShowPoliciesModal(true)}
                  className="inline-flex items-center gap-1.5 text-[#0E4D41] hover:text-[#35BFA3] transition-colors cursor-pointer bg-transparent border-none p-0"
                >
                  <SlidersHorizontal className="h-3.5 w-3.5" />
                  <span>Configure late &amp; medical policy rules</span>
                </button>
                <Link to="/compensation/payroll" className="text-[#0E4D41] hover:text-[#35BFA3] transition-colors">
                  Payroll Ledger →
                </Link>
              </div>
            </Card>
          </div>

          <div className="lg:col-span-5 min-w-0">
            <Card className="p-5 border-none shadow-sm rounded-[16px] bg-white h-full flex flex-col justify-between">
              <div>
                <div className="flex items-center justify-between mb-4">
                  <div>
                    <h3 className="text-[16px] font-bold text-[#203430]">Recent decisions</h3>
                    <p className="text-[12px] text-[#63716E] mt-0.5">Latest approved &amp; rejected outcomes</p>
                  </div>
                  {user?.roleId && canAccessNav(user.roleId, "reports") ? (
                    <Link
                      to="/reports"
                      className="text-[11.5px] font-bold text-[#0E4D41] hover:text-[#35BFA3] transition-colors"
                    >
                      Cost Reports →
                    </Link>
                  ) : (
                    <span className="px-2.5 py-0.5 rounded-full bg-[#F4F6F5] text-[11px] font-bold text-[#63716E] tabular-nums">
                      Last {decisions.length}
                    </span>
                  )}
                </div>

                {decisions.length === 0 ? (
                  <p className="text-[13px] text-[#63716E] py-8 text-center">No recent decisions logged.</p>
                ) : (
                  <div className="divide-y divide-[#EEF1F0]">
                    {decisions.slice(0, 5).map((d) => {
                      const emp = empById.get(d.employeeId);
                      return (
                        <div key={d.key} className="flex items-center justify-between gap-3 py-2.5">
                          <div className="flex items-center gap-2.5 min-w-0">
                            {emp?.avatar ? (
                              <img
                                src={emp.avatar}
                                alt={emp.name}
                                className="h-7 w-7 rounded-full object-cover shrink-0"
                              />
                            ) : (
                              <span className="h-7 w-7 rounded-full bg-[#E4F2D3] text-[#0E4D41] text-[10px] font-bold flex items-center justify-center shrink-0">
                                {(emp?.name || d.employeeId).slice(0, 2).toUpperCase()}
                              </span>
                            )}
                            <div className="min-w-0">
                              <p className="text-[12.5px] font-semibold text-[#203430] truncate">
                                {emp?.name || d.employeeId}
                              </p>
                              <p className="text-[11px] text-[#63716E] truncate">
                                {d.label}
                                {d.on ? ` · ${d.on}` : ""}
                              </p>
                            </div>
                          </div>
                          <StatusPill status={d.status} />
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            </Card>
          </div>
        </div>
      </div>

      {/* Footer */}
      <footer className="mt-8 py-4 border-t border-[#E5E6E6] flex flex-col sm:flex-row items-center justify-between gap-4">
        <p className="text-[12px] font-bold text-[#203430]">Copyright © 2025 Peterdraw</p>
        <div className="flex gap-6">
          <a href="#" className="text-[12px] text-[#63716E] hover:text-[#35BFA3] transition-colors">
            Privacy Policy
          </a>
          <a href="#" className="text-[12px] text-[#63716E] hover:text-[#35BFA3] transition-colors">
            Term and conditions
          </a>
          <a href="#" className="text-[12px] text-[#63716E] hover:text-[#35BFA3] transition-colors">
            Contact
          </a>
        </div>
      </footer>

      <MobileQuickActionBar
        actions={[
          {
            id: "fin-payroll",
            label: nextPayrollStep.cta,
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

      {showPoliciesModal && (
        <PolicyRulesModal initialTab="late" onClose={() => setShowPoliciesModal(false)} />
      )}
    </AppLayout>
  );
}
