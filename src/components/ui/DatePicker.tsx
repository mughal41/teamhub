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
}: TeamHubDatePickerProps) {
  const triggerRef = React.useRef<HTMLButtonElement>(null);
  const popoverRef = React.useRef<HTMLDivElement>(null);
  const [popoverPos, setPopoverPos] = React.useState<{ top: number; left: number }>({
    top: 0,
    left: 0,
  });

  const [isOpen, setIsOpen] = React.useState(false);
  const [view, setView] = React.useState<"presets" | "month" | "date">(
    mode === "hybrid" ? "presets" : mode === "month" ? "month" : "date"
  );

  const [year, setYear] = React.useState(initialYear);
  const [month, setMonth] = React.useState(initialMonth);
  const [day, setDay] = React.useState(initialDay);
  const [activePreset, setActivePreset] = React.useState<string | null>(
    label && presets.includes(label) ? label : null
  );

  React.useEffect(() => {
    setYear(initialYear);
    setMonth(initialMonth);
    setDay(initialDay);
  }, [initialYear, initialMonth, initialDay]);

  React.useEffect(() => {
    if (label !== undefined) {
      setActivePreset(presets.includes(label) ? label : null);
    }
  }, [label, presets]);

  const updatePopoverPosition = React.useCallback(() => {
    if (!triggerRef.current) return;
    const rect = triggerRef.current.getBoundingClientRect();
    const popoverW = Math.min(view === "presets" ? 252 : 256, window.innerWidth - 24);
    const popoverH = view === "date" ? 290 : view === "month" ? 220 : 280;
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
    window.addEventListener("scroll", updatePopoverPosition, true);
    window.addEventListener("resize", updatePopoverPosition);
    return () => {
      window.removeEventListener("scroll", updatePopoverPosition, true);
      window.removeEventListener("resize", updatePopoverPosition);
    };
  }, [isOpen, updatePopoverPosition]);

  // Days in month calculation
  const daysInMonth = React.useMemo(() => {
    return new Date(year, month + 1, 0).getDate();
  }, [year, month]);

  // Get starting day of week for current month (0 = Sun, 1 = Mon...)
  const startDayOfWeek = React.useMemo(() => {
    return new Date(year, month, 1).getDay();
  }, [year, month]);

  const currentHighlight = label ?? activePreset;

  const displayLabel = label || (
    activePreset ? activePreset :
    mode === "month"
      ? `${MONTH_NAMES[month]} ${year}`
      : `${day} ${MONTH_SHORT[month]} ${year}`
  );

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
      setIsOpen(false);
    } else {
      // In date mode, switch to date view after selecting month
      setView("date");
    }
  };

  const handlePrevMonth = (e: React.MouseEvent) => {
    e.stopPropagation();
    if (month === 0) {
      setMonth(11);
      setYear((y) => y - 1);
    } else {
      setMonth((m) => m - 1);
    }
  };

  const handleNextMonth = (e: React.MouseEvent) => {
    e.stopPropagation();
    if (month === 11) {
      setMonth(0);
      setYear((y) => y + 1);
    } else {
      setMonth((m) => m + 1);
    }
  };

  return (
    <div className="relative inline-block text-left">
      <button
        ref={triggerRef}
        type="button"
        onClick={handleToggleOpen}
        aria-expanded={isOpen}
        className={cn(
          "flex items-center gap-1.5 bg-white hover:bg-[#F7F9F8] text-[#203430] text-[12px] font-semibold px-3 py-1.5 rounded-[8px] border border-[#DCE2E0] cursor-pointer transition-colors shadow-none outline-none whitespace-nowrap",
          isOpen && "border-[#0E4D41] ring-2 ring-[#0E4D41]/10 bg-[#F7F9F8]",
          buttonClassName
        )}
      >
        {icon && <CalendarIcon className="h-3.5 w-3.5 text-[#63716E] shrink-0" />}
        <span className="truncate">{displayLabel}</span>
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
              onClick={() => setIsOpen(false)}
            />
            <div
              ref={popoverRef}
              style={{
                top: popoverPos.top,
                left: popoverPos.left,
                maxWidth: "calc(100vw - 24px)",
              }}
              onClick={(e) => e.stopPropagation()}
              className={cn(
                "fixed z-[1201] bg-white rounded-2xl shadow-2xl border border-[#EBECEB] text-left animate-in fade-in zoom-in-95 duration-100 overflow-hidden",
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

            {/* Month & Year Selection View */}
            {view === "month" && (
              <div>
                {/* Year Header */}
                <div className="flex items-center justify-between pb-2 mb-2 border-b border-[#E5E6E6]">
                  <button
                    type="button"
                    onClick={(e) => { e.stopPropagation(); setYear((y) => y - 1); }}
                    className="p-1 rounded-lg hover:bg-slate-100 text-[#203430] border-none bg-transparent cursor-pointer transition-colors"
                    title="Previous Year"
                  >
                    <ChevronLeft className="h-4 w-4" />
                  </button>
                  <span className="text-[13px] font-bold text-[#203430] tabular-nums">{year}</span>
                  <button
                    type="button"
                    onClick={(e) => { e.stopPropagation(); setYear((y) => y + 1); }}
                    className="p-1 rounded-lg hover:bg-slate-100 text-[#203430] border-none bg-transparent cursor-pointer transition-colors"
                    title="Next Year"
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
                    onClick={(e) => { e.stopPropagation(); setYear((y) => y - 1); }}
                    className="p-1 rounded-lg hover:bg-slate-100 text-[#203430] border-none bg-transparent cursor-pointer transition-colors"
                    title="Previous Year"
                  >
                    <ChevronLeft className="h-3.5 w-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={() => setView("month")}
                    className="text-[13px] font-bold text-[#203430] hover:text-[#35BFA3] cursor-pointer bg-transparent border-none transition-colors"
                  >
                    {year}
                  </button>
                  <button
                    type="button"
                    onClick={(e) => { e.stopPropagation(); setYear((y) => y + 1); }}
                    className="p-1 rounded-lg hover:bg-slate-100 text-[#203430] border-none bg-transparent cursor-pointer transition-colors"
                    title="Next Year"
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
                  {Array.from({ length: daysInMonth }, (_, i) => i + 1).map((d) => (
                    <button
                      key={d}
                      type="button"
                      onClick={() => handleSelectDay(d)}
                      className={cn(
                        "h-6 w-6 mx-auto rounded-full text-[11px] font-semibold flex items-center justify-center cursor-pointer border-none transition-all",
                        day === d
                          ? "bg-[#0E4D41] text-white font-bold ring-2 ring-[#0E4D41]/20 shadow-xs"
                          : "text-[#203430] hover:bg-[#F2F4F3]"
                      )}
                    >
                      {d}
                    </button>
                  ))}
                </div>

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
