import * as React from "react";
import { useNavigate } from "react-router-dom";
import { AppLayout } from "../components/layout/AppLayout";
import {
  getCollection,
  saveCollection,
  Employee,
  PayStructure,
  EmployeeCompensationOverride,
} from "../lib/db";
import { cn } from "../lib/utils";
import { Card, StatSummaryCard, StatSummaryGrid } from "../components/ui/LayoutAddons";
import { TOP_STAT_TONE_SEQUENCE } from "../lib/topStatConfig";
import {
  ChevronLeft,
  ChevronRight,
  Filter,
  Search,
  ChevronDown,
  ArrowUpDown,
  CircleDollarSign,
  Clock,
  CheckCircle,
  FileText,
  Calendar,
  Activity,
  Check,
  X,
  Layers,
  Sliders,
  SlidersHorizontal,
} from "lucide-react";
import { useAuth } from "../context/AuthContext";
import { filterByRoleScope } from "../lib/roleScope";
import { MobileQuickActionBar, MobileQuickAction } from "../components/layout/MobileQuickActionBar";
import {
  LineChart,
  Line,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  ResponsiveContainer,
} from "recharts";
import { EmployeePayrollModal } from "../components/payroll/EmployeePayrollModal";
import { PayslipModal } from "../components/payroll/PayslipModal";
import { PayrollRunBar } from "../components/payroll/PayrollRunBar";
import { PolicyRulesModal } from "../components/finance/PolicyRulesModal";
import {
  getEmployeePayStructure,
  getEmployeeOverride,
  calculateEmployeePayrollBreakdown,
  getMonthlyPayrollAnalytics,
  periodEndOf,
} from "../lib/payrollResolver";
import { isLocked, money, payslipStatusLabel, periodKey, periodLabel, recordsForPeriod, upsertPayrollRecord } from "../lib/payrollRun";
import { currentCycleParts } from "../lib/cycle";
import { getPayableArrears, getPayableClaims } from "../lib/finance";
import { logAudit } from "../lib/audit";
import { MobileEmployeeCard } from "../components/ui/MobileEmployeeCard";

function SegmentedProgressBar({
  distribution,
}: {
  distribution: { color: string; percentage: number }[];
}) {
  const segments = 60;
  return (
    <div className="flex gap-[2px] w-full h-[41px]">
      {Array.from({ length: segments }).map((_, i) => {
        const threshold = (i / segments) * 100;
        let activeColor = "#E5E6E6";
        let cumulative = 0;
        for (const item of distribution) {
          cumulative += item.percentage;
        }
        // Determine segment color based on cumulative distribution
        let running = 0;
        for (const item of distribution) {
          running += item.percentage;
          if (threshold < running) {
            activeColor = item.color;
            break;
          }
        }
        return (
          <div
            key={i}
            className="flex-1 rounded-[2px]"
            style={{ backgroundColor: activeColor }}
          />
        );
      })}
    </div>
  );
}

export default function PayrollPage({ embedded = false }: { embedded?: boolean } = {}) {
  const navigate = useNavigate();
  const { canManage, isOwnOnly, user } = useAuth();
  const canRunPayroll = canManage("payroll");
  const payrollOwnOnly = isOwnOnly("payroll");
  const [payrollsRaw, setPayrolls] = React.useState<any[]>(() =>
    getCollection<any[]>("db_payroll", [])
  );

  const [employeesRaw] = React.useState<Employee[]>(() =>
    getCollection<Employee[]>("db_employees", [])
  );

  const payrolls = React.useMemo(
    () =>
      user ? filterByRoleScope(payrollsRaw, user.roleId, "payroll") : payrollsRaw,
    [payrollsRaw, user]
  );
  const employees = React.useMemo(
    () =>
      user
        ? filterByRoleScope(employeesRaw, user.roleId, "payroll")
        : employeesRaw,
    [employeesRaw, user]
  );
  const [payStructures, setPayStructures] = React.useState<PayStructure[]>(() =>
    getCollection<PayStructure[]>("db_pay_structures", [])
  );
  const [compOverrides, setCompOverrides] = React.useState<EmployeeCompensationOverride[]>(() =>
    getCollection<EmployeeCompensationOverride[]>("db_comp_overrides", [])
  );

  // Synchronize db updates
  React.useEffect(() => {
    const handleDbUpdate = () => {
      setPayrolls(getCollection<any[]>("db_payroll", []));
      setPayStructures(getCollection<PayStructure[]>("db_pay_structures", []));
      setCompOverrides(getCollection<EmployeeCompensationOverride[]>("db_comp_overrides", []));
    };
    window.addEventListener("db_updated", handleDbUpdate);
    window.addEventListener("storage", handleDbUpdate);
    return () => {
      window.removeEventListener("db_updated", handleDbUpdate);
      window.removeEventListener("storage", handleDbUpdate);
    };
  }, []);

  // Monthly Payroll Period selector state (Default June 2035 matching Figma)
  // Opens on the current cycle (month after the last paid payroll)
  const [selectedMonth, setSelectedMonth] = React.useState(() => currentCycleParts().month);
  const [selectedYear, setSelectedYear] = React.useState(() => currentCycleParts().year);

  React.useEffect(() => {
    setStatusFilter("All");
    setCurrentPage(1);
  }, [selectedMonth, selectedYear]);
  const [isMonthPickerOpen, setIsMonthPickerOpen] = React.useState(false);
  const monthPickerRef = React.useRef<HTMLDivElement>(null);

  const monthsList = [
    "January",
    "February",
    "March",
    "April",
    "May",
    "June",
    "July",
    "August",
    "September",
    "October",
    "November",
    "December",
  ];
  const yearsList = ["2034", "2035", "2036"];

  // Search, Filter & Sort states
  const [searchTerm, setSearchTerm] = React.useState("");
  const [statusFilter, setStatusFilter] = React.useState("All");
  const [isFilterOpen, setIsFilterOpen] = React.useState(false);
  const filterRef = React.useRef<HTMLDivElement>(null);

  const [sortBy, setSortBy] = React.useState("Name");
  const [sortDirection, setSortDirection] = React.useState<"asc" | "desc">("asc");
  const [isSortOpen, setIsSortOpen] = React.useState(false);
  const sortRef = React.useRef<HTMLDivElement>(null);

  // Pagination states
  const [currentPage, setCurrentPage] = React.useState(1);
  const [pageSize, setPageSize] = React.useState(10);
  const [isPageSizeOpen, setIsPageSizeOpen] = React.useState(false);
  const pageSizeRef = React.useRef<HTMLDivElement>(null);

  // Modal & Toast states
  const [selectedEmployee, setSelectedEmployee] = React.useState<any | null>(null);
  const [isModalOpen, setIsModalOpen] = React.useState(false);
  const [toast, setToast] = React.useState<string | null>(null);

  // Payslip inspection modal states
  const [payslipEmployee, setPayslipEmployee] = React.useState<any | null>(null);
  const [isPayslipModalOpen, setIsPayslipModalOpen] = React.useState(false);
  const [isPoliciesModalOpen, setIsPoliciesModalOpen] = React.useState(false);

  // Chart reporting period & interactive series states
  const [chartYear, setChartYear] = React.useState("2035");
  const [isChartYearOpen, setIsChartYearOpen] = React.useState(false);
  const chartYearRef = React.useRef<HTMLDivElement>(null);
  const [visibleSeries, setVisibleSeries] = React.useState<{
    salary: boolean;
    overtime: boolean;
    incentives: boolean;
  }>({
    salary: true,
    overtime: true,
    incentives: true,
  });

  // Breakdown card period scope
  const [breakdownScope, setBreakdownScope] = React.useState<"current" | "annual">("current");
  const [isBreakdownScopeOpen, setIsBreakdownScopeOpen] = React.useState(false);
  const breakdownScopeRef = React.useRef<HTMLDivElement>(null);

  const showToast = (msg: string) => {
    setToast(msg);
    setTimeout(() => {
      setToast((prev) => (prev === msg ? null : prev));
    }, 4000);
  };

  // Close dropdowns on click outside
  React.useEffect(() => {
    function handleClickOutside(e: MouseEvent) {
      if (filterRef.current && !filterRef.current.contains(e.target as Node)) {
        setIsFilterOpen(false);
      }
      if (sortRef.current && !sortRef.current.contains(e.target as Node)) {
        setIsSortOpen(false);
      }
      if (monthPickerRef.current && !monthPickerRef.current.contains(e.target as Node)) {
        setIsMonthPickerOpen(false);
      }
      if (pageSizeRef.current && !pageSizeRef.current.contains(e.target as Node)) {
        setIsPageSizeOpen(false);
      }
      if (chartYearRef.current && !chartYearRef.current.contains(e.target as Node)) {
        setIsChartYearOpen(false);
      }
      if (breakdownScopeRef.current && !breakdownScopeRef.current.contains(e.target as Node)) {
        setIsBreakdownScopeOpen(false);
      }
    }
    document.addEventListener("mousedown", handleClickOutside);
    return () => document.removeEventListener("mousedown", handleClickOutside);
  }, []);

  // Helper parse numeric amounts
  const parseAmount = (valStr: any) => {
    if (!valStr || valStr === "—") return 0;
    if (typeof valStr === "number") return valStr;
    return parseFloat(String(valStr).replace(/[$,]/g, "")) || 0;
  };

  // Compile monthly records:
  // If records exist in payrolls for the selected month/year, use them.
  // In June 2035, the primary records match the approved Figma dataset.
  const activePeriodLabel = `${selectedMonth} ${selectedYear}`;

  // Build unified payroll items for the period:
  // Maps all eligible employees to their current period payroll status (Paid, Processed, Draft, Pending, or Not Processed)
  const currentPeriodPayrolls = React.useMemo(() => {
    const list: any[] = [];
    const processedIds = new Set<string>();

    const targetMonthAbbr = String(selectedMonth || "").slice(0, 3).toLowerCase();
    const targetYearSuffix = String(selectedYear || "").slice(-2);

    // 1. Add existing payroll records matching this period
    (payrolls || []).forEach((p) => {
      if (!p) return;
      const pDate = String(p.date || "").toLowerCase();
      const matchesMonth = targetMonthAbbr ? pDate.includes(targetMonthAbbr) : false;
      const matchesYear = pDate.includes(targetYearSuffix) || pDate.includes(selectedYear);

      if (matchesMonth && matchesYear) {
        const struc = getEmployeePayStructure(p.id, p.subRole || p.dept, payStructures);
        const override = getEmployeeOverride(p.id, struc?.id, compOverrides);

        list.push({
          ...p,
          structureId: p.structureId || struc?.id,
          structureName: p.structureName || struc?.name,
          hasOverride: p.hasOverride !== undefined ? p.hasOverride : !!override,
        });
        if (p.id) processedIds.add(p.id);
      }
    });

    // 2. For employees without a processed payroll record this period, surface them as 'Not Processed'
    // so administrators can initiate "Process Payroll" directly from the Payroll List,
    // computed dynamically from assigned pay structures and compensation overrides
    (employees || []).forEach((emp) => {
      if (!emp || !emp.id) return;
      if (!processedIds.has(emp.id)) {
        const struc = getEmployeePayStructure(emp.id, emp.dept, payStructures);
        const override = getEmployeeOverride(emp.id, struc?.id, compOverrides);
        const breakdown = calculateEmployeePayrollBreakdown({
          employee: emp,
          structure: struc,
          override,
          periodEnd: periodEndOf(selectedMonth, selectedYear),
          // Same approved medical claims the payslip modal will add, so list and modal agree
          customReimbursements: getPayableClaims(emp.id).map((c) => ({
            id: c.id,
            name: `Medical claim ${c.id}`,
            amount: c.approvedAmount ?? c.amount,
          })),
          arrears: getPayableArrears(emp.id).reduce((s, x) => s + x.amount, 0),
        });

        list.push({
          id: emp.id,
          name: emp.name || "Employee",
          role: emp.role || "Staff",
          subRole: emp.dept || "Department",
          date: `28 ${(selectedMonth || "Jun").slice(0, 3)} ${targetYearSuffix}`,
          salary: `$${breakdown.baseSalary.toLocaleString()}`,
          allowance: `$${breakdown.totalAllowances.toLocaleString()}`,
          overtime: breakdown.overtimeAmount > 0 ? `$${breakdown.overtimeAmount.toLocaleString()}` : "—",
          incen: breakdown.incentiveAmount > 0 ? `$${breakdown.incentiveAmount.toLocaleString()}` : "—",
          deduct: `$${breakdown.totalDeductions.toLocaleString()}`,
          total: `$${breakdown.netPayable.toLocaleString()}`,
          status: "Not Processed",
          avatar:
            emp.avatar ||
            "https://images.unsplash.com/photo-1534528741775-53994a69daeb?auto=format&fit=facearea&facepad=2&w=100&h=100&q=80",
          structureId: struc?.id,
          structureName: struc?.name,
          hasOverride: !!override,
        });
      }
    });

    return list;
  }, [
    payrolls,
    employees,
    payStructures,
    compOverrides,
    selectedMonth,
    selectedYear,
  ]);

  // Aggregate metrics for KPI cards
  const totalBaseSalary = currentPeriodPayrolls.reduce(
    (sum, item) => sum + parseAmount(item.salary),
    0
  );
  const totalAllowances = currentPeriodPayrolls.reduce(
    (sum, item) => sum + parseAmount(item.allowance),
    0
  );
  const totalOvertime = currentPeriodPayrolls.reduce(
    (sum, item) => sum + parseAmount(item.overtime),
    0
  );
  const totalIncentives = currentPeriodPayrolls.reduce(
    (sum, item) => sum + parseAmount(item.incen),
    0
  );
  const totalPayrollDeductions = currentPeriodPayrolls.reduce(
    (sum, item) => sum + parseAmount(item.deduct),
    0
  );
  const totalNetPay = currentPeriodPayrolls.reduce(
    (sum, item) => sum + parseAmount(item.total),
    0
  );

  const totalEarningsAlloc =
    totalBaseSalary + totalAllowances + totalOvertime + totalIncentives;
  const salaryPct = totalEarningsAlloc
    ? Math.round((totalBaseSalary / totalEarningsAlloc) * 100)
    : 0;
  const allowancePct = totalEarningsAlloc
    ? Math.round((totalAllowances / totalEarningsAlloc) * 100)
    : 0;
  const overtimePct = totalEarningsAlloc
    ? Math.round((totalOvertime / totalEarningsAlloc) * 100)
    : 0;
  const incentivesPct = totalEarningsAlloc
    ? Math.round((totalIncentives / totalEarningsAlloc) * 100)
    : 0;
  const deductionsPct = totalEarningsAlloc
    ? Math.round((totalPayrollDeductions / totalEarningsAlloc) * 100)
    : 0;

  // Monthly payroll ledger analytics for selected chartYear
  const dynamicPayrollOverviewData = React.useMemo(() => {
    return getMonthlyPayrollAnalytics(
      chartYear,
      payrolls,
      employees,
      payStructures,
      compOverrides
    );
  }, [chartYear, payrolls, employees, payStructures, compOverrides]);

  // Filtered and Sorted payrolls
  const filteredPayrolls = React.useMemo(() => {
    const q = (searchTerm || "").trim().toLowerCase();
    const stFilter = (statusFilter || "All").toLowerCase();

    let list = (currentPeriodPayrolls || []).filter((p) => {
      if (!p) return false;
      const pName = String(p.name || "").toLowerCase();
      const pId = String(p.id || "").toLowerCase();
      const pRole = String(p.role || "").toLowerCase();
      const pSubRole = String(p.subRole || "").toLowerCase();
      const pStatus = String(p.status || "").toLowerCase();

      const matchesSearch =
        !q ||
        pName.includes(q) ||
        pId.includes(q) ||
        pRole.includes(q) ||
        pSubRole.includes(q);

      const matchesStatus =
        stFilter === "all" ||
        (stFilter === "remaining" && pStatus !== "processed" && pStatus !== "paid") ||
        pStatus === stFilter;

      return matchesSearch && matchesStatus;
    });

    // Sort
    list.sort((a, b) => {
      let valA: any = a.name;
      let valB: any = b.name;

      if (sortBy === "Name") {
        valA = a.name || "";
        valB = b.name || "";
      } else if (sortBy === "Salary") {
        valA = parseAmount(a.salary);
        valB = parseAmount(b.salary);
      } else if (sortBy === "Total") {
        valA = parseAmount(a.total);
        valB = parseAmount(b.total);
      } else if (sortBy === "Status") {
        valA = a.status || "";
        valB = b.status || "";
      } else if (sortBy === "Date") {
        valA = a.date || "";
        valB = b.date || "";
      }

      if (typeof valA === "number" && typeof valB === "number") {
        return sortDirection === "asc" ? valA - valB : valB - valA;
      }
      return sortDirection === "asc"
        ? String(valA).localeCompare(String(valB))
        : String(valB).localeCompare(String(valA));
    });

    return list;
  }, [currentPeriodPayrolls, searchTerm, statusFilter, sortBy, sortDirection]);

  // Paginated records
  const totalResults = filteredPayrolls.length;
  const totalPages = Math.max(1, Math.ceil(totalResults / pageSize));
  const paginatedPayrolls = React.useMemo(() => {
    const start = (currentPage - 1) * pageSize;
    return filteredPayrolls.slice(start, start + pageSize);
  }, [filteredPayrolls, currentPage, pageSize]);

  // Row Click opens modal
  const handleRowClick = (employee: any) => {
    setSelectedEmployee(employee);
    setIsModalOpen(true);
  };

  // Payslips are saved per employee AND period, and only while the period's run is Open.
  // Paying out happens for the whole period in the Payroll Run bar (maker-checker).
  const savePayslip = (updatedRecord: any, okMsg: string) => {
    if (!canRunPayroll) return;
    const res = upsertPayrollRecord(updatedRecord);
    if (!res.ok) {
      showToast(res.reason || "This payroll period is locked.");
      return;
    }
    setPayrolls(getCollection<any[]>("db_payroll", []));
    showToast(okMsg);
  };

  const handleSaveDraft = (updatedRecord: any) =>
    savePayslip(updatedRecord, `Saved ${updatedRecord.name}'s payslip. You can finish it later.`);

  const handleFinalize = (updatedRecord: any) => {
    savePayslip(updatedRecord, `${updatedRecord.name}'s payslip is ready.`);
    logAudit({
      module: "Payroll",
      action: "Finalized payslip",
      target: `${updatedRecord.id} · ${updatedRecord.name} · ${activePeriodLabel}`,
      amount: parseFloat(String(updatedRecord.total).replace(/[^0-9.-]/g, "")) || 0,
    });
  };

  const periodLocked = isLocked(activePeriodLabel);
  const showRunBar = !payrollOwnOnly && (canRunPayroll || user?.roleId === "hr_manager");
  const processedCount = currentPeriodPayrolls.filter(
    (p) => p.status === "Processed" || p.status === "Paid"
  ).length;
  const remainingCount = Math.max(0, currentPeriodPayrolls.length - processedCount);

  const focusRemainingPeople = () => {
    setStatusFilter("Remaining");
    setCurrentPage(1);
    document.getElementById("payroll-list")?.scrollIntoView({ behavior: "smooth", block: "start" });
  };

  // Stat-card trends: real change versus the previous month's payslips (no placeholder numbers)
  const prevKey = (() => {
    const [y, m] = periodKey(activePeriodLabel).split("-").map(Number);
    return m === 1 ? `${y - 1}-12` : `${y}-${String(m - 1).padStart(2, "0")}`;
  })();
  const prevRecords = recordsForPeriod(prevKey);
  const prevTotals = prevRecords.reduce(
    (t, p) => ({
      salary: t.salary + money(p.salary),
      allowance: t.allowance + money(p.allowance),
      overtime: t.overtime + money(p.overtime),
      incen: t.incen + money(p.incen),
    }),
    { salary: 0, allowance: 0, overtime: 0, incen: 0 }
  );
  const trendPct = (cur: number, prev: number) =>
    prev > 0 ? `${cur >= prev ? "+" : ""}${(((cur - prev) / prev) * 100).toFixed(1)}%` : "—";
  const trendLabel = prevRecords.length ? `vs ${periodLabel(prevKey).split(" ")[0]}` : "no prior month";

  const handleDownloadPayslip = (emp: any) => {
    setPayslipEmployee(emp);
    setIsPayslipModalOpen(true);
  };

  const body = (
    <>
      <div className="space-y-5 relative pb-16 sm:pb-0">
        {showRunBar && (
          <PayrollRunBar
            period={activePeriodLabel}
            headcount={currentPeriodPayrolls.length}
            processedCount={processedCount}
            onToast={showToast}
            onFocusUnprocessed={focusRemainingPeople}
          />
        )}

        {/* Real-time Interactive Toast Indicator */}
        {toast && (
          <div className="fixed bottom-16 sm:bottom-5 left-4 right-4 sm:left-auto sm:right-5 z-50 bg-[#203430] text-white px-4 sm:px-5 py-3 rounded-xl shadow-2xl flex items-center gap-2 border border-[#35BFA3] animate-in fade-in slide-in-from-bottom-2">
            <CheckCircle className="h-4 w-4 text-[#35BFA3] shrink-0" />
            <span className="text-[12px] sm:text-[13px] font-semibold">{toast}</span>
          </div>
        )}

        {/* =========================================================================
            ROW 1: FOUR SUMMARY CARDS
            ========================================================================= */}
        <StatSummaryGrid pageId="payroll">
          {[
            {
              label: "Total Salary",
              val: "$" + totalBaseSalary.toLocaleString(),
              unit: "Base",
              change: trendPct(totalBaseSalary, prevTotals.salary),
              trendPeriod: trendLabel,
            },
            {
              label: "Total Allowances",
              val: "$" + totalAllowances.toLocaleString(),
              unit: "Fixed",
              change: trendPct(totalAllowances, prevTotals.allowance),
              trendPeriod: trendLabel,
            },
            {
              label: "Total Overtime",
              val: "$" + totalOvertime.toLocaleString(),
              unit: "Extra Hrs",
              change: trendPct(totalOvertime, prevTotals.overtime),
              trendPeriod: trendLabel,
            },
            {
              label: "Total Incentives",
              val: "$" + totalIncentives.toLocaleString(),
              unit: "Bonuses",
              change: trendPct(totalIncentives, prevTotals.incen),
              trendPeriod: trendLabel,
            },
          ].map((stat, idx) => (
            <StatSummaryCard
              key={stat.label}
              tone={TOP_STAT_TONE_SEQUENCE[idx % TOP_STAT_TONE_SEQUENCE.length]}
              label={stat.label}
              value={stat.val}
              unit={stat.unit}
              summary={[stat.change, stat.trendPeriod].filter(Boolean).join(" ") || "Monthly cycle"}
            />
          ))}
        </StatSummaryGrid>

        {/* =========================================================================
            ROW 2: ANALYTICS (Payroll Overview Line Chart & Payroll Breakdown)
            ========================================================================= */}
        <div className="grid grid-cols-1 xl:grid-cols-2 gap-5">
          {/* Left: Payroll Overview Card */}
          <Card className="p-4 border border-[#EBECEB] rounded-[16px] bg-white shadow-2xs flex flex-col justify-between min-h-[277px]">
            <div className="flex items-center justify-between mb-2">
              <h3 className="text-[16px] font-semibold text-[#203430] tracking-[-0.04em] leading-[120%]">
                Payroll Overview
              </h3>

              {/* Functional Year / Period Selector */}
              <div className="relative" ref={chartYearRef}>
                <button
                  type="button"
                  onClick={() => setIsChartYearOpen(!isChartYearOpen)}
                  className="flex items-center gap-2 bg-[#E4F2D3] hover:bg-[#d8ecbe] px-3 py-1.5 rounded-[8px] text-[12px] font-bold text-[#0E4D41] transition-colors cursor-pointer"
                  title="Select reporting year"
                >
                  <span>
                    {chartYear === "2035"
                      ? "This Year (2035)"
                      : chartYear === "2034"
                      ? "Last Year (2034)"
                      : `Year ${chartYear}`}
                  </span>
                  <ChevronDown
                    className={cn(
                      "h-3 w-3 transition-transform",
                      isChartYearOpen && "rotate-180"
                    )}
                  />
                </button>

                {isChartYearOpen && (
                  <div className="absolute right-0 top-full mt-1.5 w-40 bg-white rounded-xl shadow-lg border border-[#E5E6E6] p-1.5 z-50 animate-in fade-in zoom-in-95 text-left">
                    <p className="text-[10px] font-bold text-[#63716E] uppercase tracking-wider px-2 py-1">
                      Reporting Period
                    </p>
                    {[
                      { key: "2034", label: "2034 (Last Year)" },
                      { key: "2035", label: "2035 (Current)" },
                      { key: "2036", label: "2036 (Forecast)" },
                    ].map((item) => (
                      <button
                        key={item.key}
                        type="button"
                        onClick={() => {
                          setChartYear(item.key);
                          setIsChartYearOpen(false);
                        }}
                        className={cn(
                          "w-full text-left px-2.5 py-1.5 rounded-lg text-xs font-medium flex items-center justify-between transition-colors cursor-pointer",
                          chartYear === item.key
                            ? "bg-[#E4F2D3] text-[#0E4D41] font-bold"
                            : "text-[#203430] hover:bg-[#F7F7F7]"
                        )}
                      >
                        <span>{item.label}</span>
                        {chartYear === item.key && (
                          <Check className="h-3 w-3 text-[#0E4D41]" />
                        )}
                      </button>
                    ))}
                  </div>
                )}
              </div>
            </div>

            {/* Interactive Legend (Click series to toggle visibility) */}
            <div className="flex gap-4 sm:gap-6 mb-3 flex-wrap">
              {[
                { key: "salary", label: "Salary", color: "#35BFA3" },
                { key: "overtime", label: "Overtime", color: "#006B5F" },
                { key: "incentives", label: "Incentives", color: "#F8C947" },
              ].map((l) => {
                const isActive = visibleSeries[l.key as keyof typeof visibleSeries];
                return (
                  <button
                    key={l.label}
                    type="button"
                    onClick={() =>
                      setVisibleSeries((prev) => ({
                        ...prev,
                        [l.key]: !prev[l.key as keyof typeof visibleSeries],
                      }))
                    }
                    className={cn(
                      "flex items-center gap-1.5 text-[12px] cursor-pointer transition-all select-none hover:opacity-80",
                      !isActive && "opacity-40 line-through"
                    )}
                    title={`Click to toggle ${l.label} series`}
                  >
                    <div
                      className="h-[3px] w-3 rounded-full"
                      style={{ backgroundColor: l.color }}
                    />
                    <span className="text-[#63716E] leading-[130%]">{l.label}</span>
                  </button>
                );
              })}
            </div>

            {/* Line Chart */}
            <div className="flex-1 min-h-[163px] w-full">
              <ResponsiveContainer width="100%" height={163}>
                <LineChart
                  data={dynamicPayrollOverviewData}
                  margin={{ top: 10, right: 15, left: -10, bottom: 0 }}
                >
                  <CartesianGrid strokeDasharray="0" vertical={false} stroke="#F7F7F7" />
                  <XAxis
                    dataKey="month"
                    axisLine={false}
                    tickLine={false}
                    tick={{ fontSize: 10, fill: "#63716E" }}
                    dy={5}
                  />
                  <YAxis
                    axisLine={false}
                    tickLine={false}
                    tick={{ fontSize: 10, fill: "#63716E" }}
                    domain={[0, "auto"]}
                    tickFormatter={(val) =>
                      `$${val >= 1000 ? `${(val / 1000).toFixed(0)}k` : val}`
                    }
                  />
                  <Tooltip
                    content={({ active, payload, label }) => {
                      if (!active || !payload || !payload.length) return null;
                      const sal =
                        (payload.find((p) => p.dataKey === "salary")?.value as number) || 0;
                      const ot =
                        (payload.find((p) => p.dataKey === "overtime")?.value as number) || 0;
                      const inc =
                        (payload.find((p) => p.dataKey === "incentives")?.value as number) || 0;
                      const total = sal + ot + inc;

                      return (
                        <div className="bg-white p-2.5 rounded-xl border border-[#EBECEB] shadow-xl text-[11px] space-y-1.5 min-w-[160px] animate-in fade-in">
                          <p className="font-bold text-[#203430] border-b border-[#EBECEB] pb-1">
                            {label} {chartYear}
                          </p>
                          {visibleSeries.salary && (
                            <div className="flex justify-between items-center text-[#63716E]">
                              <span className="flex items-center gap-1.5">
                                <span className="w-2 h-2 rounded-full bg-[#35BFA3]" />
                                Salary:
                              </span>
                              <span className="font-semibold text-[#203430]">
                                ${sal.toLocaleString()}
                              </span>
                            </div>
                          )}
                          {visibleSeries.overtime && (
                            <div className="flex justify-between items-center text-[#63716E]">
                              <span className="flex items-center gap-1.5">
                                <span className="w-2 h-2 rounded-full bg-[#35BFA3]" />
                                Overtime:
                              </span>
                              <span className="font-semibold text-[#203430]">
                                ${ot.toLocaleString()}
                              </span>
                            </div>
                          )}
                          {visibleSeries.incentives && (
                            <div className="flex justify-between items-center text-[#63716E]">
                              <span className="flex items-center gap-1.5">
                                <span className="w-2 h-2 rounded-full bg-[#F8C947]" />
                                Incentives:
                              </span>
                              <span className="font-semibold text-[#203430]">
                                ${inc.toLocaleString()}
                              </span>
                            </div>
                          )}
                          <div className="flex justify-between items-center border-t border-[#EBECEB] pt-1 text-[11px] font-bold text-[#0E4D41]">
                            <span>Total Payroll:</span>
                            <span>${total.toLocaleString()}</span>
                          </div>
                        </div>
                      );
                    }}
                  />
                  {visibleSeries.salary && (
                    <Line
                      type="monotone"
                      dataKey="salary"
                      stroke="#35BFA3"
                      strokeWidth={2.5}
                      dot={false}
                      activeDot={{ r: 4, stroke: "#35BFA3", strokeWidth: 2, fill: "#fff" }}
                    />
                  )}
                  {visibleSeries.overtime && (
                    <Line
                      type="monotone"
                      dataKey="overtime"
                      stroke="#006B5F"
                      strokeWidth={2}
                      dot={false}
                      activeDot={{ r: 4, stroke: "#006B5F", strokeWidth: 2, fill: "#fff" }}
                    />
                  )}
                  {visibleSeries.incentives && (
                    <Line
                      type="monotone"
                      dataKey="incentives"
                      stroke="#F8C947"
                      strokeWidth={2}
                      dot={false}
                      activeDot={{ r: 4, stroke: "#F8C947", strokeWidth: 2, fill: "#fff" }}
                    />
                  )}
                </LineChart>
              </ResponsiveContainer>
            </div>
          </Card>

          {/* Right: Payroll Breakdown Card */}
          <Card className="p-4 border border-[#EBECEB] rounded-[16px] bg-white shadow-2xs flex flex-col justify-between min-h-[277px]">
            <div className="flex items-center justify-between mb-2">
              <h3 className="text-[16px] font-semibold text-[#203430] tracking-[-0.04em] leading-[120%]">
                Payroll Breakdown
              </h3>

              {/* Functional Breakdown Scope Selector */}
              <div className="relative" ref={breakdownScopeRef}>
                <button
                  type="button"
                  onClick={() => setIsBreakdownScopeOpen(!isBreakdownScopeOpen)}
                  className="flex items-center gap-2 bg-white border border-[#DCE2E0] hover:bg-[#F7F9F8] px-3 py-1.5 rounded-[8px] text-[12px] font-semibold text-[#203430] transition-colors cursor-pointer"
                  title="Select breakdown scope"
                >
                  <span>
                    {breakdownScope === "current"
                      ? `${selectedMonth} ${selectedYear}`
                      : `Annual ${chartYear}`}
                  </span>
                  <ChevronDown
                    className={cn(
                      "h-3 w-3 transition-transform",
                      isBreakdownScopeOpen && "rotate-180"
                    )}
                  />
                </button>

                {isBreakdownScopeOpen && (
                  <div className="absolute right-0 top-full mt-1.5 w-44 bg-white rounded-xl shadow-lg border border-[#E5E6E6] p-1.5 z-50 animate-in fade-in zoom-in-95 text-left">
                    <p className="text-[10px] font-bold text-[#63716E] uppercase tracking-wider px-2 py-1">
                      Breakdown Period
                    </p>
                    <button
                      type="button"
                      onClick={() => {
                        setBreakdownScope("current");
                        setIsBreakdownScopeOpen(false);
                      }}
                      className={cn(
                        "w-full text-left px-2.5 py-1.5 rounded-lg text-xs font-medium flex items-center justify-between transition-colors cursor-pointer",
                        breakdownScope === "current"
                          ? "bg-[#E4F2D3] text-[#0E4D41] font-bold"
                          : "text-[#203430] hover:bg-[#F7F7F7]"
                      )}
                    >
                      <span>Active ({selectedMonth.slice(0, 3)} {selectedYear})</span>
                      {breakdownScope === "current" && (
                        <Check className="h-3 w-3 text-[#0E4D41]" />
                      )}
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setBreakdownScope("annual");
                        setIsBreakdownScopeOpen(false);
                      }}
                      className={cn(
                        "w-full text-left px-2.5 py-1.5 rounded-lg text-xs font-medium flex items-center justify-between transition-colors cursor-pointer",
                        breakdownScope === "annual"
                          ? "bg-[#E4F2D3] text-[#0E4D41] font-bold"
                          : "text-[#203430] hover:bg-[#F7F7F7]"
                      )}
                    >
                      <span>Annual Average ({chartYear})</span>
                      {breakdownScope === "annual" && (
                        <Check className="h-3 w-3 text-[#0E4D41]" />
                      )}
                    </button>
                  </div>
                )}
              </div>
            </div>

            {/* Total Pay Heading */}
            <div className="flex items-baseline gap-2 mb-2">
              <span className="text-[24px] font-semibold text-[#203430] tracking-[-0.04em] leading-[120%]">
                ${totalNetPay.toLocaleString()}
              </span>
              <span className="text-[11px] text-[#63716E] leading-[130%]">
                {breakdownScope === "current"
                  ? `Total Net Pay (${selectedMonth} ${selectedYear})`
                  : `Average Monthly Net Pay (${chartYear})`}
              </span>
            </div>

            {/* Segmented Bar Visualization */}
            <div className="my-2">
              <SegmentedProgressBar
                distribution={[
                  { color: "#35BFA3", percentage: salaryPct || 89 },
                  { color: "#006B5F", percentage: allowancePct || 3.8 },
                  { color: "#A4ACAB", percentage: deductionsPct || 4.0 },
                  { color: "#F8C947", percentage: incentivesPct || 2.0 },
                  { color: "#E5E6E6", percentage: overtimePct || 1.2 },
                ]}
              />
            </div>

            {/* Breakdown Category Items (2 columns x rows) */}
            <div className="grid grid-cols-2 sm:grid-cols-3 gap-x-4 gap-y-2 pt-2 text-[12px]">
              <div>
                <div className="flex items-center gap-1.5">
                  <span className="w-2.5 h-2.5 rounded-[2px] bg-[#35BFA3] shrink-0" />
                  <span className="font-bold text-[#203430]">Salary</span>
                  <span className="text-[#63716E]">—</span>
                  <span className="font-medium text-[#203430]">{salaryPct || 89.0}%</span>
                </div>
                <p className="text-[11px] text-[#63716E] pl-4">
                  ${totalBaseSalary.toLocaleString()}
                </p>
              </div>

              <div>
                <div className="flex items-center gap-1.5">
                  <span className="w-2.5 h-2.5 rounded-[2px] bg-[#006B5F] shrink-0" />
                  <span className="font-bold text-[#203430]">Allowances</span>
                  <span className="text-[#63716E]">—</span>
                  <span className="font-medium text-[#203430]">{allowancePct || 3.8}%</span>
                </div>
                <p className="text-[11px] text-[#63716E] pl-4">
                  ${totalAllowances.toLocaleString()}
                </p>
              </div>

              <div>
                <div className="flex items-center gap-1.5">
                  <span className="w-2.5 h-2.5 rounded-[2px] bg-[#A4ACAB] shrink-0" />
                  <span className="font-bold text-[#203430]">Deductions</span>
                  <span className="text-[#63716E]">—</span>
                  <span className="font-medium text-[#203430]">{deductionsPct || 4.0}%</span>
                </div>
                <p className="text-[11px] text-[#63716E] pl-4">
                  ${totalPayrollDeductions.toLocaleString()}
                </p>
              </div>

              <div>
                <div className="flex items-center gap-1.5">
                  <span className="w-2.5 h-2.5 rounded-[2px] bg-[#F8C947] shrink-0" />
                  <span className="font-bold text-[#203430]">Incentives</span>
                  <span className="text-[#63716E]">—</span>
                  <span className="font-medium text-[#203430]">{incentivesPct || 2.0}%</span>
                </div>
                <p className="text-[11px] text-[#63716E] pl-4">
                  ${totalIncentives.toLocaleString()}
                </p>
              </div>

              <div>
                <div className="flex items-center gap-1.5">
                  <span className="w-2.5 h-2.5 rounded-[2px] bg-[#E5E6E6] shrink-0" />
                  <span className="font-bold text-[#203430]">Overtime</span>
                  <span className="text-[#63716E]">—</span>
                  <span className="font-medium text-[#203430]">{overtimePct || 1.2}%</span>
                </div>
                <p className="text-[11px] text-[#63716E] pl-4">
                  ${totalOvertime.toLocaleString()}
                </p>
              </div>
            </div>
          </Card>
        </div>

        {/* =========================================================================
            ROW 3: PAYROLL LIST (TABLE) WITH CONTROLS & PERIOD SELECTOR
            ========================================================================= */}
        <Card
          id="payroll-list"
          className="border border-[#EBECEB] rounded-[16px] bg-white shadow-2xs overflow-hidden p-0 flex flex-col sm:min-h-[708px] scroll-mt-24"
        >
          {/* Table Header Controls */}
          <div className="p-4 sm:p-5 space-y-4 border-b border-[#EBECEB]">
            <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3">
              <div className="min-w-0">
                <h2 className="text-[16px] font-bold text-[#203430] tracking-[-0.04em] leading-[120%]">
                  People this month
                </h2>
                {showRunBar && remainingCount > 0 && !periodLocked && (
                  <p className="text-[12px] text-[#63716E] mt-1 leading-relaxed">
                    {canRunPayroll
                      ? `${remainingCount} still need a check. Open each person, confirm the numbers, then mark the payslip ready.`
                      : `${remainingCount} payslips are not ready yet. Finance is still preparing them.`}
                  </p>
                )}
                {showRunBar && remainingCount === 0 && !periodLocked && (
                  <p className="text-[12px] text-[#63716E] mt-1 leading-relaxed">
                    {canRunPayroll
                      ? "Every payslip is ready. Use the steps above to send this month to HR."
                      : "Every payslip is ready. Finance still needs to send this month to you."}
                  </p>
                )}
                {showRunBar && periodLocked && (
                  <p className="text-[12px] text-[#63716E] mt-1 leading-relaxed">
                    This month is locked. You can view payslips, but you cannot change amounts.
                  </p>
                )}
              </div>

              {/* Monthly Period Selector Dropdown */}
              <div className="relative shrink-0" ref={monthPickerRef}>
                <button
                  type="button"
                  onClick={() => setIsMonthPickerOpen(!isMonthPickerOpen)}
                  className="h-[34px] px-3 bg-[#E4F2D3] hover:bg-[#D8ECBE] text-[#0E4D41] rounded-[8px] text-[12px] font-bold flex items-center gap-1.5 transition-colors cursor-pointer"
                  title="Select Payroll Period"
                >
                  <Calendar className="h-3.5 w-3.5" />
                  <span>{activePeriodLabel}</span>
                  <ChevronDown
                    className={cn(
                      "h-3 w-3 transition-transform",
                      isMonthPickerOpen && "rotate-180"
                    )}
                  />
                </button>

                {isMonthPickerOpen && (
                  <div className="absolute right-0 top-full mt-1.5 w-60 bg-white rounded-xl shadow-lg border border-[#E5E6E6] p-3 z-50 animate-in fade-in zoom-in-95 text-left">
                    <p className="text-[10px] font-bold text-[#63716E] uppercase tracking-wider mb-1.5">
                      Payroll Month
                    </p>
                    <div className="grid grid-cols-3 gap-1 mb-3">
                      {monthsList.map((m) => (
                        <button
                          key={m}
                          type="button"
                          onClick={() => {
                            setSelectedMonth(m);
                            setCurrentPage(1);
                          }}
                          className={cn(
                            "px-1.5 py-1 text-[11px] font-semibold rounded-md text-center transition-colors cursor-pointer",
                            selectedMonth === m
                              ? "bg-[#E4F2D3] text-[#0E4D41] font-bold"
                              : "text-[#203430] hover:bg-[#E4F2D3]"
                          )}
                        >
                          {m.slice(0, 3)}
                        </button>
                      ))}
                    </div>

                    <p className="text-[10px] font-bold text-[#63716E] uppercase tracking-wider mb-1.5">
                      Year
                    </p>
                    <div className="grid grid-cols-3 gap-1 mb-2">
                      {yearsList.map((y) => (
                        <button
                          key={y}
                          type="button"
                          onClick={() => {
                            setSelectedYear(y);
                            setCurrentPage(1);
                          }}
                          className={cn(
                            "px-1.5 py-1 text-[11px] font-semibold rounded-md text-center transition-colors cursor-pointer",
                            selectedYear === y
                              ? "bg-[#E4F2D3] text-[#0E4D41] font-bold"
                              : "text-[#203430] hover:bg-[#E4F2D3]"
                          )}
                        >
                          {y}
                        </button>
                      ))}
                    </div>

                    <div className="pt-2 border-t border-[#EBECEB] flex justify-end">
                      <button
                        type="button"
                        onClick={() => setIsMonthPickerOpen(false)}
                        className="text-[11px] font-bold text-[#0E4D41] bg-[#E4F2D3] px-3 py-1 rounded-md cursor-pointer"
                      >
                        Apply
                      </button>
                    </div>
                  </div>
                )}
              </div>
            </div>

            {/* Right Action Tools: Search, Filter, Sort */}
            <div className="flex flex-col lg:flex-row lg:items-center gap-2.5">
              {/* Search Field */}
              <div className="relative w-full lg:flex-1 lg:min-w-[220px] lg:max-w-[280px]">
                <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-[#63716E]" />
                <input
                  type="text"
                  value={searchTerm}
                  onChange={(e) => {
                    setSearchTerm(e.target.value);
                    setCurrentPage(1);
                  }}
                  placeholder="Search by name or ID"
                  className="pl-8 pr-8 h-[34px] w-full bg-[#F7F7F7] rounded-[8px] border border-[#EBECEB] text-[12px] text-[#203430] placeholder-[#A4ACAB] outline-none focus:border-[#35BFA3]"
                />
                {searchTerm && (
                  <button
                    type="button"
                    onClick={() => setSearchTerm("")}
                    className="absolute right-2.5 top-1/2 -translate-y-1/2 text-[#63716E] hover:text-[#203430]"
                  >
                    <X className="h-3 w-3" />
                  </button>
                )}
              </div>

              <div className="flex flex-wrap items-center gap-2 lg:ml-auto">
              {(canRunPayroll || user?.roleId === "hr_manager") && (
                <button
                  type="button"
                  onClick={() => setIsPoliciesModalOpen(true)}
                  className="flex items-center gap-1.5 h-[34px] px-3 rounded-[8px] text-[12px] font-bold border border-[#E5E6E6] bg-white text-[#203430] hover:bg-[#F7F7F7] transition-colors cursor-pointer shadow-2xs"
                >
                  <SlidersHorizontal className="h-3.5 w-3.5 text-[#0E4D41]" />
                  <span>Late &amp; medical rules</span>
                </button>
              )}

              {/* Status Filter Dropdown */}
              <div className="relative" ref={filterRef}>
                <button
                  type="button"
                  onClick={() => setIsFilterOpen(!isFilterOpen)}
                  className={cn(
                    "flex items-center gap-1.5 h-[34px] px-3 rounded-[8px] text-[12px] font-bold transition-colors cursor-pointer",
                    statusFilter !== "All"
                      ? "bg-[#D8ECBE] text-[#0E4D41]"
                      : "bg-[#E4F2D3] hover:bg-[#D8ECBE] text-[#0E4D41]"
                  )}
                >
                  <Filter className="h-3.5 w-3.5" />
                  <span>
                    {statusFilter === "All"
                      ? "Filter"
                      : statusFilter === "Remaining"
                        ? "Still to check"
                        : payslipStatusLabel(statusFilter)}
                  </span>
                  <ChevronDown
                    className={cn(
                      "h-3 w-3 transition-transform",
                      isFilterOpen && "rotate-180"
                    )}
                  />
                </button>

                {isFilterOpen && (
                  <div className="absolute left-0 sm:left-auto sm:right-0 top-full mt-1.5 w-44 max-w-[calc(100vw-24px)] bg-white rounded-xl shadow-lg border border-[#E5E6E6] p-1.5 z-50 animate-in fade-in zoom-in-95 text-left">
                    <p className="text-[10px] font-bold text-[#63716E] uppercase tracking-wider px-2 py-1">
                      Payslip status
                    </p>
                    {[
                      "All",
                      "Remaining",
                      "Not Processed",
                      "Draft",
                      "Pending",
                      "Processed",
                      "Paid",
                    ].map((st) => (
                      <button
                        key={st}
                        type="button"
                        onClick={() => {
                          setStatusFilter(st);
                          setIsFilterOpen(false);
                          setCurrentPage(1);
                        }}
                        className={cn(
                          "w-full text-left px-2.5 py-1.5 rounded-lg text-xs font-medium flex items-center justify-between transition-colors cursor-pointer",
                          statusFilter === st
                            ? "bg-[#E4F2D3] text-[#0E4D41] font-bold"
                            : "text-[#203430] hover:bg-[#F7F7F7]"
                        )}
                      >
                        <span>
                          {st === "All"
                            ? "All people"
                            : st === "Remaining"
                              ? "Still to check"
                              : payslipStatusLabel(st)}
                        </span>
                        {statusFilter === st && (
                          <Check className="h-3 w-3 text-[#0E4D41]" />
                        )}
                      </button>
                    ))}
                  </div>
                )}
              </div>

              {/* Sort By Dropdown */}
              <div className="flex items-center gap-1.5 text-xs text-[#63716E]" ref={sortRef}>
                <span className="text-[11px] font-medium text-[#63716E] hidden sm:inline">
                  Sort by
                </span>
                <div className="relative">
                  <button
                    type="button"
                    onClick={() => setIsSortOpen(!isSortOpen)}
                    className="flex items-center gap-1.5 bg-white border border-[#E5E6E6] hover:bg-[#F7F7F7] h-[34px] px-3 rounded-[8px] text-[12px] font-bold text-[#203430] transition-colors cursor-pointer shadow-2xs"
                  >
                    <span>{sortBy === "Total" ? "Take-home" : sortBy}</span>
                    <ChevronDown
                      className={cn(
                        "h-3 w-3 transition-transform",
                        isSortOpen && "rotate-180"
                      )}
                    />
                  </button>

                  {isSortOpen && (
                    <div className="absolute right-0 top-full mt-1.5 w-32 bg-white rounded-xl shadow-lg border border-[#E5E6E6] p-1.5 z-50 animate-in fade-in zoom-in-95 text-left">
                      {["Name", "Salary", "Total", "Status", "Date"].map((item) => (
                        <button
                          key={item}
                          type="button"
                          onClick={() => {
                            setSortBy(item);
                            setIsSortOpen(false);
                          }}
                          className={cn(
                            "w-full text-left px-2.5 py-1.5 rounded-lg text-xs font-medium flex items-center justify-between transition-colors cursor-pointer",
                            sortBy === item
                              ? "bg-[#E4F2D3] text-[#0E4D41] font-bold"
                              : "text-[#203430] hover:bg-[#F7F7F7]"
                          )}
                        >
                          <span>{item === "Total" ? "Take-home" : item}</span>
                          {sortBy === item && (
                            <Check className="h-3 w-3 text-[#0E4D41]" />
                          )}
                        </button>
                      ))}
                    </div>
                  )}
                </div>
              </div>

              {/* Pay Structures — finance full manage only */}
              {canRunPayroll && (
                <button
                  type="button"
                  onClick={() => navigate("/compensation/structures")}
                  className="flex items-center gap-1.5 bg-white border border-[#E5E6E6] hover:bg-[#F7F7F7] text-[#203430] h-[34px] px-3 rounded-[8px] text-[12px] font-bold transition-colors cursor-pointer shadow-2xs"
                  title="Manage reusable salary and benefit structures"
                >
                  <Layers className="h-3.5 w-3.5 text-[#006B5F]" />
                  <span>Pay structures</span>
                </button>
              )}
              {payrollOwnOnly && (
                <span className="text-[11px] font-bold text-[#63716E] bg-[#F7F7F7] px-2.5 py-1.5 rounded-[8px]">
                  Own payslip only
                </span>
              )}
              </div>
            </div>
          </div>

          {/* Mobile Cardon List (< sm) */}
          <div className="sm:hidden p-3 space-y-2.5 bg-[#F7F7F7]">
            {paginatedPayrolls.length === 0 ? (
              <div className="px-4 py-12 text-center space-y-2.5 bg-white rounded-2xl border border-dashed border-[#E5E6E6]">
                <div className="h-10 w-10 bg-[#F7F7F7] border border-[#EBECEB] rounded-full flex items-center justify-center text-[#63716E] mx-auto">
                  <CircleDollarSign className="h-5 w-5" />
                </div>
                <p className="text-[13px] font-bold text-[#203430]">
                  No payroll records found
                </p>
                <p className="text-[11px] text-[#63716E] max-w-xs mx-auto">
                  No people match this filter for {activePeriodLabel}.
                </p>
                {(statusFilter !== "All" || searchTerm.trim() !== "") && (
                  <button
                    type="button"
                    onClick={() => {
                      setStatusFilter("All");
                      setSearchTerm("");
                      setCurrentPage(1);
                    }}
                    className="h-8 px-3.5 rounded-xl bg-white border border-[#E5E6E6] hover:bg-[#F7F7F7] text-[#203430] text-[11px] font-bold cursor-pointer"
                  >
                    Reset Filters
                  </button>
                )}
              </div>
            ) : (
              paginatedPayrolls.map((emp) => {
                const statusLabel = payslipStatusLabel(emp.status);
                const statusTone =
                  emp.status === "Paid"
                    ? "teal"
                    : emp.status === "Processed"
                      ? "forest"
                      : emp.status === "Pending"
                        ? "amber"
                        : "muted";
                const actionLabel =
                  emp.status === "Paid"
                    ? "View"
                    : emp.status === "Processed"
                    ? "View"
                    : emp.status === "Draft"
                      ? canRunPayroll && !periodLocked
                        ? "Finish"
                        : "View"
                      : emp.status === "Pending"
                        ? canRunPayroll && !periodLocked
                          ? "Check"
                          : "View"
                        : canRunPayroll && !periodLocked
                          ? "Check & confirm"
                          : "View";
                return (
                  <MobileEmployeeCard
                    key={`mob-${emp.id}`}
                    eyebrow={emp.role || "Staff"}
                    status={{ label: statusLabel, tone: statusTone }}
                    title={emp.name}
                    subtitle={emp.dept ? `${emp.dept} · Pay Date ${emp.date}` : `Pay Date ${emp.date}`}
                    metaLine={`Base ${emp.salary} · Net ${emp.total}`}
                    chips={[
                      { label: emp.id, tone: "neutral" },
                      { label: `Net ${emp.total}`, tone: "sage" },
                      ...(emp.overtime && emp.overtime !== "$0" && emp.overtime !== "$0.00" && emp.overtime !== "—"
                        ? [{ label: `OT ${emp.overtime}`, tone: "teal" as const }]
                        : []),
                    ]}
                    avatarSrc={emp.avatar}
                    avatarAlt={emp.name}
                    avatarFallback={emp.name}
                    onCardClick={() => handleRowClick(emp)}
                    expandAriaLabel={`Show payroll details for ${emp.name}`}
                    specs={[
                      { label: "Pay Date", value: emp.date },
                      { label: "Base Salary", value: emp.salary },
                      { label: "Allowances", value: emp.allowance },
                      { label: "Deductions", value: emp.deduct },
                      { label: "Overtime", value: emp.overtime },
                      { label: "Net Pay", value: emp.total },
                    ]}
                    actionsSlot={
                      emp.status === "Paid" ? (
                        <>
                          <button
                            type="button"
                            onClick={() => handleRowClick(emp)}
                            className="h-9 px-3.5 rounded-xl bg-white border border-[#E5E6E6] hover:bg-[#F7F7F7] text-[#203430] text-xs font-bold cursor-pointer whitespace-nowrap"
                          >
                            Breakdown
                          </button>
                          <button
                            type="button"
                            onClick={() => handleDownloadPayslip(emp)}
                            className="h-9 px-3.5 rounded-xl bg-[#35BFA3] hover:bg-[#28C2A9] text-white text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
                          >
                            <FileText className="h-3.5 w-3.5" />
                            <span>Payslip</span>
                          </button>
                        </>
                      ) : (
                        <button
                          type="button"
                          onClick={() => handleRowClick(emp)}
                          className="h-9 px-3.5 rounded-xl bg-[#35BFA3] hover:bg-[#28C2A9] text-white text-xs font-bold cursor-pointer whitespace-nowrap"
                        >
                          {actionLabel}
                        </button>
                      )
                    }
                  />
                );
              })
            )}
          </div>

          {/* Desktop Table Container */}
          <div className="hidden sm:block flex-1 overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead className="bg-[#F7F7F7] select-none">
                <tr className="text-[10px] font-black uppercase tracking-wide text-[#63716E] border-b border-[#EBECEB]">
                  <th
                    className="px-2.5 py-3 cursor-pointer hover:text-[#203430] whitespace-nowrap w-[200px]"
                    onClick={() => {
                      setSortBy("Name");
                      setSortDirection((prev) => (prev === "asc" ? "desc" : "asc"));
                    }}
                  >
                    <div className="flex items-center gap-1">
                      <span>Person</span>
                      <ArrowUpDown className="h-3 w-3" />
                    </div>
                  </th>
                  <th
                    className="px-2.5 py-3 cursor-pointer hover:text-[#203430] whitespace-nowrap"
                    onClick={() => {
                      setSortBy("Date");
                      setSortDirection((prev) => (prev === "asc" ? "desc" : "asc"));
                    }}
                  >
                    <div className="flex items-center gap-1">
                      <span>Pay date</span>
                      <ArrowUpDown className="h-3 w-3" />
                    </div>
                  </th>
                  <th
                    className="px-2.5 py-3 cursor-pointer hover:text-[#203430] whitespace-nowrap"
                    onClick={() => {
                      setSortBy("Salary");
                      setSortDirection((prev) => (prev === "asc" ? "desc" : "asc"));
                    }}
                  >
                    <div className="flex items-center gap-1">
                      <span>Salary</span>
                      <ArrowUpDown className="h-3 w-3" />
                    </div>
                  </th>
                  <th className="px-2.5 py-3 whitespace-nowrap">
                    <div className="flex items-center gap-1">
                      <span>Allowances</span>
                      <ArrowUpDown className="h-3 w-3" />
                    </div>
                  </th>
                  <th className="px-2.5 py-3 whitespace-nowrap">
                    <div className="flex items-center gap-1">
                      <span>Overtime</span>
                      <ArrowUpDown className="h-3 w-3" />
                    </div>
                  </th>
                  <th className="px-2.5 py-3 whitespace-nowrap">
                    <div className="flex items-center gap-1">
                      <span>Bonuses</span>
                      <ArrowUpDown className="h-3 w-3" />
                    </div>
                  </th>
                  <th className="px-2.5 py-3 whitespace-nowrap">
                    <div className="flex items-center gap-1">
                      <span>Deductions</span>
                      <ArrowUpDown className="h-3 w-3" />
                    </div>
                  </th>
                  <th
                    className="px-2.5 py-3 cursor-pointer hover:text-[#203430] whitespace-nowrap"
                    onClick={() => {
                      setSortBy("Total");
                      setSortDirection((prev) => (prev === "asc" ? "desc" : "asc"));
                    }}
                  >
                    <div className="flex items-center gap-1">
                      <span>Take-home</span>
                      <ArrowUpDown className="h-3 w-3" />
                    </div>
                  </th>
                  <th
                    className="px-2.5 py-3 cursor-pointer hover:text-[#203430] whitespace-nowrap"
                    onClick={() => {
                      setSortBy("Status");
                      setSortDirection((prev) => (prev === "asc" ? "desc" : "asc"));
                    }}
                  >
                    <div className="flex items-center gap-1">
                      <span>Status</span>
                      <ArrowUpDown className="h-3 w-3" />
                    </div>
                  </th>
                  <th className="px-2.5 py-3 text-right whitespace-nowrap">
                    <div className="flex items-center justify-end gap-1">
                      <span>Next step</span>
                    </div>
                  </th>
                </tr>
              </thead>

              <tbody className="divide-y divide-[#E5E6E6] text-[11px]">
                {paginatedPayrolls.length === 0 ? (
                  <tr>
                    <td colSpan={10} className="px-6 py-16 text-center">
                      <div className="flex flex-col items-center justify-center space-y-2">
                        <div className="h-10 w-10 bg-slate-50 border border-slate-200 rounded-full flex items-center justify-center text-slate-400 mx-auto">
                          <CircleDollarSign className="h-5 w-5" />
                        </div>
                        <p className="text-[13px] font-bold text-[#203430]">
                          No payroll records available for this period.
                        </p>
                        <p className="text-[11px] text-[#63716E] max-w-sm mx-auto">
                          There are no payroll registers recorded for {activePeriodLabel}.
                        </p>
                      </div>
                    </td>
                  </tr>
                ) : (
                  paginatedPayrolls.map((emp) => (
                    <tr
                      key={emp.id}
                      onClick={() => handleRowClick(emp)}
                      className="hover:bg-[#F8FCF3] transition-colors cursor-pointer group"
                    >
                      {/* Name, role, and ID */}
                      <td className="px-2.5 py-3.5 max-w-[200px]">
                        <div className="flex items-center gap-3">
                          <img
                            src={emp.avatar}
                            alt={emp.name}
                            className="h-9 w-9 rounded-full object-cover bg-[#D4E7D8] shrink-0"
                          />
                          <div className="min-w-0">
                            <p className="text-[13px] font-bold text-[#203430] group-hover:text-[#0E4D41] transition-colors leading-tight truncate">
                              {emp.name}
                            </p>
                            <p className="text-[11px] text-[#63716E] leading-tight mt-0.5 truncate" title={`${emp.id} · ${emp.role || "Staff"}${emp.subRole ? ` · ${emp.subRole}` : ""}`}>
                              {emp.id} · {emp.role || "Staff"}
                            </p>
                          </div>
                        </div>
                      </td>

                      {/* Date */}
                      <td className="px-2.5 py-3.5 whitespace-nowrap font-normal text-[#63716E]">
                        {emp.date}
                      </td>

                      {/* Salary */}
                      <td className="px-2.5 py-3.5 whitespace-nowrap font-medium text-[#203430] tabular-nums">
                        {emp.salary}
                      </td>

                      {/* Allowances */}
                      <td className="px-2.5 py-3.5 whitespace-nowrap font-normal text-[#63716E] tabular-nums">
                        {emp.allowance}
                      </td>

                      {/* Overtime */}
                      <td className="px-2.5 py-3.5 whitespace-nowrap font-normal text-[#63716E] tabular-nums">
                        {emp.overtime}
                      </td>

                      {/* Incentives */}
                      <td className="px-2.5 py-3.5 whitespace-nowrap font-normal text-[#63716E] tabular-nums">
                        {emp.incen}
                      </td>

                      {/* Deductions */}
                      <td className="px-2.5 py-3.5 whitespace-nowrap font-normal text-[#63716E] tabular-nums">
                        {emp.deduct}
                      </td>

                      {/* Total Net Pay */}
                      <td className="px-2.5 py-3.5 whitespace-nowrap font-bold text-[#0E4D41] tabular-nums">
                        {emp.total}
                      </td>

                      {/* Status Badge */}
                      <td className="px-2.5 py-3.5 whitespace-nowrap">
                        {emp.status === "Paid" ? (
                          <span className="inline-flex items-center gap-1 bg-[#35BFA3] text-white px-2.5 py-1 rounded-[12px] text-[11px] leading-tight font-bold whitespace-nowrap">
                            <CheckCircle className="h-3 w-3" />
                            <span>Paid</span>
                          </span>
                        ) : emp.status === "Processed" ? (
                          <span className="inline-flex items-center gap-1 bg-[#0E4D41] text-white px-2.5 py-1 rounded-[12px] text-[11px] leading-tight font-bold whitespace-nowrap">
                            <Check className="h-3 w-3" />
                            <span>{payslipStatusLabel(emp.status)}</span>
                          </span>
                        ) : emp.status === "Pending" ? (
                          <span className="inline-flex items-center gap-1 bg-[#F8C947] text-[#203430] px-2.5 py-1 rounded-[12px] text-[11px] leading-tight font-bold whitespace-nowrap">
                            <Clock className="h-3 w-3" />
                            <span>{payslipStatusLabel(emp.status)}</span>
                          </span>
                        ) : (
                          <span className="inline-flex items-center gap-1 bg-[#E5E6E6] text-[#203430] px-2.5 py-1 rounded-[12px] text-[11px] leading-tight font-bold whitespace-nowrap">
                            <FileText className="h-3 w-3" />
                            <span>{payslipStatusLabel(emp.status)}</span>
                          </span>
                        )}
                      </td>

                      {/* Action Button: Consistent secondary white outlined row actions */}
                      <td
                        className="px-2.5 py-3.5 whitespace-nowrap text-right"
                        onClick={(e) => e.stopPropagation()}
                      >
                        {emp.status === "Paid" ? (
                          <button
                            type="button"
                            onClick={() => handleDownloadPayslip(emp)}
                            className="inline-flex items-center gap-1 bg-white hover:bg-[#F7F7F7] border border-[#E5E6E6] text-[#203430] h-8 px-3 rounded-[8px] text-[11px] font-bold transition-colors cursor-pointer whitespace-nowrap"
                          >
                            <FileText className="h-3 w-3 text-[#0E4D41]" />
                            <span>Payslip</span>
                          </button>
                        ) : emp.status === "Processed" ? (
                          <button
                            type="button"
                            onClick={() => handleRowClick(emp)}
                            className="inline-flex items-center gap-1 bg-white hover:bg-[#F7F7F7] border border-[#E5E6E6] text-[#203430] h-8 px-3 rounded-[8px] text-[11px] font-bold transition-colors cursor-pointer whitespace-nowrap"
                          >
                            <span>View</span>
                          </button>
                        ) : (
                          <button
                            type="button"
                            onClick={() => handleRowClick(emp)}
                            className={cn(
                              "inline-flex items-center justify-center h-8 px-3 rounded-[8px] text-[11px] font-bold transition-colors cursor-pointer whitespace-nowrap",
                              canRunPayroll && !periodLocked
                                ? "bg-[#35BFA3] hover:bg-[#28C2A9] text-white shadow-2xs"
                                : "bg-white hover:bg-[#F7F7F7] border border-[#E5E6E6] text-[#203430]"
                            )}
                          >
                            <span>
                              {canRunPayroll && !periodLocked
                                ? emp.status === "Draft"
                                  ? "Finish"
                                  : emp.status === "Pending"
                                    ? "Check"
                                    : "Check & confirm"
                                : "View"}
                            </span>
                          </button>
                        )}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>

          {/* Table Footer with Pagination */}
          <div className="p-4 sm:p-5 border-t border-[#EBECEB] flex flex-col sm:flex-row items-center justify-between gap-4 select-none">
            {/* Rows Per Page */}
            <div className="flex items-center gap-2 text-[12px] text-[#63716E]">
              <span>Show</span>
              <div className="relative" ref={pageSizeRef}>
                <button
                  type="button"
                  onClick={() => setIsPageSizeOpen(!isPageSizeOpen)}
                  className="h-7 px-2.5 bg-[#F7F7F7] hover:bg-[#eaeaea] text-[#203430] rounded-[8px] text-[12px] font-medium flex items-center gap-1.5 transition-colors cursor-pointer"
                >
                  <span>{pageSize}</span>
                  <ChevronDown className="h-3 w-3" />
                </button>

                {isPageSizeOpen && (
                  <div className="absolute left-0 bottom-full mb-1 w-20 bg-white rounded-lg shadow-lg border border-[#E5E6E6] p-1 z-50 animate-in fade-in">
                    {[10, 25, 50].map((size) => (
                      <button
                        key={size}
                        type="button"
                        onClick={() => {
                          setPageSize(size);
                          setIsPageSizeOpen(false);
                          setCurrentPage(1);
                        }}
                        className={cn(
                          "w-full text-left px-2 py-1 text-xs rounded transition-colors cursor-pointer",
                          pageSize === size
                            ? "bg-[#E4F2D3] text-[#0E4D41] font-bold"
                            : "hover:bg-[#F7F7F7] text-[#203430]"
                        )}
                      >
                        {size}
                      </button>
                    ))}
                  </div>
                )}
              </div>
              <span>of {totalResults} people</span>
            </div>

            {/* Page Buttons */}
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                disabled={currentPage <= 1}
                onClick={() => setCurrentPage((p) => Math.max(1, p - 1))}
                className="h-7 w-7 rounded-[8px] bg-[#F7F7F7] hover:bg-[#E5E6E6] disabled:opacity-40 disabled:hover:bg-[#F7F7F7] flex items-center justify-center text-[#203430] transition-colors cursor-pointer border border-[#E5E6E6]"
              >
                <ChevronLeft className="h-4 w-4" />
              </button>

              {Array.from({ length: totalPages }).map((_, i) => {
                const pageNum = i + 1;
                // Show first, last, and window around current page
                if (
                  pageNum === 1 ||
                  pageNum === totalPages ||
                  (pageNum >= currentPage - 1 && pageNum <= currentPage + 1)
                ) {
                  return (
                    <button
                      key={pageNum}
                      type="button"
                      onClick={() => setCurrentPage(pageNum)}
                      className={cn(
                        "h-7 w-7 rounded-[8px] text-[12px] font-medium transition-colors cursor-pointer flex items-center justify-center",
                        currentPage === pageNum
                          ? "bg-[#35BFA3] text-white font-bold"
                          : "bg-[#F7F7F7] text-[#203430] hover:bg-[#E5E6E6]"
                      )}
                    >
                      {pageNum}
                    </button>
                  );
                } else if (
                  (pageNum === 2 && currentPage > 3) ||
                  (pageNum === totalPages - 1 && currentPage < totalPages - 2)
                ) {
                  return (
                    <span key={pageNum} className="px-1 text-xs text-[#63716E]">
                      ...
                    </span>
                  );
                }
                return null;
              })}

              <button
                type="button"
                disabled={currentPage >= totalPages}
                onClick={() => setCurrentPage((p) => Math.min(totalPages, p + 1))}
                className="h-7 w-7 rounded-[8px] bg-[#F7F7F7] hover:bg-[#E5E6E6] disabled:opacity-40 disabled:hover:bg-[#F7F7F7] flex items-center justify-center text-[#203430] transition-colors cursor-pointer border border-[#E5E6E6]"
              >
                <ChevronRight className="h-4 w-4" />
              </button>
            </div>
          </div>
        </Card>
      </div>

      {!embedded && (
        <footer className="mt-12 py-6 border-t border-[#E5E6E6] flex flex-col sm:flex-row items-center justify-between gap-4 text-xs text-[#63716E]">
          <p className="font-bold text-[#203430]">Copyright © 2025 Peterdraw</p>
          <div className="flex gap-6">
            {["Privacy Policy", "Term and conditions", "Contact"].map((l) => (
              <a key={l} href="#" className="hover:text-[#35BFA3] transition-colors">
                {l}
              </a>
            ))}
          </div>
        </footer>
      )}

      <EmployeePayrollModal
        isOpen={isModalOpen}
        onClose={() => setIsModalOpen(false)}
        employee={selectedEmployee}
        period={activePeriodLabel}
        onSaveDraft={handleSaveDraft}
        onFinalize={handleFinalize}
        locked={periodLocked}
        onDownloadPayslip={handleDownloadPayslip}
      />

      <PayslipModal
        isOpen={isPayslipModalOpen}
        onClose={() => setIsPayslipModalOpen(false)}
        employee={payslipEmployee}
        period={activePeriodLabel}
      />

      {isPoliciesModalOpen && (
        <PolicyRulesModal initialTab="late" onClose={() => setIsPoliciesModalOpen(false)} />
      )}

      <MobileQuickActionBar
        actions={(() => {
          const firstPaid = payrolls.find((p) => p.status === "Paid");
          const actions: MobileQuickAction[] = [];
          if (canRunPayroll) {
            actions.push({
              id: "pay-structures",
              label: "Pay Structures",
              icon: <Layers className="h-3.5 w-3.5" />,
              variant: "forest",
              onClick: () => navigate("/compensation/structures"),
            });
            if (remainingCount > 0 && !periodLocked) {
              actions.push({
                id: "payroll-pending",
                label: statusFilter === "Remaining" ? "All people" : "Still to check",
                icon: <Clock className="h-3.5 w-3.5" />,
                variant: "neutral",
                badge: remainingCount,
                onClick: () => {
                  setStatusFilter((prev) => (prev === "Remaining" ? "All" : "Remaining"));
                  setCurrentPage(1);
                },
              });
            }
          } else if (firstPaid) {
            actions.push({
              id: "download-payslip",
              label: "View Payslip",
              icon: <FileText className="h-3.5 w-3.5" />,
              variant: "forest",
              onClick: () => handleDownloadPayslip(firstPaid),
            });
          }
          if (actions.length === 1 && payrolls[0]) {
            actions.push({
              id: "latest-breakdown",
              label: "Breakdown",
              icon: <CircleDollarSign className="h-3.5 w-3.5" />,
              variant: "neutral",
              onClick: () => handleRowClick(payrolls[0]),
            });
          }
          return actions;
        })()}
      />
    </>
  );

  if (embedded) return body;

  return (
    <AppLayout
      title="Payroll"
      breadcrumbs={[{ label: "Dashboard", href: "/" }, { label: "Payroll" }]}
    >
      {body}
    </AppLayout>
  );
}
