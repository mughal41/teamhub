import * as React from "react";
import { Link } from "react-router-dom";
import { X, CheckCircle, Edit, Calendar, AlertCircle } from "lucide-react";
import { Employee, PayStructure, EmployeeCompensationOverride } from "../../lib/db";
import { cn } from "../../lib/utils";
import { getCurrentBaseSalary } from "../../lib/finance";

export interface EmployeeOverrideModalProps {
  isOpen: boolean;
  onClose: () => void;
  employee: Employee | null;
  structure: PayStructure | null;
  existingOverride?: EmployeeCompensationOverride | null;
  onSaveOverride: (override: EmployeeCompensationOverride) => void;
  presentation?: "modal" | "page";
}

export function EmployeeOverrideModal({
  isOpen,
  onClose,
  employee,
  structure,
  existingOverride,
  onSaveOverride,
  presentation = "modal",
}: EmployeeOverrideModalProps) {
  const isPage = presentation === "page";
  if (!isOpen || !employee || !structure) return null;

  // Read-only: base salary changes only through Increments (approval, effective date, audit)
  const baseSalary = getCurrentBaseSalary(employee);
  const [componentOverrides, setComponentOverrides] = React.useState<
    { componentId: string; overrideAmount: number; reason: string; effectiveDate: string }[]
  >(existingOverride?.componentOverrides || []);
  const [customNotes, setCustomNotes] = React.useState(existingOverride?.customNotes || "");
  const [validationError, setValidationError] = React.useState<string | null>(null);

  // Manage individual component override values
  const getOverrideValue = (compId: string, defaultVal: number = 0) => {
    const found = componentOverrides.find((c) => c.componentId === compId);
    return found ? found.overrideAmount : defaultVal;
  };

  const handleUpdateComponent = (compId: string, amount: number, reason: string) => {
    setComponentOverrides((prev) => {
      const filtered = prev.filter((c) => c.componentId !== compId);
      if (amount <= 0 && !reason) return filtered;
      return [
        ...filtered,
        {
          componentId: compId,
          overrideAmount: amount,
          reason: reason || "Contractual amendment",
          effectiveDate: "01 Jan 2035",
        },
      ];
    });
  };

  const handleSave = () => {
    const before = JSON.stringify(
      (existingOverride?.componentOverrides || []).map((c) => [c.componentId, c.overrideAmount]).sort()
    );
    const after = JSON.stringify(componentOverrides.map((c) => [c.componentId, c.overrideAmount]).sort());
    const changed = before !== after;
    if (changed && customNotes.trim().length < 10) {
      setValidationError("Write the justification for this change (at least 10 characters) — it goes into the audit log.");
      return;
    }
    // Base salary and increment history are kept by the page; only allowances are sent.
    // The justification becomes the reason on every changed allowance.
    const prevAmounts = new Map((existingOverride?.componentOverrides || []).map((c) => [c.componentId, c.overrideAmount]));
    onSaveOverride({
      employeeId: employee.id,
      structureId: structure.id,
      componentOverrides: componentOverrides.map((c) =>
        prevAmounts.get(c.componentId) === c.overrideAmount ? c : { ...c, reason: customNotes.trim() }
      ),
      customNotes,
    });
    onClose();
  };

  return (
    <div
      className={
        isPage
          ? "w-full"
          : "fixed inset-0 bg-[#161c1a]/60 backdrop-blur-[3px] z-50 flex items-end sm:items-center justify-center p-0 sm:p-4 animate-in fade-in duration-200"
      }
      onClick={isPage ? undefined : onClose}
    >
      <div
        className={
          isPage
            ? "bg-white w-full rounded-[16px] shadow-sm flex flex-col overflow-hidden border border-[#EBECEB] select-none"
            : "bg-white w-full max-w-[620px] max-h-[92dvh] sm:max-h-[90vh] rounded-t-2xl sm:rounded-[16px] shadow-2xl flex flex-col overflow-hidden border border-[#EBECEB] select-none"
        }
        onClick={(e) => e.stopPropagation()}
      >
        {!isPage && (
          <div className="sm:hidden flex justify-center pt-2 pb-0.5 bg-white shrink-0">
            <div className="h-1 w-9 rounded-full bg-slate-200" />
          </div>
        )}
        {/* Header */}
        <div className="px-3.5 sm:px-5 py-2.5 sm:py-3.5 border-b border-[#EBECEB] flex items-center justify-between gap-2 shrink-0 bg-white">
          <div className="min-w-0">
            <h3 className="font-display text-[15px] sm:text-[17px] font-bold text-[#203430] tracking-[-0.03em] leading-none truncate">
              Customize Compensation
            </h3>
            <p className="text-[10.5px] sm:text-xs text-[#63716E] mt-1 truncate">
              Individual override for <strong>{employee.name}</strong> ({employee.id})
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="w-7 h-7 sm:w-8 sm:h-8 rounded-full flex items-center justify-center text-[#63716E] hover:text-[#203430] hover:bg-[#F7F7F7] transition-colors cursor-pointer shrink-0"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Employee Strip */}
        <div className="px-3.5 sm:px-5 py-2 sm:py-2.5 bg-[#F7F7F7] border-b border-[#EBECEB] flex flex-wrap items-center justify-between gap-2 text-[11px] sm:text-xs text-[#63716E] shrink-0">
          <div className="flex items-center gap-1.5 flex-wrap">
            <span className="font-semibold text-[#203430]">Structure:</span>
            <span className="bg-white px-2 py-0.5 rounded border border-[#EBECEB] text-[#0E4D41] font-bold">
              {structure.name}
            </span>
          </div>
          <span>Dept: {employee.dept}</span>
        </div>

        {/* Body */}
        <div className="p-3.5 sm:p-5 overflow-y-auto overflow-x-hidden space-y-3 sm:space-y-4 text-left flex-1 min-h-0">
          {validationError && (
            <div className="bg-amber-50 border border-amber-200 text-amber-800 text-xs px-3.5 py-2.5 rounded-xl flex items-center gap-2">
              <AlertCircle className="h-4 w-4 shrink-0 text-amber-600" />
              <span>{validationError}</span>
            </div>
          )}

          {/* Individual Base Salary */}
          <div className="bg-white border border-[#EBECEB] rounded-xl p-3.5 shadow-2xs space-y-2">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <span className="text-xs font-bold text-[#203430] block">
                  Contractual Base Salary ($)
                </span>
                <span className="text-[10px] text-[#63716E]">
                  Changed only through Increments (approval + effective date)
                </span>
              </div>
              <div className="flex items-center gap-2">
                <span className="w-28 h-8 px-2.5 flex items-center justify-end font-bold text-xs bg-[#F7F7F7] border border-[#EBECEB] rounded-lg text-[#63716E] tabular-nums">
                  {baseSalary.toLocaleString()}
                </span>
                <Link
                  to="/compensation/increments"
                  onClick={onClose}
                  className="text-[11px] font-bold text-[#0E4D41] hover:underline whitespace-nowrap"
                >
                  Increments →
                </Link>
              </div>
            </div>
          </div>

          {/* Component Overrides */}
          <div className="space-y-2">
            <p className="text-[11px] font-bold text-[#63716E] uppercase tracking-wider">
              Allowance Overrides & Waivers
            </p>

            <div className="space-y-2">
              {structure.earnings
                .filter((c) => c.id !== "comp-base")
                .map((comp) => {
                  const currentVal = getOverrideValue(comp.id, comp.defaultAmount || 0);
                  const isOverridden = componentOverrides.some(
                    (c) => c.componentId === comp.id
                  );

                  return (
                    <div
                      key={comp.id}
                      className={cn(
                        "p-3 rounded-xl border transition-all text-xs space-y-2",
                        isOverridden
                          ? "bg-[#F7F9F8] border-[#35BFA3]/40"
                          : "bg-white border-[#EBECEB]"
                      )}
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div>
                          <div className="flex items-center gap-1.5">
                            <span className="font-semibold text-[#203430]">{comp.name}</span>
                            {isOverridden && (
                              <span className="text-[9px] bg-[#E4F2D3] text-[#0E4D41] font-bold px-1.5 py-0.2 rounded">
                                Customized
                              </span>
                            )}
                          </div>
                          <p className="text-[10px] text-[#63716E]">
                            Standard template: ${comp.defaultAmount || 0}
                          </p>
                        </div>

                        <div className="flex items-center gap-2">
                          <span className="text-[10px] text-[#63716E]">Amount: $</span>
                          <input
                            type="number"
                            value={currentVal}
                            onChange={(e) =>
                              handleUpdateComponent(
                                comp.id,
                                parseFloat(e.target.value) || 0,
                                "Contractual adjustment"
                              )
                            }
                            className="w-20 h-7 px-2 text-right text-xs bg-[#F7F7F7] border border-[#EBECEB] rounded-md outline-none focus:border-[#35BFA3] tabular-nums"
                          />
                        </div>
                      </div>
                    </div>
                  );
                })}
            </div>
          </div>

          {/* Reason / Notes */}
          <div className="space-y-1.5">
            <label className="text-[11px] font-bold text-[#63716E] uppercase tracking-wider block">
              Authorization Justification / Contract Notes
            </label>
            <textarea
              rows={2}
              value={customNotes}
              onChange={(e) => setCustomNotes(e.target.value)}
              placeholder="e.g. Senior promotion tier allowance amendment approved by HR Director."
              className="w-full p-2.5 text-xs bg-[#F7F7F7] border border-[#EBECEB] rounded-xl outline-none focus:border-[#35BFA3] resize-none"
            />
          </div>
        </div>

        {/* Footer */}
        <div className="px-3.5 sm:px-5 py-2.5 sm:py-3.5 border-t border-[#EBECEB] bg-[#F7F7F7] grid grid-cols-2 sm:flex items-center justify-end gap-2 shrink-0">
          <button
            type="button"
            onClick={onClose}
            className="h-9 px-4 rounded-xl border border-[#DCE2E0] bg-white text-xs font-semibold text-[#203430] hover:bg-[#F7F9F8] transition-colors cursor-pointer"
          >
            Cancel
          </button>
          <button
            type="button"
            onClick={handleSave}
            className="h-9 px-5 rounded-xl text-xs font-bold text-white bg-[#35BFA3] hover:bg-[#28C2A9] transition-colors shadow-2xs cursor-pointer"
          >
            Save Overrides
          </button>
        </div>
      </div>
    </div>
  );
}
