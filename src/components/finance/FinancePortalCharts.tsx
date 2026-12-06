import type { ReactNode } from "react";
import { Link } from "react-router-dom";
import { motion, useInView } from "motion/react";
import * as React from "react";
import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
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

type Props = {
  chartPeriod: string;
  chartPeriodNote: string;
  deptData: DeptBarPoint[];
  monthlyTrend: MonthlyTrendPoint[];
  trendYear: string;
  incrementStatus: NamedCount[];
  budgetUsed: number;
  budgetTotal: number;
  medicalByCategory: NamedAmount[];
  medUtilPct: number;
  medUsedLabel: string;
  medLimitLabel: string;
  loansByType: NamedAmount[];
  loansOutstandingLabel: string;
  format: (n: number) => string;
};

const tipStyle = {
  borderRadius: 12,
  border: "1px solid #EBECEB",
  fontSize: 11,
  boxShadow: "0 8px 24px rgba(32,52,48,0.08)",
};

function ChartCard({
  title,
  subtitle,
  href,
  chip,
  children,
  delay = 0,
}: {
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
      className="min-w-0 h-full"
      initial={reduced ? false : { opacity: 0, y: 20 }}
      whileInView={{ opacity: 1, y: 0 }}
      viewport={{ once: true, amount: 0.2 }}
      transition={{ duration: 0.55, delay, ease: [0.22, 1, 0.36, 1] }}
    >
      <Card className="p-5 sm:p-6 border border-[#EBECEB] shadow-none rounded-[16px] bg-white h-full flex flex-col">
        <div className="flex items-start justify-between gap-3 mb-4">
          <div className="min-w-0">
            <Link
              to={href}
              className="group inline-flex items-center gap-1 text-[16px] font-bold text-[#203430] hover:text-[#28C2A9] transition-colors"
            >
              {title}
              <ChevronRight className="h-4 w-4 text-[#A4ACAB] group-hover:text-[#28C2A9] transition-colors" />
            </Link>
            {subtitle && <p className="text-[12px] text-[#63716E] mt-1 leading-snug">{subtitle}</p>}
          </div>
          {chip}
        </div>
        <div className="flex-1 min-h-0">{children}</div>
      </Card>
    </motion.div>
  );
}

function EmptyChart({ label }: { label: string }) {
  return (
    <div className="h-full min-h-[220px] flex items-center justify-center text-[12px] text-[#63716E] bg-[#F8FCF3] rounded-xl">
      {label}
    </div>
  );
}

/** Remount charts when they enter view so Recharts draw animation plays */
function AnimatedChartMount({ children, height }: { children: ReactNode; height: number }) {
  const ref = React.useRef<HTMLDivElement>(null);
  const inView = useInView(ref, { once: true, amount: 0.35 });
  const reduced = usePrefersReducedMotion();

  return (
    <div ref={ref} style={{ height }}>
      {inView || reduced ? children : null}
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
  return (
    <div className="h-2.5 rounded-full bg-[#F7F7F7] overflow-hidden">
      <motion.div
        className="h-full rounded-full"
        style={{ background: color }}
        initial={reduced ? { width: `${pct}%` } : { width: 0 }}
        whileInView={{ width: `${pct}%` }}
        viewport={{ once: true }}
        transition={{ duration: 0.9, delay, ease: [0.22, 1, 0.36, 1] }}
      />
    </div>
  );
}

export function FinancePortalCharts({
  chartPeriod,
  chartPeriodNote,
  deptData,
  monthlyTrend,
  trendYear,
  incrementStatus,
  budgetUsed,
  budgetTotal,
  medicalByCategory,
  medUtilPct,
  medUsedLabel,
  medLimitLabel,
  loansByType,
  loansOutstandingLabel,
  format,
}: Props) {
  const reduced = usePrefersReducedMotion();
  const budgetPct = budgetTotal > 0 ? Math.min(100, (budgetUsed / budgetTotal) * 100) : 0;
  const shortMoney = (v: number) => (v >= 1000 ? `${Math.round(v / 1000)}k` : String(v));
  const anim = !reduced;

  return (
    <div className="space-y-5">
      <ChartCard
        title="Payroll trend"
        subtitle={`Salary, overtime & incentives · ${trendYear}`}
        href="/compensation/payroll"
        delay={0.05}
        chip={
          <span className="h-[30px] px-3 bg-[#E4F2D3] text-[#0E4D41] rounded-[8px] text-[12px] font-bold flex items-center shrink-0">
            {trendYear}
          </span>
        }
      >
        <div className="flex flex-wrap items-center gap-4 mb-3">
          {[
            { label: "Salary", color: "#35BFA3" },
            { label: "Overtime", color: "#006B5F" },
            { label: "Incentives", color: "#F8C947" },
          ].map((l) => (
            <span key={l.label} className="inline-flex items-center gap-1.5 text-[11px] text-[#63716E]">
              <span className="w-2 h-2 rounded-full" style={{ background: l.color }} />
              {l.label}
            </span>
          ))}
        </div>
        <AnimatedChartMount height={260}>
          <ResponsiveContainer width="100%" height={260}>
            <AreaChart data={monthlyTrend} margin={{ top: 8, right: 12, left: 0, bottom: 0 }}>
              <CartesianGrid vertical={false} stroke="#E5E6E6" />
              <XAxis dataKey="month" tick={{ fontSize: 11, fill: "#63716E" }} axisLine={false} tickLine={false} />
              <YAxis
                tick={{ fontSize: 11, fill: "#63716E" }}
                axisLine={false}
                tickLine={false}
                width={44}
                tickFormatter={shortMoney}
              />
              <Tooltip contentStyle={tipStyle} formatter={(v, name) => [format(Number(v)), String(name)]} />
              <Area
                type="monotone"
                dataKey="salary"
                name="Salary"
                stroke="#35BFA3"
                strokeWidth={2.5}
                fill="#E4F2D3"
                fillOpacity={0.85}
                isAnimationActive={anim}
                animationDuration={1100}
                animationEasing="ease-out"
                animationBegin={0}
              />
              <Area
                type="monotone"
                dataKey="overtime"
                name="Overtime"
                stroke="#006B5F"
                strokeWidth={2}
                fill="#D4E7D8"
                fillOpacity={0.45}
                isAnimationActive={anim}
                animationDuration={1100}
                animationEasing="ease-out"
                animationBegin={120}
              />
              <Area
                type="monotone"
                dataKey="incentives"
                name="Incentives"
                stroke="#F8C947"
                strokeWidth={2}
                fill="#FFF8E7"
                fillOpacity={0.7}
                isAnimationActive={anim}
                animationDuration={1100}
                animationEasing="ease-out"
                animationBegin={240}
              />
            </AreaChart>
          </ResponsiveContainer>
        </AnimatedChartMount>
      </ChartCard>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
        <ChartCard
          title="By department"
          subtitle={chartPeriodNote}
          href="/compensation/payroll"
          delay={0.1}
          chip={
            <span className="h-[28px] px-2.5 bg-[#F7F7F7] text-[#203430] rounded-[8px] text-[11px] font-bold flex items-center">
              {chartPeriod}
            </span>
          }
        >
          {deptData.length === 0 ? (
            <EmptyChart label="No payslips for this period yet." />
          ) : (
            <AnimatedChartMount height={240}>
              <ResponsiveContainer width="100%" height={240}>
                <BarChart data={deptData} margin={{ top: 8, right: 4, left: -4, bottom: 8 }}>
                  <CartesianGrid vertical={false} stroke="#E5E6E6" />
                  <XAxis
                    dataKey="dept"
                    tick={{ fontSize: 10, fill: "#63716E" }}
                    axisLine={false}
                    tickLine={false}
                    interval={0}
                    tickFormatter={(v: string) => (v.length > 8 ? `${v.slice(0, 7)}…` : v)}
                  />
                  <YAxis
                    tick={{ fontSize: 10, fill: "#63716E" }}
                    axisLine={false}
                    tickLine={false}
                    width={40}
                    tickFormatter={shortMoney}
                  />
                  <Tooltip cursor={{ fill: "#F8FCF3" }} contentStyle={tipStyle} formatter={(v) => [format(Number(v)), "Net pay"]} />
                  <Bar
                    dataKey="amount"
                    fill="#35BFA3"
                    radius={[8, 8, 0, 0]}
                    maxBarSize={42}
                    isAnimationActive={anim}
                    animationDuration={900}
                    animationEasing="ease-out"
                    animationBegin={80}
                  />
                </BarChart>
              </ResponsiveContainer>
            </AnimatedChartMount>
          )}
        </ChartCard>

        <ChartCard
          title="Medical claims"
          subtitle={`${medUsedLabel} of ${medLimitLabel} org limit`}
          href="/compensation/benefits"
          delay={0.16}
          chip={
            <span className="px-2.5 py-1 rounded-full bg-[#FFF8E7] text-[#203430] text-[11px] font-bold tabular-nums">
              {medUtilPct.toFixed(1)}%
            </span>
          }
        >
          {medicalByCategory.length === 0 ? (
            <EmptyChart label="No claims recorded yet." />
          ) : (
            <AnimatedChartMount height={240}>
              <ResponsiveContainer width="100%" height={240}>
                <BarChart data={medicalByCategory} layout="vertical" margin={{ top: 4, right: 12, left: 8, bottom: 4 }}>
                  <CartesianGrid horizontal={false} stroke="#E5E6E6" />
                  <XAxis
                    type="number"
                    tick={{ fontSize: 10, fill: "#63716E" }}
                    axisLine={false}
                    tickLine={false}
                    tickFormatter={shortMoney}
                  />
                  <YAxis
                    type="category"
                    dataKey="name"
                    width={92}
                    tick={{ fontSize: 11, fill: "#63716E" }}
                    axisLine={false}
                    tickLine={false}
                  />
                  <Tooltip cursor={{ fill: "#F8FCF3" }} contentStyle={tipStyle} formatter={(v) => [format(Number(v)), "Amount"]} />
                  <Bar
                    dataKey="amount"
                    fill="#35BFA3"
                    radius={[0, 8, 8, 0]}
                    maxBarSize={22}
                    isAnimationActive={anim}
                    animationDuration={900}
                    animationEasing="ease-out"
                    animationBegin={100}
                  />
                </BarChart>
              </ResponsiveContainer>
            </AnimatedChartMount>
          )}
        </ChartCard>

        <ChartCard
          title="Increments & loans"
          subtitle={`Budget ${format(budgetUsed)} · loans ${loansOutstandingLabel}`}
          href="/compensation/increments"
          delay={0.22}
          chip={
            <span className="px-2.5 py-1 rounded-full bg-[#E4F2D3] text-[#0E4D41] text-[11px] font-bold tabular-nums">
              {budgetPct.toFixed(0)}% budget
            </span>
          }
        >
          <div className="space-y-5">
            <div>
              <p className="text-[10px] font-black uppercase tracking-[0.06em] text-[#A4ACAB] mb-2">Request status</p>
              <AnimatedChartMount height={120}>
                <ResponsiveContainer width="100%" height={120}>
                  <BarChart data={incrementStatus} margin={{ top: 4, right: 4, left: -12, bottom: 0 }}>
                    <CartesianGrid vertical={false} stroke="#E5E6E6" />
                    <XAxis dataKey="name" tick={{ fontSize: 10, fill: "#63716E" }} axisLine={false} tickLine={false} />
                    <YAxis
                      allowDecimals={false}
                      tick={{ fontSize: 10, fill: "#63716E" }}
                      axisLine={false}
                      tickLine={false}
                      width={24}
                    />
                    <Tooltip cursor={{ fill: "#F8FCF3" }} contentStyle={tipStyle} />
                    <Bar
                      dataKey="value"
                      fill="#0E4D41"
                      radius={[6, 6, 0, 0]}
                      maxBarSize={36}
                      name="Requests"
                      isAnimationActive={anim}
                      animationDuration={850}
                      animationEasing="ease-out"
                      animationBegin={60}
                    />
                  </BarChart>
                </ResponsiveContainer>
              </AnimatedChartMount>
            </div>
            <div>
              <div className="flex items-center justify-between text-[11px] mb-1.5">
                <span className="font-bold text-[#203430]">Increment budget</span>
                <span className="text-[#63716E] tabular-nums">
                  {format(budgetUsed)} / {format(budgetTotal)}
                </span>
              </div>
              <ProgressBar pct={budgetPct} delay={0.15} />
              <p className="text-[10px] font-black uppercase tracking-[0.06em] text-[#A4ACAB] mb-2 mt-4">
                Outstanding loans
              </p>
              {loansByType.every((r) => r.amount === 0) ? (
                <p className="text-[12px] text-[#63716E] py-2">No active loans</p>
              ) : (
                <div className="space-y-2">
                  {loansByType.map((row, i) => {
                    const max = Math.max(...loansByType.map((r) => r.amount), 1);
                    return (
                      <div key={row.name}>
                        <div className="flex justify-between text-[11px] mb-1">
                          <span className="text-[#63716E]">{row.name}</span>
                          <span className="font-bold text-[#203430] tabular-nums">{format(row.amount)}</span>
                        </div>
                        <ProgressBar pct={(row.amount / max) * 100} color="#006B5F" delay={0.2 + i * 0.08} />
                      </div>
                    );
                  })}
                  <Link
                    to="/compensation/loans"
                    className="inline-flex items-center gap-1 text-[11px] font-bold text-[#006B5F] hover:text-[#28C2A9] mt-1"
                  >
                    Open loans
                    <ChevronRight className="h-3.5 w-3.5" />
                  </Link>
                </div>
              )}
            </div>
          </div>
        </ChartCard>
      </div>
    </div>
  );
}
