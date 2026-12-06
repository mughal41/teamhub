import * as React from "react";
import { motion } from "motion/react";
import {
  Clock,
  LogIn,
  LogOut,
  Plus,
  Sparkles,
} from "lucide-react";
import { staggerItem } from "./motion";

type Props = {
  firstName: string;
  roleLabel?: string;
  isClockedIn: boolean;
  clockInTime: string | null;
  showAttendance: boolean;
  showLeave: boolean;
  canManageRoles: boolean;
  onPunch: () => void;
  onApplyLeave: () => void;
  onFixPunch: () => void;
  onSeed?: () => void;
  onClear?: () => void;
  dateLine?: string;
};

export function DashboardHero({
  firstName,
  roleLabel,
  isClockedIn,
  clockInTime,
  showAttendance,
  showLeave,
  canManageRoles,
  onPunch,
  onApplyLeave,
  onFixPunch,
  onSeed,
  onClear,
  dateLine = "Friday, 20 June 2035",
}: Props) {
  return (
    <motion.div
      variants={staggerItem}
      className="relative overflow-hidden bg-white border border-[#EBECEB] rounded-[16px] p-4 sm:p-6 shadow-2xs"
    >
      <div className="absolute inset-0 bg-[#F8FCF3]/80 pointer-events-none" />
      <div className="absolute -right-16 -top-16 h-48 w-48 rounded-full bg-[#E4F2D3]/50 pointer-events-none" />
      <div className="relative flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4">
        <div className="flex items-start gap-3 sm:gap-4 min-w-0">
          <div className="w-12 h-12 sm:w-14 sm:h-14 rounded-2xl bg-[#E4F2D3] text-[#006B5F] flex items-center justify-center shrink-0 shadow-2xs">
            <Sparkles className="h-6 w-6 sm:h-7 sm:w-7" />
          </div>
          <div className="min-w-0">
            <p className="text-[12px] sm:text-[13px] text-[#63716E] font-medium">
              Hello {firstName}!
            </p>
            <div className="flex items-center gap-2 flex-wrap mt-0.5">
              <h1 className="text-[22px] sm:text-[28px] font-bold text-[#203430] tracking-[-0.04em] leading-none">
                Good Morning
              </h1>
              {showAttendance && isClockedIn && (
                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-[#E4F2D3] text-[#0E4D41] text-[10px] font-bold">
                  <span className="h-1.5 w-1.5 rounded-full bg-[#35BFA3] animate-pulse" />
                  In {clockInTime}
                </span>
              )}
            </div>
            <div className="flex items-center gap-2 flex-wrap mt-2">
              {roleLabel && (
                <span className="inline-flex items-center px-2 py-0.5 rounded-[8px] bg-[#E4F2D3] text-[#0E4D41] text-[10px] font-bold">
                  {roleLabel}
                </span>
              )}
              <span className="text-[11px] text-[#A4ACAB] font-medium">{dateLine}</span>
            </div>
          </div>
        </div>

        <div className="flex items-center gap-2 flex-wrap lg:justify-end">
          {(showAttendance || showLeave) && (
            <div className="hidden sm:flex items-center gap-2">
              {showAttendance && (
                <button
                  type="button"
                  onClick={onPunch}
                  className="h-9 px-4 rounded-xl text-xs font-bold flex items-center gap-1.5 cursor-pointer border-none bg-[#35BFA3] hover:bg-[#28C2A9] text-white transition-colors shadow-2xs whitespace-nowrap"
                >
                  {isClockedIn ? (
                    <>
                      <LogOut className="h-3.5 w-3.5" />
                      Punch Out
                    </>
                  ) : (
                    <>
                      <LogIn className="h-3.5 w-3.5" />
                      Punch In
                    </>
                  )}
                </button>
              )}
              {showLeave && (
                <button
                  type="button"
                  onClick={onApplyLeave}
                  className="h-9 px-3.5 rounded-xl bg-white hover:bg-[#F7F7F7] text-[#203430] border border-[#E5E6E6] text-xs font-bold flex items-center gap-1.5 cursor-pointer transition-colors whitespace-nowrap shadow-2xs"
                >
                  <Plus className="h-3.5 w-3.5 text-[#35BFA3]" />
                  Apply Leave
                </button>
              )}
              {showAttendance && (
                <button
                  type="button"
                  onClick={onFixPunch}
                  className="h-9 px-3 rounded-xl bg-white hover:bg-[#F7F7F7] text-[#203430] border border-[#E5E6E6] text-xs font-bold flex items-center gap-1.5 cursor-pointer transition-colors whitespace-nowrap shadow-2xs"
                >
                  <Clock className="h-3.5 w-3.5 text-[#006B5F]" />
                  Fix Punch
                </button>
              )}
            </div>
          )}

          {canManageRoles && onSeed && onClear && (
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={onSeed}
                className="text-[11px] font-bold bg-white border border-[#E5E6E6] text-[#203430] hover:bg-[#F7F7F7] px-3 py-1.5 rounded-xl cursor-pointer transition-colors whitespace-nowrap shadow-2xs"
              >
                Seed Sample Data
              </button>
              <button
                type="button"
                onClick={onClear}
                className="text-[11px] font-bold bg-white border border-[#E5E6E6] text-[#63716E] hover:bg-[#F7F7F7] px-3 py-1.5 rounded-xl cursor-pointer transition-colors whitespace-nowrap shadow-2xs"
              >
                Clear DB
              </button>
            </div>
          )}
        </div>
      </div>
    </motion.div>
  );
}
