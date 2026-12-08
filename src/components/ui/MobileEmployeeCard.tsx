import * as React from "react";
import { Check, MoreHorizontal } from "lucide-react";
import { cn } from "@/src/lib/utils";
import { getInitials } from "@/src/lib/db";

export type MobileCardStatusTone =
  | "teal"
  | "sage"
  | "amber"
  | "rose"
  | "forest"
  | "muted"
  | "slate";

export type MobileCardChipTone =
  | "neutral"
  | "sage"
  | "amber"
  | "rose"
  | "teal"
  | "forest";

export type MobileCardHighlightTone = "none" | "sage" | "slate" | "teal";

export interface MobileEmployeeCardChip {
  label: React.ReactNode;
  tone?: MobileCardChipTone;
}

export interface MobileEmployeeCardSpec {
  label: string;
  value: React.ReactNode;
  fullWidth?: boolean;
}

interface MobileEmployeeCardProps {
  eyebrow?: React.ReactNode;
  status?: {
    label: React.ReactNode;
    tone?: MobileCardStatusTone;
  };
  statusSlot?: React.ReactNode;
  title: React.ReactNode;
  subtitle?: React.ReactNode;
  metaLine?: React.ReactNode;
  chips?: MobileEmployeeCardChip[];
  avatarSrc?: string;
  avatarAlt?: string;
  avatarFallback?: string;
  selectable?: boolean;
  selected?: boolean;
  onToggleSelect?: (e: React.MouseEvent) => void;
  selectAriaLabel?: string;
  menuSlot?: React.ReactNode;
  onCardClick?: () => void;
  specs?: MobileEmployeeCardSpec[];
  note?: React.ReactNode;
  calloutSlot?: React.ReactNode;
  highlightTone?: MobileCardHighlightTone;
  actionsSlot?: React.ReactNode;
  children?: React.ReactNode;
  defaultExpanded?: boolean;
  expanded?: boolean;
  onToggleExpand?: (next: boolean) => void;
  expandAriaLabel?: string;
  className?: string;
}

const STATUS_DOT_CLASS: Record<MobileCardStatusTone, string> = {
  teal: "bg-[#28C2A9]",
  sage: "bg-[#7AB850]",
  amber: "bg-amber-600",
  rose: "bg-rose-600",
  forest: "bg-[#0E4D41]",
  muted: "bg-[#6B7875]",
  slate: "bg-[#8E9B98]",
};

const STATUS_TEXT_CLASS: Record<MobileCardStatusTone, string> = {
  teal: "text-[#0E4D41]",
  sage: "text-[#0E4D41]",
  amber: "text-amber-800",
  rose: "text-rose-700",
  forest: "text-[#0E4D41]",
  muted: "text-[#4B5855]",
  slate: "text-[#63716E]",
};

const CHIP_CLASS: Record<MobileCardChipTone, string> = {
  neutral: "border-[#DCE2E0] bg-[#F6F8F7] text-[#203430]",
  sage: "border-[#CFE5C6] bg-[#EFF6EA] text-[#0E4D41]",
  amber: "border-amber-200 bg-amber-50 text-amber-800",
  rose: "border-rose-200 bg-rose-50 text-rose-800",
  teal: "border-[#28C2A9]/35 bg-[#E9FAF6] text-[#0E4D41]",
  forest: "border-[#0E4D41] bg-[#0E4D41] text-white",
};

const CARD_HIGHLIGHT_CLASS: Record<MobileCardHighlightTone, string> = {
  none: "border-[#EBECEB] bg-white shadow-2xs hover:border-[#D6E3D5]",
  sage: "border-[#BBD5C1] bg-white shadow-2xs hover:border-[#0E4D41]/50",
  slate: "border-[#C8D2CF] bg-white shadow-2xs hover:border-[#203430]/45",
  teal: "border-[#28C2A9]/60 bg-white shadow-2xs hover:border-[#28C2A9]",
};

/**
 * Editorial split-layout mobile employee card matching the Employee List view:
 * Top row (role eyebrow + dot status + "..." expand toggle), split body
 * (prominent name, subtitle, meta line, compact chips on left + framed portrait
 * on right), and an optional progressive-disclosure details/actions drawer.
 */
export function MobileEmployeeCard({
  eyebrow,
  status,
  statusSlot,
  title,
  subtitle,
  metaLine,
  chips,
  avatarSrc,
  avatarAlt,
  avatarFallback,
  selectable = false,
  selected = false,
  onToggleSelect,
  selectAriaLabel,
  menuSlot,
  onCardClick,
  specs,
  note,
  calloutSlot,
  highlightTone = "none",
  actionsSlot,
  children,
  defaultExpanded = false,
  expanded: controlledExpanded,
  onToggleExpand,
  expandAriaLabel,
  className,
}: MobileEmployeeCardProps) {
  const [internalExpanded, setInternalExpanded] = React.useState(defaultExpanded);
  const isExpanded =
    controlledExpanded !== undefined ? controlledExpanded : internalExpanded;

  const hasExpandableBody = Boolean(
    (specs && specs.length > 0) || note || actionsSlot || children
  );

  const toggleExpand = (e: React.MouseEvent) => {
    e.stopPropagation();
    const next = !isExpanded;
    if (controlledExpanded === undefined) setInternalExpanded(next);
    onToggleExpand?.(next);
  };

  const statusTone: MobileCardStatusTone = status?.tone || "teal";
  const showPortrait = Boolean(avatarSrc || avatarFallback);
  const initials = avatarFallback ? getInitials(avatarFallback) : "";

  const handleCardKeyDown = (e: React.KeyboardEvent<HTMLElement>) => {
    if (!onCardClick) return;
    if (e.key === "Enter" || e.key === " ") {
      e.preventDefault();
      onCardClick();
    }
  };

  return (
    <article
      onClick={onCardClick}
      onKeyDown={handleCardKeyDown}
      tabIndex={onCardClick ? 0 : undefined}
      role={onCardClick ? "button" : undefined}
      className={cn(
        "rounded-[20px] border p-4 transition-colors text-left",
        onCardClick && "cursor-pointer",
        selected
          ? "border-[#0E4D41]/45 bg-[#F8FCF6] shadow-xs"
          : CARD_HIGHLIGHT_CLASS[highlightTone],
        className
      )}
    >
      {/* Top Header Row: Eyebrow/Role + Status Indicator + More Toggle */}
      <div className="flex items-center justify-between gap-2 mb-1">
        <div className="flex items-center gap-2 min-w-0">
          {selectable && onToggleSelect && (
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                onToggleSelect(e);
              }}
              aria-label={selectAriaLabel || "Select row"}
              className={cn(
                "h-4 w-4 rounded-[5px] flex items-center justify-center shrink-0 transition-colors cursor-pointer",
                selected
                  ? "bg-[#0E4D41] text-white border-none"
                  : "border border-[#CFD6D3] bg-white hover:border-[#0E4D41]/60"
              )}
            >
              {selected && <Check className="h-3 w-3 stroke-[3]" />}
            </button>
          )}
          {eyebrow && (
            <span className="text-[12px] font-medium text-[#5E706C] truncate">
              {eyebrow}
            </span>
          )}
        </div>

        <div className="flex items-center gap-2 shrink-0">
          {statusSlot}
          {!statusSlot && status && (
            <span
              className={cn(
                "inline-flex items-center gap-1.5 text-[12px] font-semibold whitespace-nowrap",
                STATUS_TEXT_CLASS[statusTone]
              )}
            >
              <span
                aria-hidden="true"
                className={cn(
                  "h-1.5 w-1.5 rounded-full shrink-0",
                  STATUS_DOT_CLASS[statusTone]
                )}
              />
              <span>{status.label}</span>
            </span>
          )}
          {menuSlot && (
            <div onClick={(e) => e.stopPropagation()} className="shrink-0">
              {menuSlot}
            </div>
          )}
          {hasExpandableBody && (
            <button
              type="button"
              onClick={toggleExpand}
              aria-expanded={isExpanded}
              aria-label={
                expandAriaLabel ||
                (isExpanded ? "Hide details" : "Show details")
              }
              className={cn(
                "h-7 w-7 -mr-1 rounded-lg flex items-center justify-center transition-colors cursor-pointer",
                isExpanded
                  ? "bg-[#E4F2D3] text-[#0E4D41]"
                  : "text-[#5E706C] hover:bg-[#F4F6F5] hover:text-[#203430]"
              )}
            >
              <MoreHorizontal className="h-4 w-4" />
            </button>
          )}
        </div>
      </div>

      {/* Main Split Body: Left Details & Metadata Chips + Right Framed Portrait */}
      <div className="flex items-end justify-between gap-3">
        <div className="min-w-0 flex-1">
          <h3 className="text-[17.5px] font-bold text-[#1F312E] tracking-tight leading-snug truncate">
            {title}
          </h3>
          {subtitle && (
            <p className="text-[12.5px] text-[#5E706C] leading-snug truncate mt-0.5">
              {subtitle}
            </p>
          )}
          {metaLine && (
            <div className="text-[11.5px] font-medium text-[#3B4A47] mt-2 leading-snug break-words tabular-nums">
              {metaLine}
            </div>
          )}
          {chips && chips.length > 0 && (
            <div className="flex flex-wrap items-center gap-1.5 mt-3">
              {chips.map((chip, idx) => (
                <span
                  key={idx}
                  className={cn(
                    "px-2 py-0.5 rounded-lg border text-[10.5px] font-semibold tabular-nums",
                    CHIP_CLASS[chip.tone || "neutral"]
                  )}
                >
                  {chip.label}
                </span>
              ))}
            </div>
          )}
        </div>

        {showPortrait && (
          <div className="w-[76px] h-[90px] rounded-2xl bg-gradient-to-b from-[#EFF6EA] to-[#DDEEE2] border border-[#DCE6DF] overflow-hidden shrink-0 self-end shadow-2xs flex items-center justify-center">
            {avatarSrc ? (
              <img
                src={avatarSrc}
                alt={avatarAlt || ""}
                className="w-full h-full object-cover object-top"
                referrerPolicy="no-referrer"
              />
            ) : (
              <span className="text-lg font-bold text-[#0E4D41] select-none">
                {initials}
              </span>
            )}
          </div>
        )}
      </div>

      {/* Optional Always-Visible Action / Alert Callout */}
      {calloutSlot && <div className="mt-3">{calloutSlot}</div>}

      {/* Optional Expanded Quick Details & Action Bar */}
      {isExpanded && hasExpandableBody && (
        <div
          onClick={(e) => e.stopPropagation()}
          className="mt-3 pt-3 border-t border-[#EEF2EF] space-y-2.5 cursor-default animate-in fade-in duration-150"
        >
          {specs && specs.length > 0 && (
            <div className="grid grid-cols-2 gap-2.5 rounded-xl bg-[#F7F9F8] border border-[#EBECEB] p-2.5 text-[11px]">
              {specs.map((item, idx) => (
                <div
                  key={`${item.label}-${idx}`}
                  className={cn("min-w-0", item.fullWidth && "col-span-2")}
                >
                  <span className="text-[10px] font-semibold uppercase tracking-wide text-[#63716E] block">
                    {item.label}
                  </span>
                  <div className="font-semibold text-[#203430] mt-0.5 break-words">
                    {item.value}
                  </div>
                </div>
              ))}
            </div>
          )}

          {children}

          {note && (
            <div className="rounded-xl bg-[#F7F9F8] border border-[#EBECEB] px-2.5 py-2 text-[11px] text-[#4A5754] leading-snug">
              {note}
            </div>
          )}

          {actionsSlot && (
            <div className="flex items-center justify-end gap-2 flex-wrap">
              {actionsSlot}
            </div>
          )}
        </div>
      )}
    </article>
  );
}
