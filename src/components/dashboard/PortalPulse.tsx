import * as React from "react";
import { motion } from "motion/react";
import type { LucideIcon } from "lucide-react";
import { MoreHorizontal } from "lucide-react";
import { cn } from "@/src/lib/utils";
import { staggerItem } from "./motion";

export type PulseTile = {
  id: string;
  label: string;
  value: string;
  unit: string;
  sub: string;
  icon: LucideIcon;
  onClick?: () => void;
  actions?: { label: string; onClick: () => void }[];
};

type Props = {
  tiles: PulseTile[];
  activeMenu: string | null;
  onMenuChange: (id: string | null) => void;
};

export function PortalPulse({ tiles, activeMenu, onMenuChange }: Props) {
  if (tiles.length === 0) return null;

  return (
    <motion.div variants={staggerItem} className="space-y-2.5">
      <div className="flex items-center justify-between px-0.5">
        <h2 className="text-[14px] sm:text-[16px] font-bold text-[#203430]">Portal Pulse</h2>
        <span className="text-[10px] font-black uppercase tracking-[0.08em] text-[#A4ACAB]">
          Live overview
        </span>
      </div>
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-2.5 sm:gap-4">
        {tiles.map((tile) => {
          const Icon = tile.icon;
          const menuOpen = activeMenu === tile.id;
          return (
            <motion.div
              key={tile.id}
              whileHover={{ y: -2 }}
              transition={{ duration: 0.2 }}
              className="bg-white border border-[#EBECEB] rounded-[16px] p-3 sm:p-4 shadow-2xs flex flex-col justify-between min-h-[112px] sm:min-h-[128px] cursor-pointer hover:shadow-sm transition-shadow"
              onClick={() => tile.onClick?.()}
              role={tile.onClick ? "button" : undefined}
            >
              <div className="flex items-start justify-between gap-2">
                <div className="flex items-center gap-2.5 min-w-0">
                  <div className="w-9 h-9 sm:w-10 sm:h-10 rounded-xl bg-[#E4F2D3] text-[#006B5F] flex items-center justify-center shrink-0">
                    <Icon className="h-4 w-4 sm:h-5 sm:w-5" />
                  </div>
                  <span className="text-[12px] sm:text-[13px] font-medium text-[#63716E] truncate">
                    {tile.label}
                  </span>
                </div>
                {tile.actions && tile.actions.length > 0 && (
                  <div className="relative shrink-0" onClick={(e) => e.stopPropagation()}>
                    <button
                      type="button"
                      className="h-7 w-7 flex items-center justify-center rounded-[8px] text-[#63716E] hover:bg-[#F7F7F7] cursor-pointer"
                      onClick={() => onMenuChange(menuOpen ? null : tile.id)}
                      aria-label={`${tile.label} options`}
                    >
                      <MoreHorizontal className="h-4 w-4" />
                    </button>
                    {menuOpen && (
                      <>
                        <div className="fixed inset-0 z-40" onClick={() => onMenuChange(null)} />
                        <div className="absolute right-0 top-8 z-50 w-48 bg-white rounded-xl shadow-lg border border-[#E5E6E6] py-1 animate-in fade-in">
                          {tile.actions.map((a) => (
                            <button
                              key={a.label}
                              type="button"
                              className="w-full text-left px-3 py-2 text-[12px] font-medium text-[#203430] hover:bg-[#F8FCF3] cursor-pointer"
                              onClick={() => {
                                onMenuChange(null);
                                a.onClick();
                              }}
                            >
                              {a.label}
                            </button>
                          ))}
                        </div>
                      </>
                    )}
                  </div>
                )}
              </div>
              <div className="mt-2.5 pl-0.5">
                <div className="flex items-baseline gap-1.5">
                  <span className="text-[22px] sm:text-[28px] font-bold text-[#203430] tracking-[-0.04em] leading-none tabular-nums">
                    {tile.value}
                  </span>
                  <span className="text-[10px] sm:text-[11px] font-medium text-[#A4ACAB] truncate">
                    {tile.unit}
                  </span>
                </div>
              </div>
              <div className="bg-[#F8FCF3] border border-[#E4F2D3]/80 px-2.5 py-1.5 rounded-[10px] mt-2.5">
                <p className={cn("text-[10px] sm:text-[11px] text-[#0E4D41] font-semibold leading-tight truncate")}>
                  {tile.sub}
                </p>
              </div>
            </motion.div>
          );
        })}
      </div>
    </motion.div>
  );
}
