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
        {visibleActions.map((act) => {
          const variant = act.variant ?? "neutral";
          const styleClass =
            variant === "mint"
              ? "bg-[#35BFA3] text-white border-transparent hover:bg-[#28C2A9]"
              : variant === "forest"
                ? "bg-[#0E4D41] text-white border-transparent hover:bg-[#175f51]"
                : variant === "sage"
                  ? "bg-[#E4F2D3] text-[#0E4D41] border-transparent hover:bg-[#d8ebc3]"
                  : "bg-[#F7F7F7] text-[#203430] border-[#DCE2E0] hover:bg-[#EBEFEF]";

          return (
            <button
              key={act.id}
              type="button"
              onClick={act.onClick}
              className={cn(
                "h-9 px-1.5 rounded-lg border font-semibold text-[10.5px] leading-none flex items-center justify-center gap-1 cursor-pointer active:scale-[0.98] transition-all whitespace-nowrap shrink-0 min-w-0",
                styleClass
              )}
            >
              {act.icon && <span className="shrink-0 flex items-center">{act.icon}</span>}
              <span className="truncate">{act.label}</span>
              {typeof act.badge === "number" && act.badge > 0 && (
                <span
                  className={cn(
                    "ml-0.5 px-1.5 py-0.5 rounded-full text-[9.5px] font-bold leading-none tabular-nums shrink-0",
                    variant === "mint" || variant === "forest"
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
