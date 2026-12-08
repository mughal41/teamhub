import * as React from "react";
import { AlertCircle, Check, Clock } from "lucide-react";
import { cn } from "@/src/lib/utils";

export type StepperStageStatus =
  | "current"
  | "completed"
  | "reviewed_with_outstanding"
  | "incomplete"
  | "attention";

export interface OnboardingStepperStage<TId extends string | number = number> {
  id: TId;
  title: string;
  subtitle?: string;
  status: StepperStageStatus;
}

export function OnboardingStepper<TId extends string | number = number>({
  stages,
  currentId,
  onSelect,
  ariaLabel = "Onboarding stages",
}: {
  stages: OnboardingStepperStage<TId>[];
  currentId: TId;
  onSelect: (id: TId) => void;
  ariaLabel?: string;
}) {
  return (
    <nav aria-label={ariaLabel} className="w-full">
      {/* Connected 4-Stage Guided Track (2x2 labeled cards on mobile, 4-col connected row on sm+) */}
      <div className="relative">
        {/* Continuous horizontal connector line behind stage cards on single-row viewports */}
        <div
          aria-hidden="true"
          className="hidden sm:block absolute left-12 right-12 top-1/2 -translate-y-1/2 h-[2px] bg-[#DCE2E0] z-0"
        />

        <ol className="relative z-10 grid grid-cols-2 sm:grid-cols-4 gap-2 sm:gap-3">
          {stages.map((stage, idx) => {
            const isCurrent = stage.id === currentId || stage.status === "current";
            const isCompleted = !isCurrent && stage.status === "completed";
            const isReviewedOpen =
              !isCurrent && stage.status === "reviewed_with_outstanding";
            const isAttention = stage.status === "attention";

            return (
              <li key={String(stage.id)} className="min-w-0">
                <button
                  type="button"
                  onClick={() => onSelect(stage.id)}
                  aria-current={isCurrent ? "step" : undefined}
                  aria-label={`${stage.title}${stage.subtitle ? ` (${stage.subtitle})` : ""}`}
                  className={cn(
                    "w-full min-h-[54px] sm:min-h-[68px] rounded-xl border px-2.5 py-2 sm:px-3.5 sm:py-3 text-left transition-all duration-150 cursor-pointer flex items-center justify-start gap-2 sm:gap-2.5 h-full",
                    isCurrent
                      ? "border-[1.5px] border-[#0E4D41] bg-white shadow-xs"
                      : isAttention
                        ? "border-[#CBD5E1] bg-[#F7F9F8] hover:border-[#94A3B8] hover:bg-[#F1F5F9]"
                        : isCompleted
                          ? "border-[#CFE5C6] bg-white hover:border-[#35BFA3] hover:bg-[#FAFDF9]"
                          : isReviewedOpen
                            ? "border-[#D6DFDC] bg-[#FAFBFB] hover:border-[#0E4D41]/40 hover:bg-white"
                            : "border-[#EBECEB] bg-white hover:border-[#CBD4D1] hover:bg-[#FAFBFB]"
                  )}
                >
                  <span
                    className={cn(
                      "h-6 w-6 sm:h-7 sm:w-7 rounded-full text-[11px] sm:text-[12px] font-bold flex items-center justify-center shrink-0 tabular-nums transition-colors duration-150",
                      isCurrent
                        ? "bg-[#0E4D41] text-white"
                        : isAttention
                          ? "bg-[#E2E8F0] text-[#334155] border border-[#CBD5E1]"
                          : isCompleted
                            ? "bg-[#E4F2D3] text-[#0E4D41] border border-[#C6E2B8]"
                            : isReviewedOpen
                              ? "bg-[#EAF0EE] text-[#2C5950] border border-[#CFDAD6]"
                              : "bg-[#F4F6F5] border border-[#DCE2E0] text-[#4B5855]"
                    )}
                  >
                    {isCompleted ? (
                      <Check className="h-3 w-3 sm:h-3.5 sm:w-3.5 text-[#0E4D41]" />
                    ) : isAttention ? (
                      <AlertCircle className="h-3 w-3 sm:h-3.5 sm:w-3.5 text-[#334155]" />
                    ) : isReviewedOpen ? (
                      <Clock className="h-3 w-3 sm:h-3.5 sm:w-3.5 text-[#2C5950]" />
                    ) : (
                      idx + 1
                    )}
                  </span>

                  <div className="min-w-0 flex-1">
                    <p
                      className={cn(
                        "text-[12px] sm:text-[13px] font-semibold leading-tight break-words",
                        isCurrent
                          ? "text-[#0E4D41]"
                          : isAttention
                            ? "text-[#203430]"
                            : "text-[#203430]"
                      )}
                    >
                      {stage.title}
                    </p>
                    {stage.subtitle && (
                      <p
                        className={cn(
                          "text-[10px] sm:text-[11px] leading-tight mt-0.5 sm:truncate",
                          isAttention
                            ? "text-[#475569] font-medium"
                            : isCurrent
                              ? "text-[#2C5950]"
                              : isReviewedOpen
                                ? "text-[#2C5950]"
                                : "text-[#63716E]"
                        )}
                      >
                        {isAttention && !isCurrent
                          ? "Needs attention"
                          : isReviewedOpen
                            ? "Reviewed · items open"
                            : stage.subtitle}
                      </p>
                    )}
                  </div>
                </button>
              </li>
            );
          })}
        </ol>
      </div>
    </nav>
  );
}
