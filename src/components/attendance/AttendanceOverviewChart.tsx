import * as React from "react";
import { ChevronDown, Calendar, AlertCircle, X, Check, RefreshCw } from "lucide-react";
import { cn } from "@/src/lib/utils";
import { AttendanceRecord } from "../../lib/db";
import { TeamHubCalendarPopover } from "./TeamHubCalendarPopover";

export interface ChartFilterSelection {
  periodLabel: string;
  status?: "Present" | "On Leave" | "Absent" | "All";
  startDate?: string;
  endDate?: string;
}

export interface AttendanceOverviewChartProps {
  records: AttendanceRecord[];
  activeFilter?: ChartFilterSelection | null;
  onSelectFilter?: (filter: ChartFilterSelection | null) => void;
}

interface BucketData {
  key: string;
  label: string;
  dateStart: Date;
  dateEnd: Date;
  presentCount: number;
  leaveCount: number;
  absentCount: number;
  total: number;
  presentPct: number;
  leavePct: number;
  absentPct: number;
}

const PRESET_TIMEFRAMES = [
  "Last 6 Months",
  "This Year",
  "Last 3 Months",
  "Last 12 Months",
  "This Month",
  "Last 30 Days",
  "Last 7 Days",
  "Today",
  "Yesterday",
  "Last Year",
  "Custom Range",
];

// Helper to parse dates like "19 Jun 2035", "19 June 2035", "2035-06-19"
function parseDate(dateStr: string): Date | null {
  if (!dateStr) return null;
  if (/^\d{4}-\d{2}-\d{2}$/.test(dateStr)) {
    const [y, m, d] = dateStr.split("-").map(Number);
    return new Date(y, m - 1, d);
  }
  const match = dateStr.match(/^(\d{1,2})\s+([A-Za-z]+)\s+(\d{4})$/);
  if (match) {
    const day = parseInt(match[1], 10);
    const monthStr = match[2].toLowerCase();
    const year = parseInt(match[3], 10);
    const monthIndex = [
      "jan", "feb", "mar", "apr", "may", "jun",
      "jul", "aug", "sep", "oct", "nov", "dec",
    ].findIndex((m) => monthStr.startsWith(m));
    if (monthIndex >= 0) {
      return new Date(year, monthIndex, day);
    }
  }
  const d = new Date(dateStr);
  return isNaN(d.getTime()) ? null : d;
}

const MONTH_NAMES_SHORT = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

export function AttendanceOverviewChart({
  records,
  activeFilter,
  onSelectFilter,
}: AttendanceOverviewChartProps) {
  // Reference date: June 19, 2035
  const refDate = React.useMemo(() => new Date(2035, 5, 19), []);

  const [timeframe, setTimeframe] = React.useState("Last 6 Months");
  const [isDropdownOpen, setIsDropdownOpen] = React.useState(false);

  // Custom Date Range State
  const [isCustomRangeOpen, setIsCustomRangeOpen] = React.useState(false);
  const [customStart, setCustomStart] = React.useState("01 Jun 2035");
  const [customEnd, setCustomEnd] = React.useState("30 Jun 2035");
  const [appliedCustomLabel, setAppliedCustomLabel] = React.useState<string | null>(null);
  const [customRangeError, setCustomRangeError] = React.useState<string | null>(null);

  // Calendar popover refs for custom range
  const [isStartCalendarOpen, setIsStartCalendarOpen] = React.useState(false);
  const [isEndCalendarOpen, setIsEndCalendarOpen] = React.useState(false);
  const startTriggerRef = React.useRef<HTMLButtonElement>(null);
  const endTriggerRef = React.useRef<HTMLButtonElement>(null);

  // Interactive Legend Highlight State
  const [highlightCategory, setHighlightCategory] = React.useState<
    "Present" | "On Leave" | "Absent" | null
  >(null);

  // Hovered bar state for tooltip
  const [hoveredBucket, setHoveredBucket] = React.useState<BucketData | null>(null);
  const [hoveredCoords, setHoveredCoords] = React.useState<{ x: number; y: number } | null>(null);

  // Generate buckets based on selected timeframe
  const buckets = React.useMemo<BucketData[]>(() => {
    const list: { key: string; label: string; dateStart: Date; dateEnd: Date }[] = [];

    if (timeframe === "Today") {
      const start = new Date(refDate.getFullYear(), refDate.getMonth(), refDate.getDate(), 0, 0, 0);
      const end = new Date(refDate.getFullYear(), refDate.getMonth(), refDate.getDate(), 23, 59, 59);
      list.push({ key: "today", label: "19 Jun", dateStart: start, dateEnd: end });
    } else if (timeframe === "Yesterday") {
      const yesterday = new Date(refDate);
      yesterday.setDate(yesterday.getDate() - 1);
      const start = new Date(yesterday.getFullYear(), yesterday.getMonth(), yesterday.getDate(), 0, 0, 0);
      const end = new Date(yesterday.getFullYear(), yesterday.getMonth(), yesterday.getDate(), 23, 59, 59);
      list.push({ key: "yesterday", label: "18 Jun", dateStart: start, dateEnd: end });
    } else if (timeframe === "Last 7 Days") {
      for (let i = 6; i >= 0; i--) {
        const d = new Date(refDate);
        d.setDate(d.getDate() - i);
        const start = new Date(d.getFullYear(), d.getMonth(), d.getDate(), 0, 0, 0);
        const end = new Date(d.getFullYear(), d.getMonth(), d.getDate(), 23, 59, 59);
        const label = d.toLocaleDateString("en-GB", { day: "2-digit", month: "short" });
        list.push({ key: `day-${i}`, label, dateStart: start, dateEnd: end });
      }
    } else if (timeframe === "Last 30 Days") {
      // 5 weekly buckets of 6 days
      for (let w = 4; w >= 0; w--) {
        const startD = new Date(refDate);
        startD.setDate(startD.getDate() - (w * 6 + 5));
        const endD = new Date(refDate);
        endD.setDate(endD.getDate() - w * 6);
        const label = `W${5 - w}`;
        list.push({ key: `w-${w}`, label, dateStart: startD, dateEnd: endD });
      }
    } else if (timeframe === "This Month") {
      // June 2035: 4 weeks
      for (let w = 1; w <= 4; w++) {
        const startDay = (w - 1) * 7 + 1;
        const endDay = Math.min(30, w * 7);
        const start = new Date(2035, 5, startDay, 0, 0, 0);
        const end = new Date(2035, 5, endDay, 23, 59, 59);
        list.push({ key: `w-${w}`, label: `W${w}`, dateStart: start, dateEnd: end });
      }
    } else if (timeframe === "Last 3 Months") {
      // Apr, May, Jun 2035
      [3, 4, 5].forEach((m) => {
        const start = new Date(2035, m, 1, 0, 0, 0);
        const end = new Date(2035, m + 1, 0, 23, 59, 59);
        list.push({ key: `m-${m}`, label: MONTH_NAMES_SHORT[m], dateStart: start, dateEnd: end });
      });
    } else if (timeframe === "Last 6 Months") {
      // Feb, Mar, Apr, May, Jun, Jul matching Screenshot & Figma specs
      [1, 2, 3, 4, 5, 6].forEach((m) => {
        const start = new Date(2035, m, 1, 0, 0, 0);
        const end = new Date(2035, m + 1, 0, 23, 59, 59);
        list.push({ key: `m-${m}`, label: MONTH_NAMES_SHORT[m], dateStart: start, dateEnd: end });
      });
    } else if (timeframe === "Last 12 Months") {
      // Past 12 months leading up to June 2035
      for (let i = 11; i >= 0; i--) {
        const d = new Date(2035, 5 - i, 1);
        const m = d.getMonth();
        const y = d.getFullYear();
        const start = new Date(y, m, 1, 0, 0, 0);
        const end = new Date(y, m + 1, 0, 23, 59, 59);
        list.push({ key: `m-${y}-${m}`, label: MONTH_NAMES_SHORT[m], dateStart: start, dateEnd: end });
      }
    } else if (timeframe === "This Year") {
      // Jan - Dec 2035
      for (let m = 0; m < 12; m++) {
        const start = new Date(2035, m, 1, 0, 0, 0);
        const end = new Date(2035, m + 1, 0, 23, 59, 59);
        list.push({ key: `m-2035-${m}`, label: MONTH_NAMES_SHORT[m], dateStart: start, dateEnd: end });
      }
    } else if (timeframe === "Last Year") {
      // Jan - Dec 2034
      for (let m = 0; m < 12; m++) {
        const start = new Date(2034, m, 1, 0, 0, 0);
        const end = new Date(2034, m + 1, 0, 23, 59, 59);
        list.push({ key: `m-2034-${m}`, label: MONTH_NAMES_SHORT[m], dateStart: start, dateEnd: end });
      }
    } else if (timeframe === "Custom Range") {
      const sDate = parseDate(customStart) || new Date(2035, 5, 1);
      const eDate = parseDate(customEnd) || new Date(2035, 5, 30);
      const diffDays = Math.max(1, Math.round((eDate.getTime() - sDate.getTime()) / (1000 * 60 * 60 * 24)));

      if (diffDays <= 10) {
        // Daily buckets
        for (let d = 0; d < diffDays; d++) {
          const cur = new Date(sDate);
          cur.setDate(cur.getDate() + d);
          const start = new Date(cur.getFullYear(), cur.getMonth(), cur.getDate(), 0, 0, 0);
          const end = new Date(cur.getFullYear(), cur.getMonth(), cur.getDate(), 23, 59, 59);
          list.push({
            key: `custom-d-${d}`,
            label: cur.toLocaleDateString("en-GB", { day: "2-digit", month: "short" }),
            dateStart: start,
            dateEnd: end,
          });
        }
      } else if (diffDays <= 60) {
        // Weekly buckets (approx 4-8 bars)
        const weekCount = Math.min(8, Math.ceil(diffDays / 7));
        const daysPerBucket = Math.ceil(diffDays / weekCount);
        for (let w = 0; w < weekCount; w++) {
          const curStart = new Date(sDate);
          curStart.setDate(curStart.getDate() + w * daysPerBucket);
          const curEnd = new Date(sDate);
          curEnd.setDate(Math.min(eDate.getDate(), curEnd.getDate() + (w + 1) * daysPerBucket - 1));
          list.push({
            key: `custom-w-${w}`,
            label: `W${w + 1}`,
            dateStart: curStart,
            dateEnd: curEnd,
          });
        }
      } else {
        // Monthly buckets
        const startM = sDate.getMonth();
        const startY = sDate.getFullYear();
        const endM = eDate.getMonth();
        const endY = eDate.getFullYear();
        let curY = startY;
        let curM = startM;
        while (curY < endY || (curY === endY && curM <= endM)) {
          const mStart = new Date(curY, curM, 1, 0, 0, 0);
          const mEnd = new Date(curY, curM + 1, 0, 23, 59, 59);
          list.push({
            key: `custom-m-${curY}-${curM}`,
            label: MONTH_NAMES_SHORT[curM],
            dateStart: mStart,
            dateEnd: mEnd,
          });
          curM++;
          if (curM > 11) {
            curM = 0;
            curY++;
          }
        }
      }
    }

    // Now aggregate actual records into each bucket
    return list.map((b) => {
      // Find matching attendance records within bucket date range
      const matching = records.filter((r) => {
        const rd = parseDate(r.date);
        if (!rd) return false;
        return rd >= b.dateStart && rd <= b.dateEnd;
      });

      const presentSet = new Set<string>();
      const leaveSet = new Set<string>();
      const absentSet = new Set<string>();

      matching.forEach((r) => {
        if (r.status === "On-Time" || r.status === "Late") {
          presentSet.add(r.id);
        } else if (r.status === "On Leave") {
          leaveSet.add(r.id);
        } else if (r.status === "Absent") {
          absentSet.add(r.id);
        }
      });

      const presentCount = presentSet.size;
      const leaveCount = leaveSet.size;
      const absentCount = absentSet.size;
      const total = presentCount + leaveCount + absentCount;

      let presentPct = 0;
      let leavePct = 0;
      let absentPct = 0;

      if (total > 0) {
        presentPct = Math.round((presentCount / total) * 100);
        leavePct = Math.round((leaveCount / total) * 100);
        absentPct = Math.max(0, 100 - presentPct - leavePct);
      }

      return {
        ...b,
        presentCount,
        leaveCount,
        absentCount,
        total,
        presentPct,
        leavePct,
        absentPct,
      };
    });
  }, [timeframe, refDate, records, customStart, customEnd]);

  // Total records across all generated buckets in the active view
  const totalRecordsInView = React.useMemo(() => {
    return buckets.reduce((acc, b) => acc + b.total, 0);
  }, [buckets]);

  // Close dropdown on outside click
  React.useEffect(() => {
    function handleClickOutside(e: MouseEvent) {
      const target = e.target as HTMLElement;
      if (!target.closest("[data-chart-timeframe-dropdown]")) {
        setIsDropdownOpen(false);
      }
    }
    document.addEventListener("mousedown", handleClickOutside);
    return () => document.removeEventListener("mousedown", handleClickOutside);
  }, []);

  // Handle custom range validation & submit
  const handleApplyCustomRange = (e: React.FormEvent) => {
    e.preventDefault();
    setCustomRangeError(null);

    const s = parseDate(customStart);
    const endD = parseDate(customEnd);

    if (!s || !endD) {
      setCustomRangeError("Please select both valid start and end dates.");
      return;
    }
    if (endD < s) {
      setCustomRangeError("End date cannot precede start date.");
      return;
    }

    const label = `${s.toLocaleDateString("en-GB", { day: "2-digit", month: "short" })} – ${endD.toLocaleDateString("en-GB", { day: "2-digit", month: "short" })}`;
    setAppliedCustomLabel(label);
    setTimeframe("Custom Range");
    setIsCustomRangeOpen(false);
    setIsDropdownOpen(false);
  };

  // Handle segment click to filter table
  const handleBarClick = (bucket: BucketData, category?: "Present" | "On Leave" | "Absent") => {
    if (!onSelectFilter) return;

    // If already selected, toggle off
    if (
      activeFilter &&
      activeFilter.periodLabel === bucket.label &&
      activeFilter.status === category
    ) {
      onSelectFilter(null);
    } else {
      onSelectFilter({
        periodLabel: bucket.label,
        status: category || "All",
        startDate: bucket.dateStart.toISOString().split("T")[0],
        endDate: bucket.dateEnd.toISOString().split("T")[0],
      });
    }
  };

  // Display label for timeframe button
  const displayTimeframeLabel = React.useMemo(() => {
    if (timeframe === "Custom Range" && appliedCustomLabel) {
      return appliedCustomLabel;
    }
    return timeframe;
  }, [timeframe, appliedCustomLabel]);

  return (
    <div className="w-full h-full bg-white rounded-[16px] p-3.5 xl:p-4 shadow-2xs border border-[#EBECEB] flex flex-col md:flex-row md:items-stretch justify-between gap-3.5 md:gap-5 relative">
      {/* Left Area: Title + Sage Timeframe Picker at Top, Vertical Legend at Bottom */}
      <div
        className="flex flex-col justify-between gap-2.5 md:w-[154px] xl:w-[164px] shrink-0"
        data-chart-timeframe-dropdown
      >
        <div className="flex flex-row md:flex-col items-center md:items-start justify-between md:justify-start gap-2 md:gap-2.5">
          <h3 className="font-display text-[14.5px] xl:text-[15.5px] font-semibold text-[#203430] leading-tight whitespace-nowrap">
            Attendance Overview
          </h3>

          {/* Timeframe Dropdown Picker Button (Sage-Green Highlight matching Figma) */}
          <div className="relative shrink-0">
            <button
              type="button"
              onClick={() => setIsDropdownOpen(!isDropdownOpen)}
              className="h-8 px-2.5 rounded-[8px] bg-[#E4F2D3] hover:bg-[#d8e8c5] border border-[#D4E6BE] text-[#0E4D41] text-[11.5px] font-semibold flex items-center gap-1.5 transition-colors cursor-pointer"
            >
              <span className="truncate max-w-[116px]">{displayTimeframeLabel}</span>
              <ChevronDown
                className={cn(
                  "h-3.5 w-3.5 text-[#0E4D41] shrink-0 transition-transform",
                  isDropdownOpen && "rotate-180"
                )}
              />
            </button>

            {isDropdownOpen && (
              <div className="absolute right-0 md:right-auto md:left-0 top-full mt-1 w-40 bg-white rounded-xl shadow-xl border border-slate-100 p-1 z-50 animate-in fade-in max-h-56 overflow-y-auto">
                {PRESET_TIMEFRAMES.map((opt) => (
                  <button
                    key={opt}
                    type="button"
                    onClick={() => {
                      if (opt === "Custom Range") {
                        setIsCustomRangeOpen(true);
                      } else {
                        setTimeframe(opt);
                        setAppliedCustomLabel(null);
                      }
                      setIsDropdownOpen(false);
                    }}
                    className={cn(
                      "w-full text-left px-2.5 py-1.5 rounded-lg text-xs font-medium cursor-pointer transition-colors",
                      timeframe === opt
                        ? "bg-[#EFF6EA] text-[#0E4D41] font-bold"
                        : "text-[#203430] hover:bg-slate-50"
                    )}
                  >
                    {opt}
                  </button>
                ))}
              </div>
            )}
          </div>
        </div>

        {/* Interactive Legend (Vertical at bottom-left on md+, single compact row on mobile) */}
        <div className="flex flex-row flex-wrap md:flex-col items-center md:items-start gap-x-4 gap-y-1.5 md:gap-2">
          <button
            type="button"
            onClick={() =>
              setHighlightCategory((prev) => (prev === "Present" ? null : "Present"))
            }
            title="Click to highlight Present attendance across chart"
            className={cn(
              "flex items-center gap-2 cursor-pointer transition-all rounded-md px-1.5 py-0.5 -mx-1.5 select-none border-none bg-transparent",
              highlightCategory === "Present" && "bg-[#E4F2D3]/70 ring-1 ring-[#0E4D41]/20 font-bold"
            )}
          >
            <span className="h-2.5 w-2.5 rounded-full bg-[#E4F2D3] shrink-0 border border-[#C6D9B2]" />
            <span className="text-[11.5px] font-medium text-[#4B5855] whitespace-nowrap">Present</span>
          </button>

          <button
            type="button"
            onClick={() =>
              setHighlightCategory((prev) => (prev === "On Leave" ? null : "On Leave"))
            }
            title="Click to highlight On Leave attendance across chart"
            className={cn(
              "flex items-center gap-2 cursor-pointer transition-all rounded-md px-1.5 py-0.5 -mx-1.5 select-none border-none bg-transparent",
              highlightCategory === "On Leave" && "bg-[#35BFA3]/20 ring-1 ring-[#35BFA3] font-bold"
            )}
          >
            <span className="h-2.5 w-2.5 rounded-full bg-[#35BFA3] shrink-0" />
            <span className="text-[11.5px] font-medium text-[#4B5855] whitespace-nowrap">On Leave</span>
          </button>

          <button
            type="button"
            onClick={() =>
              setHighlightCategory((prev) => (prev === "Absent" ? null : "Absent"))
            }
            title="Click to highlight Absent attendance across chart"
            className={cn(
              "flex items-center gap-2 cursor-pointer transition-all rounded-md px-1.5 py-0.5 -mx-1.5 select-none border-none bg-transparent",
              highlightCategory === "Absent" && "bg-[#0E4D41]/15 ring-1 ring-[#0E4D41] font-bold"
            )}
          >
            <span className="h-2.5 w-2.5 rounded-full bg-[#0E4D41] shrink-0" />
            <span className="text-[11.5px] font-medium text-[#4B5855] whitespace-nowrap">Absent</span>
          </button>
        </div>
      </div>

      {/* Right Area: Y-Axis + Separated Rounded Stacked Bars + X-Axis Labels */}
      <div className="flex-1 min-w-0 flex items-stretch gap-2.5 relative">
        {totalRecordsInView === 0 ? (
          <div className="flex-1 min-h-[168px] flex flex-col items-center justify-center text-center p-3 rounded-xl bg-[#F7F9F8] border border-dashed border-[#DCE2E0]">
            <p className="text-[11.5px] font-medium text-[#63716E]">
              No attendance data for this period.
            </p>
            <button
              type="button"
              onClick={() => {
                setTimeframe("Last 6 Months");
                setAppliedCustomLabel(null);
              }}
              className="mt-2 px-3 py-1 rounded-lg bg-[#E4F2D3] border border-[#D4E6BE] hover:bg-[#d8e8c5] text-[#0E4D41] text-[11px] font-semibold cursor-pointer transition-colors"
            >
              Switch to Last 6 Months
            </button>
          </div>
        ) : (
          <>
            {/* Y-Axis Labels aligned to the 148px plot height */}
            <div className="flex flex-col justify-between h-[148px] text-[10.5px] font-medium text-[#63716E] tabular-nums leading-none select-none shrink-0 text-right">
              <span>100%</span>
              <span>75%</span>
              <span>50%</span>
              <span>25%</span>
              <span>0%</span>
            </div>

            {/* Plot Area with Subtle Horizontal Gridlines + Segmented Bars + Month Labels */}
            <div className="flex-1 min-w-0 flex flex-col justify-between">
              <div className="relative h-[148px] w-full">
                {/* Subtle horizontal percentage gridlines */}
                <div className="absolute inset-0 flex flex-col justify-between pointer-events-none">
                  <div className="w-full border-t border-dashed border-[#EEF1EF]" />
                  <div className="w-full border-t border-dashed border-[#EEF1EF]" />
                  <div className="w-full border-t border-dashed border-[#EEF1EF]" />
                  <div className="w-full border-t border-dashed border-[#EEF1EF]" />
                  <div className="w-full border-t border-[#E2E7E5]" />
                </div>

                {/* Evenly spaced bar columns */}
                <div className="relative z-10 h-full w-full flex items-end justify-around gap-1 sm:gap-1.5 px-0.5">
                  {buckets.map((col, idx) => {
                    const isSelected = activeFilter && activeFilter.periodLabel === col.label;
                    const hasData = col.total > 0;

                    return (
                      <div
                        key={col.key || idx}
                        className="flex-1 min-w-[14px] max-w-[36px] h-full flex items-end justify-center group relative"
                        onMouseEnter={(e) => {
                          const rect = e.currentTarget.getBoundingClientRect();
                          setHoveredBucket(col);
                          setHoveredCoords({ x: rect.left + rect.width / 2, y: rect.top });
                        }}
                        onMouseLeave={() => {
                          setHoveredBucket(null);
                          setHoveredCoords(null);
                        }}
                      >
                        <div
                          className={cn(
                            "w-full h-full flex flex-col justify-end gap-[3px] relative cursor-pointer transition-all rounded-[6px]",
                            isSelected && "ring-2 ring-[#35BFA3] ring-offset-2"
                          )}
                          tabIndex={0}
                          role="button"
                          aria-label={`${col.label} attendance stats`}
                          onClick={() => handleBarClick(col)}
                          onKeyDown={(e) => {
                            if (e.key === "Enter" || e.key === " ") {
                              e.preventDefault();
                              handleBarClick(col);
                            }
                          }}
                        >
                          {hasData ? (
                            <>
                              {/* Top Segment: Absent (Dark Green #0E4D41) */}
                              {col.absentCount > 0 && (
                                <div
                                  style={{ flexGrow: Math.max(col.absentPct, 1), flexBasis: 0 }}
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    handleBarClick(col, "Absent");
                                  }}
                                  className={cn(
                                    "w-full min-h-[7px] rounded-[5px] bg-[#0E4D41] transition-all hover:brightness-110",
                                    highlightCategory && highlightCategory !== "Absent" && "opacity-25"
                                  )}
                                  title={`${col.label}: Absent ${col.absentCount} (${col.absentPct}%) — click to filter`}
                                />
                              )}

                              {/* Middle Segment: On Leave (Teal #35BFA3) */}
                              {col.leaveCount > 0 && (
                                <div
                                  style={{ flexGrow: Math.max(col.leavePct, 1), flexBasis: 0 }}
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    handleBarClick(col, "On Leave");
                                  }}
                                  className={cn(
                                    "w-full min-h-[7px] rounded-[5px] bg-[#35BFA3] transition-all hover:brightness-110",
                                    highlightCategory && highlightCategory !== "On Leave" && "opacity-25"
                                  )}
                                  title={`${col.label}: On Leave ${col.leaveCount} (${col.leavePct}%) — click to filter`}
                                />
                              )}

                              {/* Bottom Segment: Present (Light Green #E4F2D3) */}
                              {col.presentCount > 0 && (
                                <div
                                  style={{ flexGrow: Math.max(col.presentPct, 1), flexBasis: 0 }}
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    handleBarClick(col, "Present");
                                  }}
                                  className={cn(
                                    "w-full min-h-[7px] rounded-[5px] bg-[#E4F2D3] border border-[#D4E6BE]/70 transition-all hover:brightness-95",
                                    highlightCategory && highlightCategory !== "Present" && "opacity-25"
                                  )}
                                  title={`${col.label}: Present ${col.presentCount} (${col.presentPct}%) — click to filter`}
                                />
                              )}
                            </>
                          ) : (
                            <div
                              className="w-full h-1.5 rounded-[4px] bg-[#E8ECEA] group-hover:bg-[#D5DCD9] transition-colors"
                              title={`${col.label}: No records logged`}
                            />
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>

              {/* X-Axis Bucket Labels aligned under each bar */}
              <div className="w-full flex items-center justify-around gap-1 sm:gap-1.5 px-0.5 pt-2">
                {buckets.map((col, idx) => {
                  const isSelected = activeFilter && activeFilter.periodLabel === col.label;
                  return (
                    <span
                      key={col.key || idx}
                      className={cn(
                        "flex-1 min-w-[14px] max-w-[36px] text-[10px] xl:text-[10.5px] text-[#63716E] font-medium leading-none whitespace-nowrap flex justify-center",
                        isSelected && "font-bold text-[#0E4D41]"
                      )}
                    >
                      {col.label}
                    </span>
                  );
                })}
              </div>
            </div>
          </>
        )}
      </div>

      {/* Hover Tooltip (Safe Viewport Collision Containment) */}
      {hoveredBucket && hoveredCoords && (
          <div
            style={{
              position: "fixed",
              left: `${Math.min(window.innerWidth - 180, Math.max(12, hoveredCoords.x - 85))}px`,
              top: `${Math.max(12, hoveredCoords.y - 105)}px`,
              zIndex: 9999,
            }}
            className="w-44 bg-white rounded-xl border border-slate-100 shadow-xl p-2.5 text-xs text-[#203430] pointer-events-none animate-in fade-in zoom-in-95 duration-75"
          >
            <div className="flex items-center justify-between pb-1.5 mb-1.5 border-b border-slate-100">
              <span className="font-bold text-xs text-[#203430]">
                {hoveredBucket.label}
              </span>
              <span className="text-[10px] text-[#63716E]">
                {hoveredBucket.total} Total
              </span>
            </div>

            <div className="space-y-1 text-[11px]">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-1.5">
                  <div className="h-2 w-2 rounded-full bg-[#E4F2D3] border border-slate-300" />
                  <span>Present</span>
                </div>
                <span className="font-semibold text-[#0E4D41]">
                  {hoveredBucket.presentCount} ({hoveredBucket.presentPct}%)
                </span>
              </div>

              <div className="flex items-center justify-between">
                <div className="flex items-center gap-1.5">
                  <div className="h-2 w-2 rounded-full bg-[#35BFA3]" />
                  <span>On Leave</span>
                </div>
                <span className="font-semibold text-[#0E4D41]">
                  {hoveredBucket.leaveCount} ({hoveredBucket.leavePct}%)
                </span>
              </div>

              <div className="flex items-center justify-between">
                <div className="flex items-center gap-1.5">
                  <div className="h-2 w-2 rounded-full bg-[#0E4D41]" />
                  <span>Absent</span>
                </div>
                <span className="font-semibold text-[#0E4D41]">
                  {hoveredBucket.absentCount} ({hoveredBucket.absentPct}%)
                </span>
              </div>
            </div>
          </div>
        )}

      {/* =========================================================================
          CUSTOM DATE RANGE POPOVER (MATCHING TEAMHUB DESIGN & NEVER CLIPPING)
          ========================================================================= */}
      {isCustomRangeOpen && (
        <div
          role="dialog"
          aria-modal="true"
          className="fixed inset-0 z-50 bg-black/40 backdrop-blur-xs flex items-center justify-center p-4 animate-in fade-in"
        >
          <div className="bg-white rounded-2xl border border-slate-100 shadow-2xl w-full max-w-[360px] p-5 text-left text-xs">
            <div className="flex items-center justify-between pb-3 mb-3 border-b border-slate-100">
              <div>
                <h4 className="font-display font-bold text-sm text-[#203430]">Custom Date Range</h4>
                <p className="text-[11px] text-[#63716E] mt-0.5">
                  Select start and end dates for overview chart
                </p>
              </div>
              <button
                type="button"
                onClick={() => setIsCustomRangeOpen(false)}
                className="p-1 rounded-lg hover:bg-slate-100 text-slate-400 hover:text-slate-600 cursor-pointer"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            {customRangeError && (
              <div className="mb-3 p-2 rounded-xl bg-amber-50 border border-amber-200 text-amber-800 text-xs flex items-center gap-1.5">
                <AlertCircle className="h-4 w-4 shrink-0 text-amber-600" />
                <span>{customRangeError}</span>
              </div>
            )}

            <form onSubmit={handleApplyCustomRange} className="space-y-3.5">
              {/* Start Date Field */}
              <div>
                <label className="font-bold text-[#63716E] block mb-1">
                  Start Date <span className="text-[#0E4D41]">*</span>
                </label>
                <button
                  ref={startTriggerRef}
                  type="button"
                  onClick={() => {
                    setIsStartCalendarOpen(true);
                    setIsEndCalendarOpen(false);
                  }}
                  className="w-full h-9 px-3 rounded-xl border border-[#DCE2E0] focus:border-[#0E4D41] bg-white flex items-center justify-between text-xs text-[#203430] cursor-pointer"
                >
                  <span className="tabular-nums">{customStart}</span>
                  <Calendar className="h-4 w-4 text-[#0E4D41]" />
                </button>
                <TeamHubCalendarPopover
                  isOpen={isStartCalendarOpen}
                  onClose={() => setIsStartCalendarOpen(false)}
                  selectedDate={customStart}
                  onSelectDate={(d) => {
                    setCustomStart(d);
                    if (customRangeError) setCustomRangeError(null);
                  }}
                  triggerRef={startTriggerRef}
                />
              </div>

              {/* End Date Field */}
              <div>
                <label className="font-bold text-[#63716E] block mb-1">
                  End Date <span className="text-[#0E4D41]">*</span>
                </label>
                <button
                  ref={endTriggerRef}
                  type="button"
                  onClick={() => {
                    setIsEndCalendarOpen(true);
                    setIsStartCalendarOpen(false);
                  }}
                  className="w-full h-9 px-3 rounded-xl border border-[#DCE2E0] focus:border-[#0E4D41] bg-white flex items-center justify-between text-xs text-[#203430] cursor-pointer"
                >
                  <span className="tabular-nums">{customEnd}</span>
                  <Calendar className="h-4 w-4 text-[#0E4D41]" />
                </button>
                <TeamHubCalendarPopover
                  isOpen={isEndCalendarOpen}
                  onClose={() => setIsEndCalendarOpen(false)}
                  selectedDate={customEnd}
                  onSelectDate={(d) => {
                    setCustomEnd(d);
                    if (customRangeError) setCustomRangeError(null);
                  }}
                  triggerRef={endTriggerRef}
                />
              </div>

              {/* Modal Actions */}
              <div className="flex items-center justify-end gap-2 pt-3 border-t border-slate-100">
                <button
                  type="button"
                  onClick={() => setIsCustomRangeOpen(false)}
                  className="px-3 py-1.5 rounded-xl border border-[#DCE2E0] bg-white hover:bg-[#F7F9F8] text-xs text-[#203430] font-semibold cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="px-4 py-1.5 rounded-xl bg-[#0E4D41] hover:bg-[#0B3C32] text-white text-xs font-bold cursor-pointer transition-colors shadow-2xs"
                >
                  Apply Range
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
