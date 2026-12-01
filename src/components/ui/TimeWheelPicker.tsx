import * as React from "react";
import { createPortal } from "react-dom";
import {
  Clock,
  RotateCcw,
  Check,
  Volume2,
  VolumeX,
  Pencil,
} from "lucide-react";
import { cn } from "@/src/lib/utils";

const ITEM_HEIGHT = 32;
const VISIBLE_ITEMS = 3;
const WHEEL_HEIGHT = ITEM_HEIGHT * VISIBLE_ITEMS; // 96px — compact & snappy
const SPACER_HEIGHT = ITEM_HEIGHT; // 32px (1 item spacer top & bottom)

const HOURS = Array.from({ length: 12 }, (_, i) => i + 1); // 1..12
const MINUTES = Array.from({ length: 60 }, (_, i) => i); // 0..59
const PERIODS: Array<"AM" | "PM"> = ["AM", "PM"];

// Subtle iOS-like tactile mechanical tick using Web Audio API
let sharedAudioCtx: AudioContext | null = null;
function playDialTick(accent = false) {
  try {
    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext?: typeof AudioContext })
        .webkitAudioContext;
    if (!AudioCtx) return;
    if (!sharedAudioCtx) {
      sharedAudioCtx = new AudioCtx();
    }
    if (sharedAudioCtx.state === "suspended") {
      void sharedAudioCtx.resume();
    }

    const now = sharedAudioCtx.currentTime;
    const osc = sharedAudioCtx.createOscillator();
    const gain = sharedAudioCtx.createGain();

    osc.type = "triangle";
    osc.frequency.setValueAtTime(accent ? 1150 : 880, now);
    osc.frequency.exponentialRampToValueAtTime(accent ? 420 : 280, now + 0.014);

    gain.gain.setValueAtTime(accent ? 0.045 : 0.028, now);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.015);

    osc.connect(gain);
    gain.connect(sharedAudioCtx.destination);

    osc.start(now);
    osc.stop(now + 0.016);
  } catch {
    // Ignore audio errors on restricted devices
  }
}

export interface ParsedTime12 {
  hour: number; // 1-12
  minute: number; // 0-59
  period: "AM" | "PM";
  valid: boolean;
}

export function parseTime12(raw?: string | null): ParsedTime12 {
  if (!raw) {
    return { hour: 9, minute: 0, period: "AM", valid: false };
  }
  const trimmed = raw.trim().toUpperCase();
  const match = trimmed.match(/^(\d{1,2}):(\d{2})\s*(AM|PM)$/);
  if (!match) {
    return { hour: 9, minute: 0, period: "AM", valid: false };
  }
  let hour = parseInt(match[1], 10);
  const minute = Math.min(59, Math.max(0, parseInt(match[2], 10)));
  const period = match[3] as "AM" | "PM";
  if (hour < 1 || hour > 12) hour = 9;
  return { hour, minute, period, valid: true };
}

export function formatTime12(hour: number, minute: number, period: "AM" | "PM"): string {
  const hh = String(hour).padStart(2, "0");
  const mm = String(minute).padStart(2, "0");
  return `${hh}:${mm} ${period}`;
}

export function toMinutes24(raw?: string | null): number | null {
  const p = parseTime12(raw);
  if (!p.valid) return null;
  let h24 = p.hour % 12;
  if (p.period === "PM") h24 += 12;
  return h24 * 60 + p.minute;
}

export function formatTimeDelta(recorded?: string | null, requested?: string | null): string | null {
  const rMin = toMinutes24(recorded);
  const qMin = toMinutes24(requested);
  if (rMin === null || qMin === null) return null;
  const diff = qMin - rMin;
  if (diff === 0) return null;
  const sign = diff > 0 ? "+" : "-";
  const abs = Math.abs(diff);
  if (abs >= 60) {
    const hrs = Math.floor(abs / 60);
    const mins = abs % 60;
    return mins > 0 ? `${sign}${hrs}h ${mins}m` : `${sign}${hrs}h`;
  }
  return `${sign}${abs}m`;
}

interface WheelColumnProps<T extends string | number> {
  items: T[];
  selectedIndex: number;
  onSelectIndex: (index: number) => void;
  formatItem: (item: T) => string;
  ariaLabel: string;
  soundEnabled: boolean;
}

function WheelColumn<T extends string | number>({
  items,
  selectedIndex,
  onSelectIndex,
  formatItem,
  ariaLabel,
  soundEnabled,
}: WheelColumnProps<T>) {
  const listRef = React.useRef<HTMLDivElement>(null);
  const scrollTimerRef = React.useRef<number | null>(null);
  const isProgrammaticScrollRef = React.useRef(false);
  const lastSoundIndexRef = React.useRef(selectedIndex);
  const dragStateRef = React.useRef<{
    active: boolean;
    captured: boolean;
    pointerId: number | null;
    startY: number;
    startScrollTop: number;
    moved: boolean;
  }>({
    active: false,
    captured: false,
    pointerId: null,
    startY: 0,
    startScrollTop: 0,
    moved: false,
  });

  const scrollToIndex = React.useCallback(
    (idx: number, smooth = true) => {
      const el = listRef.current;
      if (!el) return;
      const clamped = Math.max(0, Math.min(items.length - 1, idx));
      const targetTop = clamped * ITEM_HEIGHT;
      isProgrammaticScrollRef.current = true;
      el.scrollTo({ top: targetTop, behavior: smooth ? "smooth" : "auto" });
      window.setTimeout(
        () => {
          isProgrammaticScrollRef.current = false;
        },
        smooth ? 220 : 40
      );
    },
    [items.length]
  );

  React.useEffect(() => {
    const el = listRef.current;
    if (!el) return;
    const targetTop = selectedIndex * ITEM_HEIGHT;
    if (Math.abs(el.scrollTop - targetTop) > 3 && !dragStateRef.current.active) {
      scrollToIndex(selectedIndex, false);
    }
    lastSoundIndexRef.current = selectedIndex;
  }, [selectedIndex, scrollToIndex]);

  React.useEffect(() => {
    return () => {
      if (scrollTimerRef.current) window.clearTimeout(scrollTimerRef.current);
    };
  }, []);

  const handleScroll = () => {
    const el = listRef.current;
    if (!el || isProgrammaticScrollRef.current) return;

    const rawIdx = Math.round(el.scrollTop / ITEM_HEIGHT);
    const clampedIdx = Math.max(0, Math.min(items.length - 1, rawIdx));

    if (clampedIdx !== lastSoundIndexRef.current) {
      lastSoundIndexRef.current = clampedIdx;
      if (soundEnabled) playDialTick(false);
      onSelectIndex(clampedIdx);
    }

    if (scrollTimerRef.current) window.clearTimeout(scrollTimerRef.current);
    scrollTimerRef.current = window.setTimeout(() => {
      if (!listRef.current || dragStateRef.current.active) return;
      const snappedTop = clampedIdx * ITEM_HEIGHT;
      if (Math.abs(listRef.current.scrollTop - snappedTop) > 1) {
        scrollToIndex(clampedIdx, true);
      }
    }, 50);
  };

  const handlePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    const el = listRef.current;
    if (!el) return;
    if (e.pointerType !== "mouse" || e.button !== 0) return;
    dragStateRef.current = {
      active: true,
      captured: false,
      pointerId: e.pointerId,
      startY: e.clientY,
      startScrollTop: el.scrollTop,
      moved: false,
    };
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    const el = listRef.current;
    const drag = dragStateRef.current;
    if (!el || !drag.active) return;
    const dy = e.clientY - drag.startY;
    if (!drag.moved && Math.abs(dy) > 4) {
      drag.moved = true;
      if (!drag.captured && drag.pointerId !== null) {
        try {
          el.setPointerCapture(drag.pointerId);
          drag.captured = true;
        } catch {
          // ignore
        }
      }
    }
    if (drag.moved) {
      el.scrollTop = drag.startScrollTop - dy;
    }
  };

  const handlePointerUp = (e: React.PointerEvent<HTMLDivElement>) => {
    const el = listRef.current;
    const drag = dragStateRef.current;
    if (!el || !drag.active) return;
    const wasMoved = drag.moved;
    const wasCaptured = drag.captured;
    drag.active = false;
    drag.captured = false;
    drag.pointerId = null;

    if (wasCaptured) {
      try {
        el.releasePointerCapture(e.pointerId);
      } catch {
        // ignore
      }
    }

    if (wasMoved) {
      const snappedIdx = Math.max(
        0,
        Math.min(items.length - 1, Math.round(el.scrollTop / ITEM_HEIGHT))
      );
      scrollToIndex(snappedIdx, true);
      if (snappedIdx !== selectedIndex) {
        if (soundEnabled) playDialTick(true);
        onSelectIndex(snappedIdx);
      }
      window.setTimeout(() => {
        drag.moved = false;
      }, 40);
    }
  };

  const handleItemClick = (idx: number) => {
    if (dragStateRef.current.moved) {
      dragStateRef.current.moved = false;
      return;
    }
    if (soundEnabled) playDialTick(true);
    lastSoundIndexRef.current = idx;
    scrollToIndex(idx, true);
    onSelectIndex(idx);
  };

  return (
    <div
      ref={listRef}
      role="listbox"
      aria-label={ariaLabel}
      onScroll={handleScroll}
      onPointerDown={handlePointerDown}
      onPointerMove={handlePointerMove}
      onPointerUp={handlePointerUp}
      onPointerCancel={handlePointerUp}
      style={{ height: WHEEL_HEIGHT }}
      className="relative flex-1 overflow-y-auto snap-y snap-mandatory select-none cursor-grab active:cursor-grabbing [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
    >
      <div style={{ height: SPACER_HEIGHT }} className="shrink-0" />
      {items.map((item, idx) => {
        const isSelected = idx === selectedIndex;
        return (
          <button
            key={String(item)}
            type="button"
            role="option"
            aria-selected={isSelected}
            onClick={() => handleItemClick(idx)}
            style={{ height: ITEM_HEIGHT }}
            className={cn(
              "w-full snap-center flex items-center justify-center border-none bg-transparent cursor-pointer transition-all duration-150 tabular-nums",
              isSelected
                ? "text-[14.5px] font-bold text-[#0E4D41] scale-105"
                : "text-[12px] font-medium text-[#63716E]/80 hover:text-[#0E4D41]"
            )}
          >
            {formatItem(item)}
          </button>
        );
      })}
      <div style={{ height: SPACER_HEIGHT }} className="shrink-0" />
    </div>
  );
}

export interface TimeWheelPickerProps {
  value: string;
  onChange: (nextTime: string) => void;
  recordedTime?: string | null;
  label?: string;
  className?: string;
}

export function TimeWheelPicker({
  value,
  onChange,
  recordedTime,
  label = "Select Time",
  className,
}: TimeWheelPickerProps) {
  const triggerRef = React.useRef<HTMLButtonElement>(null);
  const [isOpen, setIsOpen] = React.useState(false);
  const [soundEnabled, setSoundEnabled] = React.useState(true);
  const [isTyping, setIsTyping] = React.useState(false);
  const [typedInput, setTypedInput] = React.useState("");
  const [popoverPos, setPopoverPos] = React.useState<{
    top: number;
    left: number;
  }>({ top: 0, left: 0 });

  const parsed = React.useMemo(() => parseTime12(value), [value]);
  const [draftHour, setDraftHour] = React.useState(parsed.hour);
  const [draftMinute, setDraftMinute] = React.useState(parsed.minute);
  const [draftPeriod, setDraftPeriod] = React.useState<"AM" | "PM">(parsed.period);

  React.useEffect(() => {
    const p = parseTime12(value);
    setDraftHour(p.hour);
    setDraftMinute(p.minute);
    setDraftPeriod(p.period);
    setTypedInput(formatTime12(p.hour, p.minute, p.period));
  }, [value, isOpen]);

  const openPicker = () => {
    if (triggerRef.current) {
      const rect = triggerRef.current.getBoundingClientRect();
      const popoverW = 240;
      const popoverH = 228;
      const margin = 12;

      let left = rect.left;
      if (left + popoverW > window.innerWidth - margin) {
        left = Math.max(margin, window.innerWidth - popoverW - margin);
      }

      const spaceBelow = window.innerHeight - rect.bottom;
      const top =
        spaceBelow >= popoverH + 8
          ? rect.bottom + 6
          : Math.max(margin, rect.top - popoverH - 6);

      setPopoverPos({ top, left });
    }
    setIsTyping(false);
    setIsOpen(true);
  };

  const commitDraft = (h: number, m: number, p: "AM" | "PM") => {
    onChange(formatTime12(h, m, p));
  };

  const handleHourChange = (idx: number) => {
    const h = HOURS[idx];
    setDraftHour(h);
    commitDraft(h, draftMinute, draftPeriod);
  };

  const handleMinuteChange = (idx: number) => {
    const m = MINUTES[idx];
    setDraftMinute(m);
    commitDraft(draftHour, m, draftPeriod);
  };

  const handlePeriodChange = (idx: number) => {
    const p = PERIODS[idx];
    setDraftPeriod(p);
    commitDraft(draftHour, draftMinute, p);
  };

  const handleResetToRecorded = () => {
    if (!recordedTime) return;
    const rec = parseTime12(recordedTime);
    if (!rec.valid) return;
    if (soundEnabled) playDialTick(true);
    setDraftHour(rec.hour);
    setDraftMinute(rec.minute);
    setDraftPeriod(rec.period);
    onChange(formatTime12(rec.hour, rec.minute, rec.period));
  };

  const applyTypedTime = () => {
    const p = parseTime12(typedInput);
    if (p.valid) {
      if (soundEnabled) playDialTick(true);
      setDraftHour(p.hour);
      setDraftMinute(p.minute);
      setDraftPeriod(p.period);
      onChange(formatTime12(p.hour, p.minute, p.period));
    }
    setIsTyping(false);
  };

  const isModified =
    Boolean(
      recordedTime &&
        recordedTime !== "Not recorded" &&
        recordedTime !== "–" &&
        recordedTime !== "—"
    ) && value.trim().toUpperCase() !== String(recordedTime).trim().toUpperCase();

  const liveFormatted = formatTime12(draftHour, draftMinute, draftPeriod);

  return (
    <>
      <button
        ref={triggerRef}
        type="button"
        onClick={openPicker}
        className={cn(
          "w-full px-2 sm:px-3 py-1.5 sm:py-2 rounded-xl border text-left flex items-center justify-between gap-1.5 sm:gap-2 transition-all cursor-pointer outline-none",
          isOpen
            ? "border-[#35BFA3] bg-white ring-2 ring-[#35BFA3]/20"
            : isModified
            ? "border-[#35BFA3] bg-[#E4F2D3]/40 hover:bg-[#E4F2D3]/55"
            : "border-[#EBECEB] bg-[#F7F7F7] hover:bg-slate-100 hover:border-[#35BFA3]/60",
          className
        )}
      >
        <div className="flex items-center gap-1.5 sm:gap-2 min-w-0">
          <div
            className={cn(
              "h-5 w-5 sm:h-6 sm:w-6 rounded-md sm:rounded-lg flex items-center justify-center shrink-0 transition-colors",
              isModified
                ? "bg-[#35BFA3] text-white"
                : "bg-white text-[#0E4D41] border border-[#EBECEB]"
            )}
          >
            <Clock className="h-3 w-3 sm:h-3.5 sm:w-3.5" />
          </div>
          <span className="text-[11.5px] sm:text-[12.5px] font-semibold text-[#203430] tabular-nums tracking-tight whitespace-nowrap truncate">
            {value || "09:00 AM"}
          </span>
        </div>
        <span className="hidden sm:inline-block text-[10px] font-semibold text-[#63716E] bg-white border border-[#EBECEB] px-2 py-0.5 rounded-md shrink-0">
          Edit
        </span>
      </button>

      {isOpen &&
        typeof document !== "undefined" &&
        createPortal(
          <div className="fixed inset-0 z-[1200]">
            <div
              className="fixed inset-0 bg-black/10"
              onClick={() => setIsOpen(false)}
            />
            <div
              style={{ top: popoverPos.top, left: popoverPos.left, width: 240 }}
              onClick={(e) => e.stopPropagation()}
              className="fixed z-[1201] bg-white rounded-2xl shadow-2xl border border-[#EBECEB] p-3 animate-in fade-in zoom-in-95 duration-150 text-left"
            >
              {/* Compact Header */}
              <div className="flex items-center justify-between pb-2 mb-2 border-b border-[#EBECEB] gap-1.5">
                <div className="min-w-0 flex-1">
                  {isTyping ? (
                    <form
                      onSubmit={(e) => {
                        e.preventDefault();
                        applyTypedTime();
                      }}
                    >
                      <input
                        type="text"
                        value={typedInput}
                        onChange={(e) => setTypedInput(e.target.value)}
                        onBlur={applyTypedTime}
                        placeholder="09:00 AM"
                        autoFocus
                        className="w-24 px-2 py-0.5 text-[13px] font-bold text-[#0E4D41] bg-[#F7F7F7] rounded-lg border border-[#35BFA3] outline-none tabular-nums"
                      />
                    </form>
                  ) : (
                    <button
                      type="button"
                      onClick={() => {
                        setTypedInput(liveFormatted);
                        setIsTyping(true);
                      }}
                      className="inline-flex items-center gap-1 text-[14px] font-bold text-[#203430] hover:text-[#0E4D41] tabular-nums bg-transparent border-none cursor-pointer p-0"
                      title={`Click to type ${label.toLowerCase()}`}
                    >
                      <span>{liveFormatted}</span>
                      <Pencil className="h-3 w-3 text-[#63716E]" />
                    </button>
                  )}
                </div>

                <div className="flex items-center gap-1 shrink-0">
                  <button
                    type="button"
                    onClick={() => setSoundEnabled((s) => !s)}
                    className="p-1 rounded-lg bg-[#F7F7F7] hover:bg-slate-200/70 text-[#63716E] border-none cursor-pointer transition-colors"
                    title={soundEnabled ? "Mute dial click" : "Enable dial click"}
                    aria-label="Toggle dialer sound"
                  >
                    {soundEnabled ? (
                      <Volume2 className="h-3.5 w-3.5 text-[#0E4D41]" />
                    ) : (
                      <VolumeX className="h-3.5 w-3.5" />
                    )}
                  </button>

                  {recordedTime && parseTime12(recordedTime).valid && (
                    <button
                      type="button"
                      onClick={handleResetToRecorded}
                      className="p-1 rounded-lg text-[#0E4D41] bg-[#F7F7F7] hover:bg-[#E4F2D3] border-none cursor-pointer transition-colors"
                      title={`Reset to recorded (${recordedTime})`}
                    >
                      <RotateCcw className="h-3.5 w-3.5" />
                    </button>
                  )}
                </div>
              </div>

              {/* Compact 3-Row Snappy Vertical Wheel Drum */}
              <div
                style={{ height: WHEEL_HEIGHT }}
                className="relative rounded-xl bg-[#F7F7F7] border border-[#EBECEB] overflow-hidden"
              >
                {/* Center Highlight Lens */}
                <div
                  style={{ top: SPACER_HEIGHT, height: ITEM_HEIGHT }}
                  className="pointer-events-none absolute left-1.5 right-1.5 rounded-lg bg-[#E4F2D3] border border-[#35BFA3]/45 z-0"
                />

                <div className="relative z-10 flex items-center h-full px-1">
                  <WheelColumn
                    items={HOURS}
                    selectedIndex={Math.max(0, HOURS.indexOf(draftHour))}
                    onSelectIndex={handleHourChange}
                    formatItem={(h) => String(h).padStart(2, "0")}
                    ariaLabel="hour"
                    soundEnabled={soundEnabled}
                  />
                  <span className="text-[14px] font-bold text-[#0E4D41] select-none pb-0.5">
                    :
                  </span>
                  <WheelColumn
                    items={MINUTES}
                    selectedIndex={Math.max(0, MINUTES.indexOf(draftMinute))}
                    onSelectIndex={handleMinuteChange}
                    formatItem={(m) => String(m).padStart(2, "0")}
                    ariaLabel="minute"
                    soundEnabled={soundEnabled}
                  />
                  <WheelColumn
                    items={PERIODS}
                    selectedIndex={Math.max(0, PERIODS.indexOf(draftPeriod))}
                    onSelectIndex={handlePeriodChange}
                    formatItem={(p) => p}
                    ariaLabel="AM or PM"
                    soundEnabled={soundEnabled}
                  />
                </div>
              </div>

              {/* Quick Minute Snap + Done */}
              <div className="flex items-center justify-between gap-1.5 pt-2 mt-2 border-t border-[#EBECEB]">
                <div className="flex items-center gap-1">
                  {[0, 15, 30, 45].map((qMin) => (
                    <button
                      key={qMin}
                      type="button"
                      onClick={() => {
                        if (soundEnabled) playDialTick(true);
                        setDraftMinute(qMin);
                        commitDraft(draftHour, qMin, draftPeriod);
                      }}
                      className={cn(
                        "px-1.5 py-1 rounded-md text-[10px] font-semibold border-none cursor-pointer transition-colors tabular-nums",
                        draftMinute === qMin
                          ? "bg-[#0E4D41] text-white"
                          : "bg-[#F7F7F7] text-[#63716E] hover:bg-[#E4F2D3] hover:text-[#0E4D41]"
                      )}
                    >
                      :{String(qMin).padStart(2, "0")}
                    </button>
                  ))}
                </div>
                <button
                  type="button"
                  onClick={() => setIsOpen(false)}
                  className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-[#35BFA3] hover:bg-[#28C2A9] text-white text-[11px] font-semibold border-none cursor-pointer transition-colors"
                >
                  <Check className="h-3 w-3" />
                  Done
                </button>
              </div>
            </div>
          </div>,
          document.body
        )}
    </>
  );
}
