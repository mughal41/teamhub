import * as React from "react"
import { cn } from "@/src/lib/utils"
import {
  type TopStatPageId,
  type TopStatTone,
  type TopStatVariant,
  useTopStatVariant,
} from "../../lib/topStatConfig"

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

interface TopStatContextValue {
  pageId?: TopStatPageId
  variant?: TopStatVariant
}

const TopStatContext = React.createContext<TopStatContextValue>({})

export function TopStatScope({
  pageId,
  variant,
  children,
}: {
  pageId: TopStatPageId
  variant?: TopStatVariant
  children: React.ReactNode
}) {
  const value = React.useMemo(() => ({ pageId, variant }), [pageId, variant])
  return <TopStatContext.Provider value={value}>{children}</TopStatContext.Provider>
}

export function StatSummaryGrid({
  pageId,
  variant,
  className,
  children,
}: {
  pageId: TopStatPageId
  variant?: TopStatVariant
  className?: string
  children: React.ReactNode
}) {
  return (
    <TopStatScope pageId={pageId} variant={variant}>
      <div className={cn("grid grid-cols-2 lg:grid-cols-4 gap-2.5 sm:gap-5", className)}>
        {children}
      </div>
    </TopStatScope>
  )
}

const HEADER_BAND_TONES: Record<
  TopStatTone,
  { band: string; title: string; actionSlot: string; hoverBorder: string }
> = {
  sage: {
    band: "bg-[#E4F2D3] text-[#203430]",
    title: "text-[#203430]",
    actionSlot: "[&>div>button:hover]:bg-[#D5E6BF] [&>div>button>svg]:text-[#5E706C] [&>svg]:text-[#0E4D41]",
    hoverBorder: "hover:border-[#C6D9B2]",
  },
  teal: {
    band: "bg-[#30B99E] text-white",
    title: "text-white",
    actionSlot: "[&>div>button:hover]:bg-white/15 [&>div>button>svg]:text-white/90 [&>svg]:text-white/90",
    hoverBorder: "hover:border-[#30B99E]/60",
  },
  forest: {
    band: "bg-[#0E4D41] text-white",
    title: "text-white",
    actionSlot: "[&>div>button:hover]:bg-white/15 [&>div>button>svg]:text-white/90 [&>svg]:text-white/90",
    hoverBorder: "hover:border-[#0E4D41]/50",
  },
  slate: {
    band: "bg-[#203430] text-white",
    title: "text-white",
    actionSlot: "[&>div>button:hover]:bg-white/15 [&>div>button>svg]:text-white/90 [&>svg]:text-white/90",
    hoverBorder: "hover:border-[#203430]/50",
  },
}

export interface StatSummaryCardProps {
  label: string
  value: React.ReactNode
  unit?: string
  summary?: React.ReactNode
  highlight?: boolean
  onClick?: () => void
  onSummaryClick?: () => void
  actionSlot?: React.ReactNode
  className?: string
  summaryClassName?: string
  pageId?: TopStatPageId
  variant?: TopStatVariant
  tone?: TopStatTone
  badge?: string
  badgeTone?: "positive" | "neutral" | "danger"
  badgeNote?: string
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
  summaryClassName,
  pageId,
  variant,
  tone = "sage",
  badge,
  badgeTone = "positive",
  badgeNote,
}: StatSummaryCardProps) {
  const ctx = React.useContext(TopStatContext)
  const resolvedVariant = useTopStatVariant(
    pageId ?? ctx.pageId,
    variant ?? ctx.variant
  )

  if (resolvedVariant === "header-band") {
    const toneStyle = HEADER_BAND_TONES[tone]
    const badgeClass =
      badgeTone === "danger"
        ? "bg-[#FEE4E2] text-[#B42318]"
        : badgeTone === "neutral"
          ? "bg-[#F4F6F5] text-[#63716E]"
          : "bg-[#E4F2D3] text-[#0E4D41]"

    return (
      <Card
        onClick={onClick}
        className={cn(
          "rounded-[16px] bg-white shadow-2xs flex flex-col justify-between min-h-[124px] h-auto sm:min-h-[154px] transition-all",
          highlight ? "border border-[#30B99E]/45" : "border border-[#EBECEB]",
          onClick && cn("cursor-pointer hover:shadow-sm", toneStyle.hoverBorder),
          className
        )}
      >
        <div
          className={cn(
            "rounded-t-[15px] px-3 sm:px-4 py-2 sm:py-2.5 flex items-center justify-between gap-1.5",
            toneStyle.band
          )}
        >
          <span
            className={cn(
              "font-display text-[12px] sm:text-[13.5px] font-bold leading-tight truncate",
              toneStyle.title
            )}
          >
            {label}
          </span>
          {actionSlot && (
            <div className={cn("shrink-0 flex items-center", toneStyle.actionSlot)}>
              {actionSlot}
            </div>
          )}
        </div>

        <div className="p-3 sm:p-4 flex-1 flex flex-col justify-between gap-2.5 min-w-0">
          <div className="flex items-end justify-between gap-2 min-w-0">
            <div className="min-w-0">
              <div className="font-display text-[20px] sm:text-[30px] font-bold text-[#0E4D41] leading-none tabular-nums tracking-tight truncate">
                {value}
              </div>
              {unit && (
                <div className="text-[10.5px] sm:text-[11px] font-medium text-[#63716E] mt-1 sm:mt-1.5 leading-none truncate">
                  {unit}
                </div>
              )}
            </div>

            {badge && (
              <div className="flex flex-col items-end shrink-0">
                <span
                  className={cn(
                    "inline-flex items-center px-2 py-0.5 rounded-md text-[10.5px] sm:text-[11px] font-bold tabular-nums",
                    badgeClass
                  )}
                >
                  {badge}
                </span>
                {badgeNote && (
                  <span className="text-[10px] font-medium text-[#63716E] mt-1 whitespace-nowrap">
                    {badgeNote}
                  </span>
                )}
              </div>
            )}
          </div>

          {summary ? (
            onSummaryClick ? (
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation()
                  onSummaryClick()
                }}
                className="bg-[#F4F6F5] hover:bg-[#E9EFEA] px-2.5 py-2 rounded-[10px] text-left w-full cursor-pointer transition-colors"
              >
                <p className="text-[10px] sm:text-[11px] text-[#0E4D41] font-medium leading-tight truncate">
                  {summary}
                </p>
              </button>
            ) : (
              <div className="bg-[#F4F6F5] px-2.5 py-2 rounded-[10px]">
                <p className="text-[10px] sm:text-[11px] text-[#0E4D41] font-medium leading-tight truncate">
                  {summary}
                </p>
              </div>
            )
          ) : null}
        </div>
      </Card>
    )
  }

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
      {summary ? (
        onSummaryClick ? (
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation()
              onSummaryClick()
            }}
            className={cn(
              "bg-[#F7F9F8] hover:bg-[#F2F4F3] border border-[#EBECEB] px-2 py-1.5 sm:p-2.5 rounded-[10px] mt-2 text-left w-full cursor-pointer transition-colors",
              summaryClassName
            )}
          >
            <p className="text-[10px] sm:text-[11px] text-[#0E4D41] font-medium leading-tight truncate">
              {summary}
            </p>
          </button>
        ) : (
          <div
            className={cn(
              "bg-[#F7F9F8] border border-[#EBECEB] px-2 py-1.5 sm:p-2.5 rounded-[10px] mt-2",
              summaryClassName
            )}
          >
            <p className="text-[10px] sm:text-[11px] text-[#0E4D41] font-medium leading-tight truncate">
              {summary}
            </p>
          </div>
        )
      ) : null}
    </Card>
  )
}

