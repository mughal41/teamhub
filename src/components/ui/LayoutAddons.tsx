import * as React from "react"
import { cn } from "@/src/lib/utils"

export function Card({ className, children, ...props }: React.HTMLAttributes<HTMLDivElement>) {
  return (
    <div
      className={cn("rounded-2xl border border-slate-100 bg-white shadow-sm", className)}
      {...props}
    >
      {children}
    </div>
  )
}

export function Badge({ 
  className, 
  variant = 'default', 
  children,
  ...props 
}: React.HTMLAttributes<HTMLDivElement> & { variant?: 'default' | 'success' | 'warning' | 'error' | 'info' }) {
  const variants = {
    default: "bg-slate-100 text-slate-700",
    success: "bg-emerald-100 text-emerald-700",
    warning: "bg-amber-100 text-amber-700",
    error: "bg-amber-100 text-amber-800",
    info: "bg-blue-100 text-blue-700",
  }
  return (
    <div
      className={cn(
        "inline-flex items-center rounded-full px-2.5 py-0.5 text-xs font-medium transition-colors cursor-default",
        variants[variant],
        className
      )}
      {...props}
    >
      {children}
    </div>
  )
}

export interface StatSummaryCardProps {
  label: string
  value: string | number
  unit?: string
  summary: string
  highlight?: boolean
  onClick?: () => void
  onSummaryClick?: () => void
  actionSlot?: React.ReactNode
  className?: string
}

export function StatSummaryCard({
  label,
  value,
  unit,
  summary,
  highlight,
  onClick,
  onSummaryClick,
  actionSlot,
  className,
}: StatSummaryCardProps) {
  return (
    <Card
      onClick={onClick}
      className={cn(
        "p-3 sm:p-4 rounded-[16px] bg-white shadow-2xs flex flex-col justify-between min-h-[104px] h-auto sm:h-[144px] transition-shadow",
        highlight ? "border border-[#0E4D41]/25" : "border border-[#EBECEB]",
        onClick && "cursor-pointer hover:shadow-sm hover:border-[#D5DEDB]",
        className
      )}
    >
      <div className="space-y-1.5 sm:space-y-2 min-w-0">
        <div className="flex items-center justify-between gap-1">
          <span className="text-[12px] sm:text-[14px] text-[#63716E] font-normal truncate">
            {label}
          </span>
          {actionSlot}
        </div>
        <div className="flex items-baseline gap-1.5 sm:gap-2 min-w-0">
          <span className="text-[19px] sm:text-[28px] font-bold text-[#203430] leading-none tracking-[-0.02em] tabular-nums truncate">
            {value}
          </span>
          {unit && (
            <span className="text-[10px] text-[#63716E] truncate shrink-0">
              {unit}
            </span>
          )}
        </div>
      </div>
      {onSummaryClick ? (
        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation()
            onSummaryClick()
          }}
          className="bg-[#F7F9F8] hover:bg-[#F2F4F3] border border-[#EBECEB] px-2 py-1.5 sm:p-2.5 rounded-[10px] mt-2 text-left w-full cursor-pointer transition-colors"
        >
          <p className="text-[10px] sm:text-[11px] text-[#0E4D41] font-medium leading-tight truncate">
            {summary}
          </p>
        </button>
      ) : (
        <div className="bg-[#F7F9F8] border border-[#EBECEB] px-2 py-1.5 sm:p-2.5 rounded-[10px] mt-2">
          <p className="text-[10px] sm:text-[11px] text-[#0E4D41] font-medium leading-tight truncate">
            {summary}
          </p>
        </div>
      )}
    </Card>
  )
}

