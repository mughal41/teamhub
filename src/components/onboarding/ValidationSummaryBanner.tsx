import * as React from "react";
import { AlertCircle, Info, UserCheck } from "lucide-react";
import type { Employee } from "../../lib/db";
import type { ValidationIssue } from "../../lib/onboardingValidation";

export function ValidationSummaryBanner({
  errors,
  warnings,
  showErrors,
  formerMatches,
  linkedRehireId,
  linkedRehireConfirmed,
  onFocusField,
  onLinkRehire,
  onConfirmNewHire,
}: {
  errors: ValidationIssue[];
  warnings: ValidationIssue[];
  showErrors: boolean;
  formerMatches: Employee[];
  linkedRehireId: string | null;
  linkedRehireConfirmed: boolean;
  onFocusField: (field: string) => void;
  onLinkRehire: (emp: Employee) => void;
  onConfirmNewHire: () => void;
}) {
  const visibleErrors = showErrors ? errors : [];
  const hasRehirePrompt = !linkedRehireConfirmed && formerMatches.length > 0;
  const nonRehireWarnings = warnings.filter((w) => w.label !== "Potential Rehire Match");

  if (
    visibleErrors.length === 0 &&
    !hasRehirePrompt &&
    nonRehireWarnings.length === 0 &&
    !linkedRehireId
  ) {
    return null;
  }

  return (
    <div className="space-y-2.5">
      {visibleErrors.length > 0 && (
        <div
          role="alert"
          aria-live="assertive"
          className="rounded-xl border border-[#CBD5E1] bg-[#F7F9F8] p-3.5 space-y-2"
        >
          <div className="flex items-center gap-2 text-xs font-bold text-[#182B27]">
            <AlertCircle className="h-4 w-4 text-[#0E4D41] shrink-0" />
            <span>
              Please resolve {visibleErrors.length} required{" "}
              {visibleErrors.length === 1 ? "item" : "items"} before adding:
            </span>
          </div>
          <ul className="space-y-1 pl-6 list-disc text-xs text-[#475569]">
            {visibleErrors.map((err) => (
              <li key={`${err.field}-${err.message}`}>
                <button
                  type="button"
                  onClick={() => onFocusField(err.field)}
                  className="text-left font-semibold text-[#0E4D41] underline hover:text-[#0B3C32] cursor-pointer"
                >
                  {err.label}
                </button>
                : {err.message}
              </li>
            ))}
          </ul>
        </div>
      )}

      {hasRehirePrompt && (
        <div className="rounded-xl border border-[#DCE2E0] bg-[#FAFBFB] p-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-start gap-2.5 text-xs text-[#203430]">
            <UserCheck className="h-4 w-4 text-[#0E4D41] shrink-0 mt-0.5" />
            <div>
              <p className="font-bold">
                Possible rehire match: {formerMatches[0].name} ({formerMatches[0].id} ·{" "}
                {formerMatches[0].status})
              </p>
              <p className="text-[11px] text-[#63716E] mt-0.5">
                Link this record to preserve historical context or confirm as a distinct new hire.
              </p>
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => onLinkRehire(formerMatches[0])}
              className="h-8 px-3 rounded-lg border border-[#0E4D41] bg-[#E4F2D3]/60 text-[#0E4D41] text-xs font-semibold cursor-pointer"
            >
              Link as Rehire
            </button>
            <button
              type="button"
              onClick={onConfirmNewHire}
              className="h-8 px-3 rounded-lg border border-[#DCE2E0] bg-white text-[#203430] text-xs font-semibold cursor-pointer"
            >
              Continue as New Hire
            </button>
          </div>
        </div>
      )}

      {linkedRehireId && (
        <div className="rounded-xl border border-[#0E4D41]/25 bg-[#F8FCF3] px-3.5 py-2.5 text-xs text-[#0E4D41] font-semibold flex items-center gap-2">
          <UserCheck className="h-4 w-4 shrink-0" />
          <span>Linked as Rehire referencing prior employee record {linkedRehireId}.</span>
        </div>
      )}

      {nonRehireWarnings.length > 0 && (
        <div
          role="status"
          className="rounded-xl border border-[#DCE2E0] bg-[#FAFBFB] px-3.5 py-2.5 space-y-1"
        >
          {nonRehireWarnings.map((w) => (
            <div
              key={`${w.field}-${w.message}`}
              className="flex items-start gap-2 text-xs text-[#203430]"
            >
              <Info className="h-3.5 w-3.5 text-[#0E4D41] shrink-0 mt-0.5" />
              <span>
                <strong className="font-semibold">{w.label}:</strong> {w.message}
              </span>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
