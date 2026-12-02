import * as React from "react";
import { cn } from "@/src/lib/utils";

export interface MobileQuickAction {
  id: string;
  label: string;
  icon?: React.ReactNode;
  onClick: () => void;
  variant?: "mint" | "forest" | "sage" | "neutral";
  badge?: number;
}

export interface MobileQuickActionBarProps {
  actions: MobileQuickAction[];
  className?: string;
}

/**
 * Slim anchored mobile thumb-zone bar (`sm:hidden`).
 * Enforces crisp single-line labels (`whitespace-nowrap shrink-0`),
 * restrained TeamHub Mint/Forest + neutral palette, and <= 54px height.
 */
export function MobileQuickActionBar({
  actions,
  className,
}: MobileQuickActionBarProps) {
  if (!actions || actions.length === 0) return null;

  const visibleActions = actions.slice(0, 3);
  const gridColsClass =
    visibleActions.length === 1
      ? "grid-cols-1"
      : visibleActions.length === 2
        ? "grid-cols-2"
        : "grid-cols-3";

  return (
    <div
      className={cn(
        "sm:hidden fixed bottom-0 inset-x-0 z-30 bg-white/95 backdrop-blur-md border-t border-[#EBECEB] px-2.5 py-1.5 shadow-[0_-4px_16px_rgba(14,77,65,0.06)]",
        className
      )}
    >
      <div className={cn("grid gap-1.5", gridColsClass)}>
        {visibleActions.map((act, idx) => {
          const requestedVariant = act.variant ?? "neutral";
          const isPrimaryRequested = requestedVariant === "forest" || requestedVariant === "mint";
          // Enforce strictly 1 primary CTA in the thumb bar (first primary requested, or fallback)
          const hasEarlierPrimary = visibleActions
            .slice(0, idx)
            .some((prev) => prev.variant === "forest" || prev.variant === "mint");
          const isPrimary = isPrimaryRequested && !hasEarlierPrimary;

          const styleClass = isPrimary
            ? "bg-[#0E4D41] text-white border-transparent hover:bg-[#0B3C32] shadow-2xs"
            : "bg-white text-[#203430] border-[#DCE2E0] hover:bg-[#F7F9F8]";

          return (
            <button
              key={act.id}
              type="button"
              onClick={act.onClick}
              className={cn(
                "h-9 px-2 rounded-xl border font-semibold text-[11px] leading-none flex items-center justify-center gap-1.5 cursor-pointer active:scale-[0.98] transition-all whitespace-nowrap shrink-0 min-w-0",
                styleClass
              )}
            >
              {act.icon && <span className="shrink-0 flex items-center">{act.icon}</span>}
              <span className="truncate">{act.label}</span>
              {typeof act.badge === "number" && act.badge > 0 && (
                <span
                  className={cn(
                    "ml-0.5 px-1.5 py-0.5 rounded-full text-[9.5px] font-bold leading-none tabular-nums shrink-0",
                    isPrimary
                      ? "bg-white/20 text-white"
                      : "bg-[#0E4D41] text-white"
                  )}
                >
                  {act.badge}
                </span>
              )}
            </button>
          );
        })}
      </div>
    </div>
  );
}
