import * as React from "react";
import { createPortal } from "react-dom";
import { MoreHorizontal, MoreVertical, X } from "lucide-react";
import { cn } from "@/src/lib/utils";

export interface CardActionItem {
  label: string;
  description?: string;
  icon?: React.ReactNode;
  onClick: () => void;
  tone?: "default" | "primary" | "danger";
  disabled?: boolean;
  hidden?: boolean;
}

interface CardActionMenuProps {
  open: boolean;
  onOpenChange: (next: boolean) => void;
  actions: CardActionItem[];
  title?: string;
  subtitle?: string;
  ariaLabel?: string;
  vertical?: boolean;
  triggerClassName?: string;
  iconClassName?: string;
  desktopMenuWidthClass?: string;
  desktopAlign?: "right" | "left";
}

function useIsMobileViewport(breakpointPx = 640) {
  const [isMobile, setIsMobile] = React.useState(() =>
    typeof window !== "undefined" ? window.innerWidth < breakpointPx : false
  );

  React.useEffect(() => {
    if (typeof window === "undefined") return;
    const mq = window.matchMedia(`(max-width: ${breakpointPx - 1}px)`);
    const update = () => setIsMobile(mq.matches);
    update();
    mq.addEventListener("change", update);
    return () => mq.removeEventListener("change", update);
  }, [breakpointPx]);

  return isMobile;
}

/**
 * Shared "..." card & row action menu:
 * - Mobile (< 640px): Renders a portal Bottom Action Sheet anchored in the thumb zone
 *   so left-column cards or overflow-hidden containers NEVER clip menu items.
 * - Desktop (>= 640px): Preserves the existing inline popover menu cleanly.
 */
export function CardActionMenu({
  open,
  onOpenChange,
  actions,
  title = "Quick Actions",
  subtitle,
  ariaLabel = "More options",
  vertical = false,
  triggerClassName,
  iconClassName,
  desktopMenuWidthClass = "w-52",
  desktopAlign = "right",
}: CardActionMenuProps) {
  const isMobile = useIsMobileViewport(640);
  const visibleActions = React.useMemo(
    () => actions.filter((a) => !a.hidden),
    [actions]
  );

  React.useEffect(() => {
    if (!open) return;
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onOpenChange(false);
    };
    window.addEventListener("keydown", handleKey);
    return () => window.removeEventListener("keydown", handleKey);
  }, [open, onOpenChange]);

  React.useEffect(() => {
    if (!open || !isMobile || typeof document === "undefined") return;
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.body.style.overflow = prev;
    };
  }, [open, isMobile]);

  const Icon = vertical ? MoreVertical : MoreHorizontal;

  return (
    <div className="relative inline-block text-left">
      <button
        type="button"
        onClick={(e) => {
          e.stopPropagation();
          onOpenChange(!open);
        }}
        aria-label={ariaLabel}
        aria-expanded={open}
        className={cn(
          "p-1 rounded hover:bg-slate-100 transition-colors cursor-pointer border-none bg-transparent",
          triggerClassName
        )}
      >
        <Icon className={cn("h-4 w-4 text-[#A4ACAB]", iconClassName)} />
      </button>

      {/* Desktop (>= 640px) — preserves existing desktop popover behavior */}
      {open && !isMobile && (
        <>
          <div
            className="fixed inset-0 z-[199]"
            onClick={(e) => {
              e.stopPropagation();
              onOpenChange(false);
            }}
          />
          <div
            onClick={(e) => e.stopPropagation()}
            className={cn(
              "absolute top-7 z-[200] bg-white rounded-xl shadow-lg border border-[#E5E6E6] py-1.5 text-left animate-in fade-in duration-100",
              desktopAlign === "left" ? "left-0" : "right-0",
              desktopMenuWidthClass
            )}
          >
            {visibleActions.map((act, i) => (
              <button
                key={`${act.label}-${i}`}
                type="button"
                disabled={act.disabled}
                onClick={() => {
                  if (act.disabled) return;
                  act.onClick();
                  onOpenChange(false);
                }}
                className={cn(
                  "w-full text-left px-4 py-2 text-[11px] font-semibold transition-colors cursor-pointer border-none bg-transparent flex items-center gap-2",
                  act.disabled && "opacity-45 cursor-not-allowed",
                  act.tone === "danger"
                    ? "text-rose-600 hover:bg-rose-50"
                    : act.tone === "primary"
                    ? "text-[#0E4D41] hover:bg-[#F2F6F4]"
                    : "text-[#203430] hover:bg-slate-50"
                )}
              >
                {act.icon && <span className="shrink-0 opacity-80">{act.icon}</span>}
                <span className="truncate">{act.label}</span>
              </button>
            ))}
          </div>
        </>
      )}

      {/* Mobile (< 640px) — Thumb-zone Portal Bottom Action Sheet (zero clipping) */}
      {open &&
        isMobile &&
        typeof document !== "undefined" &&
        createPortal(
          <div
            role="dialog"
            aria-modal="true"
            aria-label={title}
            onClick={(e) => {
              e.stopPropagation();
              onOpenChange(false);
            }}
            className="fixed inset-0 z-[260] bg-black/45 backdrop-blur-[1.5px] flex items-end justify-center sm:hidden"
          >
            <div
              onClick={(e) => e.stopPropagation()}
              className="w-full bg-white rounded-t-2xl shadow-2xl border-t border-[#E5E6E6] px-4 pt-2.5 pb-5 space-y-3 max-h-[82dvh] overflow-y-auto animate-in slide-in-from-bottom-4 duration-150"
            >
              <div className="flex justify-center">
                <div className="w-10 h-1 rounded-full bg-slate-300" />
              </div>

              <div className="flex items-start justify-between gap-3 pb-2 border-b border-[#EBECEB]">
                <div className="min-w-0">
                  <h4 className="font-display text-[14px] font-bold text-[#203430] truncate">{title}</h4>
                  {subtitle && (
                    <p className="text-[11.5px] text-[#63716E] mt-0.5 truncate">{subtitle}</p>
                  )}
                </div>
                <button
                  type="button"
                  onClick={() => onOpenChange(false)}
                  aria-label="Close options"
                  className="h-8 w-8 rounded-lg bg-[#F7F7F7] hover:bg-[#EBECEB] text-[#63716E] flex items-center justify-center shrink-0 border-none cursor-pointer"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>

              <div className="space-y-1.5">
                {visibleActions.map((act, i) => (
                  <button
                    key={`${act.label}-mob-${i}`}
                    type="button"
                    disabled={act.disabled}
                    onClick={() => {
                      if (act.disabled) return;
                      act.onClick();
                      onOpenChange(false);
                    }}
                    className={cn(
                      "w-full min-h-[46px] px-3.5 py-2.5 rounded-xl border text-left flex items-center gap-3 transition-colors cursor-pointer",
                      act.disabled && "opacity-45 cursor-not-allowed",
                      act.tone === "danger"
                        ? "bg-rose-50/60 border-rose-200/70 text-rose-700 active:bg-rose-100"
                        : act.tone === "primary"
                        ? "bg-[#F7F9F8] border-[#DCE2E0] text-[#0E4D41] active:bg-[#F2F6F4]"
                        : "bg-[#F8FAF9] border-[#EBECEB] text-[#203430] active:bg-[#EBECEB]/60"
                    )}
                  >
                    {act.icon && (
                      <span
                        className={cn(
                          "h-8 w-8 rounded-lg flex items-center justify-center shrink-0",
                          act.tone === "danger"
                            ? "bg-rose-100 text-rose-600"
                            : act.tone === "primary"
                            ? "bg-[#F2F6F4] text-[#0E4D41]"
                            : "bg-white text-[#0E4D41] border border-[#E5E6E6]"
                        )}
                      >
                        {act.icon}
                      </span>
                    )}
                    <div className="min-w-0 flex-1">
                      <p className="text-[13px] font-semibold leading-tight">{act.label}</p>
                      {act.description && (
                        <p className="text-[11px] text-[#63716E] mt-0.5 leading-snug">
                          {act.description}
                        </p>
                      )}
                    </div>
                  </button>
                ))}
              </div>

              <button
                type="button"
                onClick={() => onOpenChange(false)}
                className="w-full h-11 rounded-xl bg-[#F2F4F3] hover:bg-[#E5E6E6] text-[#203430] text-[13px] font-bold border-none cursor-pointer transition-colors"
              >
                Cancel
              </button>
            </div>
          </div>,
          document.body
        )}
    </div>
  );
}
