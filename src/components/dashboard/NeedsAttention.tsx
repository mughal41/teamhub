import * as React from "react";
import { motion } from "motion/react";
import { AlertCircle, CheckCircle2, ChevronRight } from "lucide-react";
import { cn } from "@/src/lib/utils";
import { staggerItem } from "./motion";

export type AttentionItem = {
  id: string;
  title: string;
  detail: string;
  tone?: "warn" | "action" | "info";
  cta: string;
  onClick: () => void;
};

type Props = {
  items: AttentionItem[];
};

export function NeedsAttention({ items }: Props) {
  return (
    <motion.div variants={staggerItem} className="space-y-2.5">
      <div className="flex items-center justify-between px-0.5">
        <h2 className="text-[14px] sm:text-[16px] font-bold text-[#203430]">Needs Attention</h2>
        <span className="text-[11px] font-bold text-[#63716E] tabular-nums">
          {items.length} item{items.length === 1 ? "" : "s"}
        </span>
      </div>

      {items.length === 0 ? (
        <div className="bg-white border border-[#EBECEB] rounded-[16px] p-4 shadow-2xs flex items-center gap-3">
          <div className="w-10 h-10 rounded-xl bg-[#E4F2D3] text-[#006B5F] flex items-center justify-center shrink-0">
            <CheckCircle2 className="h-5 w-5" />
          </div>
          <div>
            <p className="text-[13px] font-bold text-[#203430]">You're all clear</p>
            <p className="text-[11px] text-[#63716E]">No pending approvals or open tasks right now.</p>
          </div>
        </div>
      ) : (
        <div className="flex gap-2.5 overflow-x-auto pb-1 custom-scrollbar">
          {items.map((item) => (
            <button
              key={item.id}
              type="button"
              onClick={item.onClick}
              className={cn(
                "min-w-[240px] max-w-[280px] text-left bg-white border rounded-[16px] p-3.5 shadow-2xs hover:shadow-sm transition-all cursor-pointer shrink-0",
                item.tone === "warn"
                  ? "border-[#F8C947]/50 bg-[#FFF8E7]/40"
                  : "border-[#EBECEB] hover:border-[#35BFA3]/40"
              )}
            >
              <div className="flex items-start gap-2.5">
                <div
                  className={cn(
                    "w-8 h-8 rounded-xl flex items-center justify-center shrink-0",
                    item.tone === "warn"
                      ? "bg-[#FFF8E7] text-[#203430]"
                      : "bg-[#E4F2D3] text-[#006B5F]"
                  )}
                >
                  <AlertCircle className="h-4 w-4" />
                </div>
                <div className="min-w-0 flex-1">
                  <p className="text-[12px] font-bold text-[#203430] truncate">{item.title}</p>
                  <p className="text-[10px] text-[#63716E] mt-0.5 line-clamp-2">{item.detail}</p>
                  <span className="inline-flex items-center gap-0.5 mt-2 text-[11px] font-bold text-[#006B5F]">
                    {item.cta}
                    <ChevronRight className="h-3.5 w-3.5" />
                  </span>
                </div>
              </div>
            </button>
          ))}
        </div>
      )}
    </motion.div>
  );
}
