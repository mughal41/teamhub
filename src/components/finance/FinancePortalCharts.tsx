import type { ReactNode } from "react";
import { Link } from "react-router-dom";
import { motion } from "motion/react";
import * as React from "react";
import {
  Area,
  AreaChart,
  CartesianGrid,
  Cell,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { ChevronRight } from "lucide-react";
import { Card } from "../ui/LayoutAddons";
import { usePrefersReducedMotion } from "../dashboard/motion";

export type DeptBarPoint = { dept: string; amount: number };
export type MonthlyTrendPoint = { month: string; salary: number; overtime: number; incentives: number };
export type NamedCount = { name: string; value: number };
export type NamedAmount = { name: string; amount: number };

const tipStyle = {
  borderRadius: 12,
  border: "1px solid #EBECEB",
  fontSize: 11,
  boxShadow: "0 8px 24px rgba(32,52,48,0.08)",
};

const DONUT_COLORS = ["#0E4D41", "#35BFA3", "#88E0CE", "#E4F2D3", "#F8C947"];

function ChartCard({
  title,
  subtitle,
  href,
  chip,
  children,
  delay = 0,
  className,
}: {
  className?: string;
  title: string;
  subtitle?: string;
  href: string;
  chip?: ReactNode;
  children: ReactNode;
  delay?: number;
}) {
  const reduced = usePrefersReducedMotion();
  return (
    <motion.div
      className={["min-w-0 h-full", className].filter(Boolean).join(" ")}
      initial={reduced ? false : { opacity: 0, y: 16 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.45, delay, ease: [0.22, 1, 0.36, 1] }}
    >
      <Card className="p-5 border-none shadow-sm rounded-[16px] bg-white h-full flex flex-col">
        <div className="flex items-start justify-between gap-3 mb-4">
          <div className="min-w-0">
            <Link
              to={href}
              className="group inline-flex items-center gap-1 text-[16px] font-bold text-[#203430] hover:text-[#0E4D41] transition-colors"
            >
              {title}
              <ChevronRight className="h-4 w-4 text-[#A4ACAB] group-hover:text-[#0E4D41] transition-colors" />
            </Link>
            {subtitle && (
              <p className="text-[12px] text-[#63716E] mt-0.5 leading-snug">{subtitle}</p>
            )}
          </div>
          {chip}
        </div>
        <div className="flex-1 min-h-0 flex flex-col justify-between">{children}</div>
      </Card>
    </motion.div>
  );
}

function EmptyChart({ label }: { label: string }) {
  return (
    <div className="flex-1 min-h-[200px] flex items-center justify-center text-[12px] text-[#63716E] bg-[#F8FCF3] rounded-xl">
      {label}
    </div>
  );
}

function ProgressBar({
  pct,
  color = "#35BFA3",
  delay = 0,
}: {
  pct: number;
  color?: string;
  delay?: number;
}) {
  const reduced = usePrefersReducedMotion();
  const safePct = Math.max(0, Math.min(100, pct));
  return (
    <div className="h-2 rounded-full bg-[#F2F4F3] overflow-hidden">
      <motion.div
        className="h-full rounded-full"
        style={{ background: color }}
        initial={reduced ? { width: `${safePct}%` } : { width: 0 }}
        animate={{ width: `${safePct}%` }}
        transition={{ duration: 0.75, delay, ease: [0.22, 1, 0.36, 1] }}
      />
    </div>
  );
}

export function PayrollTrendCard({
  monthlyTrend,
  trendYear,
  format,
}: {
  monthlyTrend: MonthlyTrendPoint[];
  trendYear: string;
  format: (n: number) => string;
}) {
  const reduced = usePrefersReducedMotion();
  const shortMoney = (v: number) => (v >= 1000 ? `${Math.round(v / 1000)}k` : String(v));
  const ytdTotal = React.useMemo(
    () =>
      monthlyTrend.reduce(
        (sum, m) => sum + (m.salary || 0) + (m.overtime || 0) + (m.incentives || 0),
        0
      ),
    [monthlyTrend]
  );

  return (
    <ChartCard
      title="Payroll trend"
      subtitle={`Monthly disbursement mix · YTD ${format(ytdTotal)}`}
      href="/compensation/payroll"
      delay={0.04}
      chip={
        <span className="h-[28px] px-2.5 bg-[#E4F2D3] text-[#0E4D41] rounded-[8px] text-[11px] font-bold flex items-center shrink-0">
          {trendYear}
        </span>
      }
    >
      <div>
        <div className="flex flex-wrap items-center gap-4 mb-3">
          {[
            { label: "Base & Allowances", color: "#0E4D41" },
            { label: "Overtime", color: "#35BFA3" },
            { label: "Incentives", color: "#F8C947" },
          ].map((l) => (
            <span
              key={l.label}
              className="inline-flex items-center gap-1.5 text-[11px] font-medium text-[#63716E]"
            >
              <span className="w-2 h-2 rounded-full" style={{ background: l.color }} />
              {l.label}
            </span>
          ))}
        </div>

        <div className="h-[245px] w-full">
          <ResponsiveContainer width="100%" height={245}>
            <AreaChart data={monthlyTrend} margin={{ top: 8, right: 12, left: 0, bottom: 0 }}>
              <defs>
                <linearGradient id="finSalaryGrad" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="5%" stopColor="#0E4D41" stopOpacity={0.22} />
                  <stop offset="95%" stopColor="#0E4D41" stopOpacity={0.02} />
                </linearGradient>
                <linearGradient id="finOtGrad" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="5%" stopColor="#35BFA3" stopOpacity={0.22} />
                  <stop offset="95%" stopColor="#35BFA3" stopOpacity={0.02} />
                </linearGradient>
              </defs>
              <CartesianGrid vertical={false} stroke="#EEF1F0" strokeDasharray="3 3" />
              <XAxis
                dataKey="month"
                tick={{ fontSize: 11, fill: "#63716E" }}
                axisLine={false}
                tickLine={false}
              />
              <YAxis
                tick={{ fontSize: 11, fill: "#63716E" }}
                axisLine={false}
                tickLine={false}
                width={42}
                tickFormatter={shortMoney}
              />
              <Tooltip
                contentStyle={tipStyle}
                formatter={(v, name) => [format(Number(v)), String(name)]}
              />
              <Area
                type="monotone"
                dataKey="salary"
                name="Base & Allowances"
                stroke="#0E4D41"
                strokeWidth={2.25}
                fill="url(#finSalaryGrad)"
                isAnimationActive={!reduced}
              />
              <Area
                type="monotone"
                dataKey="overtime"
                name="Overtime"
                stroke="#35BFA3"
                strokeWidth={2}
                fill="url(#finOtGrad)"
                isAnimationActive={!reduced}
              />
              <Area
                type="monotone"
                dataKey="incentives"
                name="Incentives"
                stroke="#F8C947"
                strokeWidth={2}
                fill="#FFF8E7"
                fillOpacity={0.45}
                isAnimationActive={!reduced}
              />
            </AreaChart>
          </ResponsiveContainer>
        </div>
      </div>
    </ChartCard>
  );
}

export function DepartmentPayrollCard({
  chartPeriod,
  chartPeriodNote,
  deptData,
  format,
}: {
  chartPeriod: string;
  chartPeriodNote: string;
  deptData: DeptBarPoint[];
  format: (n: number) => string;
}) {
  const sorted = React.useMemo(
    () => [...deptData].sort((a, b) => b.amount - a.amount),
    [deptData]
  );
  const totalDeptNet = React.useMemo(
    () => sorted.reduce((sum, d) => sum + d.amount, 0),
    [sorted]
  );
  const maxAmt = Math.max(...sorted.map((d) => d.amount), 1);

  return (
    <ChartCard
      title="Payroll by department"
      subtitle={chartPeriodNote}
      href="/compensation/payroll"
      delay={0.08}
      chip={
        <span className="h-[26px] px-2.5 bg-[#F4F6F5] text-[#203430] rounded-[8px] text-[11px] font-bold flex items-center shrink-0">
          {chartPeriod}
        </span>
      }
    >
      {sorted.length === 0 ? (
        <EmptyChart label="No payslips for this period yet." />
      ) : (
        <div className="space-y-3">
          {sorted.slice(0, 6).map((item, idx) => {
            const share = totalDeptNet > 0 ? Math.round((item.amount / totalDeptNet) * 100) : 0;
            const barColor = idx === 0 ? "#0E4D41" : idx < 3 ? "#35BFA3" : "#7DD8C6";
            return (
              <div key={item.dept} className="space-y-1">
                <div className="flex items-center justify-between gap-2 text-[12px]">
                  <span className="font-semibold text-[#203430] truncate">{item.dept}</span>
                  <span className="font-bold text-[#203430] tabular-nums shrink-0">
                    {format(item.amount)}{" "}
                    <span className="text-[10.5px] font-medium text-[#63716E]">({share}%)</span>
                  </span>
                </div>
                <ProgressBar pct={(item.amount / maxAmt) * 100} color={barColor} delay={idx * 0.05} />
              </div>
            );
          })}
          {sorted.length > 6 && (
            <p className="text-[11px] text-[#63716E] pt-1">
              +{sorted.length - 6} more department(s) in Payroll Ledger
            </p>
          )}
        </div>
      )}
    </ChartCard>
  );
}

export function MedicalClaimsDonutCard({
  medicalByCategory,
  medUtilPct,
  medUsedLabel,
  medLimitLabel,
  format,
}: {
  medicalByCategory: NamedAmount[];
  medUtilPct: number;
  medUsedLabel: string;
  medLimitLabel: string;
  format: (n: number) => string;
}) {
  const totalClaimsAmt = React.useMemo(
    () => medicalByCategory.reduce((s, c) => s + c.amount, 0),
    [medicalByCategory]
  );

  return (
    <ChartCard
      title="Medical claims"
      subtitle={`${medUsedLabel} of ${medLimitLabel} org limit`}
      href="/compensation/benefits"
      delay={0.12}
      chip={
        <span className="px-2.5 py-1 rounded-full bg-[#F8FCF3] border border-[#E4F2D3] text-[#0E4D41] text-[11px] font-bold tabular-nums shrink-0">
          {medUtilPct.toFixed(1)}% used
        </span>
      }
    >
      {medicalByCategory.length === 0 ? (
        <EmptyChart label="No claims recorded yet." />
      ) : (
        <div className="flex flex-col justify-between h-full gap-4">
          <div className="flex items-center justify-center py-1">
            <div className="relative h-[160px] w-[160px] flex items-center justify-center">
              <PieChart width={160} height={160}>
                <Pie
                  data={medicalByCategory}
                  cx={75}
                  cy={75}
                  innerRadius={50}
                  outerRadius={72}
                  paddingAngle={3}
                  dataKey="amount"
                  stroke="none"
                  isAnimationActive={false}
                >
                  {medicalByCategory.map((_, idx) => (
                    <Cell key={idx} fill={DONUT_COLORS[idx % DONUT_COLORS.length]} />
                  ))}
                </Pie>
                <Tooltip
                  contentStyle={tipStyle}
                  formatter={(v, name) => [format(Number(v)), String(name)]}
                />
              </PieChart>
              <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center text-center">
                <span className="text-[18px] font-bold text-[#203430] tabular-nums leading-tight">
                  {format(totalClaimsAmt)}
                </span>
                <span className="text-[10.5px] font-medium text-[#63716E]">Approved & Paid</span>
              </div>
            </div>
          </div>

          <div className="space-y-2">
            {medicalByCategory.map((cat, idx) => {
              const pct = totalClaimsAmt > 0 ? Math.round((cat.amount / totalClaimsAmt) * 100) : 0;
              return (
                <div
                  key={cat.name}
                  className="flex items-center justify-between gap-2 text-[12px]"
                >
                  <span className="inline-flex items-center gap-2 text-[#203430] font-medium truncate">
                    <span
                      className="h-2.5 w-2.5 rounded-full shrink-0"
                      style={{ backgroundColor: DONUT_COLORS[idx % DONUT_COLORS.length] }}
                    />
                    <span className="truncate">{cat.name}</span>
                  </span>
                  <span className="font-bold text-[#203430] tabular-nums shrink-0">
                    {format(cat.amount)}{" "}
                    <span className="text-[10.5px] font-medium text-[#63716E]">({pct}%)</span>
                  </span>
                </div>
              );
            })}
          </div>
        </div>
      )}
    </ChartCard>
  );
}

export function IncrementsLoansCard({
  incrementStatus,
  budgetUsed,
  budgetTotal,
  loansByType,
  loansOutstandingLabel,
  format,
}: {
  incrementStatus: NamedCount[];
  budgetUsed: number;
  budgetTotal: number;
  loansByType: NamedAmount[];
  loansOutstandingLabel: string;
  format: (n: number) => string;
}) {
  const budgetPct = budgetTotal > 0 ? Math.min(100, (budgetUsed / budgetTotal) * 100) : 0;
  const maxLoan = Math.max(...loansByType.map((r) => r.amount), 1);

  return (
    <ChartCard
      title="Increments & loans"
      subtitle={`Annual budget & active advances`}
      href="/compensation/increments"
      delay={0.16}
      chip={
        <span className="px-2.5 py-1 rounded-full bg-[#E4F2D3] text-[#0E4D41] text-[11px] font-bold tabular-nums shrink-0">
          {budgetPct.toFixed(0)}% budget
        </span>
      }
    >
      <div className="space-y-4">
        {/* Clean Status Pills (replaces awkward 0-1-2-4 bar chart) */}
        <div className="grid grid-cols-3 gap-2">
          {incrementStatus.map((item) => {
            const tone =
              item.name === "Approved"
                ? "bg-[#F8FCF3] border-[#D4E9BF] text-[#0E4D41]"
                : item.name === "Pending"
                  ? "bg-amber-50/70 border-amber-200/80 text-amber-900"
                  : "bg-[#F7F7F7] border-[#EBECEB] text-[#63716E]";
            return (
              <div
                key={item.name}
                className={`rounded-xl border px-3 py-2 text-center ${tone}`}
              >
                <div className="text-[18px] font-bold tabular-nums leading-tight">{item.value}</div>
                <div className="text-[10.5px] font-semibold mt-0.5">{item.name}</div>
              </div>
            );
          })}
        </div>

        {/* Increment Budget Meter */}
        <div className="space-y-1.5 pt-1">
          <div className="flex items-center justify-between text-[12px]">
            <span className="font-semibold text-[#203430]">Increment budget used</span>
            <span className="font-bold text-[#203430] tabular-nums">
              {format(budgetUsed)}{" "}
              <span className="text-[11px] font-medium text-[#63716E]">/ {format(budgetTotal)}</span>
            </span>
          </div>
          <ProgressBar pct={budgetPct} color="#0E4D41" delay={0.12} />
        </div>

        {/* Outstanding Loans */}
        <div className="pt-3 border-t border-[#F0F2F1] space-y-2.5">
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-bold uppercase tracking-wider text-[#63716E]">
              Outstanding Loans
            </span>
            <span className="text-xs font-bold text-[#0E4D41] tabular-nums">
              {loansOutstandingLabel}
            </span>
          </div>

          {loansByType.every((r) => r.amount === 0) ? (
            <p className="text-[12px] text-[#63716E] py-1">No active loans or advances</p>
          ) : (
            <div className="space-y-2">
              {loansByType.map((row, i) => (
                <div key={row.name} className="space-y-1">
                  <div className="flex justify-between text-[12px]">
                    <span className="text-[#63716E] font-medium">{row.name}</span>
                    <span className="font-bold text-[#203430] tabular-nums">
                      {format(row.amount)}
                    </span>
                  </div>
                  <ProgressBar
                    pct={(row.amount / maxLoan) * 100}
                    color={i === 0 ? "#0E4D41" : "#35BFA3"}
                    delay={0.18 + i * 0.08}
                  />
                </div>
              ))}
            </div>
          )}

          <Link
            to="/compensation/loans"
            className="inline-flex items-center gap-1 text-[11.5px] font-bold text-[#0E4D41] hover:text-[#35BFA3] pt-0.5 transition-colors"
          >
            <span>Manage loans & advances</span>
            <ChevronRight className="h-3.5 w-3.5" />
          </Link>
        </div>
      </div>
    </ChartCard>
  );
}
