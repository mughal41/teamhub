import * as React from "react";
import { ChevronDown } from "lucide-react";
import { cn } from "@/src/lib/utils";

export interface CardonSpecItem {
  label: string;
  value: React.ReactNode;
  fullWidth?: boolean;
}

interface MobileCardonProps {
  title: React.ReactNode;
  subtitle?: React.ReactNode;
  avatar?: React.ReactNode;
  badge?: React.ReactNode;
  summarySlot?: React.ReactNode;
  specs?: CardonSpecItem[];
  note?: React.ReactNode;
  actionsSlot?: React.ReactNode;
  menuSlot?: React.ReactNode;
  defaultExpanded?: boolean;
  expanded?: boolean;
  onToggleExpand?: (next: boolean) => void;
  expandLabel?: string;
  collapseLabel?: string;
  className?: string;
  children?: React.ReactNode;
}

/**
 * Mobile Progressive-Disclosure Cardon (Card Accordion) used to replace dense
 * horizontal tables on screens < 640px / < 768px without changing desktop tables.
 */
export function MobileCardon({
  title,
  subtitle,
  avatar,
  badge,
  summarySlot,
  specs,
  note,
  actionsSlot,
  menuSlot,
  defaultExpanded = false,
  expanded: controlledExpanded,
  onToggleExpand,
  expandLabel = "Details",
  collapseLabel = "Hide",
  className,
  children,
}: MobileCardonProps) {
  const [internalExpanded, setInternalExpanded] = React.useState(defaultExpanded);
  const isExpanded =
    controlledExpanded !== undefined ? controlledExpanded : internalExpanded;

  const toggle = () => {
    const next = !isExpanded;
    if (controlledExpanded === undefined) setInternalExpanded(next);
    onToggleExpand?.(next);
  };

  const hasExpandableBody = Boolean(
    (specs && specs.length > 0) || note || children
  );

  return (
    <div
      className={cn(
        "rounded-2xl border bg-white transition-colors p-3.5 space-y-2.5",
        isExpanded
          ? "border-[#0E4D41]/25 shadow-xs"
          : "border-[#EBECEB] shadow-2xs",
        className
      )}
    >
      {/* Zone 1: Identity + Status + Expand Toggle */}
      <div className="flex items-start justify-between gap-2">
        <div className="flex items-center gap-2.5 min-w-0 flex-1">
          {avatar && <div className="shrink-0">{avatar}</div>}
          {hasExpandableBody ? (
            <button
              type="button"
              onClick={toggle}
              className="min-w-0 flex-1 text-left bg-transparent border-none p-0 cursor-pointer"
            >
              <div className="text-[13px] font-bold text-[#203430] leading-snug truncate">
                {title}
              </div>
              {subtitle && (
                <div className="text-[11px] text-[#63716E] leading-snug truncate mt-0.5">
                  {subtitle}
                </div>
              )}
            </button>
          ) : (
            <div className="min-w-0 flex-1 text-left">
              <div className="text-[13px] font-bold text-[#203430] leading-snug truncate">
                {title}
              </div>
              {subtitle && (
                <div className="text-[11px] text-[#63716E] leading-snug truncate mt-0.5">
                  {subtitle}
                </div>
              )}
            </div>
          )}
        </div>

        <div className="flex items-center gap-1.5 shrink-0">
          {badge}
          {menuSlot}
          {hasExpandableBody && (
            <button
              type="button"
              onClick={toggle}
              aria-expanded={isExpanded}
              aria-label={isExpanded ? collapseLabel : expandLabel}
              className={cn(
                "h-7 px-2 rounded-lg border text-[10.5px] font-semibold inline-flex items-center gap-1 transition-colors cursor-pointer",
                isExpanded
                  ? "bg-[#F4F6F5] border-[#DCE2E0] text-[#203430]"
                  : "bg-white border-[#DCE2E0] text-[#63716E] hover:bg-[#F7F9F8]"
              )}
            >
              <span>{isExpanded ? collapseLabel : expandLabel}</span>
              <ChevronDown
                className={cn(
                  "h-3.5 w-3.5 transition-transform duration-150",
                  isExpanded && "rotate-180"
                )}
              />
            </button>
          )}
        </div>
      </div>

      {/* Glanceable Summary Strip */}
      {summarySlot && (
        <div
          onClick={hasExpandableBody ? toggle : undefined}
          className={cn(
            "text-[11.5px] text-[#203430] leading-snug",
            hasExpandableBody && "cursor-pointer"
          )}
        >
          {summarySlot}
        </div>
      )}

      {/* Zone 2: Progressive Accordion Specs */}
      {isExpanded && hasExpandableBody && (
        <div className="space-y-2 pt-1 border-t border-[#F0F2F1] animate-in fade-in duration-150">
          {specs && specs.length > 0 && (
            <div className="grid grid-cols-2 gap-x-3 gap-y-2 rounded-xl bg-[#F7F9F8] border border-[#EBECEB]/80 p-2.5">
              {specs.map((item, idx) => (
                <div
                  key={`${item.label}-${idx}`}
                  className={cn("min-w-0", item.fullWidth && "col-span-2")}
                >
                  <p className="text-[10px] font-semibold uppercase tracking-wide text-[#63716E]">
                    {item.label}
                  </p>
                  <div className="text-[11.5px] font-semibold text-[#203430] mt-0.5 break-words">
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
        </div>
      )}

      {/* Zone 3: Clear Action Bar */}
      {actionsSlot && (
        <div className="flex items-center justify-between gap-2 pt-1 border-t border-[#F2F4F3]">
          {actionsSlot}
        </div>
      )}
    </div>
  );
}
