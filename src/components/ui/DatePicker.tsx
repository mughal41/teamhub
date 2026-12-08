import * as React from "react";
import { createPortal } from "react-dom";
import {
  ChevronLeft,
  ChevronRight,
  ChevronDown,
  Calendar as CalendarIcon,
  Check,
  Clock,
} from "lucide-react";
import { cn } from "@/src/lib/utils";

const MONTH_NAMES = [
  "January", "February", "March", "April", "May", "June",
  "July", "August", "September", "October", "November", "December"
];

const MONTH_SHORT = [
  "Jan", "Feb", "Mar", "Apr", "May", "Jun",
  "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"
];

const PRESET_HINTS: Record<string, string> = {
  "This Week": "Jun 15 – Jun 21",
  "Last Week": "Jun 8 – Jun 14",
  "Last 7 Days": "Jun 13 – Jun 19",
  "This Month": "Jun 1 – Jun 30, 2035",
  "Last Month": "May 1 – May 31, 2035",
  "Last 30 Days": "May 21 – Jun 19",
  "Last 6 Months": "Jan – Jun 2035",
  "This Year": "Jan – Dec 2035",
  "All Time": "Complete history",
};

export interface TeamHubDatePickerProps {
  mode?: "month" | "date" | "hybrid";
  year?: number;
  month?: number; // 0-11
  day?: number; // 1-31
  label?: string;
  presets?: string[];
  onChange?: (val: { year: number; month: number; day: number; label: string }) => void;
  onPresetSelect?: (preset: string) => void;
  customActionLabel?: string;
  onCustomAction?: () => void;
  buttonClassName?: string;
  align?: "left" | "right";
  icon?: boolean;
  /** Opt-in enhancements for Onboarding 2.1 (100% backward compatible) */
  enableYearSelect?: boolean;
  valueISO?: string;
  onChangeISO?: (iso: string) => void;
  placeholder?: string;
  ariaLabel?: string;
  minYear?: number;
  maxYear?: number;
  fullWidth?: boolean;
}

function parseISOParts(iso?: string): { year: number; month: number; day: number } | null {
  if (!iso) return null;
  const m = String(iso).trim().match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (!m) return null;
  const y = Number(m[1]);
  const mo = Number(m[2]) - 1;
  const d = Number(m[3]);
  if (!Number.isFinite(y) || mo < 0 || mo > 11 || d < 1 || d > 31) return null;
  return { year: y, month: mo, day: d };
}

function toISO(year: number, month: number, day: number): string {
  return `${year}-${String(month + 1).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
}

export function TeamHubDatePicker({
  mode = "date",
  year: initialYear = 2035,
  month: initialMonth = 5, // June = 5
  day: initialDay = 19,
  label,
  presets = ["This Week", "This Month", "Last Month", "All Time"],
  onChange,
  onPresetSelect,
  customActionLabel,
  onCustomAction,
  buttonClassName,
  align = "right",
  icon = true,
  enableYearSelect = false,
  valueISO,
  onChangeISO,
  placeholder,
  ariaLabel,
  minYear = 1940,
  maxYear = 2050,
  fullWidth = false,
}: TeamHubDatePickerProps) {
  const triggerRef = React.useRef<HTMLButtonElement>(null);
  const popoverRef = React.useRef<HTMLDivElement>(null);
  const [popoverPos, setPopoverPos] = React.useState<{ top: number; left: number }>({
    top: 0,
    left: 0,
  });

  const parsedValueISO = React.useMemo(() => parseISOParts(valueISO), [valueISO]);

  const [isOpen, setIsOpen] = React.useState(false);
  const [view, setView] = React.useState<"presets" | "year" | "month" | "date">(
    mode === "hybrid" ? "presets" : mode === "month" ? "month" : "date"
  );

  const [year, setYear] = React.useState(parsedValueISO?.year ?? initialYear);
  const [month, setMonth] = React.useState(parsedValueISO?.month ?? initialMonth);
  const [day, setDay] = React.useState(parsedValueISO?.day ?? initialDay);
  const [yearGridStart, setYearGridStart] = React.useState(() => {
    const base = parsedValueISO?.year ?? initialYear;
    return Math.floor(base / 12) * 12;
  });
  const [activePreset, setActivePreset] = React.useState<string | null>(
    label && presets.includes(label) ? label : null
  );

  React.useEffect(() => {
    if (parsedValueISO) {
      setYear(parsedValueISO.year);
      setMonth(parsedValueISO.month);
      setDay(parsedValueISO.day);
      setYearGridStart(Math.floor(parsedValueISO.year / 12) * 12);
    } else if (valueISO === undefined) {
      setYear(initialYear);
      setMonth(initialMonth);
      setDay(initialDay);
    }
  }, [parsedValueISO, valueISO, initialYear, initialMonth, initialDay]);

  React.useEffect(() => {
    if (label !== undefined) {
      setActivePreset(presets.includes(label) ? label : null);
    }
  }, [label, presets]);

  const closeAndRestoreFocus = React.useCallback(() => {
    setIsOpen(false);
    requestAnimationFrame(() => triggerRef.current?.focus());
  }, []);

  const updatePopoverPosition = React.useCallback(() => {
    if (!triggerRef.current) return;
    const rect = triggerRef.current.getBoundingClientRect();
    const popoverW = Math.min(view === "presets" ? 252 : 256, window.innerWidth - 24);
    const popoverH = view === "date" ? 326 : view === "year" ? 240 : view === "month" ? 225 : 280;
    const margin = 12;

    const spaceBelow = window.innerHeight - rect.bottom;
    const spaceAbove = rect.top;
    const openAbove = spaceBelow < popoverH && spaceAbove > spaceBelow;
    const top = openAbove
      ? Math.max(margin, rect.top - popoverH - 6)
      : Math.min(window.innerHeight - popoverH - margin, rect.bottom + 6);

    let left = align === "right" ? rect.right - popoverW : rect.left;
    if (left + popoverW > window.innerWidth - margin) {
      left = Math.max(margin, window.innerWidth - popoverW - margin);
    } else if (left < margin) {
      left = margin;
    }

    setPopoverPos({ top: Math.round(top), left: Math.round(left) });
  }, [align, view]);

  React.useEffect(() => {
    if (!isOpen) return;
    updatePopoverPosition();
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.preventDefault();
        closeAndRestoreFocus();
      }
    };
    window.addEventListener("scroll", updatePopoverPosition, true);
    window.addEventListener("resize", updatePopoverPosition);
    window.addEventListener("keydown", onKeyDown);
    return () => {
      window.removeEventListener("scroll", updatePopoverPosition, true);
      window.removeEventListener("resize", updatePopoverPosition);
      window.removeEventListener("keydown", onKeyDown);
    };
  }, [isOpen, updatePopoverPosition, closeAndRestoreFocus]);

  // Days in month calculation
  const daysInMonth = React.useMemo(() => {
    return new Date(year, month + 1, 0).getDate();
  }, [year, month]);

  // Get starting day of week for current month (0 = Sun, 1 = Mon...)
  const startDayOfWeek = React.useMemo(() => {
    return new Date(year, month, 1).getDay();
  }, [year, month]);

  const currentHighlight = label ?? activePreset;

  const isEmptyISO = valueISO !== undefined && !parsedValueISO;

  const displayLabel =
    label ||
    (activePreset
      ? activePreset
      : isEmptyISO && placeholder
        ? placeholder
        : mode === "month"
          ? `${MONTH_NAMES[month]} ${year}`
          : `${day} ${MONTH_SHORT[month]} ${year}`);

  const handleToggleOpen = () => {
    setIsOpen((prev) => {
      const next = !prev;
      if (next) {
        if (mode === "hybrid") setView("presets");
        else if (mode === "month") setView("month");
        else setView("date");
      }
      return next;
    });
  };

  const handleSelectDay = (selectedDay: number) => {
    setDay(selectedDay);
    setActivePreset(null);
    const dateLabel = `${selectedDay} ${MONTH_SHORT[month]} ${year}`;
    if (onChange) {
      onChange({ year, month, day: selectedDay, label: dateLabel });
    }
    if (onChangeISO) {
      onChangeISO(toISO(year, month, selectedDay));
    }
    setIsOpen(false);
  };

  const handleSelectMonth = (selectedMonth: number) => {
    setMonth(selectedMonth);
    setActivePreset(null);
    const monthLabel = `${MONTH_NAMES[selectedMonth]} ${year}`;
    if (mode === "month") {
      if (onChange) {
        onChange({ year, month: selectedMonth, day: 1, label: monthLabel });
      }
      if (onChangeISO) {
        onChangeISO(toISO(year, selectedMonth, 1));
      }
      setIsOpen(false);
    } else {
      setView("date");
    }
  };

  const handleSelectYear = (selectedYear: number) => {
    setYear(selectedYear);
    setYearGridStart(Math.floor(selectedYear / 12) * 12);
    setView("month");
  };

  const handlePrevMonth = (e: React.MouseEvent) => {
    e.stopPropagation();
    if (month === 0) {
      setMonth(11);
      setYear((y) => Math.max(minYear, y - 1));
    } else {
      setMonth((m) => m - 1);
    }
  };

  const handleNextMonth = (e: React.MouseEvent) => {
    e.stopPropagation();
    if (month === 11) {
      setMonth(0);
      setYear((y) => Math.min(maxYear, y + 1));
    } else {
      setMonth((m) => m + 1);
    }
  };

  const isFullWidth = fullWidth || Boolean(buttonClassName?.includes("w-full"));

  return (
    <div
      className={cn(
        "relative inline-block text-left",
        isFullWidth ? "w-full" : "w-full sm:w-auto"
      )}
    >
      <button
        ref={triggerRef}
        type="button"
        onClick={handleToggleOpen}
        aria-expanded={isOpen}
        aria-label={ariaLabel}
        className={cn(
          "flex items-center justify-between gap-1.5 bg-white hover:bg-[#FAFBFB] hover:border-[#0E4D41]/45 text-[#203430] text-[12px] font-semibold px-3 py-1.5 rounded-[8px] border border-[#DCE2E0] cursor-pointer transition-colors shadow-none outline-none whitespace-nowrap focus-visible:border-[#0E4D41] focus-visible:ring-2 focus-visible:ring-[#0E4D41]/15",
          isEmptyISO && "text-[#63716E] font-medium",
          isOpen && "border-[#0E4D41] ring-2 ring-[#0E4D41]/12 bg-white",
          buttonClassName
        )}
      >
        <span className="flex items-center gap-1.5 min-w-0">
          {icon && <CalendarIcon className="h-3.5 w-3.5 text-[#63716E] shrink-0" />}
          <span className="truncate tabular-nums">{displayLabel}</span>
        </span>
        <ChevronDown
          className={cn(
            "h-3.5 w-3.5 ml-0.5 text-[#63716E] shrink-0 transition-transform duration-150",
            isOpen && "rotate-180 text-[#0E4D41]"
          )}
        />
      </button>

      {isOpen &&
        typeof document !== "undefined" &&
        createPortal(
          <div className="fixed inset-0 z-[1200]">
            <div
              className="fixed inset-0"
              onClick={closeAndRestoreFocus}
            />
            <div
              ref={popoverRef}
              role="dialog"
              aria-modal="true"
              aria-label={ariaLabel || "Choose date"}
              style={{
                top: popoverPos.top,
                left: popoverPos.left,
                maxWidth: "calc(100vw - 24px)",
              }}
              onClick={(e) => e.stopPropagation()}
              className={cn(
                "animate-popover-in fixed z-[1201] bg-white rounded-2xl shadow-2xl border border-[#EBECEB] text-left overflow-hidden",
                view === "presets" ? "w-[252px] p-2" : "w-64 p-2.5 sm:p-3"
              )}
            >
            {/* Hybrid Mode Presets View */}
            {mode === "hybrid" && view === "presets" && (
              <div>
                <div className="flex items-center justify-between px-2.5 py-1.5 mb-1 border-b border-[#F2F3F2]">
                  <div className="flex items-center gap-1.5">
                    <Clock className="h-3.5 w-3.5 text-[#35BFA3]" />
                    <span className="text-[11px] font-bold text-[#203430] tracking-[-0.01em]">
                      Select Timeframe
                    </span>
                  </div>
                  <span className="text-[10px] font-medium text-[#63716E] tabular-nums">
                    Jun 2035
                  </span>
                </div>

                <div className="space-y-0.5">
                  {presets.map((p) => {
                    const isSelected = currentHighlight === p;
                    const hint = PRESET_HINTS[p];
                    return (
                      <button
                        key={p}
                        type="button"
                        onClick={() => {
                          setActivePreset(p);
                          if (onPresetSelect) onPresetSelect(p);
                          if (onChange) onChange({ year, month, day, label: p });
                          setIsOpen(false);
                        }}
                        className={cn(
                          "w-full text-left px-2.5 py-2 rounded-xl cursor-pointer border-none transition-colors flex items-center justify-between gap-2",
                          isSelected
                            ? "bg-[#F2F4F3] text-[#0E4D41]"
                            : "bg-transparent text-[#203430] hover:bg-[#F7F9F8]"
                        )}
                      >
                        <div className="min-w-0">
                          <p
                            className={cn(
                              "text-[12px] leading-tight truncate",
                              isSelected ? "font-bold text-[#0E4D41]" : "font-semibold text-[#203430]"
                            )}
                          >
                            {p}
                          </p>
                          {hint && (
                            <p
                              className={cn(
                                "text-[10px] leading-tight mt-0.5 tabular-nums truncate",
                                isSelected ? "text-[#0E4D41]/75 font-medium" : "text-[#63716E]"
                              )}
                            >
                              {hint}
                            </p>
                          )}
                        </div>
                        {isSelected && (
                          <Check className="h-3.5 w-3.5 text-[#0E4D41] shrink-0" />
                        )}
                      </button>
                    );
                  })}
                </div>

                <div className="border-t border-[#EBECEB] mt-2 pt-2">
                  <button
                    type="button"
                    onClick={() => {
                      if (onCustomAction) {
                        setIsOpen(false);
                        onCustomAction();
                      } else {
                        setView("date");
                      }
                    }}
                    className="w-full text-left px-2.5 py-2 rounded-xl text-[11.5px] font-semibold text-[#203430] bg-[#F7F7F7] hover:bg-[#F2F4F3] cursor-pointer border-none transition-colors flex items-center justify-between gap-2"
                  >
                    <span className="flex items-center gap-2">
                      <CalendarIcon className="h-3.5 w-3.5 text-[#0E4D41] shrink-0" />
                      <span>{customActionLabel || "Pick Specific Date"}</span>
                    </span>
                    <ChevronRight className="h-3.5 w-3.5 text-[#63716E] shrink-0" />
                  </button>
                </div>
              </div>
            )}

            {/* Decade / Year Selection Grid View */}
            {view === "year" && (
              <div>
                <div className="flex items-center justify-between pb-2 mb-2 border-b border-[#E5E6E6]">
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      setYearGridStart((s) => Math.max(minYear, s - 12));
                    }}
                    disabled={yearGridStart <= minYear}
                    className="p-1 rounded-lg hover:bg-slate-100 text-[#203430] border-none bg-transparent cursor-pointer transition-colors disabled:opacity-40"
                    aria-label="Previous 12 years"
                  >
                    <ChevronLeft className="h-4 w-4" />
                  </button>
                  <span className="text-[12.5px] font-bold text-[#203430] tabular-nums">
                    {Math.max(minYear, yearGridStart)} – {Math.min(maxYear, yearGridStart + 11)}
                  </span>
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      setYearGridStart((s) => Math.min(maxYear - 11, s + 12));
                    }}
                    disabled={yearGridStart + 11 >= maxYear}
                    className="p-1 rounded-lg hover:bg-slate-100 text-[#203430] border-none bg-transparent cursor-pointer transition-colors disabled:opacity-40"
                    aria-label="Next 12 years"
                  >
                    <ChevronRight className="h-4 w-4" />
                  </button>
                </div>

                <div className="grid grid-cols-3 gap-1.5">
                  {Array.from({ length: 12 }, (_, idx) => yearGridStart + idx)
                    .filter((y) => y >= minYear && y <= maxYear)
                    .map((yOpt) => (
                      <button
                        key={yOpt}
                        type="button"
                        onClick={() => handleSelectYear(yOpt)}
                        className={cn(
                          "py-1.5 px-2 rounded-lg text-xs font-semibold cursor-pointer border-none transition-all text-center tabular-nums",
                          year === yOpt
                            ? "bg-[#0E4D41] text-white font-bold shadow-xs"
                            : "bg-[#F7F7F7] text-[#203430] hover:bg-[#EBECEB]"
                        )}
                      >
                        {yOpt}
                      </button>
                    ))}
                </div>

                <div className="border-t border-[#E5E6E6] mt-2 pt-2">
                  <button
                    type="button"
                    onClick={() => setView("date")}
                    className="text-[11px] font-semibold text-[#0E4D41] hover:underline bg-transparent border-none cursor-pointer flex items-center gap-1"
                  >
                    <ChevronLeft className="h-3 w-3" />
                    Back to Calendar
                  </button>
                </div>
              </div>
            )}

            {/* Month & Year Selection View */}
            {view === "month" && (
              <div>
                {/* Year Header */}
                <div className="flex items-center justify-between pb-2 mb-2 border-b border-[#E5E6E6]">
                  <button
                    type="button"
                    onClick={(e) => { e.stopPropagation(); setYear((y) => Math.max(minYear, y - 1)); }}
                    className="p-1 rounded-lg hover:bg-slate-100 text-[#203430] border-none bg-transparent cursor-pointer transition-colors"
                    title="Previous Year"
                    aria-label="Previous Year"
                  >
                    <ChevronLeft className="h-4 w-4" />
                  </button>
                  {enableYearSelect ? (
                    <button
                      type="button"
                      onClick={() => {
                        setYearGridStart(Math.floor(year / 12) * 12);
                        setView("year");
                      }}
                      className="text-[13px] font-bold text-[#203430] hover:text-[#0E4D41] cursor-pointer bg-transparent border-none tabular-nums"
                      aria-label={`Select year (${year})`}
                    >
                      {year} ▾
                    </button>
                  ) : (
                    <span className="text-[13px] font-bold text-[#203430] tabular-nums">{year}</span>
                  )}
                  <button
                    type="button"
                    onClick={(e) => { e.stopPropagation(); setYear((y) => Math.min(maxYear, y + 1)); }}
                    className="p-1 rounded-lg hover:bg-slate-100 text-[#203430] border-none bg-transparent cursor-pointer transition-colors"
                    title="Next Year"
                    aria-label="Next Year"
                  >
                    <ChevronRight className="h-4 w-4" />
                  </button>
                </div>

                {/* 12 Months Grid */}
                <div className="grid grid-cols-3 gap-1.5">
                  {MONTH_NAMES.map((mName, mIdx) => (
                    <button
                      key={mName}
                      type="button"
                      onClick={() => handleSelectMonth(mIdx)}
                      className={cn(
                        "py-1.5 px-2 rounded-lg text-xs font-semibold cursor-pointer border-none transition-all text-center",
                        month === mIdx
                          ? "bg-[#0E4D41] text-white font-bold shadow-xs"
                          : "bg-[#F7F7F7] text-[#203430] hover:bg-[#EBECEB]"
                      )}
                    >
                      {mName.slice(0, 3)}
                    </button>
                  ))}
                </div>

                {mode === "hybrid" && (
                  <div className="border-t border-[#E5E6E6] mt-2 pt-2">
                    <button
                      type="button"
                      onClick={() => setView("presets")}
                      className="text-[11px] font-semibold text-[#0E4D41] hover:underline bg-transparent border-none cursor-pointer flex items-center gap-1"
                    >
                      <ChevronLeft className="h-3 w-3" />
                      Back to Timeframes
                    </button>
                  </div>
                )}
              </div>
            )}

            {/* Full Date Selection View (Year + Month + Day) */}
            {view === "date" && (
              <div>
                {/* Year Navigator */}
                <div className="flex items-center justify-between pb-1.5 mb-1.5 border-b border-[#E5E6E6]">
                  <button
                    type="button"
                    onClick={(e) => { e.stopPropagation(); setYear((y) => Math.max(minYear, y - 1)); }}
                    className="p-1 rounded-lg hover:bg-slate-100 text-[#203430] border-none bg-transparent cursor-pointer transition-colors"
                    title="Previous Year"
                    aria-label="Previous Year"
                  >
                    <ChevronLeft className="h-3.5 w-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      if (enableYearSelect) {
                        setYearGridStart(Math.floor(year / 12) * 12);
                        setView("year");
                      } else {
                        setView("month");
                      }
                    }}
                    className="text-[13px] font-bold text-[#203430] hover:text-[#35BFA3] cursor-pointer bg-transparent border-none transition-colors tabular-nums"
                    aria-label={enableYearSelect ? `Choose year (${year})` : `Choose month (${year})`}
                  >
                    {year}{enableYearSelect ? " ▾" : ""}
                  </button>
                  <button
                    type="button"
                    onClick={(e) => { e.stopPropagation(); setYear((y) => Math.min(maxYear, y + 1)); }}
                    className="p-1 rounded-lg hover:bg-slate-100 text-[#203430] border-none bg-transparent cursor-pointer transition-colors"
                    title="Next Year"
                    aria-label="Next Year"
                  >
                    <ChevronRight className="h-3.5 w-3.5" />
                  </button>
                </div>

                {/* Month Navigator */}
                <div className="flex items-center justify-between pb-2 mb-2 border-b border-[#E5E6E6]">
                  <button
                    type="button"
                    onClick={handlePrevMonth}
                    className="p-1 rounded-lg hover:bg-slate-100 text-[#203430] border-none bg-transparent cursor-pointer transition-colors"
                    aria-label="Previous Month"
                  >
                    <ChevronLeft className="h-3.5 w-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={() => setView("month")}
                    className="text-[12px] font-semibold text-[#0E4D41] hover:underline cursor-pointer bg-transparent border-none"
                  >
                    {MONTH_NAMES[month]}
                  </button>
                  <button
                    type="button"
                    onClick={handleNextMonth}
                    className="p-1 rounded-lg hover:bg-slate-100 text-[#203430] border-none bg-transparent cursor-pointer transition-colors"
                    aria-label="Next Month"
                  >
                    <ChevronRight className="h-3.5 w-3.5" />
                  </button>
                </div>

                {/* Days Grid (7 Columns) */}
                <div className="grid grid-cols-7 gap-1 text-center text-[10px] font-bold text-[#63716E] mb-1">
                  <span>S</span><span>M</span><span>T</span><span>W</span><span>T</span><span>F</span><span>S</span>
                </div>

                <div className="grid grid-cols-7 gap-1">
                  {/* Empty cells before month start day */}
                  {Array.from({ length: startDayOfWeek }).map((_, i) => (
                    <div key={`empty-${i}`} className="h-6 w-6" />
                  ))}

                  {/* Day buttons */}
                  {Array.from({ length: daysInMonth }, (_, i) => i + 1).map((d) => {
                    const isOpToday = year === 2035 && month === 5 && d === 20;
                    const isSelected = day === d && !isEmptyISO;
                    return (
                      <button
                        key={d}
                        type="button"
                        onClick={() => handleSelectDay(d)}
                        className={cn(
                          "relative h-6 w-6 mx-auto rounded-full text-[11px] font-semibold flex items-center justify-center cursor-pointer border-none transition-all tabular-nums outline-none focus-visible:ring-2 focus-visible:ring-[#0E4D41]/35",
                          isSelected
                            ? "bg-[#0E4D41] text-white font-bold ring-2 ring-[#0E4D41]/20 shadow-xs"
                            : isOpToday
                              ? "text-[#0E4D41] bg-[#E4F2D3]/65 font-bold hover:bg-[#E4F2D3]"
                              : "text-[#203430] hover:bg-[#F2F4F3]"
                        )}
                      >
                        {d}
                      </button>
                    );
                  })}
                </div>

                {mode === "date" && (
                  <div className="border-t border-[#EBECEB] mt-2 pt-2 flex items-center justify-between gap-2">
                    <button
                      type="button"
                      onClick={() => {
                        setYear(2035);
                        setMonth(5);
                        setDay(20);
                        setActivePreset(null);
                        if (onChange) {
                          onChange({ year: 2035, month: 5, day: 20, label: "20 Jun 2035" });
                        }
                        if (onChangeISO) {
                          onChangeISO("2035-06-20");
                        }
                        setIsOpen(false);
                      }}
                      className="text-[11px] font-semibold text-[#0E4D41] hover:underline bg-transparent border-none cursor-pointer outline-none focus-visible:ring-2 focus-visible:ring-[#0E4D41]/25 rounded px-1"
                    >
                      Today (20 Jun 2035)
                    </button>
                  </div>
                )}

                {mode === "hybrid" && (
                  <div className="border-t border-[#E5E6E6] mt-2 pt-1 flex justify-between">
                    <button
                      type="button"
                      onClick={() => setView("presets")}
                      className="text-[10px] font-bold text-[#63716E] hover:underline bg-transparent border-none cursor-pointer"
                    >
                      ← Back to Presets
                    </button>
                  </div>
                )}
              </div>
            )}
            </div>
          </div>,
          document.body
        )}
    </div>
  );
}
