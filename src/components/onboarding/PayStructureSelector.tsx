import * as React from "react";
import { AlertTriangle, CheckCircle2, Layers } from "lucide-react";
import type { PayStructure } from "../../lib/db";
import { TeamHubSelect, type TeamHubSelectOption } from "../ui/TeamHubSelect";
import { cn } from "@/src/lib/utils";

export interface StructureApplicability {
  level: "recommended" | "eligible" | "incompatible";
  badge: string;
  reason: string;
}

export function evaluatePayStructureApplicability(
  structure: PayStructure,
  department: string,
  employmentType: string
): StructureApplicability {
  const isIntern = employmentType === "Internship";
  const isContractor = employmentType === "Contract" || employmentType === "Freelance";
  const isInternStruct =
    structure.id === "STRUC-004" ||
    structure.name.toLowerCase().includes("intern");
  const isExecStruct = structure.name.toLowerCase().includes("executive");
  const deptMatch = structure.assignedDepartments?.some(
    (d) => d.toLowerCase() === department.toLowerCase()
  );

  if (structure.status !== "Active") {
    return {
      level: "incompatible",
      badge: "Inactive",
      reason: "This pay structure is archived or draft — verify payroll rules before use.",
    };
  }
  if (isIntern && !isInternStruct) {
    return {
      level: "incompatible",
      badge: "Incompatible",
      reason: "Salaried/staff deduction slabs typically do not apply to internship stipends.",
    };
  }
  if (!isIntern && isInternStruct) {
    return {
      level: "incompatible",
      badge: "Incompatible",
      reason: `Internship stipend structure may omit benefits expected for ${employmentType} hires.`,
    };
  }
  if (isIntern && isInternStruct) {
    return {
      level: "recommended",
      badge: "Recommended",
      reason: "Tailored for fixed-term internship stipends and streamlined deductions.",
    };
  }
  if (isContractor && isExecStruct) {
    return {
      level: "incompatible",
      badge: "Review",
      reason: "Executive benefit deductions rarely apply to external contractor engagements.",
    };
  }
  if (deptMatch) {
    return {
      level: "recommended",
      badge: "Recommended",
      reason: `Assigned default for ${department}.`,
    };
  }
  return {
    level: "eligible",
    badge: "Eligible",
    reason: "Compatible alternative company pay structure.",
  };
}

export function findRecommendedStructureForContext(
  payStructures: PayStructure[],
  department: string,
  employmentType: string
): PayStructure | null {
  const ranked = payStructures
    .filter((s) => s.status === "Active")
    .map((s) => ({
      s,
      app: evaluatePayStructureApplicability(s, department, employmentType),
    }));
  return (
    ranked.find((r) => r.app.level === "recommended")?.s ||
    ranked.find((r) => r.app.level === "eligible")?.s ||
    null
  );
}

export function PayStructureSelector({
  payStructures,
  value,
  department,
  employmentType,
  provenanceLabel,
  showFeedbackBanner = true,
  onChange,
}: {
  payStructures: PayStructure[];
  value: string;
  department: string;
  employmentType: string;
  provenanceLabel?: string;
  showFeedbackBanner?: boolean;
  onChange: (structureId: string) => void;
}) {
  const selected = React.useMemo(
    () => payStructures.find((s) => s.id === value) || payStructures[0] || null,
    [payStructures, value]
  );

  const selectedStatus = React.useMemo(
    () =>
      selected
        ? evaluatePayStructureApplicability(selected, department, employmentType)
        : null,
    [selected, department, employmentType]
  );

  const recommendedAlternative = React.useMemo(() => {
    if (!selectedStatus || selectedStatus.level !== "incompatible") return null;
    const alt = findRecommendedStructureForContext(payStructures, department, employmentType);
    return alt && alt.id !== selected?.id ? alt : null;
  }, [department, employmentType, payStructures, selected?.id, selectedStatus]);

  const options = React.useMemo<TeamHubSelectOption[]>(() => {
    return payStructures.map((s) => {
      const app = evaluatePayStructureApplicability(s, department, employmentType);
      const earningsCount = Math.max(0, (s.earnings?.length || 1) - 1);
      return {
        value: s.id,
        label: s.name,
        subtitle: `${app.badge} · ${s.applicableScope} · ${earningsCount} allowances, ${s.deductions?.length || 0} deductions`,
        meta: app.level === "recommended" ? "Recommended" : app.badge === "Incompatible" ? "Conflict" : undefined,
      };
    });
  }, [payStructures, department, employmentType]);

  return (
    <div className="space-y-2">
      <div className="flex items-center justify-between gap-2">
        <label
          htmlFor="field-payStructureId"
          className="text-[13px] font-semibold text-[#203430]"
        >
          Pay Structure
        </label>
        {provenanceLabel && (
          <span className="text-[11px] font-medium text-[#0E4D41]">{provenanceLabel}</span>
        )}
      </div>

      <TeamHubSelect
        id="field-payStructureId"
        ariaLabel="Pay Structure"
        value={value}
        options={options}
        searchable
        searchPlaceholder="Search pay structures by name or department..."
        minMenuWidth={320}
        onChange={onChange}
      />

      {showFeedbackBanner && selected && selectedStatus && (
        <div
          className={cn(
            "rounded-xl border px-3 py-2 text-[11.5px] flex items-start justify-between gap-2",
            selectedStatus.level === "incompatible"
              ? "border-[#CBD5E1] bg-[#F7F9F8] text-[#203430]"
              : selectedStatus.level === "recommended"
                ? "border-[#DCE2E0] bg-[#F8FCF3] text-[#203430]"
                : "border-[#EBECEB] bg-[#FAFBFB] text-[#63716E]"
          )}
        >
          <div className="flex items-start gap-2 min-w-0">
            {selectedStatus.level === "incompatible" ? (
              <AlertTriangle className="h-3.5 w-3.5 text-[#475569] shrink-0 mt-0.5" />
            ) : selectedStatus.level === "recommended" ? (
              <CheckCircle2 className="h-3.5 w-3.5 text-[#0E4D41] shrink-0 mt-0.5" />
            ) : (
              <Layers className="h-3.5 w-3.5 text-[#63716E] shrink-0 mt-0.5" />
            )}
            <div className="min-w-0">
              <span className="font-semibold text-[#203430]">
                {selectedStatus.badge}:{" "}
              </span>
              <span>{selectedStatus.reason}</span>
            </div>
          </div>

          {recommendedAlternative && (
            <button
              type="button"
              onClick={() => onChange(recommendedAlternative.id)}
              className="shrink-0 h-7 px-2.5 rounded-lg border border-[#DCE2E0] bg-white hover:bg-[#EFF6EA] hover:border-[#0E4D41]/40 text-[11px] font-semibold text-[#0E4D41] cursor-pointer transition-colors"
            >
              Switch to {recommendedAlternative.name.split(" ")[0]}
            </button>
          )}
        </div>
      )}
    </div>
  );
}
