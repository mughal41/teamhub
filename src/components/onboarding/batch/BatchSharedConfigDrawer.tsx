import * as React from "react";
import { CheckCircle2, Layers, RotateCcw, ShieldCheck, Sliders, Undo2, X } from "lucide-react";
import type { Employee, PayStructure } from "../../../lib/db";
import {
  ONBOARDING_TEMPLATES,
  ORG_DEPARTMENTS,
  SUPPORTED_CURRENCIES,
  getOrganizationRuntimeConfig,
} from "../../../lib/onboardingPresets";
import type {
  BatchSharedConfigInput,
  SharedConfigPreviewDiff,
} from "./useBatchOnboarding";
import {
  TeamHubSelect,
  buildPeopleOptions,
  type TeamHubSelectOption,
} from "../../ui/TeamHubSelect";
import { TeamHubDatePicker } from "../../ui/DatePicker";
import { cn } from "@/src/lib/utils";

export const INITIAL_BATCH_SHARED_CONFIG: BatchSharedConfigInput = {
  scope: "all",
  department: "",
  employmentType: "",
  workModel: "",
  officeLocation: "",
  joinDateISO: "",
  currency: "",
  payFrequency: "",
  payStructureId: "",
  reportingManagerId: "__KEEP__",
  salaryAmount: "",
  overwriteManualSalary: false,
  overwriteManualFields: false,
};

export function SharedConfigurationEditor({
  cfg,
  setCfg,
  templateId,
  setTemplateId,
  totalRows,
  selectedCount,
  payStructures,
  managers,
}: {
  cfg: BatchSharedConfigInput;
  setCfg: React.Dispatch<React.SetStateAction<BatchSharedConfigInput>>;
  templateId: string;
  setTemplateId: (id: string) => void;
  totalRows: number;
  selectedCount: number;
  payStructures: PayStructure[];
  managers: Employee[];
}) {
  const orgConfig = React.useMemo(() => getOrganizationRuntimeConfig(), []);

  const templateOptions: TeamHubSelectOption[] = [
    { value: "", label: "Choose template...", subtitle: "Optional role preset" },
    ...ONBOARDING_TEMPLATES.map((t) => ({
      value: t.id,
      label: t.name,
      subtitle: `${t.employmentType} · ${t.workModel}`,
    })),
  ];

  const managerOptions: TeamHubSelectOption[] = [
    {
      value: "__KEEP__",
      label: "Keep existing row value",
      subtitle: "Do not change manager assignments",
      initials: "—",
    },
    ...buildPeopleOptions(managers, false),
  ];

  return (
    <div className="space-y-5 text-left">
      {/* Scope Selector */}
      <section className="space-y-2">
        <span className="text-[11px] font-bold uppercase tracking-wider text-[#63716E] block">
          Target Scope
        </span>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
          <button
            type="button"
            disabled={selectedCount === 0}
            onClick={() => setCfg((p) => ({ ...p, scope: "selected" }))}
            className={cn(
              "px-3 py-2.5 rounded-xl border text-left text-xs transition-colors cursor-pointer disabled:opacity-45 disabled:cursor-not-allowed",
              cfg.scope === "selected" && selectedCount > 0
                ? "border-[#0E4D41] bg-[#F8FCF3] text-[#0E4D41] font-semibold"
                : "border-[#DCE2E0] bg-white text-[#203430]"
            )}
          >
            Selected rows ({selectedCount})
          </button>
          <button
            type="button"
            onClick={() => setCfg((p) => ({ ...p, scope: "all" }))}
            className={cn(
              "px-3 py-2.5 rounded-xl border text-left text-xs transition-colors cursor-pointer",
              cfg.scope === "all" || selectedCount === 0
                ? "border-[#0E4D41] bg-[#F8FCF3] text-[#0E4D41] font-semibold"
                : "border-[#DCE2E0] bg-white text-[#203430]"
            )}
          >
            All draft rows ({totalRows})
          </button>
        </div>
      </section>

      {/* Role & Placement Defaults */}
      <section className="pt-4 border-t border-[#EBECEB] space-y-3">
        <h3 className="text-xs font-bold text-[#203430]">Placement &amp; Schedule</h3>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
          <div className="space-y-1 sm:col-span-2">
            <span className="font-semibold text-[#63716E] block">Role Template Preset</span>
            <TeamHubSelect
              size="sm"
              ariaLabel="Apply Template Preset"
              value={templateId}
              options={templateOptions}
              onChange={(val) => {
                setTemplateId(val);
                const tpl = ONBOARDING_TEMPLATES.find((t) => t.id === val);
                if (tpl) {
                  setCfg((p) => ({
                    ...p,
                    employmentType: tpl.employmentType,
                    workModel: tpl.workModel,
                    payStructureId: tpl.payStructureId || "",
                    payFrequency: tpl.payFrequency,
                  }));
                }
              }}
            />
          </div>

          <div className="space-y-1">
            <span className="font-semibold text-[#63716E] block">Department</span>
            <TeamHubSelect
              size="sm"
              ariaLabel="Shared Department"
              value={cfg.department || ""}
              options={[
                { value: "", label: "Keep existing row value" },
                ...ORG_DEPARTMENTS.map((d) => ({ value: d, label: d })),
              ]}
              onChange={(val) => setCfg((p) => ({ ...p, department: val }))}
            />
          </div>

          <div className="space-y-1">
            <span className="font-semibold text-[#63716E] block">Office Location</span>
            <TeamHubSelect
              size="sm"
              ariaLabel="Shared Office Location"
              value={cfg.officeLocation || ""}
              options={[
                { value: "", label: "Keep existing row value" },
                ...orgConfig.officeLocations.map((loc) => ({ value: loc, label: loc })),
              ]}
              onChange={(val) => setCfg((p) => ({ ...p, officeLocation: val }))}
            />
          </div>

          <div className="space-y-1">
            <span className="font-semibold text-[#63716E] block">Employment Type</span>
            <TeamHubSelect
              size="sm"
              ariaLabel="Shared Employment Type"
              value={cfg.employmentType || ""}
              options={[
                { value: "", label: "Keep existing row value" },
                { value: "Full-Time", label: "Full-Time" },
                { value: "Part-Time", label: "Part-Time" },
                { value: "Contract", label: "Contract" },
                { value: "Internship", label: "Internship" },
              ]}
              onChange={(val) => setCfg((p) => ({ ...p, employmentType: val }))}
            />
          </div>

          <div className="space-y-1">
            <span className="font-semibold text-[#63716E] block">Work Model</span>
            <TeamHubSelect
              size="sm"
              ariaLabel="Shared Work Model"
              value={cfg.workModel || ""}
              options={[
                { value: "", label: "Keep existing row value" },
                { value: "On-Site", label: "On-Site" },
                { value: "Hybrid", label: "Hybrid" },
                { value: "Remote", label: "Remote" },
              ]}
              onChange={(val) => setCfg((p) => ({ ...p, workModel: val }))}
            />
          </div>

          <div className="space-y-1">
            <span className="font-semibold text-[#63716E] block">Reporting Manager</span>
            <TeamHubSelect
              size="sm"
              searchable
              minMenuWidth={250}
              searchPlaceholder="Search manager..."
              ariaLabel="Shared Reporting Manager"
              value={cfg.reportingManagerId || "__KEEP__"}
              options={managerOptions}
              onChange={(val) => setCfg((p) => ({ ...p, reportingManagerId: val }))}
            />
          </div>

          <div className="space-y-1">
            <span className="font-semibold text-[#63716E] block">Start Date</span>
            <TeamHubDatePicker
              mode="date"
              enableYearSelect
              fullWidth
              valueISO={cfg.joinDateISO || ""}
              placeholder="Keep existing date"
              onChangeISO={(iso) => setCfg((p) => ({ ...p, joinDateISO: iso }))}
              ariaLabel="Shared Start Date"
              align="left"
              buttonClassName="w-full h-9 text-xs rounded-lg border-[#DCE2E0]"
            />
          </div>
        </div>
      </section>

      {/* Compensation Defaults */}
      <section className="pt-4 border-t border-[#EBECEB] space-y-3">
        <h3 className="text-xs font-bold text-[#203430]">Compensation Defaults</h3>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
          <div className="space-y-1 sm:col-span-2">
            <span className="font-semibold text-[#63716E] block">Pay Structure</span>
            <TeamHubSelect
              size="sm"
              ariaLabel="Shared Pay Structure"
              value={cfg.payStructureId || ""}
              options={[
                { value: "", label: "Keep existing row value" },
                ...payStructures.map((s) => ({
                  value: s.id,
                  label: s.name,
                  subtitle: `${s.earnings?.length || 0} earnings · ${s.deductions?.length || 0} deductions`,
                })),
              ]}
              onChange={(val) => setCfg((p) => ({ ...p, payStructureId: val }))}
            />
          </div>

          <div className="space-y-1">
            <span className="font-semibold text-[#63716E] block">Currency</span>
            <TeamHubSelect
              size="sm"
              ariaLabel="Shared Currency"
              value={cfg.currency || ""}
              options={[
                { value: "", label: "Keep existing row value" },
                ...SUPPORTED_CURRENCIES.map((c) => ({
                  value: c.code,
                  label: `${c.code} (${c.symbol})`,
                  subtitle: c.name,
                })),
              ]}
              onChange={(val) => setCfg((p) => ({ ...p, currency: val }))}
            />
          </div>

          <div className="space-y-1">
            <span className="font-semibold text-[#63716E] block">Pay Frequency</span>
            <TeamHubSelect
              size="sm"
              ariaLabel="Shared Pay Frequency"
              value={cfg.payFrequency || ""}
              options={[
                { value: "", label: "Keep existing row value" },
                { value: "Monthly", label: "Monthly" },
                { value: "Bi-Weekly", label: "Bi-Weekly" },
                { value: "Hourly", label: "Hourly" },
              ]}
              onChange={(val) =>
                setCfg((p) => ({
                  ...p,
                  payFrequency: val as BatchSharedConfigInput["payFrequency"],
                }))
              }
            />
          </div>

          <div className="space-y-1 sm:col-span-2">
            <label
              htmlFor="shared-bulk-salary"
              className="font-semibold text-[#63716E] block"
            >
              Bulk Base Compensation (Optional)
            </label>
            <input
              id="shared-bulk-salary"
              type="text"
              inputMode="decimal"
              value={cfg.salaryAmount || ""}
              onChange={(e) => setCfg((p) => ({ ...p, salaryAmount: e.target.value }))}
              placeholder="Leave blank to preserve individual salaries"
              className="w-full h-9 px-3 rounded-lg border border-[#DCE2E0] bg-white text-xs text-[#203430] tabular-nums outline-none focus:border-[#0E4D41]"
            />
          </div>
        </div>

        <div className="space-y-2 pt-1 text-xs">
          <label className="flex items-start gap-2 cursor-pointer text-[#203430]">
            <input
              type="checkbox"
              checked={Boolean(cfg.overwriteManualFields)}
              onChange={(e) =>
                setCfg((p) => ({ ...p, overwriteManualFields: e.target.checked }))
              }
              className="accent-[#0E4D41] mt-0.5"
            />
            <span>Overwrite existing manual role, model, or manager customizations</span>
          </label>

          <label className="flex items-start gap-2 cursor-pointer text-[#203430]">
            <input
              type="checkbox"
              checked={Boolean(cfg.overwriteManualSalary)}
              onChange={(e) =>
                setCfg((p) => ({ ...p, overwriteManualSalary: e.target.checked }))
              }
              className="accent-[#0E4D41] mt-0.5"
            />
            <span>
              Also replace accepted recruitment offer salaries and manual salary entries
            </span>
          </label>
        </div>
      </section>
    </div>
  );
}

export function SharedConfigurationPreviewPanel({
  diff,
  totalRows,
  canUndo,
  onUndo,
  onApply,
  onReset,
}: {
  diff: SharedConfigPreviewDiff;
  totalRows: number;
  canUndo?: boolean;
  onUndo?: () => void;
  onApply: () => void;
  onReset: () => void;
}) {
  return (
    <aside
      aria-label="Shared Configuration Preview"
      className="rounded-2xl border border-[#EBECEB] bg-white p-5 space-y-4 text-left sticky top-4"
    >
      <div className="space-y-1">
        <div className="flex items-center gap-2 text-sm font-bold text-[#203430]">
          <Sliders className="h-4 w-4 text-[#0E4D41]" />
          <span>Shared Configuration Preview</span>
        </div>
        <p className="text-xs text-[#63716E] leading-relaxed">
          These settings will apply to{" "}
          <strong className="text-[#203430]">
            {diff.targetCount} {diff.targetCount === 1 ? "employee" : "employees"}
          </strong>
          .
        </p>
      </div>

      {/* What will be applied */}
      <div className="space-y-2">
        <p className="text-[11px] font-bold uppercase tracking-wider text-[#63716E]">
          What will be applied
        </p>
        {diff.plannedChanges.length === 0 ? (
          <p className="text-xs text-[#63716E] rounded-xl border border-dashed border-[#DCE2E0] bg-[#FAFBFB] p-3 leading-relaxed">
            Adjust any department, employment model, schedule, manager, or pay default to preview updates before applying.
          </p>
        ) : (
          <ul className="space-y-1.5 text-xs">
            {diff.plannedChanges.map((item) => (
              <li
                key={item.label}
                className="flex items-start gap-2 text-[#203430]"
              >
                <CheckCircle2 className="h-3.5 w-3.5 text-[#35BFA3] shrink-0 mt-0.5" />
                <span>
                  <strong className="font-semibold">{item.label}:</strong>{" "}
                  <span className="text-[#63716E]">{item.value}</span>
                </span>
              </li>
            ))}
          </ul>
        )}
      </div>

      {/* Protected overrides / candidate offer guard */}
      {(diff.candidateOfferProtectedCount > 0 || diff.protectedOverrideCount > 0) && (
        <div className="rounded-xl border border-[#CBD5E1] bg-[#F7F9F8] p-3 text-[11.5px] text-[#334155] space-y-1">
          <div className="flex items-center gap-1.5 font-semibold text-[#0E4D41]">
            <ShieldCheck className="h-3.5 w-3.5 shrink-0" />
            <span>Protected values preserved</span>
          </div>
          <p className="leading-relaxed">
            {diff.candidateOfferProtectedCount > 0
              ? `${diff.candidateOfferProtectedCount} accepted offer salary`
              : ""}
            {diff.candidateOfferProtectedCount > 0 && diff.protectedOverrideCount > 0
              ? " · "
              : ""}
            {diff.protectedOverrideCount > 0
              ? `${diff.protectedOverrideCount} manual row override(s)`
              : ""}{" "}
            will stay unchanged unless you check overwrite.
          </p>
        </div>
      )}

      {/* Impact Summary Box */}
      <div className="rounded-xl border border-[#DCE2E0] bg-[#E4F2D3]/45 p-3.5 space-y-2 text-xs">
        <div className="flex items-center gap-1.5 font-bold text-[#0E4D41]">
          <Layers className="h-4 w-4" />
          <span>Impact Summary</span>
        </div>
        <div className="space-y-1 tabular-nums text-[#203430]">
          <p>
            <strong className="font-semibold">Before:</strong>{" "}
            <span className="text-[#63716E]">
              {diff.beforeReadyCount} ready · {Math.max(0, totalRows - diff.beforeReadyCount)} needs attention
            </span>
          </p>
          <p>
            <strong className="font-semibold">After:</strong>{" "}
            <span className="text-[#0E4D41] font-medium">
              {diff.affectedRowIds.length} row{diff.affectedRowIds.length === 1 ? "" : "s"} updated ({diff.changedFieldsCount} change{diff.changedFieldsCount === 1 ? "" : "s"}) · {diff.projectedReadyCount} ready
            </span>
          </p>
        </div>
      </div>

      {/* Apply / Reset / Undo Actions */}
      <div className="space-y-2 pt-1">
        <button
          type="button"
          disabled={diff.changedFieldsCount === 0}
          onClick={onApply}
          className="w-full h-10 px-4 rounded-lg bg-[#0E4D41] hover:bg-[#0B3C32] disabled:opacity-45 disabled:cursor-not-allowed text-white text-xs font-semibold cursor-pointer tabular-nums"
        >
          Apply Shared Config ({diff.affectedRowIds.length || diff.targetCount})
        </button>

        <div className="flex items-center justify-between gap-2">
          <button
            type="button"
            onClick={onReset}
            className="h-8 px-2.5 rounded-lg text-xs font-medium text-[#63716E] hover:text-[#203430] inline-flex items-center gap-1 cursor-pointer"
          >
            <RotateCcw className="h-3 w-3" />
            Reset Defaults
          </button>

          {canUndo && onUndo && (
            <button
              type="button"
              onClick={onUndo}
              className="h-8 px-2.5 rounded-lg border border-[#0E4D41] bg-[#E4F2D3]/60 hover:bg-[#E4F2D3] text-[11px] font-semibold text-[#0E4D41] inline-flex items-center gap-1 cursor-pointer"
            >
              <Undo2 className="h-3 w-3" />
              Undo Last Apply
            </button>
          )}
        </div>
      </div>
    </aside>
  );
}

export function BatchSharedConfigDrawer({
  isOpen,
  onClose,
  totalRows,
  selectedCount,
  payStructures,
  managers,
  previewDiff,
  onApply,
}: {
  isOpen: boolean;
  onClose: () => void;
  totalRows: number;
  selectedCount: number;
  payStructures: PayStructure[];
  managers: Employee[];
  previewDiff: (cfg: BatchSharedConfigInput) => SharedConfigPreviewDiff;
  onApply: (cfg: BatchSharedConfigInput) => void;
}) {
  const [templateId, setTemplateId] = React.useState("");
  const [cfg, setCfg] = React.useState<BatchSharedConfigInput>({
    ...INITIAL_BATCH_SHARED_CONFIG,
    scope: selectedCount > 0 ? "selected" : "all",
  });

  React.useEffect(() => {
    if (!isOpen) return;
    setCfg((prev) => ({
      ...prev,
      scope: selectedCount > 0 ? "selected" : "all",
    }));
  }, [isOpen, selectedCount]);

  React.useEffect(() => {
    if (!isOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [isOpen, onClose]);

  const diff = React.useMemo(() => previewDiff(cfg), [cfg, previewDiff]);

  if (!isOpen) return null;

  const handleResetForm = () => {
    setTemplateId("");
    setCfg({
      ...INITIAL_BATCH_SHARED_CONFIG,
      scope: selectedCount > 0 ? "selected" : "all",
    });
  };

  return (
    <div className="animate-backdrop-in fixed inset-0 z-[1300] bg-black/40 backdrop-blur-xs flex justify-end">
      <div className="fixed inset-0" onClick={onClose} />
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="shared-cfg-drawer-title"
        className="animate-drawer-in relative z-10 w-full max-w-xl bg-white h-full border-l border-[#EBECEB] shadow-2xl flex flex-col text-left"
      >
        <div className="px-5 py-4 border-b border-[#EBECEB] flex items-center justify-between gap-3 shrink-0">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="h-9 w-9 rounded-xl bg-[#E4F2D3] text-[#0E4D41] flex items-center justify-center shrink-0">
              <Sliders className="h-4 w-4" />
            </div>
            <div className="min-w-0">
              <h2
                id="shared-cfg-drawer-title"
                className="text-sm font-bold text-[#203430] truncate"
              >
                Shared Batch Configuration
              </h2>
              <p className="text-[11.5px] text-[#63716E] truncate">
                Only fields changed from &ldquo;Keep existing row value&rdquo; will update target rows.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close shared configuration drawer"
            className="h-8 w-8 rounded-lg hover:bg-[#F7F9F8] text-[#63716E] flex items-center justify-center cursor-pointer"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto p-5 space-y-5">
          <SharedConfigurationEditor
            cfg={cfg}
            setCfg={setCfg}
            templateId={templateId}
            setTemplateId={setTemplateId}
            totalRows={totalRows}
            selectedCount={selectedCount}
            payStructures={payStructures}
            managers={managers}
          />

          <section className="rounded-xl border border-[#DCE2E0] bg-[#F8FCF3] p-3.5 space-y-1.5 text-xs">
            <div className="flex items-center gap-1.5 font-bold text-[#0E4D41]">
              <ShieldCheck className="h-4 w-4" />
              <span>Live Impact Preview</span>
            </div>
            <p className="text-[#203430] tabular-nums">
              <strong>{diff.affectedRowIds.length}</strong> of{" "}
              <strong>{diff.targetCount}</strong> targeted row
              {diff.targetCount === 1 ? "" : "s"} will receive{" "}
              <strong>{diff.changedFieldsCount}</strong> field update
              {diff.changedFieldsCount === 1 ? "" : "s"} ({diff.projectedReadyCount} ready after apply).
            </p>
            {(diff.candidateOfferProtectedCount > 0 || diff.protectedOverrideCount > 0) && (
              <p className="text-[11px] text-[#63716E]">
                Protected and left unchanged:{" "}
                {diff.candidateOfferProtectedCount > 0
                  ? `${diff.candidateOfferProtectedCount} accepted candidate offer salary`
                  : ""}
                {diff.candidateOfferProtectedCount > 0 && diff.protectedOverrideCount > 0
                  ? " · "
                  : ""}
                {diff.protectedOverrideCount > 0
                  ? `${diff.protectedOverrideCount} manual override(s)`
                  : ""}
                . You can undo right after applying.
              </p>
            )}
          </section>
        </div>

        <div className="px-5 py-3.5 border-t border-[#EBECEB] bg-[#FAFBFB] flex items-center justify-between gap-2 shrink-0">
          <button
            type="button"
            onClick={handleResetForm}
            className="h-9 px-3 rounded-lg text-xs font-medium text-[#63716E] hover:text-[#203430] inline-flex items-center gap-1 cursor-pointer"
          >
            <RotateCcw className="h-3.5 w-3.5" />
            Reset
          </button>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onClose}
              className="h-9 px-3.5 rounded-lg border border-[#DCE2E0] bg-white text-xs font-semibold text-[#203430] cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="button"
              disabled={diff.changedFieldsCount === 0}
              onClick={() => {
                onApply(cfg);
                onClose();
              }}
              className="h-9 px-4 rounded-lg bg-[#0E4D41] hover:bg-[#0B3C32] disabled:opacity-45 text-white text-xs font-semibold cursor-pointer"
            >
              Apply to {diff.affectedRowIds.length || diff.targetCount} Row
              {(diff.affectedRowIds.length || diff.targetCount) === 1 ? "" : "s"}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
