import * as React from "react";
import { useQuery } from "@tanstack/react-query";
import { AppLayout } from "../components/layout/AppLayout";
import { MobileQuickActionBar } from "../components/layout/MobileQuickActionBar";
import { Card } from "../components/ui/LayoutAddons";
import { generateInitialsAvatarDataUri, getCollection, saveCollection } from "../lib/db";
import { useAuth } from "../context/AuthContext";
import {
  fetchPerformanceReviews,
  fetchReviewAssignments,
  fetchReviewCycles,
  type ReviewRecordDTO,
} from "../api/hiringReviews";
import { queryKeys } from "../api/queryKeys";
import { queryClient } from "../api/queryClient";
import { filterByRoleScope } from "../lib/roleScope";
import { RoleScopeBanner } from "../components/auth/RoleScopeBanner";
import {
  ChevronLeft,
  ChevronRight,
  Filter,
  Search,
  ChevronDown,
  ArrowUpDown,
  MoreHorizontal,
  ArrowUpRight,
  History,
  ClipboardSignature,
  AlertTriangle,
  Calendar,
  TrendingUp,
  Award,
  ArrowLeft,
  CheckCircle2,
  X,
  PlusCircle,
  Clock,
  Check,
  Download,
  Eye,
  RefreshCw,
  SlidersHorizontal,
} from "lucide-react";
import { motion, AnimatePresence } from "motion/react";
import { cn } from "@/src/lib/utils";
import { EmployeePerformanceProfile } from "../components/performance/EmployeePerformanceProfile";
import { ReviewWorkflow } from "../components/performance/ReviewWorkflow";
import { CardActionMenu } from "../components/ui/CardActionMenu";
import { MobileEmployeeCard } from "../components/ui/MobileEmployeeCard";

/*
 * EXPECTED JSON SCHEMA / RECORD FORMAT FOR THE EMPLOYEE DATABASE STORE (db_employees) WITH PERFORMANCE METRICS:
 * [
 *   {
 *     "id": "EMP-0234",                     // String: Staff operational ID (e.g. "EMP-XXXX")
 *     "name": "Olivia Mason",               // String: Full legal name
 *     "role": "Marketing Executive",       // String: Corporate role / job title
 *     "dept": "Marketing",                // String: Department name
 *     "type": "Full-Time",                  // String: Employment type
 *     "model": "On-Site",                   // String: Work style
 *     "status": "Active",                   // String: Status ("Active", "On Leave", etc.)
 *     "avatar": "https://images.unsplash...",// String: Valid HTTPS avatar image URL
 *     "joinDate": "12 Jan 2033",            // String: Formatted onboard date
 *     "teamwork": 4.8,                      // Number: Cooperation rating (out of 5.0)
 *     "quality": 4.7,                       // Number: Work quality rating (out of 5.0)
 *     "problem": 4.5,                       // Number: Cognitive resolution rating (out of 5.0)
 *     "time": 4.6,                          // Number: Punctuality and resource rating (out of 5.0)
 *     "score": 94,                          // Number: Overall weighted score percentage (0 to 100)
 *     "subRole": "Marketing Specialist",    // String: Specific department sub-role
 *     "lastMonthly": "2026-05-01",          // String: Last monthly appraisal review date
 *     "lastQuarterly": "2026-03-01",        // String: Last quarterly progress check date
 *     "lastAnnual": "2025-12-01"            // String: Last annual review date
 *   }
 * ]
 */

interface TeamPerfItem {
  month: string;
  marketing: number;
  product: number;
  hr: number;
  ops: number;
  totalPercentage: number;
}

function MicroSegmentBar({
  percentage,
  color,
}: {
  percentage: number;
  color: string;
}) {
  const totalSegments = 25;
  const activeSegments = Math.round(
    (Math.max(0, Math.min(100, percentage)) / 100) * totalSegments
  );

  return (
    <div
      className="w-full h-[15px] flex items-center gap-[4px]"
      role="progressbar"
      aria-valuenow={percentage}
      aria-valuemin={0}
      aria-valuemax={100}
    >
      {Array.from({ length: totalSegments }).map((_, i) => (
        <span
          key={i}
          className="flex-1 h-full rounded-[3px] transition-colors"
          style={{
            backgroundColor: i < activeSegments ? color : "#E6EAE8",
          }}
        />
      ))}
    </div>
  );
}

function TeamPerformanceChart({
  data,
  timeframe,
}: {
  data: TeamPerfItem[];
  timeframe: string;
}) {
  const [hoveredIndex, setHoveredIndex] = React.useState<number | null>(null);
  const [hoveredCoords, setHoveredCoords] = React.useState<{ x: number; y: number } | null>(null);

  if (!data || data.length === 0) return null;

  const maxTotal = Math.max(...data.map((d) => d.totalPercentage), 10);
  const yAxisMax = maxTotal <= 66 ? 75 : maxTotal <= 85 ? 90 : 100;
  const yTicks =
    yAxisMax === 75
      ? [0, 25, 50, 75]
      : yAxisMax === 90
        ? [0, 30, 60, 90]
        : [0, 25, 50, 75, 100];

  const baselineY = 204;
  const maxTrackH = 176;
  const colWidth = 36;
  const svgWidth = 360;
  const svgHeight = 232;
  const leftMargin = 54;
  const rightMargin = 26;
  const step =
    data.length > 1 ? (svgWidth - leftMargin - rightMargin) / (data.length - 1) : 0;

  const hoveredItem = hoveredIndex !== null ? data[hoveredIndex] : null;

  const handlePointerEnter = (e: React.SyntheticEvent, index: number) => {
    const rect = e.currentTarget.getBoundingClientRect();
    setHoveredIndex(index);
    setHoveredCoords({ x: rect.left + rect.width / 2, y: rect.top });
  };

  const handlePointerLeave = () => {
    setHoveredIndex(null);
    setHoveredCoords(null);
  };

  return (
    <div className="relative w-full">
      <div className="w-full h-[225px] sm:h-[246px]">
        <svg
          viewBox={`0 0 ${svgWidth} ${svgHeight}`}
          className="w-full h-full block overflow-visible select-none"
        >
          <defs>
            {data.map((item, index) => {
              const colH = Math.max(
                12,
                Math.min(maxTrackH, (item.totalPercentage / yAxisMax) * maxTrackH)
              );
              const colTopY = baselineY - colH;
              const colX = Math.round(leftMargin + index * step - colWidth / 2);
              return (
                <clipPath key={`clip-${index}`} id={`col-clip-${index}`}>
                  <rect
                    x={colX}
                    y={colTopY}
                    width={colWidth}
                    height={colH}
                    rx={6}
                    ry={6}
                  />
                </clipPath>
              );
            })}
          </defs>

          {/* Zoomed horizontal scale reference lines */}
          {yTicks.map((tick) => {
            const yPos = baselineY - (tick / yAxisMax) * maxTrackH;
            return (
              <g key={tick}>
                <line
                  x1={34}
                  y1={yPos}
                  x2={svgWidth - 8}
                  y2={yPos}
                  stroke={tick === 0 ? "#DCE2E0" : "#ECEFED"}
                  strokeWidth={1}
                  strokeDasharray={tick === 0 ? undefined : "3 3"}
                />
                <text
                  x={29}
                  y={yPos + 3.5}
                  textAnchor="end"
                  fontSize={10}
                  fontWeight={600}
                  fill="#63716E"
                  className="pointer-events-none select-none tabular-nums"
                >
                  {tick}%
                </text>
              </g>
            );
          })}

          {data.map((item, index) => {
            const centerX = Math.round(leftMargin + index * step);
            const colX = Math.round(centerX - colWidth / 2);
            const colH = Math.max(
              12,
              Math.min(maxTrackH, (item.totalPercentage / yAxisMax) * maxTrackH)
            );
            const colTopY = baselineY - colH;

            // Stack order (bottom to top: Marketing -> Product Design -> HR -> Operations)
            const totalSafe = Math.max(1, item.totalPercentage);
            const mktH = (item.marketing / totalSafe) * colH;
            const prdH = (item.product / totalSafe) * colH;
            const hrH = (item.hr / totalSafe) * colH;
            const opsH = Math.max(0, colH - (mktH + prdH + hrH));

            const mktY = baselineY - mktH;
            const prdY = mktY - prdH;
            const hrY = prdY - hrH;
            const opsY = colTopY;

            const isHovered = hoveredIndex === index;

            return (
              <g
                key={item.month}
                className="cursor-pointer group"
                tabIndex={0}
                role="button"
                aria-label={`${item.month}: ${item.totalPercentage}% performance`}
                onMouseEnter={(e) => handlePointerEnter(e, index)}
                onMouseMove={(e) => handlePointerEnter(e, index)}
                onMouseLeave={handlePointerLeave}
                onFocus={(e) => handlePointerEnter(e, index)}
                onBlur={handlePointerLeave}
                onKeyDown={(e) => {
                  if (e.key === "Enter" || e.key === " ") {
                    handlePointerEnter(e, index);
                  }
                }}
              >
                {/* Full-height subtle background track */}
                <rect
                  x={colX}
                  y={baselineY - maxTrackH}
                  width={colWidth}
                  height={maxTrackH}
                  rx={6}
                  ry={6}
                  fill="#F3F6F4"
                  className="transition-colors"
                />

                {/* Stacked department segments clipped to rounded top */}
                <g
                  clipPath={`url(#col-clip-${index})`}
                  style={{
                    filter: isHovered
                      ? "drop-shadow(0 3px 6px rgba(14,77,65,0.22))"
                      : "none",
                    opacity: hoveredIndex !== null && !isHovered ? 0.72 : 1,
                    transition: "opacity 150ms ease, filter 150ms ease",
                  }}
                >
                  {/* Marketing - Dark Forest Green (#0E4D41) */}
                  <rect
                    x={colX}
                    y={mktY}
                    width={colWidth}
                    height={mktH + 0.5}
                    fill="#0E4D41"
                  />
                  {/* Product Design - Teal (#35BFA3) */}
                  <rect
                    x={colX}
                    y={prdY}
                    width={colWidth}
                    height={prdH + 0.5}
                    fill="#35BFA3"
                  />
                  {/* Human Resources - Soft Mint (#93D5A4) */}
                  <rect
                    x={colX}
                    y={hrY}
                    width={colWidth}
                    height={hrH + 0.5}
                    fill="#93D5A4"
                  />
                  {/* Operations - Slate Tint (#BDCAD6) */}
                  <rect
                    x={colX}
                    y={opsY}
                    width={colWidth}
                    height={opsH + 0.5}
                    fill="#BDCAD6"
                  />
                  {/* Crisp hairline dividers between stack slices */}
                  <line x1={colX} y1={mktY} x2={colX + colWidth} y2={mktY} stroke="#FFFFFF" strokeWidth={0.8} strokeOpacity={0.65} />
                  <line x1={colX} y1={prdY} x2={colX + colWidth} y2={prdY} stroke="#FFFFFF" strokeWidth={0.8} strokeOpacity={0.65} />
                  <line x1={colX} y1={hrY} x2={colX + colWidth} y2={hrY} stroke="#FFFFFF" strokeWidth={0.8} strokeOpacity={0.65} />
                </g>

                {/* Subtle active outline when hovered */}
                {isHovered && (
                  <rect
                    x={colX - 1.5}
                    y={colTopY - 1.5}
                    width={colWidth + 3}
                    height={colH + 3}
                    rx={7}
                    ry={7}
                    fill="none"
                    stroke="#0E4D41"
                    strokeWidth={1.5}
                    className="pointer-events-none"
                  />
                )}

                {/* Percentage label above bar */}
                <text
                  x={centerX}
                  y={Math.max(15, colTopY - 7)}
                  textAnchor="middle"
                  fontSize={11.5}
                  fontWeight={700}
                  fill="#0E4D41"
                  className="pointer-events-none select-none tabular-nums"
                >
                  {item.totalPercentage}%
                </text>

                {/* Month label below baseline */}
                <text
                  x={centerX}
                  y={baselineY + 19}
                  textAnchor="middle"
                  fontSize={11.5}
                  fontWeight={isHovered ? 700 : 600}
                  fill={isHovered ? "#0E4D41" : "#4B5855"}
                  className="pointer-events-none select-none transition-colors"
                >
                  {item.month}
                </text>

                {/* Generous invisible target for seamless mouse/touch interaction */}
                <rect
                  x={colX - 10}
                  y={0}
                  width={colWidth + 20}
                  height={svgHeight}
                  fill="transparent"
                  className="cursor-pointer"
                />
              </g>
            );
          })}
        </svg>
      </div>

      {/* Floating Viewport-Anchored Overlay Tooltip - ZERO layout reflow */}
      {hoveredIndex !== null && hoveredItem && hoveredCoords && (
        <div
          style={{
            position: "fixed",
            left: `${Math.min(window.innerWidth - 185, Math.max(12, hoveredCoords.x - 87))}px`,
            top: `${hoveredCoords.y - 148 < 12 ? hoveredCoords.y + 36 : hoveredCoords.y - 148}px`,
            zIndex: 9999,
          }}
          className="w-[175px] bg-white border border-[#E5E6E6] rounded-[12px] shadow-xl p-3 text-[#203430] pointer-events-none select-none animate-in fade-in duration-75"
        >
          <div className="flex items-center justify-between pb-1.5 mb-2 border-b border-[#F0F0F0]">
            <span className="text-[12px] font-bold text-[#203430]">
              {hoveredItem.month} {timeframe === "Last Year" ? "2025" : "2026"}
            </span>
            <span className="text-[11px] font-bold text-[#0E4D41] bg-[#E4F2D3] px-1.5 py-0.5 rounded-[5px] tabular-nums">
              {hoveredItem.totalPercentage}%
            </span>
          </div>
          <div className="space-y-1.5 text-[11px] tabular-nums">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-1.5">
                <span className="h-2 w-2 rounded-full bg-[#0E4D41] shrink-0" />
                <span className="text-[#63716E] font-medium">Marketing</span>
              </div>
              <span className="font-bold text-[#203430]">
                {hoveredItem.marketing}%
              </span>
            </div>
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-1.5">
                <span className="h-2 w-2 rounded-full bg-[#35BFA3] shrink-0" />
                <span className="text-[#63716E] font-medium">Product Design</span>
              </div>
              <span className="font-bold text-[#203430]">
                {hoveredItem.product}%
              </span>
            </div>
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-1.5">
                <span className="h-2 w-2 rounded-full bg-[#93D5A4] shrink-0" />
                <span className="text-[#63716E] font-medium">HR</span>
              </div>
              <span className="font-bold text-[#203430]">
                {hoveredItem.hr}%
              </span>
            </div>
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-1.5">
                <span className="h-2 w-2 rounded-full bg-[#BDCAD6] shrink-0" />
                <span className="text-[#63716E] font-medium">Operations</span>
              </div>
              <span className="font-bold text-[#203430]">
                {hoveredItem.ops}%
              </span>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

function AveragePerformanceGauge({
  score,
  evaluatedCount,
  period,
}: {
  score: number;
  evaluatedCount: number;
  period: string;
}) {
  const [showTooltip, setShowTooltip] = React.useState(false);
  const [gaugeCoords, setGaugeCoords] = React.useState<{ x: number; y: number } | null>(null);

  const R = 100;
  const totalLength = Math.PI * R;
  const clampedScore = Math.max(0, Math.min(100, score));
  const filledLength = (clampedScore / 100) * totalLength;

  const handlePointerEnter = (e: React.SyntheticEvent) => {
    const rect = e.currentTarget.getBoundingClientRect();
    setGaugeCoords({ x: rect.left + rect.width / 2, y: rect.top });
    setShowTooltip(true);
  };

  const handlePointerLeave = () => {
    setShowTooltip(false);
    setGaugeCoords(null);
  };

  return (
    <div
      className="relative w-full flex flex-col items-center justify-center pt-1 cursor-default select-none"
      onMouseEnter={handlePointerEnter}
      onMouseMove={handlePointerEnter}
      onMouseLeave={handlePointerLeave}
      onFocus={handlePointerEnter}
      onBlur={handlePointerLeave}
      tabIndex={0}
      role="region"
      aria-label={`Average Performance score ${clampedScore} percent`}
    >
      <div className="w-full max-w-[276px] h-[160px] relative flex items-center justify-center">
        <svg
          viewBox="0 0 240 138"
          className="w-full h-full block overflow-visible"
        >
          <defs>
            <linearGradient id="avgPerfArcGrad" x1="0%" y1="0%" x2="100%" y2="0%">
              <stop offset="0%" stopColor="#0E4D41" />
              <stop offset="68%" stopColor="#147461" />
              <stop offset="100%" stopColor="#35BFA3" />
            </linearGradient>
          </defs>

          {/* Subtle Background Track */}
          <path
            d="M 20 120 A 100 100 0 0 1 220 120"
            fill="none"
            stroke="#E8ECEA"
            strokeWidth={18}
            strokeLinecap="round"
          />

          {/* Smooth Gradient Progress Arc */}
          {filledLength > 0 && (
            <path
              d="M 20 120 A 100 100 0 0 1 220 120"
              fill="none"
              stroke="url(#avgPerfArcGrad)"
              strokeWidth={18}
              strokeDasharray={`${filledLength} ${totalLength}`}
              strokeDashoffset={0}
              strokeLinecap="round"
            />
          )}
        </svg>

        {/* Scale endpoints */}
        <span className="absolute left-3.5 bottom-0 text-[10px] font-semibold text-[#8E9B98] tabular-nums pointer-events-none">
          0%
        </span>
        <span className="absolute right-2.5 bottom-0 text-[10px] font-semibold text-[#8E9B98] tabular-nums pointer-events-none">
          100%
        </span>

        {/* Center Content Stack */}
        <div className="absolute inset-x-0 bottom-3 flex flex-col items-center justify-end pointer-events-none text-center">
          <span className="text-[11px] font-semibold uppercase tracking-[0.06em] text-[#5E706C] leading-none">
            Total Score
          </span>
          <span className="text-[36px] sm:text-[38px] font-bold text-[#0E4D41] leading-none mt-1.5 mb-1.5 tracking-tight tabular-nums">
            {clampedScore}%
          </span>
          <div className="inline-flex items-center gap-1 text-[11.5px] font-bold text-[#0E4D41] tabular-nums">
            <ArrowUpRight className="h-3.5 w-3.5 text-[#0E4D41]" />
            <span>{evaluatedCount > 0 ? "+4.7% vs last period" : "0.0%"}</span>
          </div>
        </div>
      </div>

      <div className="w-full mt-3 pt-3 border-t border-[#F0F2F1] grid grid-cols-2 gap-3 text-center">
        <div>
          <p className="text-[10.5px] font-medium text-[#63716E]">Evaluated</p>
          <p className="text-[13px] font-bold text-[#203430] tabular-nums">{evaluatedCount} staff</p>
        </div>
        <div className="border-l border-[#F0F2F1]">
          <p className="text-[10.5px] font-medium text-[#63716E]">Target Benchmark</p>
          <p className="text-[13px] font-bold text-[#0E4D41] tabular-nums">80% min</p>
        </div>
      </div>

      {/* Floating Info Tooltip - Fixed Viewport Anchored, ZERO layout reflow */}
      {showTooltip && gaugeCoords && (
        <div
          style={{
            position: "fixed",
            left: `${Math.min(window.innerWidth - 200, Math.max(12, gaugeCoords.x - 95))}px`,
            top: `${gaugeCoords.y - 95 < 12 ? gaugeCoords.y + 40 : gaugeCoords.y - 95}px`,
            zIndex: 9999,
          }}
          className="bg-white border border-[#E5E6E6] rounded-xl shadow-lg px-3 py-2 text-[11px] text-[#203430] w-[190px] pointer-events-none animate-in fade-in duration-75"
        >
          <div className="font-bold text-[#203430] border-b border-[#F0F0F0] pb-1 mb-1 flex justify-between items-center">
            <span>Average Score</span>
            <span className="text-[#0E4D41] tabular-nums">{clampedScore}%</span>
          </div>
          <div className="space-y-0.5 text-[#63716E]">
            <p>Period: <span className="font-medium text-[#203430]">{period}</span></p>
            <p>Evaluated Staff: <span className="font-medium text-[#203430]">{evaluatedCount} members</span></p>
            <p>Trend: <span className="font-medium text-[#0E4D41]">+4.7% vs last period</span></p>
          </div>
        </div>
      )}
    </div>
  );
}

export default function PerformancePage() {
  const { user, activeOrgId, isApiMode, hasCapability, orgContext } = useAuth();
  const orgId = activeOrgId ?? "";
  const actorId = user?.id ?? "";
  const canStartReview = isApiMode
    ? hasCapability("performance.review") || hasCapability("performance.cycle.manage")
    : true;
  const perfCapScope = orgContext?.capabilities?.["performance.read"];
  const perfBannerScope = isApiMode
    ? perfCapScope === "org"
      ? "company"
      : perfCapScope === "team" || perfCapScope === "assigned_juniors"
        ? "team"
        : perfCapScope === "self"
          ? "own"
          : "none"
    : undefined;

  const cyclesQuery = useQuery({
    queryKey: queryKeys.performanceCycles(orgId, actorId),
    queryFn: () => fetchReviewCycles(orgId),
    enabled: Boolean(isApiMode && orgId && actorId),
  });

  const reviewsQuery = useQuery({
    queryKey: queryKeys.performanceReviews(orgId, actorId),
    queryFn: () => fetchPerformanceReviews(orgId),
    enabled: Boolean(isApiMode && orgId && actorId),
  });

  const assignmentsQuery = useQuery({
    queryKey: queryKeys.performanceAssignments(orgId, actorId),
    queryFn: () => fetchReviewAssignments(orgId),
    enabled: Boolean(isApiMode && orgId && actorId && canStartReview),
  });

  const mapPerf = React.useCallback((raw: any[]) => {
    const nonDraft = raw.filter((e) => e.status !== "Draft");
    const scoped = user
      ? filterByRoleScope(nonDraft, user.roleId, "employees")
      : nonDraft;
    return scoped.map((e) => {
      const isSeeded = ["EMP-0234", "EMP-0178", "EMP-0289", "EMP-0312"].includes(e.id);
      return {
        ...e,
        teamwork: e.teamwork !== undefined ? e.teamwork : (isSeeded ? (e.id === "EMP-0234" ? 4.8 : e.id === "EMP-0178" ? 4.5 : e.id === "EMP-0289" ? 4.1 : e.id === "EMP-0312" ? 3.9 : undefined) : undefined),
        quality: e.quality !== undefined ? e.quality : (isSeeded ? (e.id === "EMP-0234" ? 4.7 : e.id === "EMP-0178" ? 4.6 : e.id === "EMP-0289" ? 4.3 : e.id === "EMP-0312" ? 3.5 : undefined) : undefined),
        problem: e.problem !== undefined ? e.problem : (isSeeded ? (e.id === "EMP-0234" ? 4.5 : e.id === "EMP-0178" ? 4.2 : e.id === "EMP-0289" ? 4.1 : e.id === "EMP-0312" ? 3.8 : undefined) : undefined),
        time: e.time !== undefined ? e.time : (isSeeded ? (e.id === "EMP-0234" ? 4.6 : e.id === "EMP-0178" ? 4.4 : e.id === "EMP-0289" ? 3.8 : e.id === "EMP-0312" ? 3.9 : undefined) : undefined),
        score: e.score !== undefined ? e.score : (isSeeded ? (e.id === "EMP-0234" ? 94 : e.id === "EMP-0178" ? 89 : e.id === "EMP-0289" ? 81 : e.id === "EMP-0312" ? 72 : undefined) : undefined),
        subRole: e.subRole || e.dept || "Specialist",
        lastMonthly: e.lastMonthly || (isSeeded ? "2026-05-01" : undefined),
        lastQuarterly: e.lastQuarterly || (isSeeded ? "2026-03-01" : undefined),
        lastAnnual: e.lastAnnual || (isSeeded ? "2025-12-01" : undefined)
      };
    });
  }, [user]);

  const [demoEmployees, setDemoEmployees] = React.useState<any[]>(() => {
    return isApiMode ? [] : mapPerf(getCollection<any[]>("db_employees", []));
  });

  const liveEmployees = React.useMemo<any[]>(() => {
    const records = reviewsQuery.data?.items ?? [];
    const cyclesById = new Map((cyclesQuery.data?.items ?? []).map((c) => [c.id, c]));
    const assignments = (assignmentsQuery.data?.items ?? []).filter(
      (a) => a.status !== "revoked"
    );
    const byEmp = new Map<string, ReviewRecordDTO[]>();
    for (const r of records) {
      const key = r.employee_id || r.employee_number || r.id;
      const arr = byEmp.get(key) ?? [];
      arr.push(r);
      byEmp.set(key, arr);
    }
    const rows: any[] = [];
    for (const [empKey, empRecords] of byEmp.entries()) {
      const activeRec =
        empRecords.find((r) => cyclesById.get(r.cycle_id ?? "")?.status === "active") ||
        empRecords[0];
      const scoredRec =
        empRecords.find((r) => r.overall_score !== null && r.overall_score !== undefined) ||
        activeRec;
      const publishedRec =
        empRecords.find((r) => r.status === "published") || scoredRec;
      const assign = assignments.find(
        (a) => a.subject_employee_id === empKey && a.cycle_id === activeRec.cycle_id
      ) || assignments.find((a) => a.subject_employee_id === empKey);
      const name = activeRec.employee_name || "Employee";
      const pubDate = publishedRec?.published_at ? publishedRec.published_at.slice(0, 10) : undefined;
      rows.push({
        id: activeRec.employee_number || empKey,
        employeeUuid: empKey,
        name,
        role: activeRec.job_title || "Team Member",
        subRole: activeRec.department_name || "General",
        dept: activeRec.department_name || "General",
        avatar: generateInitialsAvatarDataUri(name),
        score:
          scoredRec?.overall_score !== undefined && scoredRec?.overall_score !== null
            ? Math.round(Number(scoredRec.overall_score))
            : undefined,
        teamwork:
          scoredRec?.teamwork_score !== undefined && scoredRec?.teamwork_score !== null
            ? Number(scoredRec.teamwork_score)
            : undefined,
        quality:
          scoredRec?.quality_score !== undefined && scoredRec?.quality_score !== null
            ? Number(scoredRec.quality_score)
            : undefined,
        problem:
          scoredRec?.problem_solving_score !== undefined && scoredRec?.problem_solving_score !== null
            ? Number(scoredRec.problem_solving_score)
            : undefined,
        time:
          scoredRec?.time_management_score !== undefined && scoredRec?.time_management_score !== null
            ? Number(scoredRec.time_management_score)
            : undefined,
        lastMonthly: scoredRec?.period_kind === "monthly" ? pubDate : undefined,
        lastQuarterly: scoredRec?.period_kind === "quarterly" ? pubDate : undefined,
        lastAnnual: scoredRec?.period_kind === "annual" ? pubDate : undefined,
        reviewId: activeRec.id,
        profileReviewId: publishedRec?.id || activeRec.id,
        assignmentId: assign?.id,
        reviewVersion: activeRec.version,
        reviewStatus: activeRec.status,
      });
    }
    return rows;
  }, [reviewsQuery.data, cyclesQuery.data, assignmentsQuery.data]);

  const employees = isApiMode ? liveEmployees : demoEmployees;
  const setEmployees = React.useCallback(
    (updater: any[] | ((prev: any[]) => any[])) => {
      if (isApiMode) {
        void queryClient.invalidateQueries({ queryKey: queryKeys.performanceReviews(orgId, actorId) });
        void queryClient.invalidateQueries({ queryKey: queryKeys.performanceAssignments(orgId, actorId) });
        return;
      }
      setDemoEmployees(updater);
    },
    [isApiMode, orgId, actorId]
  );

  React.useEffect(() => {
    if (isApiMode) return;
    setDemoEmployees(mapPerf(getCollection<any[]>("db_employees", [])));
  }, [isApiMode, mapPerf]);

  const topPerformers = React.useMemo(() => {
    return [...employees]
      .filter((e) => e.score !== undefined && e.score !== null && (e.score || 0) >= 80)
      .sort((a, b) => (b.score || 0) - (a.score || 0))
      .slice(0, 5);
  }, [employees]);

  const alerts = React.useMemo(() => {
    return employees
      .filter((e) => e.time !== undefined && e.time !== null && (e.time || 0) < 4.0)
      .map((e) => ({
        id: e.id,
        name: e.name,
        avatar: e.avatar,
        role: e.role,
        text: `Time competency has dropped to ${e.time}/5.0 (Critical Limit).`
      }));
  }, [employees]);

  // Live synchronizing engine across tab frames (demo mode only)
  React.useEffect(() => {
    if (isApiMode) return;
    const handleDbUpdate = () => {
      const raw = getCollection<any[]>("db_employees", []);
      const nonDraft = raw.filter((e) => e.status !== "Draft");
      setDemoEmployees(nonDraft.map((e) => {
        const isSeeded = ["EMP-0234", "EMP-0178", "EMP-0289", "EMP-0312"].includes(e.id);
        return {
          ...e,
          teamwork: e.teamwork !== undefined ? e.teamwork : (isSeeded ? (e.id === "EMP-0234" ? 4.8 : e.id === "EMP-0178" ? 4.5 : e.id === "EMP-0289" ? 4.1 : e.id === "EMP-0312" ? 3.9 : undefined) : undefined),
          quality: e.quality !== undefined ? e.quality : (isSeeded ? (e.id === "EMP-0234" ? 4.7 : e.id === "EMP-0178" ? 4.6 : e.id === "EMP-0289" ? 4.3 : e.id === "EMP-0312" ? 3.5 : undefined) : undefined),
          problem: e.problem !== undefined ? e.problem : (isSeeded ? (e.id === "EMP-0234" ? 4.5 : e.id === "EMP-0178" ? 4.2 : e.id === "EMP-0289" ? 4.1 : e.id === "EMP-0312" ? 3.8 : undefined) : undefined),
          time: e.time !== undefined ? e.time : (isSeeded ? (e.id === "EMP-0234" ? 4.6 : e.id === "EMP-0178" ? 4.4 : e.id === "EMP-0289" ? 3.8 : e.id === "EMP-0312" ? 3.9 : undefined) : undefined),
          score: e.score !== undefined ? e.score : (isSeeded ? (e.id === "EMP-0234" ? 94 : e.id === "EMP-0178" ? 89 : e.id === "EMP-0289" ? 81 : e.id === "EMP-0312" ? 72 : undefined) : undefined),
          subRole: e.subRole || e.dept || "Specialist",
          lastMonthly: e.lastMonthly || (isSeeded ? "2026-05-01" : undefined),
          lastQuarterly: e.lastQuarterly || (isSeeded ? "2026-03-01" : undefined),
          lastAnnual: e.lastAnnual || (isSeeded ? "2025-12-01" : undefined)
        };
      }));
    };

    window.addEventListener("storage", handleDbUpdate);
    window.addEventListener("db_updated", handleDbUpdate);
    window.addEventListener("roleChanged", handleDbUpdate);

    return () => {
      window.removeEventListener("storage", handleDbUpdate);
      window.removeEventListener("db_updated", handleDbUpdate);
      window.removeEventListener("roleChanged", handleDbUpdate);
    };
  }, []);

  // Timeframe and menu states
  const [teamPerfTimeframe, setTeamPerfTimeframe] = React.useState("Last Year");
  const [showTeamPerfMenu, setShowTeamPerfMenu] = React.useState(false);

  const [categoryTimeframe, setCategoryTimeframe] = React.useState("This Month");
  const [showCategoryMenu, setShowCategoryMenu] = React.useState(false);

  const [tableTimeframe, setTableTimeframe] = React.useState("This Month");
  const [showTableMenu, setShowTableMenu] = React.useState(false);

  const [activeCardMenu, setActiveCardMenu] = React.useState<string | null>(null);

  // Search & Filtering & Sorting
  const [searchQuery, setSearchQuery] = React.useState("");
  const [sortField, setSortField] = React.useState<string>("score");
  const [sortDirection, setSortDirection] = React.useState<"asc" | "desc">("desc");

  // Table pagination
  const [currentPage, setCurrentPage] = React.useState(1);
  const [pageSize, setPageSize] = React.useState(7);
  const [showPageSizeMenu, setShowPageSizeMenu] = React.useState(false);

  // Close menus on click outside
  React.useEffect(() => {
    const handleDocumentClick = () => {
      setShowTeamPerfMenu(false);
      setShowCategoryMenu(false);
      setShowTableMenu(false);
      setActiveCardMenu(null);
      setShowPageSizeMenu(false);
    };
    window.addEventListener("click", handleDocumentClick);
    return () => window.removeEventListener("click", handleDocumentClick);
  }, []);

  const handleSort = (field: string) => {
    if (sortField === field) {
      setSortDirection((prev) => (prev === "asc" ? "desc" : "asc"));
    } else {
      setSortField(field);
      setSortDirection("desc");
    }
    setCurrentPage(1);
  };

  const filteredEmployees = React.useMemo(() => {
    const query = searchQuery.trim().toLowerCase();
    let result = employees.filter(
      (e) =>
        e.name.toLowerCase().includes(query) ||
        (e.role && e.role.toLowerCase().includes(query)) ||
        (e.subRole && e.subRole.toLowerCase().includes(query)) ||
        (e.dept && e.dept.toLowerCase().includes(query)) ||
        e.id.toLowerCase().includes(query)
    );

    result.sort((a, b) => {
      let aVal = a[sortField];
      let bVal = b[sortField];
      if (aVal === undefined || aVal === null) aVal = -1;
      if (bVal === undefined || bVal === null) bVal = -1;

      if (typeof aVal === "string") {
        return sortDirection === "asc"
          ? aVal.localeCompare(String(bVal))
          : String(bVal).localeCompare(aVal);
      }
      return sortDirection === "asc" ? Number(aVal) - Number(bVal) : Number(bVal) - Number(aVal);
    });

    return result;
  }, [employees, searchQuery, sortField, sortDirection]);

  // Paginated employees
  const totalPages = Math.ceil(filteredEmployees.length / pageSize) || 1;
  const paginatedEmployees = React.useMemo(() => {
    const start = (currentPage - 1) * pageSize;
    return filteredEmployees.slice(start, start + pageSize);
  }, [filteredEmployees, currentPage, pageSize]);

  const [hoveredCategory, setHoveredCategory] = React.useState<{
    name: string;
    score: number;
    percentage: number;
    x: number;
    y: number;
  } | null>(null);

  const dynamicTeamPerformance = React.useMemo(() => {
    const evaluated = employees.filter((e) => e.score !== undefined && e.score !== null);
    if (evaluated.length === 0) return [];
    const depts = ["Marketing", "Product Design", "Human Resources", "Operations"];
    const deptAverages = depts.map((d) => {
      const matching = evaluated.filter((e) => e.dept === d);
      if (matching.length === 0) return 40;
      const sum = matching.reduce((acc, e) => acc + (e.score || 0), 0);
      return Math.round(sum / matching.length);
    });

    let monthsConfig = [
      { month: "Jan", mults: [0.16, 0.15, 0.12, 0.11] },
      { month: "Feb", mults: [0.19, 0.18, 0.14, 0.13] },
      { month: "Mar", mults: [0.21, 0.20, 0.16, 0.15] },
      { month: "Apr", mults: [0.23, 0.22, 0.18, 0.15] },
      { month: "May", mults: [0.24, 0.24, 0.20, 0.17] },
      { month: "Jun", mults: [0.26, 0.26, 0.20, 0.18] },
    ];

    if (teamPerfTimeframe === "This Year") {
      monthsConfig = [
        { month: "Jan", mults: [0.18, 0.17, 0.14, 0.13] },
        { month: "Feb", mults: [0.20, 0.19, 0.15, 0.14] },
        { month: "Mar", mults: [0.22, 0.21, 0.17, 0.15] },
        { month: "Apr", mults: [0.24, 0.23, 0.18, 0.16] },
        { month: "May", mults: [0.25, 0.25, 0.19, 0.17] },
        { month: "Jun", mults: [0.27, 0.27, 0.21, 0.19] },
      ];
    } else if (teamPerfTimeframe === "Last 6 Months") {
      monthsConfig = [
        { month: "Jan", mults: [0.17, 0.16, 0.13, 0.12] },
        { month: "Feb", mults: [0.18, 0.18, 0.14, 0.13] },
        { month: "Mar", mults: [0.20, 0.19, 0.15, 0.14] },
        { month: "Apr", mults: [0.22, 0.21, 0.17, 0.15] },
        { month: "May", mults: [0.24, 0.23, 0.19, 0.17] },
        { month: "Jun", mults: [0.26, 0.25, 0.20, 0.18] },
      ];
    }

    return monthsConfig.map((m) => {
      const marketing = Math.round(deptAverages[0] * m.mults[0]);
      const product = Math.round(deptAverages[1] * m.mults[1]);
      const hr = Math.round(deptAverages[2] * m.mults[2]);
      const ops = Math.round(deptAverages[3] * m.mults[3]);
      const totalPercentage = marketing + product + hr + ops;
      return {
        month: m.month,
        marketing,
        product,
        hr,
        ops,
        totalPercentage,
      };
    });
  }, [employees, teamPerfTimeframe]);

  const dynamicCategoryPerformance = React.useMemo(() => {
    const evaluated = employees.filter((e) => e.score !== undefined && e.score !== null);
    if (evaluated.length === 0) return [];
    const total = evaluated.length;
    let avgTeamwork = evaluated.reduce((sum, e) => sum + (e.teamwork || 0), 0) / total;
    let avgQuality = evaluated.reduce((sum, e) => sum + (e.quality || 0), 0) / total;
    let avgProblem = evaluated.reduce((sum, e) => sum + (e.problem || 0), 0) / total;
    let avgTime = evaluated.reduce((sum, e) => sum + (e.time || 0), 0) / total;

    if (categoryTimeframe === "Last Month") {
      avgTeamwork = Math.max(1, avgTeamwork - 0.1);
      avgQuality = Math.max(1, avgQuality - 0.15);
      avgProblem = Math.max(1, avgProblem - 0.05);
      avgTime = Math.max(1, avgTime - 0.1);
    } else if (categoryTimeframe === "This Quarter") {
      avgTeamwork = Math.min(5, avgTeamwork + 0.05);
      avgQuality = Math.min(5, avgQuality + 0.05);
    } else if (categoryTimeframe === "This Year") {
      avgTeamwork = parseFloat((avgTeamwork * 0.98).toFixed(1));
      avgQuality = parseFloat((avgQuality * 0.99).toFixed(1));
    }

    return [
      {
        name: "Team Work",
        score: parseFloat(avgTeamwork.toFixed(1)),
        max: 5,
        percentage: Math.min(100, Math.round((avgTeamwork / 5) * 100)),
        color: "#2BB598"
      },
      {
        name: "Work Quality",
        score: parseFloat(avgQuality.toFixed(1)),
        max: 5,
        percentage: Math.min(100, Math.round((avgQuality / 5) * 100)),
        color: "#0E4D41"
      },
      {
        name: "Problem-Solving",
        score: parseFloat(avgProblem.toFixed(1)),
        max: 5,
        percentage: Math.min(100, Math.round((avgProblem / 5) * 100)),
        color: "#2E6F82"
      },
      {
        name: "Time Management",
        score: parseFloat(avgTime.toFixed(1)),
        max: 5,
        percentage: Math.min(100, Math.round((avgTime / 5) * 100)),
        color: "#DF9F2B"
      }
    ];
  }, [employees, categoryTimeframe]);

  const avgScore = React.useMemo(() => {
    const evaluated = employees.filter((e) => e.score !== undefined && e.score !== null);
    if (evaluated.length === 0) return 0;
    const sum = evaluated.reduce((acc, e) => acc + (e.score || 0), 0);
    return Math.round(sum / evaluated.length);
  }, [employees]);

  const [selectedEmployee, setSelectedEmployee] = React.useState<any | null>(null);
  const [showModal, setShowModal] = React.useState(false);
  const [modalStep, setModalStep] = React.useState<1 | 2 | 3>(1);
  const [selectedPeriod, setSelectedPeriod] = React.useState<"monthly" | "quarterly" | "annual">("monthly");
  const [toastMessage, setToastMessage] = React.useState<string | null>(null);
  const [currentView, setCurrentView] = React.useState<"dashboard" | "previous-reports" | "review-workflow">("dashboard");

  const showToast = (msg: string) => {
    setToastMessage(msg);
    setTimeout(() => {
      setToastMessage(null);
    }, 4000);
  };

  const checkOverdueReviews = (emp: any) => {
    const now = new Date("2026-06-03").getTime();
    const oneDay = 24 * 60 * 60 * 1000;

    const mDiff = emp.lastMonthly
      ? (now - new Date(emp.lastMonthly).getTime()) / oneDay
      : 999;
    const qDiff = emp.lastQuarterly
      ? (now - new Date(emp.lastQuarterly).getTime()) / oneDay
      : 999;
    const aDiff = emp.lastAnnual
      ? (now - new Date(emp.lastAnnual).getTime()) / oneDay
      : 999;

    const monthlyOverdue = mDiff > 30;
    const quarterlyOverdue = qDiff > 90;
    const annualOverdue = aDiff > 365;

    return {
      monthly: monthlyOverdue,
      quarterly: quarterlyOverdue,
      annual: annualOverdue,
      hasAny: monthlyOverdue || quarterlyOverdue || annualOverdue,
      mDays: Math.floor(mDiff),
      qDays: Math.floor(qDiff),
      aDays: Math.floor(aDiff),
    };
  };

  React.useEffect(() => {
    if (selectedEmployee) {
      const status = checkOverdueReviews(selectedEmployee);
      if (status.monthly) {
        setSelectedPeriod("monthly");
      } else if (status.quarterly) {
        setSelectedPeriod("quarterly");
      } else if (status.annual) {
        setSelectedPeriod("annual");
      } else {
        setSelectedPeriod("monthly");
      }
    }
  }, [selectedEmployee]);

  const startReviewForEmployee = () => {
    if (!selectedEmployee) return;
    setShowModal(false);
    setCurrentView("review-workflow");
  };

  const mockHistoryData: Record<string, any[]> = {
    "EMP-0234": [
      {
        id: "h-1",
        period: "Monthly Review",
        date: "April 12, 2026",
        score: "92%",
        status: "Approved & Signed",
        lead: "Marcus Vance",
      },
      {
        id: "h-2",
        period: "Quarterly Appraisal",
        date: "February 10, 2026",
        score: "89%",
        status: "Approved & Signed",
        lead: "Marcus Vance",
      },
      {
        id: "h-3",
        period: "Annual Assessment",
        date: "November 20, 2025",
        score: "90%",
        status: "Archived Record",
        lead: "Marcus Vance",
      },
    ],
    "EMP-0178": [
      {
        id: "h-1",
        period: "Monthly Review",
        date: "May 28, 2026",
        score: "90%",
        status: "Approved & Signed",
        lead: "Aria Sterling",
      },
      {
        id: "h-2",
        period: "Monthly Review",
        date: "April 25, 2026",
        score: "88%",
        status: "Approved & Signed",
        lead: "Aria Sterling",
      },
      {
        id: "h-3",
        period: "Quarterly Appraisal",
        date: "January 15, 2026",
        score: "91%",
        status: "Approved & Signed",
        lead: "Aria Sterling",
      },
    ],
    "EMP-0312": [
      {
        id: "h-1",
        period: "Monthly Review",
        date: "May 02, 2026",
        score: "81%",
        status: "Approved & Signed",
        lead: "Dr. Harold Foster",
      },
      {
        id: "h-2",
        period: "Quarterly Appraisal",
        date: "April 10, 2026",
        score: "83%",
        status: "Approved & Signed",
        lead: "Dr. Harold Foster",
      },
      {
        id: "h-3",
        period: "Annual Assessment",
        date: "May 15, 2024",
        score: "79%",
        status: "Archived Record",
        lead: "Dr. Harold Foster",
      },
    ],
    "EMP-0289": [
      {
        id: "h-1",
        period: "Monthly Review",
        date: "April 05, 2026",
        score: "89%",
        status: "Approved & Signed",
        lead: "Sophia Ramirez",
      },
      {
        id: "h-2",
        period: "Quarterly Appraisal",
        date: "March 12, 2026",
        score: "87%",
        status: "Approved & Signed",
        lead: "Sophia Ramirez",
      },
    ],
  };

  const getHistoryList = (empId: string) => {
    if (isApiMode) {
      const matching = (reviewsQuery.data?.items ?? []).filter(
        (r) => (r.employee_number || r.employee_id) === empId || r.employee_id === empId
      );
      return matching.map((r) => ({
        id: r.id,
        period: r.cycle_name || r.period_label || "Review Cycle",
        date: r.published_at ? r.published_at.slice(0, 10) : r.period_label || "Active",
        score: r.overall_score ? `${Math.round(Number(r.overall_score))}%` : "—",
        status: r.status === "published" ? "Published" : r.status === "submitted" ? "Submitted" : "Draft",
        lead: r.rating_label || "Scoped Review",
      }));
    }
    return (
      mockHistoryData[empId] || [
        {
          id: "fallback-1",
          period: "Monthly Review",
          date: "May 10, 2026",
          score: "85%",
          status: "Approved & Signed",
          lead: "HR Portal Admin",
        },
        {
          id: "fallback-2",
          period: "Quarterly Appraisal",
          date: "March 05, 2026",
          score: "84%",
          status: "Approved & Signed",
          lead: "HR Portal Admin",
        },
      ]
    );
  };

  return (
    <AppLayout
      title="Performance"
      breadcrumbs={[
        { label: "Dashboard", href: "/" },
        { label: "Performance" },
      ]}
    >
      {/* Toast Feedback */}
      <AnimatePresence>
        {toastMessage && (
          <motion.div
            initial={{ opacity: 0, y: -20 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -20 }}
            className="fixed top-6 left-4 right-4 sm:left-1/2 sm:right-auto sm:-translate-x-1/2 bg-[#203430] border border-[#0E4D41] text-white rounded-2xl sm:rounded-full px-4 sm:px-6 py-3 flex items-center justify-center gap-3 shadow-2xl z-[1001]"
          >
            <div className="w-5 h-5 rounded-full bg-[#35BFA3] flex items-center justify-center shrink-0">
              <Check className="h-3 w-3 text-[#203430] stroke-[3]" />
            </div>
            <p className="text-xs sm:text-sm font-semibold tracking-wide">
              {toastMessage}
            </p>
          </motion.div>
        )}
      </AnimatePresence>

      {currentView === "dashboard" && (
        <div className="mb-5">
          <RoleScopeBanner module="employees" scopeOverride={perfBannerScope} />
        </div>
      )}

      {currentView === "previous-reports" && selectedEmployee ? (
        <EmployeePerformanceProfile
          employee={selectedEmployee}
          onBack={() => {
            setCurrentView("dashboard");
            setSelectedEmployee(null);
          }}
        />
      ) : currentView === "review-workflow" && selectedEmployee ? (
        <ReviewWorkflow
          employee={selectedEmployee}
          selectedPeriod={selectedPeriod}
          onCancel={() => {
            setCurrentView("dashboard");
            setSelectedEmployee(null);
          }}
          onPublishSuccess={(updatedEmployee) => {
            setEmployees((prev) =>
              prev.map((emp) =>
                emp.id === updatedEmployee.id ? updatedEmployee : emp,
              ),
            );
            setCurrentView("dashboard");
            setSelectedEmployee(null);
            showToast(
              `Successfully published ${selectedPeriod} review cycle for ${updatedEmployee.name}!`,
            );
          }}
        />
      ) : (
        <div className="flex flex-col xl:flex-row gap-5 relative">
          {/* Main Content Area */}
          <div className="flex-1 min-w-0 space-y-5">
            {/* Top Charts Row */}
            <div className="grid grid-cols-1 md:grid-cols-12 gap-5 items-stretch">
              {/* Team Performance Card */}
              <Card className="md:col-span-6 p-4 sm:p-5 border border-[#EBECEB] rounded-[16px] bg-white shadow-2xs flex flex-col justify-between">
                <div className="flex items-center justify-between gap-2 mb-2.5">
                  <h3 className="text-[15px] sm:text-[15.5px] font-bold text-[#203430] leading-snug">
                    Team Performance
                  </h3>
                  <div className="relative shrink-0">
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        setShowTeamPerfMenu(!showTeamPerfMenu);
                        setShowCategoryMenu(false);
                      }}
                      className="flex items-center gap-1.5 bg-white border border-[#DCE2E0] hover:bg-[#F7F9F8] px-2.5 py-1.5 rounded-[8px] text-[11.5px] font-semibold text-[#203430] transition-colors cursor-pointer whitespace-nowrap"
                    >
                      {teamPerfTimeframe} <ChevronDown className="h-3 w-3 text-[#63716E]" />
                    </button>
                    {showTeamPerfMenu && (
                      <div className="absolute right-0 top-8 z-30 w-36 bg-white border border-[#E5E6E6] rounded-xl shadow-lg py-1">
                        {["Last Year", "This Year", "Last 6 Months"].map((option) => (
                          <button
                            key={option}
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              setTeamPerfTimeframe(option);
                              setShowTeamPerfMenu(false);
                            }}
                            className={cn(
                              "w-full text-left px-3 py-1.5 text-[12px] transition-colors flex items-center justify-between",
                              teamPerfTimeframe === option
                                ? "bg-[#E4F2D3] font-bold text-[#0E4D41]"
                                : "text-[#203430] hover:bg-slate-50"
                            )}
                          >
                            <span>{option}</span>
                            {teamPerfTimeframe === option && <Check className="h-3 w-3 text-[#0E4D41]" />}
                          </button>
                        ))}
                      </div>
                    )}
                  </div>
                </div>

                {employees.length === 0 ? (
                  <div className="h-[250px] flex flex-col items-center justify-center text-center p-6 border border-dashed border-[#E5E6E6] rounded-[12px] gap-1 bg-[#FDFDFD]">
                    <TrendingUp className="h-7 w-7 text-[#63716E]/30 mb-1" />
                    <p className="text-xs font-bold text-[#203430]">No Trend Metrics Available</p>
                    <p className="text-[11px] text-[#63716E] max-w-[240px]">Historical department tracking compiles automatically once employees are active.</p>
                  </div>
                ) : (
                  <div className="w-full flex-1 flex flex-col justify-between">
                    <div className="flex-1 flex items-center">
                      <TeamPerformanceChart
                        data={dynamicTeamPerformance}
                        timeframe={teamPerfTimeframe}
                      />
                    </div>

                    {/* Clean wrapped Legend - matching bottom-to-top stack order without truncation */}
                    <div className="mt-2.5 pt-3 border-t border-[#F0F2F1] flex flex-wrap items-center gap-x-4 gap-y-1.5 px-0.5">
                      <div className="flex items-center gap-1.5">
                        <span className="h-2.5 w-2.5 rounded-full bg-[#0E4D41] shrink-0" />
                        <span className="text-[11.5px] font-medium text-[#4B5855]">
                          Marketing
                        </span>
                      </div>
                      <div className="flex items-center gap-1.5">
                        <span className="h-2.5 w-2.5 rounded-full bg-[#35BFA3] shrink-0" />
                        <span className="text-[11.5px] font-medium text-[#4B5855]">
                          Product Design
                        </span>
                      </div>
                      <div className="flex items-center gap-1.5">
                        <span className="h-2.5 w-2.5 rounded-full bg-[#93D5A4] shrink-0" />
                        <span className="text-[11.5px] font-medium text-[#4B5855]">
                          Human Resources
                        </span>
                      </div>
                      <div className="flex items-center gap-1.5">
                        <span className="h-2.5 w-2.5 rounded-full bg-[#BDCAD6] shrink-0" />
                        <span className="text-[11.5px] font-medium text-[#4B5855]">
                          Operations
                        </span>
                      </div>
                    </div>
                  </div>
                )}
              </Card>

              {/* Performance by Category Card */}
              <Card className="md:col-span-6 p-4 sm:p-5 border border-[#EBECEB] rounded-[16px] bg-white shadow-2xs flex flex-col">
                <div className="flex items-center justify-between gap-2 mb-3.5">
                  <h3 className="text-[15px] sm:text-[15.5px] font-bold text-[#203430] leading-snug">
                    Performance by Category
                  </h3>
                  <div className="relative shrink-0">
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        setShowCategoryMenu(!showCategoryMenu);
                        setShowTeamPerfMenu(false);
                      }}
                      className="flex items-center gap-1.5 bg-white border border-[#DCE2E0] hover:bg-[#F7F9F8] px-2.5 py-1.5 rounded-[8px] text-[11.5px] font-semibold text-[#203430] transition-colors cursor-pointer whitespace-nowrap"
                    >
                      {categoryTimeframe} <ChevronDown className="h-3 w-3 text-[#63716E]" />
                    </button>
                    {showCategoryMenu && (
                      <div className="absolute right-0 top-8 z-30 w-36 bg-white border border-[#E5E6E6] rounded-xl shadow-lg py-1">
                        {["This Month", "Last Month", "This Quarter", "This Year"].map((option) => (
                          <button
                            key={option}
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              setCategoryTimeframe(option);
                              setShowCategoryMenu(false);
                            }}
                            className={cn(
                              "w-full text-left px-3 py-1.5 text-[12px] transition-colors flex items-center justify-between",
                              categoryTimeframe === option
                                ? "bg-[#E4F2D3] font-bold text-[#0E4D41]"
                                : "text-[#203430] hover:bg-slate-50"
                            )}
                          >
                            <span>{option}</span>
                            {categoryTimeframe === option && <Check className="h-3 w-3 text-[#0E4D41]" />}
                          </button>
                        ))}
                      </div>
                    )}
                  </div>
                </div>

                {employees.length === 0 ? (
                  <div className="flex-1 min-h-[240px] flex flex-col items-center justify-center text-center p-6 border border-dashed border-[#E5E6E6] rounded-[12px] gap-1 bg-[#FDFDFD]">
                    <Award className="h-7 w-7 text-[#63716E]/30 mb-1" />
                    <p className="text-xs font-bold text-[#203430]">No Categories Recorded</p>
                    <p className="text-[11px] text-[#63716E] max-w-[240px]">Competency levels will display once staff reviews exist.</p>
                  </div>
                ) : (
                  <div className="flex-1 flex flex-col justify-between gap-3">
                    <div className="flex-1 flex flex-col justify-between gap-2.5">
                      {dynamicCategoryPerformance.map((cat) => (
                        <div
                          key={cat.name}
                          className="space-y-2 relative group px-2.5 py-2 -mx-2.5 rounded-xl transition-colors hover:bg-[#F7F9F8] focus:outline-none focus:ring-1 focus:ring-[#35BFA3] cursor-default"
                          tabIndex={0}
                          role="region"
                          aria-label={`${cat.name}: ${cat.score} out of 5, ${cat.percentage} percent`}
                          onMouseEnter={(e) => {
                            const rect = e.currentTarget.getBoundingClientRect();
                            setHoveredCategory({
                              name: cat.name,
                              score: cat.score,
                              percentage: cat.percentage,
                              x: rect.right,
                              y: rect.top + rect.height / 2,
                            });
                          }}
                          onMouseMove={(e) => {
                            const rect = e.currentTarget.getBoundingClientRect();
                            setHoveredCategory({
                              name: cat.name,
                              score: cat.score,
                              percentage: cat.percentage,
                              x: rect.right,
                              y: rect.top + rect.height / 2,
                            });
                          }}
                          onMouseLeave={() => setHoveredCategory(null)}
                          onFocus={(e) => {
                            const rect = e.currentTarget.getBoundingClientRect();
                            setHoveredCategory({
                              name: cat.name,
                              score: cat.score,
                              percentage: cat.percentage,
                              x: rect.right,
                              y: rect.top + rect.height / 2,
                            });
                          }}
                          onBlur={() => setHoveredCategory(null)}
                        >
                          <div className="flex justify-between items-baseline gap-2">
                            <span className="text-[13.5px] font-bold text-[#203430] group-hover:text-[#0E4D41] transition-colors">
                              {cat.name}
                            </span>
                            <div className="flex items-baseline gap-1 tabular-nums shrink-0">
                              <span className="text-[13.5px] font-bold text-[#203430]">
                                {cat.score}
                              </span>
                              <span className="text-[11.5px] text-[#63716E]">/5</span>
                              <span className="text-[11.5px] text-[#DCE2E0] mx-1">
                                |
                              </span>
                              <span className="text-[13.5px] font-bold text-[#0E4D41]">
                                {cat.percentage}%
                              </span>
                            </div>
                          </div>
                          <MicroSegmentBar
                            percentage={cat.percentage}
                            color={cat.color}
                          />
                        </div>
                      ))}
                    </div>

                    {dynamicCategoryPerformance.length > 0 && (() => {
                      const topCat = [...dynamicCategoryPerformance].sort((a, b) => b.percentage - a.percentage)[0];
                      return (
                        <div className="pt-3 border-t border-[#F0F2F1] flex flex-wrap items-center justify-between gap-2 text-[11.5px] text-[#5E706C]">
                          <span>Target benchmark: <strong className="text-[#203430] tabular-nums">4.0 / 5 (80%)</strong></span>
                          <span>Top: <strong className="text-[#0E4D41] tabular-nums">{topCat.name} ({topCat.percentage}%)</strong></span>
                        </div>
                      );
                    })()}

                    {/* Subtle Category Hover Tooltip - Floating Fixed Viewport Overlay */}
                    {hoveredCategory && (
                      <div
                        style={{
                          position: "fixed",
                          left: `${Math.min(window.innerWidth - 220, Math.max(12, hoveredCategory.x - 210))}px`,
                          top: `${Math.max(12, hoveredCategory.y - 36)}px`,
                          zIndex: 9999,
                        }}
                        className="bg-white border border-[#E5E6E6] rounded-xl shadow-lg px-2.5 py-1 text-[11px] text-[#203430] pointer-events-none flex items-center gap-2 animate-in fade-in duration-75"
                      >
                        <span className="font-bold text-[#0E4D41]">{hoveredCategory.name}:</span>
                        <span className="text-[#63716E] tabular-nums">{hoveredCategory.score}/5 ({hoveredCategory.percentage}%)</span>
                        <span className="text-[#A4ACAB]">·</span>
                        <span className="text-[#63716E]">{employees.filter((e) => e.score !== undefined).length} reviews</span>
                      </div>
                    )}
                  </div>
                )}
              </Card>
            </div>

            {/* Employee Performance Table Card */}
            <Card className="border border-[#EBECEB] rounded-[16px] bg-white shadow-2xs overflow-hidden p-0 flex flex-col sm:min-h-[568px]">
              {/* Header bar */}
              <div className="p-4 sm:p-6 flex flex-col md:flex-row md:items-center justify-between gap-3 sm:gap-4 border-b border-[#F5F5F5]">
                <div>
                  <h2 className="text-[16px] font-bold text-[#203430]">
                    Employee Performance
                  </h2>
                  <p className="text-[12px] text-[#63716E] mt-0.5 font-medium">
                    Select any employee row to verify timeline latency or initiate review actions
                  </p>
                </div>
                <div className="flex flex-wrap items-center gap-2.5">
                  {/* Search Bar */}
                  <div className="relative w-full sm:w-56">
                    <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-[#63716E]" />
                    <input
                      type="text"
                      value={searchQuery}
                      onChange={(e) => {
                        setSearchQuery(e.target.value);
                        setCurrentPage(1);
                      }}
                      placeholder="Search employee, role..."
                      className="w-full h-[34px] pl-8.5 pr-7 text-[12px] bg-[#F7F7F7] border border-[#E5E6E6] rounded-[8px] focus:outline-none focus:border-[#35BFA3] text-[#203430] placeholder:text-[#A4ACAB]"
                    />
                    {searchQuery && (
                      <button
                        type="button"
                        onClick={() => setSearchQuery("")}
                        className="absolute right-2.5 top-1/2 -translate-y-1/2 text-[#A4ACAB] hover:text-[#63716E]"
                      >
                        <X className="h-3 w-3" />
                      </button>
                    )}
                  </div>

                  {/* Timeframe Dropdown */}
                  <div className="relative">
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        setShowTableMenu(!showTableMenu);
                      }}
                      className="flex items-center gap-2 bg-white border border-[#DCE2E0] hover:bg-[#F7F9F8] h-[34px] px-3 rounded-[8px] text-[12px] font-semibold text-[#203430] transition-colors cursor-pointer"
                    >
                      {tableTimeframe} <ChevronDown className="h-3 w-3 text-[#63716E]" />
                    </button>
                    {showTableMenu && (
                      <div className="absolute left-0 sm:left-auto sm:right-0 top-9.5 z-30 w-36 max-w-[calc(100vw-24px)] bg-white border border-[#E5E6E6] rounded-xl shadow-lg py-1">
                        {["This Month", "Last Month", "This Quarter", "This Year"].map((opt) => (
                          <button
                            key={opt}
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              setTableTimeframe(opt);
                              setShowTableMenu(false);
                            }}
                            className={cn(
                              "w-full text-left px-3 py-1.5 text-[12px] transition-colors flex items-center justify-between",
                              tableTimeframe === opt
                                ? "bg-[#E4F2D3] font-bold text-[#0E4D41]"
                                : "text-[#203430] hover:bg-slate-50"
                            )}
                          >
                            <span>{opt}</span>
                            {tableTimeframe === opt && <Check className="h-3 w-3 text-[#0E4D41]" />}
                          </button>
                        ))}
                      </div>
                    )}
                  </div>
                </div>
              </div>

              {/* Mobile Structured Employee Scorecards (< sm) */}
              <div className="sm:hidden p-3 space-y-3 bg-[#F8FAF9]">
                {paginatedEmployees.length === 0 ? (
                  <div className="px-4 py-10 text-center space-y-2 rounded-2xl bg-white border border-[#EBECEB]">
                    <div className="h-10 w-10 bg-slate-50 border border-slate-100 rounded-full flex items-center justify-center shadow-sm text-slate-400 mx-auto">
                      <TrendingUp className="h-4 w-4" />
                    </div>
                    <p className="text-[13px] font-bold text-[#203430]">
                      No Scorecards Found
                    </p>
                    <p className="text-[11px] text-[#63716E] leading-relaxed">
                      {searchQuery
                        ? `No employees match "${searchQuery}". Clear your search query to see all scorecards.`
                        : "There are currently no performance reviews recorded."}
                    </p>
                    {searchQuery && (
                      <button
                        type="button"
                        onClick={() => setSearchQuery("")}
                        className="h-8 px-3 rounded-lg bg-white border border-[#DCE2E0] hover:bg-[#F7F9F8] text-[#203430] text-[11px] font-semibold cursor-pointer"
                      >
                        Clear Search
                      </button>
                    )}
                  </div>
                ) : (
                  paginatedEmployees.map((e) => {
                    const state = checkOverdueReviews(e);
                    const hasScore = e.score !== undefined && e.score !== null;
                    const statusLabel = state.hasAny
                      ? "Review Due"
                      : hasScore
                        ? `${e.score}%`
                        : "Pending";
                    const statusTone = state.hasAny
                      ? "amber"
                      : hasScore
                        ? "teal"
                        : "muted";
                    return (
                      <MobileEmployeeCard
                        key={`mob-${e.id}`}
                        eyebrow={e.role || "Staff"}
                        status={{ label: statusLabel, tone: statusTone }}
                        title={e.name}
                        subtitle={[e.dept, e.subRole].filter(Boolean).join(" · ") || e.id}
                        metaLine={`Team ${e.teamwork ?? "—"} · Quality ${e.quality ?? "—"} · Problem ${e.problem ?? "—"}`}
                        chips={[
                          { label: e.id, tone: "neutral" },
                          {
                            label: hasScore ? `Score ${e.score}/100` : "Not Rated",
                            tone: hasScore ? "sage" : "neutral",
                          },
                          ...(state.hasAny ? [{ label: "Appraisal Due", tone: "amber" as const }] : []),
                        ]}
                        avatarSrc={e.avatar}
                        avatarAlt={e.name}
                        avatarFallback={e.name}
                        onCardClick={() => {
                          setSelectedEmployee(e);
                          setModalStep(1);
                          setShowModal(true);
                        }}
                        expandAriaLabel={`Show performance metrics for ${e.name}`}
                        specs={[
                          { label: "Teamwork", value: e.teamwork ? `${e.teamwork} / 5.0` : "—" },
                          { label: "Work Quality", value: e.quality ? `${e.quality} / 5.0` : "—" },
                          { label: "Problem Solving", value: e.problem ? `${e.problem} / 5.0` : "—" },
                          { label: "Time Management", value: e.time ? `${e.time} / 5.0` : "—" },
                          { label: "Department", value: e.dept || "—" },
                          { label: "Review Cycle", value: state.hasAny ? "Appraisal Due" : "Up to Date" },
                        ]}
                        actionsSlot={
                          <button
                            type="button"
                            onClick={() => {
                              setSelectedEmployee(e);
                              setModalStep(1);
                              setShowModal(true);
                            }}
                            className="h-9 px-3.5 rounded-xl bg-[#0E4D41] hover:bg-[#0B3C32] text-white text-xs font-semibold border-none cursor-pointer whitespace-nowrap"
                          >
                            View &amp; Review
                          </button>
                        }
                      />
                    );
                  })
                )}
              </div>

              {/* Desktop Table Data - fits cleanly in view with zero horizontal scroll */}
              <div className="hidden sm:block flex-1">
                <table className="w-full table-fixed text-left border-collapse">
                  <thead className="bg-[#F7F7F7] border-y border-[#EFEFEF]">
                    <tr>
                      <th
                        onClick={() => handleSort("name")}
                        className="w-[26%] pl-4 lg:pl-5 pr-2 py-3 cursor-pointer hover:bg-slate-100/80 transition-colors select-none align-middle"
                      >
                        <div className="flex items-center gap-1 text-[10.5px] font-bold text-[#63716E] uppercase tracking-wider">
                          <span>Name</span>
                          <ArrowUpDown className={cn("h-3 w-3 shrink-0", sortField === "name" ? "text-[#35BFA3]" : "text-[#A4ACAB]")} />
                        </div>
                      </th>
                      <th
                        onClick={() => handleSort("role")}
                        className="w-[22%] px-2 py-3 cursor-pointer hover:bg-slate-100/80 transition-colors select-none align-middle"
                      >
                        <div className="flex items-center gap-1 text-[10.5px] font-bold text-[#63716E] uppercase tracking-wider">
                          <span>Job Title</span>
                          <ArrowUpDown className={cn("h-3 w-3 shrink-0", sortField === "role" ? "text-[#35BFA3]" : "text-[#A4ACAB]")} />
                        </div>
                      </th>
                      <th
                        onClick={() => handleSort("teamwork")}
                        className="w-[10%] px-1.5 py-3 text-center cursor-pointer hover:bg-slate-100/80 transition-colors select-none align-middle"
                      >
                        <div className="inline-flex items-center justify-center gap-1 text-[10px] lg:text-[10.5px] font-bold text-[#63716E] uppercase tracking-wide leading-tight">
                          <span>Teamwork</span>
                          <ArrowUpDown className={cn("h-3 w-3 shrink-0", sortField === "teamwork" ? "text-[#35BFA3]" : "text-[#A4ACAB]")} />
                        </div>
                      </th>
                      <th
                        onClick={() => handleSort("quality")}
                        className="w-[10.5%] px-1.5 py-3 text-center cursor-pointer hover:bg-slate-100/80 transition-colors select-none align-middle"
                      >
                        <div className="inline-flex items-center justify-center gap-1 text-[10px] lg:text-[10.5px] font-bold text-[#63716E] uppercase tracking-wide leading-tight">
                          <span>Work Quality</span>
                          <ArrowUpDown className={cn("h-3 w-3 shrink-0", sortField === "quality" ? "text-[#35BFA3]" : "text-[#A4ACAB]")} />
                        </div>
                      </th>
                      <th
                        onClick={() => handleSort("problem")}
                        className="w-[11.5%] px-1.5 py-3 text-center cursor-pointer hover:bg-slate-100/80 transition-colors select-none align-middle"
                      >
                        <div className="inline-flex items-center justify-center gap-1 text-[10px] lg:text-[10.5px] font-bold text-[#63716E] uppercase tracking-wide leading-tight">
                          <span>Problem Solving</span>
                          <ArrowUpDown className={cn("h-3 w-3 shrink-0", sortField === "problem" ? "text-[#35BFA3]" : "text-[#A4ACAB]")} />
                        </div>
                      </th>
                      <th
                        onClick={() => handleSort("time")}
                        className="w-[10.5%] px-1.5 py-3 text-center cursor-pointer hover:bg-slate-100/80 transition-colors select-none align-middle"
                      >
                        <div className="inline-flex items-center justify-center gap-1 text-[10px] lg:text-[10.5px] font-bold text-[#63716E] uppercase tracking-wide leading-tight">
                          <span>Time Mgmt</span>
                          <ArrowUpDown className={cn("h-3 w-3 shrink-0", sortField === "time" ? "text-[#35BFA3]" : "text-[#A4ACAB]")} />
                        </div>
                      </th>
                      <th
                        onClick={() => handleSort("score")}
                        className="w-[9.5%] pl-1.5 pr-4 lg:pr-5 py-3 text-center cursor-pointer hover:bg-slate-100/80 transition-colors select-none align-middle"
                      >
                        <div className="inline-flex items-center justify-center gap-1 text-[10.5px] font-bold text-[#0E4D41] uppercase tracking-wider">
                          <span>Score</span>
                          <ArrowUpDown className={cn("h-3 w-3 shrink-0", sortField === "score" ? "text-[#35BFA3]" : "text-[#A4ACAB]")} />
                        </div>
                      </th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#ECEEED]">
                    {paginatedEmployees.length === 0 ? (
                      <tr>
                        <td colSpan={7} className="px-6 py-16 text-center">
                          <div className="flex flex-col items-center justify-center space-y-2">
                            <div className="h-10 w-10 bg-slate-50 border border-slate-100 rounded-full flex items-center justify-center shadow-sm text-slate-400 mx-auto">
                              <TrendingUp className="h-4 w-4" />
                            </div>
                            <p className="text-[13px] font-bold text-[#203430] mt-1">
                              No Scorecards Found
                            </p>
                            <p className="text-[11px] text-[#63716E] max-w-sm mx-auto leading-relaxed">
                              {searchQuery ? `No employees match "${searchQuery}". Clear your search query to see all scorecards.` : "There are currently no performance reviews recorded."}
                            </p>
                            {searchQuery && (
                              <button
                                type="button"
                                onClick={() => setSearchQuery("")}
                                className="mt-1 h-8 px-3 rounded-lg bg-white border border-[#DCE2E0] hover:bg-[#F7F9F8] text-[#203430] text-[11px] font-semibold cursor-pointer"
                              >
                                Clear Search
                              </button>
                            )}
                          </div>
                        </td>
                      </tr>
                    ) : (
                      paginatedEmployees.map((e) => {
                        const state = checkOverdueReviews(e);
                        return (
                          <tr
                            key={e.id}
                            onClick={() => {
                              setSelectedEmployee(e);
                              setModalStep(1);
                              setShowModal(true);
                            }}
                            className="hover:bg-[#F7F9F8] active:bg-[#EFF3F1] transition-colors group h-[60px] cursor-pointer"
                            id={`emrow-${e.id.toLowerCase()}`}
                          >
                            <td className="pl-4 lg:pl-5 pr-2 py-2.5 align-middle">
                              <div className="flex items-center gap-2.5 min-w-0">
                                <img
                                  src={e.avatar}
                                  className="h-8 w-8 rounded-full object-cover shadow-2xs border border-[#EBECEB] shrink-0"
                                  alt={e.name}
                                />
                                <div className="min-w-0 flex-1">
                                  <div className="flex items-center gap-1.5 min-w-0">
                                    <span className="text-[12.5px] font-bold text-[#203430] leading-tight truncate group-hover:text-[#0E4D41] transition-colors">
                                      {e.name}
                                    </span>
                                    {state.hasAny && (
                                      <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded-full text-[9px] font-bold bg-amber-50 text-amber-700 border border-amber-200 uppercase tracking-tight shrink-0">
                                        <span className="w-1.5 h-1.5 rounded-full bg-amber-500" />
                                        Due
                                      </span>
                                    )}
                                  </div>
                                  <span className="block text-[10px] text-[#63716E] mt-0.5 uppercase font-semibold tracking-wider tabular-nums truncate">
                                    {e.id}
                                  </span>
                                </div>
                              </div>
                            </td>
                            <td className="px-2 py-2.5 align-middle">
                              <div className="min-w-0">
                                <span
                                  className="block text-[12px] font-semibold text-[#203430] leading-tight truncate"
                                  title={e.role}
                                >
                                  {e.role}
                                </span>
                                <span
                                  className="block text-[11px] text-[#63716E] mt-0.5 font-medium truncate"
                                  title={e.subRole}
                                >
                                  {e.subRole}
                                </span>
                              </div>
                            </td>
                            <td className="px-1.5 py-2.5 text-center text-[12px] font-semibold text-[#203430] tabular-nums align-middle">
                              {e.teamwork !== undefined && e.teamwork !== null ? e.teamwork : "—"}
                            </td>
                            <td className="px-1.5 py-2.5 text-center text-[12px] font-semibold text-[#203430] tabular-nums align-middle">
                              {e.quality !== undefined && e.quality !== null ? e.quality : "—"}
                            </td>
                            <td className="px-1.5 py-2.5 text-center text-[12px] font-semibold text-[#203430] tabular-nums align-middle">
                              {e.problem !== undefined && e.problem !== null ? e.problem : "—"}
                            </td>
                            <td className="px-1.5 py-2.5 text-center text-[12px] font-semibold text-[#203430] tabular-nums align-middle">
                              {e.time !== undefined && e.time !== null ? e.time : "—"}
                            </td>
                            <td className="pl-1.5 pr-4 lg:pr-5 py-2.5 text-center whitespace-nowrap align-middle">
                              {e.score !== undefined && e.score !== null ? (
                                <span className="inline-block px-2 py-1 rounded-md text-[11.5px] font-bold bg-[#E4F2D3] text-[#0E4D41] tabular-nums">
                                  {e.score}%
                                </span>
                              ) : (
                                <span className="text-[11px] text-[#A4ACAB] font-medium">
                                  Pending
                                </span>
                              )}
                            </td>
                          </tr>
                        );
                      })
                    )}
                  </tbody>
                </table>
              </div>

              {/* Table Pagination Footer */}
              <div className="p-4 sm:p-5 border-t border-[#E5E6E6] flex flex-col sm:flex-row items-center justify-between gap-4 mt-auto">
                <div className="flex items-center gap-2.5">
                  <span className="text-[13px] text-[#63716E]">Show</span>
                  <div className="relative">
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        setShowPageSizeMenu(!showPageSizeMenu);
                      }}
                      className="flex items-center gap-1.5 bg-[#F7F7F7] hover:bg-[#EBEBEB] h-[28px] px-2.5 rounded-[8px] text-[12px] font-bold text-[#203430] transition-colors cursor-pointer"
                    >
                      {pageSize} <ChevronDown className="h-3 w-3 text-[#63716E]" />
                    </button>
                    {showPageSizeMenu && (
                      <div className="absolute left-0 bottom-8 z-30 w-20 bg-white border border-[#E5E6E6] rounded-xl shadow-lg py-1">
                        {[5, 7, 10, 15].map((s) => (
                          <button
                            key={s}
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              setPageSize(s);
                              setCurrentPage(1);
                              setShowPageSizeMenu(false);
                            }}
                            className={cn(
                              "w-full text-center px-2 py-1 text-[12px] transition-colors",
                              pageSize === s
                                ? "bg-[#E4F2D3] font-bold text-[#0E4D41]"
                                : "text-[#203430] hover:bg-slate-50"
                            )}
                          >
                            {s}
                          </button>
                        ))}
                      </div>
                    )}
                  </div>
                  <span className="text-[13px] text-[#63716E]">
                    of {filteredEmployees.length} results
                  </span>
                </div>

                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    disabled={currentPage <= 1}
                    onClick={() => setCurrentPage((p) => Math.max(1, p - 1))}
                    className="h-8 w-8 flex items-center justify-center rounded-[8px] bg-[#F5F5F5] hover:bg-[#EBEBEB] text-[#203430] disabled:opacity-40 disabled:cursor-not-allowed transition-colors cursor-pointer"
                  >
                    <ChevronLeft className="h-4 w-4" />
                  </button>
                  {Array.from({ length: totalPages }).map((_, i) => {
                    const pNum = i + 1;
                    return (
                      <button
                        key={pNum}
                        type="button"
                        onClick={() => setCurrentPage(pNum)}
                        className={cn(
                          "h-8 min-w-[32px] px-2 flex items-center justify-center rounded-[8px] text-[12px] font-bold transition-colors cursor-pointer",
                          currentPage === pNum
                            ? "bg-[#0E4D41] text-white shadow-xs"
                            : "bg-[#F5F5F5] text-[#203430] hover:bg-[#EBEBEB]"
                        )}
                      >
                        {pNum}
                      </button>
                    );
                  })}
                  <button
                    type="button"
                    disabled={currentPage >= totalPages}
                    onClick={() => setCurrentPage((p) => Math.min(totalPages, p + 1))}
                    className="h-8 w-8 flex items-center justify-center rounded-[8px] bg-[#F5F5F5] hover:bg-[#EBEBEB] text-[#203430] disabled:opacity-40 disabled:cursor-not-allowed transition-colors cursor-pointer"
                  >
                    <ChevronRight className="h-4 w-4" />
                  </button>
                </div>
              </div>
            </Card>
          </div>

          {/* Right Sidebar Area */}
          <div className="w-full xl:w-[270px] 2xl:w-[295px] min-w-0 shrink-0 space-y-4 sm:space-y-5">
            {/* Average Performance Gauge Card */}
            <Card className="p-4 sm:p-5 border border-[#EBECEB] rounded-[16px] bg-white shadow-2xs flex flex-col justify-between">
              <div>
                <div className="w-full flex items-center justify-between mb-1">
                  <h3 className="text-[15px] sm:text-[16px] font-bold text-[#203430]">
                    Average Performance
                  </h3>
                  <CardActionMenu
                    open={activeCardMenu === "avg"}
                    onOpenChange={(next) => setActiveCardMenu(next ? "avg" : null)}
                    title="Average Performance"
                    subtitle="KPI calculation & summary options"
                    desktopMenuWidthClass="w-44"
                    triggerClassName="p-1 rounded-md hover:bg-slate-100 text-[#63716E]"
                    iconClassName="h-4 w-4 text-[#63716E]"
                    actions={[
                      {
                        label: "View Scoring Rubric",
                        description: "See weights for teamwork, quality & speed",
                        icon: <Eye className="h-3.5 w-3.5 text-[#63716E]" />,
                        onClick: () => showToast("KPI calculation criteria loaded."),
                      },
                      {
                        label: "Export Summary",
                        description: "Download current cycle performance snapshot",
                        icon: <Download className="h-3.5 w-3.5 text-[#63716E]" />,
                        onClick: () => showToast("Average performance report exported."),
                      },
                    ]}
                  />
                </div>

                {employees.length === 0 ? (
                  <div className="h-[140px] flex flex-col items-center justify-center text-center gap-1 w-full p-2">
                    <Award className="h-6 w-6 text-[#63716E]/30 mb-0.5" />
                    <p className="text-[12px] font-bold text-[#203430]">No Ratings Yet</p>
                    <p className="text-[10px] text-[#63716E] max-w-[180px]">Add team members to view average ratings.</p>
                  </div>
                ) : (
                  <AveragePerformanceGauge
                    score={avgScore}
                    evaluatedCount={employees.filter((e) => e.score !== undefined).length}
                    period={categoryTimeframe}
                  />
                )}
              </div>
            </Card>

            {/* Top Performers Card */}
            <Card className="sm:min-h-[380px] p-4 sm:p-5 border border-[#EBECEB] rounded-[16px] bg-white shadow-2xs flex flex-col">
              <div className="w-full flex items-center justify-between mb-3">
                <h3 className="text-[15px] sm:text-[16px] font-bold text-[#203430]">
                  Top Performers
                </h3>
                <CardActionMenu
                  open={activeCardMenu === "top"}
                  onOpenChange={(next) => setActiveCardMenu(next ? "top" : null)}
                  title="Top Performers"
                  subtitle="Leaderboard options"
                  desktopMenuWidthClass="w-44"
                  triggerClassName="p-1 rounded-md hover:bg-slate-100 text-[#63716E]"
                  iconClassName="h-4 w-4 text-[#63716E]"
                  actions={[
                    {
                      label: "Refresh Rankings",
                      description: "Recalculate leaderboard from latest reviews",
                      icon: <RefreshCw className="h-3.5 w-3.5 text-[#63716E]" />,
                      onClick: () => showToast("Top performer leaderboard refreshed."),
                    },
                  ]}
                />
              </div>

              <div className="flex-1 divide-y divide-[#E5E6E6]">
                {topPerformers.length === 0 ? (
                  <div className="py-10 px-2 text-center text-slate-400 text-[11px] leading-relaxed">
                    No high-achieving records recorded this evaluation cycle.
                  </div>
                ) : (
                  topPerformers.map((p) => (
                    <div
                      key={p.name}
                      onClick={() => {
                        setSelectedEmployee(p);
                        setModalStep(1);
                        setShowModal(true);
                      }}
                      className="flex items-center gap-3 py-2.5 hover:bg-slate-50/60 rounded-lg px-1 transition-colors cursor-pointer"
                    >
                      <img
                        src={p.avatar}
                        className="h-8.5 w-8.5 rounded-full object-cover shrink-0 shadow-xs border border-slate-100"
                        alt={p.name}
                      />
                      <div className="flex-1 min-w-0">
                        <p className="text-[13px] font-bold text-[#203430] truncate hover:text-[#35BFA3] transition-colors">
                          {p.name}
                        </p>
                        <p className="text-[11px] text-[#63716E] truncate font-medium">
                          {p.role}
                        </p>
                      </div>
                      <div className="flex items-baseline shrink-0 tabular-nums">
                        <span className="text-[13px] font-bold text-[#0E4D41]">
                          {p.score}
                        </span>
                        <span className="text-[10px] text-[#63716E] font-medium">/100</span>
                      </div>
                    </div>
                  ))
                )}
              </div>
            </Card>

            {/* Time Management Alerts Card */}
            <Card className="sm:min-h-[250px] p-4 sm:p-5 border border-[#EBECEB] rounded-[16px] bg-white shadow-2xs flex flex-col justify-between">
              <div>
                <div className="w-full flex items-center justify-between mb-3">
                  <h3 className="text-[15px] sm:text-[16px] font-bold text-[#203430]">
                    Time Management Alerts
                  </h3>
                  <CardActionMenu
                    open={activeCardMenu === "alert"}
                    onOpenChange={(next) => setActiveCardMenu(next ? "alert" : null)}
                    title="Time Management Alerts"
                    subtitle="Alert actions"
                    desktopMenuWidthClass="w-44"
                    triggerClassName="p-1 rounded-md hover:bg-slate-100 text-[#63716E]"
                    iconClassName="h-4 w-4 text-[#63716E]"
                    actions={[
                      {
                        label: "Mark Acknowledged",
                        description: "Dismiss current shift & punctuality flags",
                        icon: <Check className="h-3.5 w-3.5 text-[#63716E]" />,
                        onClick: () => showToast("All time alerts marked as acknowledged."),
                      },
                    ]}
                  />
                </div>

                <div className="divide-y divide-[#E5E6E6]">
                  {alerts.length === 0 ? (
                    <div className="py-8 px-2 text-center text-slate-400 text-[11px] leading-relaxed">
                      No time tracking flags. All performance parameters are within baseline guidelines.
                    </div>
                  ) : (
                    alerts.map((a) => (
                      <div key={a.name} className="flex gap-3 py-2.5 px-1">
                        <div className="relative shrink-0">
                          <img
                            src={a.avatar}
                            className="h-8.5 w-8.5 rounded-full object-cover shadow-xs border border-slate-100"
                            alt={a.name}
                          />
                          <div className="absolute -bottom-0.5 -right-0.5 h-2.5 w-2.5 bg-amber-500 rounded-full border-2 border-white" />
                        </div>
                        <div className="flex-1 min-w-0">
                          <div className="flex items-baseline gap-1.5 truncate">
                            <span className="text-[12px] font-bold text-[#203430]">
                              {a.name}
                            </span>
                            <span className="text-[11px] text-[#E5E6E6]">
                              |
                            </span>
                            <span className="text-[11px] text-[#63716E] truncate">
                              {a.role}
                            </span>
                          </div>
                          <p className="text-[11px] text-[#63716E] mt-0.5 leading-snug">
                            {a.text}
                          </p>
                        </div>
                      </div>
                    ))
                  )}
                </div>
              </div>
            </Card>
          </div>
        </div>
      )}

      {/* Performance Initiation & Actions Modal */}
      <AnimatePresence>
        {showModal && selectedEmployee && (
          <div className="fixed inset-0 z-[1000] flex items-end sm:items-center justify-center p-0 sm:p-4">
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              className="fixed inset-0 bg-slate-950/60 backdrop-blur-xs"
              onClick={() => setShowModal(false)}
            />

            <motion.div
              initial={{ opacity: 0, scale: 0.96 }}
              animate={{ opacity: 1, scale: 1 }}
              exit={{ opacity: 0, scale: 0.96 }}
              transition={{ duration: 0.2 }}
              className="bg-white w-full max-w-[580px] rounded-t-2xl sm:rounded-2xl shadow-2xl flex flex-col relative z-50 overflow-hidden border border-slate-100 max-h-[92dvh] sm:max-h-[90vh]"
            >
              <div className="sm:hidden flex justify-center pt-2 pb-1 shrink-0">
                <div className="w-9 h-1 rounded-full bg-slate-300" />
              </div>
              <button
                type="button"
                onClick={() => setShowModal(false)}
                className="absolute right-3 top-3 sm:right-4 sm:top-4 text-slate-400 hover:text-slate-600 transition-colors p-1.5 rounded-full hover:bg-slate-50 cursor-pointer z-10"
                title="Close"
              >
                <X className="h-4.5 w-4.5 sm:h-5 sm:w-5" />
              </button>

              {modalStep === 1 && (
                <div id="step-1" className="flex flex-col flex-1 min-h-0">
                  <div className="px-3.5 sm:px-6 pt-2.5 sm:pt-6 pb-2.5 sm:pb-4 shrink-0 pr-10">
                    <h2 className="font-display text-base sm:text-xl font-bold text-[#203430] tracking-tight">
                      Performance Actions
                    </h2>
                    <p className="text-[11px] sm:text-xs text-[#63716E] mt-0.5 sm:mt-1">
                      Choose an action for {selectedEmployee.name} ({selectedEmployee.id})
                    </p>
                  </div>

                  <div className="flex-1 min-h-0 overflow-y-auto overflow-x-hidden">
                    {/* Profile Mini-Card */}
                    <div className="mx-3.5 sm:mx-6 mb-3 sm:mb-5 p-2.5 sm:p-3.5 bg-[#F7F7F7] rounded-xl border border-slate-100 flex items-center gap-2.5 sm:gap-3">
                      <div className="relative w-10 h-10 sm:w-11 sm:h-11 rounded-full overflow-hidden border-2 border-[#E4F2D3] shrink-0">
                        <img
                          alt={`${selectedEmployee.name} Profile`}
                          className="w-full h-full object-cover"
                          src={selectedEmployee.avatar}
                        />
                      </div>
                      <div className="flex-1 min-w-0">
                        <h3 className="font-bold text-[12.5px] sm:text-[13px] text-[#203430] truncate">
                          {selectedEmployee.name}
                        </h3>
                        <p className="text-[10.5px] sm:text-[11px] text-[#63716E] truncate">
                          {selectedEmployee.role} • {selectedEmployee.subRole}
                        </p>
                      </div>
                      <div className="shrink-0">
                        <span className="bg-[#E4F2D3] text-[#0E4D41] font-bold text-[10px] tracking-wider uppercase px-2 py-0.5 sm:px-2.5 sm:py-1 rounded-full border border-[#0E4D41]/10 whitespace-nowrap">
                          ACTIVE
                        </span>
                      </div>
                    </div>

                    {/* Overdue Review Status warnings */}
                    {(() => {
                      const status = checkOverdueReviews(selectedEmployee);
                      if (status.hasAny) {
                        return (
                          <div className="mx-3.5 sm:mx-6 mb-3 sm:mb-4 p-2.5 sm:p-3 rounded-xl bg-amber-50/80 border border-amber-200 text-[#7a4100] flex gap-2 items-start">
                            <AlertTriangle className="h-4 w-4 text-amber-600 shrink-0 mt-0.5" />
                            <div className="flex-1">
                              <h4 className="text-[11px] font-bold tracking-tight uppercase">
                                Review Timing Due:
                              </h4>
                              <p className="text-[11px] font-medium leading-relaxed mt-0.5">
                                {status.monthly && `Monthly Report is ${status.mDays - 30} days past standard cycle. `}
                                {status.quarterly && `Quarterly Appraisal is ${status.qDays - 90} days past due. `}
                                {status.annual && `Annual Review is ${status.aDays - 365} days past due.`}
                              </p>
                            </div>
                          </div>
                        );
                      }
                      return null;
                    })()}

                    {/* Newly Onboarded Employee Note */}
                    {(selectedEmployee.score === undefined || selectedEmployee.score === null) && (
                      <div className="mx-3.5 sm:mx-6 mb-3 sm:mb-4 p-2.5 sm:p-3 rounded-xl bg-slate-50 border border-slate-200 text-slate-600 flex gap-2 items-start">
                        <Clock className="h-4 w-4 text-slate-400 shrink-0 mt-0.5" />
                        <div className="flex-1">
                          <h4 className="text-[11px] font-bold tracking-tight uppercase text-slate-700">
                            Newly Onboarded Employee
                          </h4>
                          <p className="text-[11px] font-medium leading-relaxed mt-0.5">
                            This employee was recently added to the roster. You may initiate their initial baseline review now.
                          </p>
                        </div>
                      </div>
                    )}

                    {/* Action Cards */}
                    <div className="px-3.5 sm:px-6 pb-3.5 sm:pb-6 grid grid-cols-1 sm:grid-cols-2 gap-2.5 sm:gap-3">
                      {canStartReview && (
                        <button
                          type="button"
                          className="group flex sm:flex-col items-center sm:items-start gap-3 sm:gap-0 p-3 sm:p-4 bg-white border border-[#E5E6E6] hover:border-[#0E4D41] hover:bg-[#F7F9F8] transition-all text-left rounded-xl cursor-pointer"
                          onClick={() => setModalStep(2)}
                        >
                          <div className="w-9 h-9 sm:mb-3 rounded-xl bg-[#F2F4F3] text-[#0E4D41] flex items-center justify-center group-hover:bg-[#0E4D41] group-hover:text-white transition-colors shrink-0">
                            <ClipboardSignature className="h-4.5 w-4.5" />
                          </div>
                          <div className="min-w-0">
                            <h4 className="text-[13px] font-bold text-[#203430] mb-0.5 sm:mb-1">
                              Start New Review
                            </h4>
                            <p className="text-[11px] text-[#63716E] leading-normal font-medium">
                              Initiate a new evaluation cycle across Lead, Manager, and HR stages.
                            </p>
                          </div>
                        </button>
                      )}

                      <button
                        type="button"
                        className="group flex sm:flex-col items-center sm:items-start gap-3 sm:gap-0 p-3 sm:p-4 bg-white border border-[#E5E6E6] hover:border-[#0E4D41] hover:bg-[#F7F9F8] transition-all text-left rounded-xl cursor-pointer"
                        onClick={() => {
                          setCurrentView("previous-reports");
                          setShowModal(false);
                        }}
                      >
                        <div className="w-9 h-9 sm:mb-3 rounded-xl bg-[#F2F4F3] text-[#0E4D41] flex items-center justify-center group-hover:bg-[#0E4D41] group-hover:text-white transition-colors shrink-0">
                          <History className="h-4.5 w-4.5" />
                        </div>
                        <div className="min-w-0">
                          <h4 className="text-[13px] font-bold text-[#203430] mb-0.5 sm:mb-1">
                            View Previous Reports
                          </h4>
                          <p className="text-[11px] text-[#63716E] leading-normal font-medium">
                            Access historical performance data, competency scores, and past feedback.
                          </p>
                        </div>
                      </button>
                    </div>
                  </div>

                  <div className="px-3.5 sm:px-6 py-2.5 sm:py-3.5 bg-[#F7F7F7] flex justify-end gap-2 mt-auto border-t border-slate-100 shrink-0">
                    <button
                      type="button"
                      onClick={() => setShowModal(false)}
                      className="h-9 px-4 rounded-xl border border-slate-200 text-[#203430] hover:bg-slate-100 text-xs font-bold transition-all cursor-pointer"
                    >
                      Cancel
                    </button>
                  </div>
                </div>
              )}

              {modalStep === 2 && (
                <div id="step-2" className="flex flex-col flex-1 min-h-0">
                  <div className="px-3.5 sm:px-6 pt-2.5 sm:pt-6 pb-2.5 sm:pb-4 border-b border-slate-100 shrink-0 pr-10">
                    <h2 className="font-display text-base sm:text-xl font-bold text-[#203430] tracking-tight">
                      Select Review Period
                    </h2>
                    <p className="text-[11px] sm:text-xs text-[#63716E] mt-0.5 sm:mt-1">
                      Define the evaluation timeline structure for {selectedEmployee.name}.
                    </p>
                  </div>

                  <div className="p-3.5 sm:p-6 space-y-2.5 sm:space-y-3 overflow-y-auto overflow-x-hidden flex-1 min-h-0">
                    {[
                      {
                        id: "monthly",
                        title: "Monthly Review",
                        desc: "For regular monthly talent touchpoints and alignment metrics.",
                        icon: Clock,
                      },
                      {
                        id: "quarterly",
                        title: "Quarterly Appraisal",
                        desc: "Standard quarterly performance milestone and KPI auditing.",
                        icon: TrendingUp,
                      },
                      {
                        id: "annual",
                        title: "Annual Review",
                        desc: "Comprehensive year-end alignment, bonus audit & salary review.",
                        icon: Award,
                      },
                    ].map((period) => (
                      <label
                        key={period.id}
                        className={cn(
                          "relative flex items-center p-3 sm:p-3.5 border rounded-xl cursor-pointer hover:bg-[#F7F9F8] transition-all group",
                          selectedPeriod === period.id
                            ? "border-[#0E4D41] bg-[#F4F8F6]"
                            : "border-[#E5E6E6]"
                        )}
                      >
                        <input
                          type="radio"
                          name="period"
                          value={period.id}
                          checked={selectedPeriod === period.id}
                          onChange={() => setSelectedPeriod(period.id as any)}
                          className="sr-only"
                        />
                        <div className="w-8 h-8 sm:w-9 sm:h-9 rounded-xl bg-slate-50 text-[#0E4D41] flex items-center justify-center mr-3 sm:mr-3.5 group-hover:bg-white transition-colors shrink-0">
                          <period.icon className="h-4 w-4 sm:h-4.5 sm:w-4.5 text-[#0E4D41]" />
                        </div>
                        <div className="flex-1 pr-6 min-w-0">
                          <span className="font-bold text-[12.5px] sm:text-[13px] text-[#203430]">
                            {period.title}
                          </span>
                          <p className="text-[11px] text-[#63716E] mt-0.5 font-medium">
                            {period.desc}
                          </p>
                        </div>
                        <div className="absolute right-3.5 sm:right-4 w-4.5 h-4.5 border-2 rounded-full flex items-center justify-center border-[#A4ACAB]">
                          {selectedPeriod === period.id && (
                            <div className="w-2.5 h-2.5 bg-[#35BFA3] rounded-full" />
                          )}
                        </div>
                      </label>
                    ))}
                  </div>

                  <div className="px-3.5 sm:px-6 py-2.5 sm:py-3.5 bg-[#F7F7F7] flex justify-between items-center mt-auto border-t border-slate-100 shrink-0">
                    <button
                      type="button"
                      onClick={() => setModalStep(1)}
                      className="flex items-center gap-1.5 text-xs font-bold text-slate-600 hover:text-slate-900 transition-colors cursor-pointer h-9 px-2"
                    >
                      <ArrowLeft className="h-4 w-4" />
                      <span>Back</span>
                    </button>
                    <button
                      type="button"
                      onClick={startReviewForEmployee}
                      className="bg-[#0E4D41] hover:bg-[#0B3C32] text-white font-semibold text-xs h-9 px-4 sm:px-5 rounded-xl transition-all shadow-xs cursor-pointer flex items-center gap-2"
                    >
                      <span>Confirm & Start Review</span>
                    </button>
                  </div>
                </div>
              )}

              {modalStep === 3 && (
                <div id="step-3" className="flex flex-col flex-1 min-h-0">
                  <div className="px-3.5 sm:px-6 pt-2.5 sm:pt-6 pb-2.5 sm:pb-4 border-b border-slate-100 shrink-0 pr-10">
                    <h2 className="font-display text-base sm:text-xl font-bold text-[#203430] tracking-tight">
                      Performance History
                    </h2>
                    <p className="text-[11px] sm:text-xs text-[#63716E] mt-0.5 sm:mt-1">
                      Historical report cards and approval trail logs for {selectedEmployee.name}.
                    </p>
                  </div>

                  <div className="p-3.5 sm:p-6 space-y-2.5 sm:space-y-3 overflow-y-auto overflow-x-hidden flex-1 min-h-0">
                    {getHistoryList(selectedEmployee.id).map((historyItem: any, index: number) => (
                      <div
                        key={index}
                        className="p-3 sm:p-3.5 bg-slate-50 rounded-xl border border-slate-100 flex items-center gap-3 hover:bg-slate-100/50 transition-colors"
                      >
                        <div className="w-8 h-8 sm:w-9 sm:h-9 rounded-full bg-[#E4F2D3] flex items-center justify-center text-[#0E4D41] shrink-0 font-bold text-xs">
                          {historyItem.score}
                        </div>
                        <div className="flex-1 min-w-0">
                          <div className="flex items-center justify-between gap-2">
                            <span className="text-[12.5px] sm:text-[13px] font-bold text-[#203430] truncate">
                              {historyItem.period}
                            </span>
                            <span className="text-[10px] font-bold text-[#0E4D41] uppercase tracking-wide whitespace-nowrap">
                              {historyItem.status}
                            </span>
                          </div>
                          <div className="flex flex-wrap gap-x-2.5 gap-y-0.5 mt-1 text-[11px] text-[#63716E]">
                            <span className="flex items-center gap-1">
                              <Calendar className="h-3 w-3 shrink-0" />
                              {historyItem.date}
                            </span>
                            <span>•</span>
                            <span>Lead: {historyItem.lead}</span>
                          </div>
                        </div>
                      </div>
                    ))}
                  </div>

                  <div className="px-3.5 sm:px-6 py-2.5 sm:py-3.5 bg-[#F7F7F7] flex justify-between items-center mt-auto border-t border-slate-100 shrink-0">
                    <button
                      type="button"
                      onClick={() => setModalStep(1)}
                      className="flex items-center gap-1.5 text-xs font-bold text-slate-600 hover:text-slate-900 transition-colors cursor-pointer h-9 px-2"
                    >
                      <ArrowLeft className="h-4 w-4" />
                      <span>Back</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => setShowModal(false)}
                      className="h-9 px-4 rounded-xl border border-slate-200 text-[#203430] hover:bg-slate-100 text-xs font-bold transition-all cursor-pointer"
                    >
                      Close Window
                    </button>
                  </div>
                </div>
              )}
            </motion.div>
          </div>
        )}
      </AnimatePresence>

      {currentView === "dashboard" && (
        <MobileQuickActionBar
          actions={[
            {
              id: "perf-review-first",
              label: "Start Review",
              icon: <ClipboardSignature className="h-3.5 w-3.5" />,
              variant: "forest",
              badge: employees.filter((e) => checkOverdueReviews(e).hasAny).length,
              onClick: () => {
                const dueEmp =
                  employees.find((e) => checkOverdueReviews(e).hasAny) ||
                  paginatedEmployees[0];
                if (dueEmp) {
                  setSelectedEmployee(dueEmp);
                  setModalStep(1);
                  setShowModal(true);
                }
              },
            },
            {
              id: "perf-sort-score",
              label: sortField === "score" && sortDirection === "asc" ? "Lowest First" : "Top Rated",
              icon: <Award className="h-3.5 w-3.5" />,
              variant: "neutral",
              onClick: () => handleSort("score"),
            },
          ]}
        />
      )}
    </AppLayout>
  );
}
