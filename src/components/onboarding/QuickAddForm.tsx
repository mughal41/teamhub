import * as React from "react";
import { ChevronDown, ChevronUp, RotateCcw, Undo2, UserRound } from "lucide-react";
import type { OnboardingFormFields, HiddenRetainedGroupSummary } from "../../hooks/useOnboardingForm";
import type { FieldProvenance, PresetResolutionOutput } from "../../lib/onboardingPresets";
import {
  ORG_DEPARTMENTS,
  ORG_JOB_TITLES,
  SUPPORTED_CURRENCIES,
  getOrganizationRuntimeConfig,
} from "../../lib/onboardingPresets";
import type { ValidationIssue } from "../../lib/onboardingValidation";
import { TeamHubDatePicker } from "../ui/DatePicker";
import {
  TeamHubCombobox,
  TeamHubSelect,
  buildPeopleOptions,
  type TeamHubSelectOption,
} from "../ui/TeamHubSelect";
import { cn } from "@/src/lib/utils";
import {
  getCollection,
  getInitials,
  initialEmployees,
  initialPayStructures,
  type Employee,
  type PayStructure,
} from "../../lib/db";
import { EmployeePhotoUploader } from "./EmployeePhotoUploader";

const PROVENANCE_LABEL: Record<FieldProvenance, string> = {
  Suggested: "Auto-suggested",
  Imported: "Imported from offer",
  Confirmed: "Confirmed",
  Customized: "Customized",
  "Missing Config": "Default applied",
};

const EMPLOYMENT_TYPES: TeamHubSelectOption[] = [
  { value: "Full-Time", label: "Full-Time", subtitle: "Standard salaried or hourly staff" },
  { value: "Part-Time", label: "Part-Time", subtitle: "Reduced weekly schedule" },
  { value: "Contract", label: "Contract", subtitle: "Fixed-term or external contractor" },
  { value: "Internship", label: "Internship", subtitle: "Fixed-term academic or trainee role" },
  { value: "Temporary", label: "Temporary", subtitle: "Seasonal or interim engagement" },
];

const WORK_MODELS: TeamHubSelectOption[] = [
  { value: "On-Site", label: "On-Site", subtitle: "Works primarily from office location" },
  { value: "Hybrid", label: "Hybrid", subtitle: "Split schedule between office and remote" },
  { value: "Remote", label: "Remote", subtitle: "Works fully off-site" },
];

const PAY_FREQUENCIES: TeamHubSelectOption[] = [
  { value: "Monthly", label: "Monthly", subtitle: "Per month" },
  { value: "Bi-Weekly", label: "Bi-Weekly", subtitle: "Every 2 weeks" },
  { value: "Hourly", label: "Hourly", subtitle: "Per hour" },
];

export function QuickAddForm({
  fields,
  presets,
  provenance,
  errors,
  showErrors,
  hiddenRetainedGroups,
  includeHiddenExtended,
  hasCustomDefaults,
  canUndoReset,
  onToggleIncludeHidden,
  onUpdateField,
  onResetDefaults,
  onUndoResetDefaults,
  onSwitchToFullSetup,
}: {
  fields: OnboardingFormFields;
  presets: PresetResolutionOutput;
  provenance: Record<string, FieldProvenance>;
  errors: ValidationIssue[];
  showErrors: boolean;
  hiddenRetainedGroups: HiddenRetainedGroupSummary[];
  includeHiddenExtended: boolean;
  hasCustomDefaults: boolean;
  canUndoReset: boolean;
  onToggleIncludeHidden: (next: boolean) => void;
  onUpdateField: <K extends keyof OnboardingFormFields>(
    key: K,
    value: OnboardingFormFields[K],
    overrideKey?: string
  ) => void;
  onResetDefaults: () => void;
  onUndoResetDefaults: () => void;
  onSwitchToFullSetup: () => void;
}) {
  const [expandSuggested, setExpandSuggested] = React.useState(false);
  const orgConfig = React.useMemo(() => getOrganizationRuntimeConfig(), []);

  const payStructures = React.useMemo(
    () => getCollection<PayStructure[]>("db_pay_structures", initialPayStructures),
    []
  );
  const managers = React.useMemo(() => {
    return getCollection<Employee[]>("db_employees", initialEmployees).filter(
      (e) => e.status !== "Draft" && e.status !== "Cancelled" && e.status !== "Archived"
    );
  }, []);

  const errFor = (key: string) =>
    showErrors ? errors.find((e) => e.field === key)?.message : undefined;

  const deptOptions = React.useMemo<TeamHubSelectOption[]>(
    () => ORG_DEPARTMENTS.map((dept) => ({ value: dept, label: dept })),
    []
  );

  const roleSuggestions = React.useMemo<TeamHubSelectOption[]>(() => {
    const list = ORG_JOB_TITLES[fields.department] || [
      "Operations Specialist",
      "Software Engineer",
      "Product Designer",
      "HR Generalist",
    ];
    return list.map((r) => ({
      value: r,
      label: r,
      subtitle: fields.department,
    }));
  }, [fields.department]);

  const currencyOptions = React.useMemo<TeamHubSelectOption[]>(
    () =>
      SUPPORTED_CURRENCIES.map((c) => ({
        value: c.code,
        label: c.code,
        subtitle: c.name,
        meta: c.symbol,
      })),
    []
  );

  const payStructureOptions = React.useMemo<TeamHubSelectOption[]>(
    () =>
      payStructures.map((s) => ({
        value: s.id,
        label: s.name,
        subtitle: `${s.earnings?.length || 0} earnings · ${s.deductions?.length || 0} deductions`,
      })),
    [payStructures]
  );

  const managerOptions = React.useMemo<TeamHubSelectOption[]>(
    () => buildPeopleOptions(managers, true),
    [managers]
  );

  const isContractor =
    fields.employmentType === "Contract" || fields.employmentType === "Freelance";

  const joinParts = React.useMemo(() => {
    const m = (fields.joinDateISO || "2035-07-01").match(/^(\d{4})-(\d{2})-(\d{2})$/);
    return m
      ? { year: Number(m[1]), month: Number(m[2]) - 1, day: Number(m[3]) }
      : { year: 2035, month: 6, day: 1 };
  }, [fields.joinDateISO]);

  return (
    <div className="space-y-5 sm:space-y-6 text-left">
      {/* Hidden Full Setup fields notice when switching Full -> Quick */}
      {hiddenRetainedGroups.length > 0 && (
        <div className="rounded-xl border border-[#DCE2E0] bg-[#F8FCF3] p-3.5 sm:p-4 space-y-2.5">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
            <div>
              <p className="text-xs font-bold text-[#0E4D41]">
                Extended Full Setup details are currently hidden in Quick Add
              </p>
              <p className="text-[11.5px] text-[#63716E] mt-0.5">
                {hiddenRetainedGroups.map((g) => `${g.label} (${g.summary})`).join(" · ")}
              </p>
            </div>
            <button
              type="button"
              onClick={onSwitchToFullSetup}
              className="text-xs font-semibold text-[#0E4D41] hover:underline cursor-pointer shrink-0 text-left"
            >
              Review in Full Setup
            </button>
          </div>

          <div className="flex flex-wrap gap-3 sm:gap-4 pt-1">
            <label className="inline-flex items-center gap-2 text-xs text-[#203430] cursor-pointer">
              <input
                type="radio"
                name="hidden-retention-mode"
                checked={includeHiddenExtended}
                onChange={() => onToggleIncludeHidden(true)}
                className="accent-[#0E4D41]"
              />
              <span>Include those Full Setup details with this hire</span>
            </label>
            <label className="inline-flex items-center gap-2 text-xs text-[#203430] cursor-pointer">
              <input
                type="radio"
                name="hidden-retention-mode"
                checked={!includeHiddenExtended}
                onChange={() => onToggleIncludeHidden(false)}
                className="accent-[#0E4D41]"
              />
              <span>Exclude them &amp; park safely in a continuation draft</span>
            </label>
          </div>
        </div>
      )}

      {/* Group 1: Employee Portrait & Identity */}
      <section className="space-y-3.5 sm:space-y-4">
        <div className="flex items-center gap-3">
          <div className="h-9 w-9 sm:h-10 sm:w-10 rounded-xl bg-[#EEF5EA] text-[#0E4D41] flex items-center justify-center shrink-0">
            <UserRound className="h-4.5 w-4.5 sm:h-5 sm:w-5" />
          </div>
          <div className="min-w-0">
            <h2 className="text-[16px] sm:text-[17px] font-semibold text-[#203430] leading-snug">
              Employee Portrait &amp; Identity
            </h2>
            <p className="text-xs text-[#63716E] mt-0.5">
              Add an optional portrait and core contact details for your new team member.
            </p>
          </div>
        </div>

        <div className="flex flex-col md:flex-row items-start gap-3.5 sm:gap-5">
          <EmployeePhotoUploader
            employeeName={fields.fullName || "New Employee"}
            value={fields.avatar}
            onChange={(nextAvatar) => onUpdateField("avatar", nextAvatar)}
            variant="portrait-dropzone"
            shape="rounded"
            label="Add portrait"
            className="w-full md:w-[152px] shrink-0"
          />

          <div className="flex-1 min-w-0 w-full grid grid-cols-1 sm:grid-cols-2 gap-3.5 sm:gap-4">
            <div className="space-y-1.5">
              <label
                htmlFor="field-fullName"
                className="text-[13px] font-semibold text-[#203430] block"
              >
                Full Name <span className="text-[#0E4D41]">*</span>
              </label>
              <input
                id="field-fullName"
                type="text"
                value={fields.fullName}
                onChange={(e) => onUpdateField("fullName", e.target.value)}
                placeholder="e.g. Jordan Patel"
                className={cn(
                  "w-full h-[44px] px-3.5 rounded-[10px] border bg-white text-[14px] text-[#203430] outline-none transition-colors",
                  errFor("fullName")
                    ? "border-[#475569] bg-[#F7F9F8]"
                    : "border-[#DCE2E0] focus:border-[#0E4D41]"
                )}
              />
              {errFor("fullName") && (
                <p className="text-[11px] font-medium text-[#334155]">{errFor("fullName")}</p>
              )}
            </div>

            <div className="space-y-1.5">
              <label
                htmlFor={
                  isContractor && fields.contractorNoCompanyEmail
                    ? "field-personalEmail"
                    : "field-workEmail"
                }
                className="text-[13px] font-semibold text-[#203430] block"
              >
                {isContractor && fields.contractorNoCompanyEmail
                  ? "Contractor Contact Email *"
                  : "Work Email *"}
              </label>

              {isContractor && fields.contractorNoCompanyEmail ? (
                <input
                  id="field-personalEmail"
                  type="email"
                  value={fields.personalEmail}
                  onChange={(e) => onUpdateField("personalEmail", e.target.value)}
                  placeholder="contractor@external-domain.com"
                  className={cn(
                    "w-full h-[44px] px-3.5 rounded-[10px] border bg-white text-[14px] text-[#203430] outline-none transition-colors",
                    errFor("personalEmail")
                      ? "border-[#475569] bg-[#F7F9F8]"
                      : "border-[#DCE2E0] focus:border-[#0E4D41]"
                  )}
                />
              ) : (
                <input
                  id="field-workEmail"
                  type="email"
                  value={fields.workEmail}
                  onChange={(e) => onUpdateField("workEmail", e.target.value)}
                  placeholder={`e.g. name@${orgConfig.emailDomain || "teamhub.io"}`}
                  className={cn(
                    "w-full h-[44px] px-3.5 rounded-[10px] border bg-white text-[14px] text-[#203430] outline-none transition-colors",
                    errFor("workEmail")
                      ? "border-[#475569] bg-[#F7F9F8]"
                      : "border-[#DCE2E0] focus:border-[#0E4D41]"
                  )}
                />
              )}

              {!fields.contractorNoCompanyEmail && (
                <p className="text-[11.5px] text-[#63716E]">
                  {orgConfig.emailDomain
                    ? `Suggested domain: @${orgConfig.emailDomain}`
                    : "Organization email domain is not configured — enter the full work email."}
                </p>
              )}

              {isContractor && (
                <label className="inline-flex items-center gap-2 pt-0.5 text-[11.5px] text-[#63716E] cursor-pointer">
                  <input
                    type="checkbox"
                    checked={fields.contractorNoCompanyEmail}
                    onChange={(e) =>
                      onUpdateField("contractorNoCompanyEmail", e.target.checked)
                    }
                    className="accent-[#0E4D41]"
                  />
                  <span>External contractor without company workspace email</span>
                </label>
              )}

              {(errFor("workEmail") || errFor("personalEmail")) && (
                <p className="text-[11px] font-medium text-[#334155]">
                  {errFor("workEmail") || errFor("personalEmail")}
                </p>
              )}
            </div>

            <div className="space-y-1.5 sm:col-span-2">
              <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1 text-[12px] text-[#63716E] bg-[#FAFBFB] border border-[#EBECEB] rounded-xl px-3.5 py-2.5">
                <span>Assigned Employee ID</span>
                <span className="font-semibold text-[#203430] tabular-nums">
                  {fields.employeeId} (auto-assigned on save)
                </span>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* Group 2: Role and Placement */}
      <section className="pt-4.5 border-t border-[#EBECEB] space-y-3.5">
        <div>
          <h2 className="text-sm font-bold text-[#203430]">Role and Placement</h2>
          <p className="text-xs text-[#63716E] mt-0.5">
            Department placement automatically tunes pay structure and reporting defaults.
          </p>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <div className="space-y-1.5">
            <label
              htmlFor="field-department"
              className="text-[13px] font-semibold text-[#203430] block"
            >
              Department <span className="text-[#0E4D41]">*</span>
            </label>
            <TeamHubSelect
              id="field-department"
              ariaLabel="Department"
              value={fields.department}
              options={deptOptions}
              searchable
              searchPlaceholder="Search departments..."
              error={Boolean(errFor("department"))}
              onChange={(val) => onUpdateField("department", val)}
            />
            {errFor("department") && (
              <p className="text-[11px] font-medium text-[#334155]">{errFor("department")}</p>
            )}
          </div>

          <div className="space-y-1.5">
            <label
              htmlFor="field-jobTitle"
              className="text-[13px] font-semibold text-[#203430] block"
            >
              Job Title <span className="text-[#0E4D41]">*</span>
            </label>
            <TeamHubCombobox
              id="field-jobTitle"
              ariaLabel="Job Title"
              value={fields.jobTitle}
              suggestions={roleSuggestions}
              error={Boolean(errFor("jobTitle"))}
              placeholder={`e.g. ${roleSuggestions[0]?.label || "Site Supervisor"}`}
              onChange={(val) => onUpdateField("jobTitle", val)}
            />
            {errFor("jobTitle") && (
              <p className="text-[11px] font-medium text-[#334155]">{errFor("jobTitle")}</p>
            )}
          </div>
        </div>
      </section>

      {/* Group 3: Joining and Compensation */}
      <section className="pt-4.5 border-t border-[#EBECEB] space-y-3.5">
        <div>
          <h2 className="text-sm font-bold text-[#203430]">Joining and Compensation</h2>
          <p className="text-xs text-[#63716E] mt-0.5">
            Set the planned start date and starting base pay.
          </p>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <div className="space-y-1.5">
            <span className="text-[13px] font-semibold text-[#203430] block">
              Joining Date <span className="text-[#0E4D41]">*</span>
            </span>
            <div id="field-joinDateISO">
              <TeamHubDatePicker
                mode="date"
                enableYearSelect
                fullWidth
                year={joinParts.year}
                month={joinParts.month}
                day={joinParts.day}
                valueISO={fields.joinDateISO}
                onChangeISO={(iso) => onUpdateField("joinDateISO", iso)}
                align="left"
                ariaLabel="Joining Date"
                buttonClassName="w-full h-[44px] text-[14px] rounded-[10px] border-[#DCE2E0]"
              />
            </div>
            {errFor("joinDateISO") && (
              <p className="text-[11px] font-medium text-[#334155]">{errFor("joinDateISO")}</p>
            )}
          </div>

          <div className="space-y-1.5">
            <div className="flex items-center justify-between gap-2">
              <label
                htmlFor="field-salaryAmount"
                className="text-[13px] font-semibold text-[#203430]"
              >
                Starting Compensation <span className="text-[#0E4D41]">*</span>
              </label>
              {provenance.salary && (
                <span className="text-[11px] font-medium text-[#0E4D41]">
                  {PROVENANCE_LABEL[provenance.salary]}
                </span>
              )}
            </div>

            <div className="grid grid-cols-[96px_minmax(0,1fr)] xl:flex xl:items-center gap-2">
              <div className="w-full xl:w-[92px] xl:shrink-0">
                <TeamHubSelect
                  ariaLabel="Currency"
                  value={fields.currency}
                  options={currencyOptions}
                  onChange={(val) => onUpdateField("currency", val)}
                  minMenuWidth={210}
                />
              </div>

              <input
                id="field-salaryAmount"
                type="text"
                inputMode="decimal"
                value={fields.salaryAmount}
                onChange={(e) => onUpdateField("salaryAmount", e.target.value, "salary")}
                placeholder="e.g. 3200"
                className={cn(
                  "w-full xl:flex-1 min-w-0 h-[44px] px-3.5 rounded-[10px] border bg-white text-[14px] text-[#203430] outline-none tabular-nums transition-colors",
                  errFor("salaryAmount")
                    ? "border-[#475569] bg-[#F7F9F8]"
                    : "border-[#DCE2E0] focus:border-[#0E4D41]"
                )}
              />

              <div className="col-span-2 xl:col-span-1 w-full xl:w-[122px] xl:shrink-0">
                <TeamHubSelect
                  ariaLabel="Pay frequency"
                  value={fields.payFrequency}
                  options={PAY_FREQUENCIES}
                  onChange={(val) =>
                    onUpdateField(
                      "payFrequency",
                      val as OnboardingFormFields["payFrequency"],
                      "payFrequency"
                    )
                  }
                  minMenuWidth={180}
                />
              </div>
            </div>

            <p className="text-[11.5px] text-[#63716E] tabular-nums">
              Role band: {presets.salaryBand.currency} {presets.salaryBand.min.toLocaleString()}–
              {presets.salaryBand.max.toLocaleString()}
              {!orgConfig.currency ? " · Defaulting to USD" : ""}
            </p>
            {errFor("salaryAmount") && (
              <p className="text-[11px] font-medium text-[#334155]">{errFor("salaryAmount")}</p>
            )}
          </div>
        </div>
      </section>

      {/* Unboxed Clean Suggested Configuration Summary */}
      <section className="pt-4.5 border-t border-[#EBECEB] space-y-3.5">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <h2 className="text-sm font-bold text-[#203430]">Suggested Configuration</h2>
            <p className="text-xs text-[#63716E] mt-0.5">
              Smart defaults applied for {fields.department}
              {fields.jobTitle ? ` · ${fields.jobTitle}` : ""}.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            {canUndoReset && (
              <button
                type="button"
                onClick={onUndoResetDefaults}
                className="h-9 px-3 rounded-[10px] border border-[#0E4D41] bg-[#E4F2D3]/50 hover:bg-[#E4F2D3] text-xs font-semibold text-[#0E4D41] inline-flex items-center gap-1.5 cursor-pointer"
              >
                <Undo2 className="h-3.5 w-3.5" />
                Undo Reset
              </button>
            )}
            {hasCustomDefaults && (
              <button
                type="button"
                onClick={onResetDefaults}
                className="h-9 px-3 rounded-[10px] text-xs font-medium text-[#63716E] hover:text-[#203430] hover:bg-[#F4F6F5] inline-flex items-center gap-1.5 cursor-pointer"
              >
                <RotateCcw className="h-3.5 w-3.5" />
                Reset to recommended defaults
              </button>
            )}
            <button
              type="button"
              onClick={() => setExpandSuggested((v) => !v)}
              aria-expanded={expandSuggested}
              className="h-9 px-3.5 rounded-[10px] border border-[#DCE2E0] bg-white hover:bg-[#F7F9F8] text-xs font-semibold text-[#0E4D41] inline-flex items-center gap-1.5 cursor-pointer transition-colors"
            >
              <span>{expandSuggested ? "Done customizing" : "Customize settings"}</span>
              {expandSuggested ? (
                <ChevronUp className="h-3.5 w-3.5" />
              ) : (
                <ChevronDown className="h-3.5 w-3.5" />
              )}
            </button>
          </div>
        </div>

        {/* Key-value inline summary when collapsed */}
        {!expandSuggested && (
          <dl className="grid grid-cols-2 sm:grid-cols-4 gap-3 sm:gap-4 py-1 text-xs">
            <div>
              <dt className="text-[#63716E]">Employment Type</dt>
              <dd className="font-semibold text-[#203430] mt-1">{fields.employmentType}</dd>
            </div>
            <div>
              <dt className="text-[#63716E]">Work Model</dt>
              <dd className="font-semibold text-[#203430] mt-1">{fields.workModel}</dd>
            </div>
            <div>
              <dt className="text-[#63716E]">Pay Structure</dt>
              <dd className="font-semibold text-[#203430] mt-1 leading-snug break-words">
                {presets.payStructure?.name || "Default Structure"}
              </dd>
            </div>
            <div>
              <dt className="text-[#63716E]">Reporting Manager</dt>
              <dd className="font-semibold text-[#203430] mt-1">
                {presets.reportingManager ? (
                  <span className="inline-flex items-center gap-1.5 min-w-0">
                    {presets.reportingManager.avatar ? (
                      <img
                        src={presets.reportingManager.avatar}
                        alt=""
                        className="h-4 w-4 rounded-full object-cover shrink-0"
                      />
                    ) : (
                      <span className="h-4 w-4 rounded-full bg-[#E4F2D3] text-[#0E4D41] text-[8px] font-bold flex items-center justify-center shrink-0">
                        {getInitials(presets.reportingManager.name)}
                      </span>
                    )}
                    <span className="truncate">{presets.reportingManager.name}</span>
                  </span>
                ) : (
                  "Unassigned"
                )}
              </dd>
            </div>
          </dl>
        )}

        {expandSuggested && (
          <div className="pt-2 grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div className="space-y-1.5">
              <div className="flex items-center justify-between">
                <label htmlFor="qa-employmentType" className="text-xs font-semibold text-[#203430]">
                  Employment Type
                </label>
                {provenance.type && (
                  <span className="text-[11px] font-medium text-[#63716E]">
                    {PROVENANCE_LABEL[provenance.type]}
                  </span>
                )}
              </div>
              <TeamHubSelect
                id="qa-employmentType"
                ariaLabel="Employment Type"
                value={fields.employmentType}
                options={EMPLOYMENT_TYPES}
                onChange={(val) => onUpdateField("employmentType", val, "type")}
              />
            </div>

            <div className="space-y-1.5">
              <div className="flex items-center justify-between">
                <label htmlFor="qa-workModel" className="text-xs font-semibold text-[#203430]">
                  Work Model
                </label>
                {provenance.model && (
                  <span className="text-[11px] font-medium text-[#63716E]">
                    {PROVENANCE_LABEL[provenance.model]}
                  </span>
                )}
              </div>
              <TeamHubSelect
                id="qa-workModel"
                ariaLabel="Work Model"
                value={fields.workModel}
                options={WORK_MODELS}
                onChange={(val) => onUpdateField("workModel", val, "model")}
              />
            </div>

            <div className="space-y-1.5">
              <div className="flex items-center justify-between">
                <label htmlFor="qa-payStructureId" className="text-xs font-semibold text-[#203430]">
                  Pay Structure
                </label>
                {provenance.payStructureId && (
                  <span className="text-[11px] font-medium text-[#63716E]">
                    {PROVENANCE_LABEL[provenance.payStructureId]}
                  </span>
                )}
              </div>
              <TeamHubSelect
                id="qa-payStructureId"
                ariaLabel="Pay Structure"
                value={fields.payStructureId}
                options={payStructureOptions}
                searchable={payStructureOptions.length > 5}
                onChange={(val) => onUpdateField("payStructureId", val, "payStructureId")}
              />
            </div>

            <div className="space-y-1.5">
              <div className="flex items-center justify-between">
                <label
                  htmlFor="qa-reportingManagerId"
                  className="text-xs font-semibold text-[#203430]"
                >
                  Reporting Manager
                </label>
                {provenance.reportingManagerId && (
                  <span className="text-[11px] font-medium text-[#63716E]">
                    {PROVENANCE_LABEL[provenance.reportingManagerId]}
                  </span>
                )}
              </div>
              <TeamHubSelect
                id="qa-reportingManagerId"
                ariaLabel="Reporting Manager"
                value={fields.reportingManagerId}
                options={managerOptions}
                searchable
                searchPlaceholder="Search managers by name or role..."
                onChange={(val) => onUpdateField("reportingManagerId", val, "reportingManagerId")}
              />
            </div>
          </div>
        )}
      </section>
    </div>
  );
}
