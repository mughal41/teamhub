import * as React from "react";
import { motion } from "motion/react";
import type { LucideIcon } from "lucide-react";
import { staggerItem } from "./motion";

export type ModuleLink = {
  id: string;
  label: string;
  hint: string;
  icon: LucideIcon;
  onClick: () => void;
};

type Props = {
  modules: ModuleLink[];
  borderless?: boolean;
};

export function ModuleLauncher({ modules, borderless }: Props) {
  if (modules.length === 0) return null;

  return (
    <motion.div variants={staggerItem} className="space-y-2.5">
      <div className="flex items-center justify-between px-0.5">
        <h2 className="text-[14px] sm:text-[16px] font-bold text-[#203430]">Jump to Module</h2>
        <span className="text-[10px] font-black uppercase tracking-[0.08em] text-[#A4ACAB]">
          Full portal
        </span>
      </div>
      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5 gap-2.5 sm:gap-3">
        {modules.map((mod) => {
          const Icon = mod.icon;
          return (
            <motion.button
              key={mod.id}
              type="button"
              whileHover={{ y: -2 }}
              transition={{ duration: 0.2 }}
              onClick={mod.onClick}
              className={
                borderless
                  ? "bg-white border border-[#EBECEB] shadow-none rounded-[16px] p-3.5 text-left transition-all cursor-pointer group"
                  : "bg-white border border-[#EBECEB] rounded-[16px] p-3.5 text-left shadow-2xs hover:shadow-sm hover:border-[#35BFA3]/35 transition-all cursor-pointer group"
              }
            >
              <div className="w-10 h-10 rounded-xl bg-[#E4F2D3] text-[#006B5F] flex items-center justify-center group-hover:bg-[#35BFA3] group-hover:text-white transition-colors">
                <Icon className="h-5 w-5" />
              </div>
              <p className="mt-2.5 text-[13px] font-bold text-[#203430]">{mod.label}</p>
              <p className="text-[10px] text-[#63716E] mt-0.5 leading-snug">{mod.hint}</p>
            </motion.button>
          );
        })}
      </div>
    </motion.div>
  );
}
