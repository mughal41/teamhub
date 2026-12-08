import * as React from "react";
import {
  ArrowRight,
  ChevronDown,
  ChevronUp,
  FileText,
  UserRound,
  X,
} from "lucide-react";
import type { FullSetupStage, OnboardingFormFields } from "../../hooks/useOnboardingForm";
import type { FieldProvenance, PresetResolutionOutput } from "../../lib/onboardingPresets";
import {
  ONBOARDING_TEMPLATES,
  ORG_DEPARTMENTS,
  ORG_JOB_TITLES,
  POLICY_BRIEFING_SECTIONS,
  SUPPORTED_COUNTRIES,
  getDocumentPolicyForType,
  getOrganizationRuntimeConfig,
} from "../../lib/onboardingPresets";
import {
  parseNumericMoney,
  type ReadinessSummary,
  type ValidationIssue,
} from "../../lib/onboardingValidation";
import {
  getCollection,
  initialEmployees,
  initialPayStructures,
  type Employee,
  type PayStructure,
} from "../../lib/db";
import { calculateOnboardingCompensationBreakdown } from "../../lib/payrollResolver";
import { TeamHubDatePicker } from "../ui/DatePicker";
import {
  TeamHubCombobox,
  TeamHubSelect,
  buildPeopleOptions,
  type TeamHubSelectOption,
} from "../ui/TeamHubSelect";
import type { StepperStageStatus } from "./OnboardingStepper";
import { EmployeePhotoUploader } from "./EmployeePhotoUploader";
import { CompensationBuilder } from "./CompensationBuilder";
import { PolicyDocUploader } from "./PolicyDocUploader";
import { ReviewConfirmStage } from "./ReviewConfirmStage";
import { cn } from "@/src/lib/utils";

const GENDER_OPTIONS: TeamHubSelectOption[] = [
  { value: "Prefer not to say", label: "Prefer not to say" },
  { value: "Female", label: "Female" },
  { value: "Male", label: "Male" },
  { value: "Non-binary", label: "Non-binary" },
];

const EMPLOYMENT_TYPES: TeamHubSelectOption[] = [
  { value: "Full-Time", label: "Full-Time", subtitle: "Standard permanent role" },
  { value: "Part-Time", label: "Part-Time", subtitle: "Reduced weekly schedule" },
  { value: "Contract", label: "Contract", subtitle: "External or fixed-term contractor" },
  { value: "Internship", label: "Internship", subtitle: "Fixed-term trainee program" },
  { value: "Temporary", label: "Temporary", subtitle: "Interim or seasonal hire" },
];

const WORK_MODELS: TeamHubSelectOption[] = [
  { value: "On-Site", label: "On-Site" },
  { value: "Hybrid", label: "Hybrid" },
  { value: "Remote", label: "Remote" },
];

export function FullSetupForm({
  part,
  onPartChange,
  fields,
  presets,
  provenance,
  readiness,
  errors,
  warnings,
  showErrors,
  hasCustomDefaults,
  canUndoReset,
  focusedDocSlotId,
  onClearFocusedDocSlot,
  onJumpToDocSlot,
  onEditFromReview,
  onJumpFromReviewToDocSlot,
  onUpdateField,
  onResetDefaults,
  onUndoResetDefaults,
  onToggleAllPerks,
  onSelectLocalDoc,
  onVerifyLocalDoc,
  onDeferLocalDoc,
  onWaiveLocalDoc,
  onRemoveLocalDoc,
  onFocusField,
}: {
  part: FullSetupStage;
  stageStatus: Record<FullSetupStage, StepperStageStatus>;
  onPartChange: (part: FullSetupStage) => void;
  fields: OnboardingFormFields;
  templateId: string | null;
  presets: PresetResolutionOutput;
  provenance: Record<string, FieldProvenance>;
  readiness: ReadinessSummary;
  errors: ValidationIssue[];
  warnings: ValidationIssue[];
  showErrors: boolean;
  hasCustomDefaults?: boolean;
  canUndoReset?: boolean;
  focusedDocSlotId?: string | null;
  onClearFocusedDocSlot?: () => void;
  onJumpToDocSlot?: (slotId: string) => void;
  onEditFromReview?: (stage: FullSetupStage) => void;
  onJumpFromReviewToDocSlot?: (slotId: string) => void;
  onUpdateField: <K extends keyof OnboardingFormFields>(
    key: K,
    value: OnboardingFormFields[K],
    overrideKey?: string
  ) => void;
  onApplyTemplate: (templateId: string | null) => void;
  onResetDefaults: () => void;
  onUndoResetDefaults?: () => void;
  onToggleAllPerks: (selected: boolean) => void;
  onSelectLocalDoc: (slotId: string, file: File) => void;
  onVerifyLocalDoc: (slotId: string) => void;
  onDeferLocalDoc?: (slotId: string) => void;
  onWaiveLocalDoc?: (slotId: string, reason: string) => void;
  onRemoveLocalDoc: (slotId: string) => void;
  onFocusField?: (fieldKey: string) => void;
}) {
  const [showEmergencySection, setShowEmergencySection] = React.useState(
    Boolean(fields.address || fields.emergencyName || fields.emergencyPhone)
  );
  const [showPolicyModal, setShowPolicyModal] = React.useState(false);

  React.useEffect(() => {
    if (!showPolicyModal) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setShowPolicyModal(false);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [showPolicyModal]);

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

  const isContractor =
    fields.employmentType === "Contract" || fields.employmentType === "Freelance";
  const isTempOrIntern =
    fields.employmentType === "Temporary" || fields.employmentType === "Internship";
  const bankConfigured = Boolean(fields.bankName.trim() && fields.bankAccount.trim());

  const countryOptions = React.useMemo<TeamHubSelectOption[]>(
    () =>
      SUPPORTED_COUNTRIES.map((c) => ({
        value: c.code,
        label: c.name,
        meta: c.code,
        flagEmoji: c.flagEmoji,
        keywords: `${c.name} ${c.iso} ${c.code}`,
      })),
    []
  );

  const deptOptions = React.useMemo<TeamHubSelectOption[]>(
    () => ORG_DEPARTMENTS.map((dept) => ({ value: dept, label: dept })),
    []
  );

  const roleSuggestions = React.useMemo<TeamHubSelectOption[]>(
    () =>
      (ORG_JOB_TITLES[fields.department] || []).map((r) => ({
        value: r,
        label: r,
        subtitle: fields.department,
      })),
    [fields.department]
  );

  const locationOptions = React.useMemo<TeamHubSelectOption[]>(
    () => orgConfig.officeLocations.map((loc) => ({ value: loc, label: loc })),
    [orgConfig.officeLocations]
  );

  const managerOptions = React.useMemo<TeamHubSelectOption[]>(
    () => buildPeopleOptions(managers, true),
    [managers]
  );

  const handleSmartPhoneInput = (raw: string) => {
    const trimmed = raw.trim();
    if (trimmed.startsWith("+")) {
      const sorted = [...SUPPORTED_COUNTRIES].sort((a, b) => b.code.length - a.code.length);
      for (const c of sorted) {
        if (trimmed.startsWith(c.code)) {
          onUpdateField("phoneCountry", c.code);
          onUpdateField("phone", trimmed.slice(c.code.length).trim());
          return;
        }
      }
    }
    onUpdateField("phone", raw);
  };

  const salaryNum = parseNumericMoney(fields.salaryAmount);
  const selectedStructure = React.useMemo(
    () =>
      payStructures.find((s) => s.id === fields.payStructureId) ||
      presets.payStructure ||
      payStructures[0],
    [fields.payStructureId, payStructures, presets.payStructure]
  );

  const compBreakdown = React.useMemo(
    () =>
      calculateOnboardingCompensationBreakdown({
        employee: { id: fields.employeeId, role: fields.jobTitle, dept: fields.department },
        structure: selectedStructure,
        currency: fields.currency,
        payFrequency: fields.payFrequency,
        enteredBaseSalary: salaryNum > 0 ? salaryNum : undefined,
        allowanceTrans: fields.allowanceTrans,
        allowanceMeal: fields.allowanceMeal,
        allowanceInternet: fields.allowanceInternet,
        benefitHealth: fields.benefitHealth,
        benefitLife: fields.benefitLife,
        benefitDevice: fields.benefitDevice,
        benefitTraining: fields.benefitTraining,
        benefitTuition: fields.benefitTuition,
        benefitFitness: fields.benefitFitness,
        benefitMental: fields.benefitMental,
      }),
    [
      fields.allowanceInternet,
      fields.allowanceMeal,
      fields.allowanceTrans,
      fields.benefitDevice,
      fields.benefitFitness,
      fields.benefitHealth,
      fields.benefitLife,
      fields.benefitMental,
      fields.benefitTraining,
      fields.benefitTuition,
      fields.currency,
      fields.department,
      fields.employeeId,
      fields.jobTitle,
      fields.payFrequency,
      salaryNum,
      selectedStructure,
    ]
  );

  const policySlots = React.useMemo(
    () => getDocumentPolicyForType(fields.employmentType, fields.officeLocation),
    [fields.employmentType, fields.officeLocation]
  );

  const resolvedManager =
    presets.reportingManager ||
    managers.find((m) => m.id === fields.reportingManagerId) ||
    null;

  // Keep ONBOARDING_TEMPLATES cleanly referenced if needed by consumers
  void ONBOARDING_TEMPLATES;

  return (
    <div className="space-y-5 sm:space-y-6 text-left">
      {/* STAGE 1: PROFILE & PLACEMENT */}
      {part === 1 && (
        <div className="space-y-5 sm:space-y-6">
          {/* Employee Portrait & Identity */}
          <section className="space-y-4">
            <div className="flex items-center gap-3">
              <div className="h-10 w-10 rounded-xl bg-[#EEF5EA] text-[#0E4D41] flex items-center justify-center shrink-0">
                <UserRound className="h-5 w-5" />
              </div>
              <div>
                <h2 className="text-[17px] font-semibold text-[#203430] leading-snug">
                  Employee Portrait &amp; Identity
                </h2>
                <p className="text-xs text-[#63716E] mt-0.5">
                  Add a photo and core details for your new team member.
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

              <div className="flex-1 min-w-0 w-full space-y-3.5 sm:space-y-4">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5 sm:gap-4">
                  <div className="space-y-1.5">
                    <label
                      htmlFor="field-fullName"
                      className="text-[13px] font-semibold text-[#203430] block"
                    >
                      Legal Full Name <span className="text-[#0E4D41]">*</span>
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
                          "w-full h-[44px] px-3.5 rounded-[10px] border bg-white text-[14px] outline-none transition-colors",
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
                          "w-full h-[44px] px-3.5 rounded-[10px] border bg-white text-[14px] outline-none transition-colors",
                          errFor("workEmail")
                            ? "border-[#475569] bg-[#F7F9F8]"
                            : "border-[#DCE2E0] focus:border-[#0E4D41]"
                        )}
                      />
                    )}
                    {isContractor && (
                      <label className="inline-flex items-center gap-2 pt-1 text-[11.5px] text-[#63716E] cursor-pointer">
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

                  <div className="space-y-1.5">
                    <label
                      htmlFor="field-employeeId"
                      className="text-[13px] font-semibold text-[#203430] block"
                    >
                      Employee ID <span className="text-[#0E4D41]">*</span>
                    </label>
                    <input
                      id="field-employeeId"
                      type="text"
                      value={fields.employeeId}
                      onChange={(e) => onUpdateField("employeeId", e.target.value.toUpperCase())}
                      className={cn(
                        "w-full h-[44px] px-3.5 rounded-[10px] border bg-white text-[14px] font-semibold text-[#203430] tabular-nums outline-none transition-colors",
                        errFor("employeeId")
                          ? "border-[#475569] bg-[#F7F9F8]"
                          : "border-[#DCE2E0] focus:border-[#0E4D41]"
                      )}
                    />
                    {errFor("employeeId") && (
                      <p className="text-[11px] font-medium text-[#334155]">
                        {errFor("employeeId")}
                      </p>
                    )}
                  </div>

                  <div className="space-y-1.5">
                    <label
                      htmlFor="field-phone"
                      className="text-[13px] font-semibold text-[#203430] block"
                    >
                      Phone Number
                    </label>
                    <div className="flex items-center gap-2">
                      <div className="w-[96px] sm:w-[100px] shrink-0">
                        <TeamHubSelect
                          ariaLabel="Select phone country code"
                          value={fields.phoneCountry}
                          options={countryOptions}
                          searchable
                          searchPlaceholder="Search country or +code..."
                          minMenuWidth={280}
                          onChange={(val) => onUpdateField("phoneCountry", val)}
                          renderTriggerValue={(selected) => (
                            <span className="inline-flex items-center gap-1.5 tabular-nums truncate">
                              <span className="text-base leading-none">
                                {selected?.flagEmoji || "🌐"}
                              </span>
                              <span className="text-xs font-semibold text-[#203430]">
                                {selected?.value || fields.phoneCountry}
                              </span>
                            </span>
                          )}
                        />
                      </div>
                      <input
                        id="field-phone"
                        type="tel"
                        value={fields.phone}
                        onChange={(e) => handleSmartPhoneInput(e.target.value)}
                        placeholder="555 234 5678"
                        className={cn(
                          "flex-1 min-w-0 h-[44px] px-3.5 rounded-[10px] border bg-white text-[14px] text-[#203430] outline-none transition-colors",
                          errFor("phone")
                            ? "border-[#475569] bg-[#F7F9F8]"
                            : "border-[#DCE2E0] focus:border-[#0E4D41]"
                        )}
                      />
                    </div>
                    {errFor("phone") && (
                      <p className="text-[11px] font-medium text-[#334155]">{errFor("phone")}</p>
                    )}
                  </div>

                  <div className="space-y-1.5">
                    <span className="text-[13px] font-semibold text-[#203430] block">
                      Date of Birth
                    </span>
                    <TeamHubDatePicker
                      mode="date"
                      enableYearSelect
                      fullWidth
                      minYear={1945}
                      maxYear={2020}
                      year={1995}
                      month={4}
                      day={14}
                      valueISO={fields.birthDateISO}
                      onChangeISO={(iso) => onUpdateField("birthDateISO", iso)}
                      placeholder="Select birth date"
                      ariaLabel="Date of Birth"
                      align="left"
                      buttonClassName="w-full h-[44px] text-[14px] rounded-[10px] border-[#DCE2E0]"
                    />
                  </div>

                  <div className="space-y-1.5">
                    <label
                      htmlFor="field-gender"
                      className="text-[13px] font-semibold text-[#203430] block"
                    >
                      Gender
                    </label>
                    <TeamHubSelect
                      id="field-gender"
                      ariaLabel="Gender"
                      value={fields.gender}
                      options={GENDER_OPTIONS}
                      onChange={(val) => onUpdateField("gender", val)}
                    />
                  </div>
                </div>
              </div>
            </div>
          </section>

          {/* Placement & Role */}
          <section className="pt-5 sm:pt-6 border-t border-[#EBECEB] space-y-3.5 sm:space-y-4">
            <h3 className="text-[17px] font-semibold text-[#203430]">Placement &amp; Role</h3>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5 sm:gap-4">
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
                  onChange={(val) => onUpdateField("department", val)}
                />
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
                  placeholder="Enter or choose role"
                  onChange={(val) => onUpdateField("jobTitle", val)}
                />
                {errFor("jobTitle") && (
                  <p className="text-[11px] font-medium text-[#334155]">{errFor("jobTitle")}</p>
                )}
              </div>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-3 gap-3.5 sm:gap-4">
              <div className="space-y-1.5">
                <label
                  htmlFor="field-employmentType"
                  className="text-[13px] font-semibold text-[#203430] block"
                >
                  Employment Type
                </label>
                <TeamHubSelect
                  id="field-employmentType"
                  ariaLabel="Employment Type"
                  value={fields.employmentType}
                  options={EMPLOYMENT_TYPES}
                  onChange={(val) => onUpdateField("employmentType", val, "type")}
                />
              </div>

              <div className="space-y-1.5">
                <label
                  htmlFor="field-workModel"
                  className="text-[13px] font-semibold text-[#203430] block"
                >
                  Work Model
                </label>
                <TeamHubSelect
                  id="field-workModel"
                  ariaLabel="Work Model"
                  value={fields.workModel}
                  options={WORK_MODELS}
                  onChange={(val) => onUpdateField("workModel", val, "model")}
                />
              </div>

              <div className="space-y-1.5 col-span-2 sm:col-span-1">
                <label
                  htmlFor="field-officeLocation"
                  className="text-[13px] font-semibold text-[#203430] block"
                >
                  Office Location
                </label>
                <TeamHubSelect
                  id="field-officeLocation"
                  ariaLabel="Office Location"
                  value={fields.officeLocation}
                  options={locationOptions}
                  searchable={locationOptions.length > 6}
                  onChange={(val) => onUpdateField("officeLocation", val)}
                />
              </div>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5 sm:gap-4">
              <div className="space-y-1.5">
                <span className="text-[13px] font-semibold text-[#203430] block">
                  Joining Date <span className="text-[#0E4D41]">*</span>
                </span>
                <div id="field-joinDateISO">
                  <TeamHubDatePicker
                    mode="date"
                    enableYearSelect
                    fullWidth
                    valueISO={fields.joinDateISO}
                    onChangeISO={(iso) => onUpdateField("joinDateISO", iso)}
                    ariaLabel="Joining Date"
                    align="left"
                    buttonClassName="w-full h-[44px] text-[14px] rounded-[10px] border-[#DCE2E0]"
                  />
                </div>
              </div>

              <div className="space-y-1.5">
                <div className="flex items-center justify-between gap-2">
                  <label
                    htmlFor="field-reportingManagerId"
                    className="text-[13px] font-semibold text-[#203430]"
                  >
                    Reporting Manager
                  </label>
                  {provenance.reportingManagerId && (
                    <span className="text-[11px] font-medium text-[#63716E]">
                      {provenance.reportingManagerId}
                    </span>
                  )}
                </div>
                <TeamHubSelect
                  id="field-reportingManagerId"
                  ariaLabel="Reporting Manager"
                  value={fields.reportingManagerId}
                  options={managerOptions}
                  searchable
                  searchPlaceholder="Search managers by name or role..."
                  onChange={(val) =>
                    onUpdateField("reportingManagerId", val, "reportingManagerId")
                  }
                />
              </div>
            </div>

            {isTempOrIntern && (
              <div className="space-y-1.5">
                <span className="text-[13px] font-semibold text-[#203430] block">
                  Term / Internship End Date <span className="text-[#0E4D41]">*</span>
                </span>
                <div id="field-contractEndDateISO">
                  <TeamHubDatePicker
                    mode="date"
                    enableYearSelect
                    fullWidth
                    valueISO={fields.contractEndDateISO}
                    onChangeISO={(iso) => onUpdateField("contractEndDateISO", iso)}
                    placeholder="Select term end date"
                    ariaLabel="Term End Date"
                    align="left"
                    buttonClassName="w-full h-[44px] text-[14px] rounded-[10px] border-[#DCE2E0]"
                  />
                </div>
                {errFor("contractEndDateISO") && (
                  <p className="text-[11px] font-medium text-[#334155]">
                    {errFor("contractEndDateISO")}
                  </p>
                )}
              </div>
            )}
          </section>

          {/* Expandable Address & Emergency Contact */}
          <div className="rounded-xl border border-[#EBECEB] bg-[#FAFBFB]">
            <button
              type="button"
              onClick={() => setShowEmergencySection((v) => !v)}
              aria-expanded={showEmergencySection}
              className="w-full px-3.5 py-3 sm:px-4 flex items-center justify-between text-xs font-semibold text-[#203430] cursor-pointer"
            >
              <span>Address &amp; Emergency Contact (Optional)</span>
              {showEmergencySection ? (
                <ChevronUp className="h-4 w-4 text-[#63716E]" />
              ) : (
                <ChevronDown className="h-4 w-4 text-[#63716E]" />
              )}
            </button>
            {showEmergencySection && (
              <div className="px-3.5 pb-3.5 sm:px-4 sm:pb-4 pt-2 space-y-3 border-t border-[#EBECEB]">
                <div className="space-y-1.5">
                  <label htmlFor="field-address" className="text-xs font-semibold text-[#63716E]">
                    Mailing Address
                  </label>
                  <input
                    id="field-address"
                    type="text"
                    value={fields.address}
                    onChange={(e) => onUpdateField("address", e.target.value)}
                    placeholder="Street, city, postal code"
                    className="w-full h-[42px] px-3.5 rounded-[10px] border border-[#DCE2E0] bg-white text-[13.5px] outline-none focus:border-[#0E4D41]"
                  />
                </div>
                <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                  <div className="space-y-1.5">
                    <label
                      htmlFor="field-emergencyName"
                      className="text-xs font-semibold text-[#63716E]"
                    >
                      Emergency Contact Name
                    </label>
                    <input
                      id="field-emergencyName"
                      type="text"
                      value={fields.emergencyName}
                      onChange={(e) => onUpdateField("emergencyName", e.target.value)}
                      placeholder="Full name"
                      className="w-full h-[42px] px-3.5 rounded-[10px] border border-[#DCE2E0] bg-white text-[13.5px] outline-none focus:border-[#0E4D41]"
                    />
                  </div>
                  <div className="space-y-1.5">
                    <label
                      htmlFor="field-emergencyPhone"
                      className="text-xs font-semibold text-[#63716E]"
                    >
                      Emergency Contact Phone
                    </label>
                    <input
                      id="field-emergencyPhone"
                      type="tel"
                      value={fields.emergencyPhone}
                      onChange={(e) => onUpdateField("emergencyPhone", e.target.value)}
                      placeholder="Phone number"
                      className="w-full h-[42px] px-3.5 rounded-[10px] border border-[#DCE2E0] bg-white text-[13.5px] outline-none focus:border-[#0E4D41]"
                    />
                  </div>
                </div>
              </div>
            )}
          </div>
        </div>
      )}

      {/* STAGE 2: INTERACTIVE COMPENSATION & BENEFITS */}
      {part === 2 && (
        <CompensationBuilder
          fields={fields}
          payStructures={payStructures}
          presets={presets}
          provenance={provenance}
          errors={errors}
          showErrors={showErrors}
          hasCustomDefaults={hasCustomDefaults}
          canUndoReset={canUndoReset}
          onUpdateField={onUpdateField}
          onResetDefaults={onResetDefaults}
          onUndoResetDefaults={onUndoResetDefaults}
          onToggleAllPerks={onToggleAllPerks}
        />
      )}

      {/* STAGE 3: GUIDED DOCUMENTS & POLICY ACKNOWLEDGEMENTS */}
      {part === 3 && (
        <PolicyDocUploader
          employmentType={fields.employmentType}
          officeLocation={fields.officeLocation}
          uploadedDocs={fields.uploadedDocs}
          focusedSlotId={focusedDocSlotId}
          onClearFocusedSlot={onClearFocusedDocSlot}
          isPayrollEligible={!isContractor}
          bankConfigured={bankConfigured}
          bankName={fields.bankName}
          bankAccount={fields.bankAccount}
          taxId={fields.taxId}
          onUpdateBankField={(field, val) => onUpdateField(field, val)}
          policyHandbookAcknowledged={fields.policyHandbookAcknowledged}
          policyDeferredToEmployee={fields.policyDeferredToEmployee}
          onOpenPolicyModal={() => setShowPolicyModal(true)}
          onUpdatePolicyState={({ acknowledged, deferred }) => {
            onUpdateField("policyHandbookAcknowledged", acknowledged);
            onUpdateField("policyDeferredToEmployee", deferred);
          }}
          onSelectFile={onSelectLocalDoc}
          onVerifyDemo={onVerifyLocalDoc}
          onDefer={onDeferLocalDoc}
          onWaive={onWaiveLocalDoc}
          onRemoveFile={onRemoveLocalDoc}
        />
      )}

      {/* STAGE 4: FULL-WIDTH REVIEW & CONFIRM */}
      {part === 4 && (
        <ReviewConfirmStage
          fields={fields}
          presets={presets}
          readiness={readiness}
          errors={errors}
          warnings={warnings}
          resolvedManager={resolvedManager}
          selectedStructure={selectedStructure}
          compBreakdown={compBreakdown}
          policySlots={policySlots}
          onEditProfile={() => (onEditFromReview ? onEditFromReview(1) : onPartChange(1))}
          onEditCompensation={() => (onEditFromReview ? onEditFromReview(2) : onPartChange(2))}
          onManageDocuments={() => (onEditFromReview ? onEditFromReview(3) : onPartChange(3))}
          onJumpToDocSlot={(slotId) =>
            onJumpFromReviewToDocSlot
              ? onJumpFromReviewToDocSlot(slotId)
              : onJumpToDocSlot
                ? onJumpToDocSlot(slotId)
                : onPartChange(3)
          }
          onFocusField={(fieldKey) => onFocusField?.(fieldKey)}
        />
      )}

      {/* Interactive Policy Review Modal */}
      {showPolicyModal && (
        <div className="animate-backdrop-in fixed inset-0 z-[1300] bg-black/40 backdrop-blur-xs flex items-center justify-center p-3 sm:p-4">
          <div className="fixed inset-0" onClick={() => setShowPolicyModal(false)} />
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="policy-modal-title"
            className="animate-modal-in relative z-10 w-full max-w-lg bg-white rounded-2xl border border-[#EBECEB] shadow-2xl overflow-hidden flex flex-col max-h-[85vh] text-left"
          >
            <div className="px-4 py-3 sm:px-5 sm:py-4 border-b border-[#EBECEB] flex items-center justify-between gap-3">
              <div className="flex items-center gap-2.5">
                <span className="h-9 w-9 rounded-xl bg-[#E4F2D3] text-[#0E4D41] flex items-center justify-center shrink-0">
                  <FileText className="h-4.5 w-4.5" />
                </span>
                <div>
                  <h2 id="policy-modal-title" className="text-sm font-bold text-[#203430]">
                    Company Policy &amp; Privacy Briefing
                  </h2>
                  <p className="text-[11px] text-[#63716E]">
                    Standard orientation packet for {fields.employmentType} hires
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setShowPolicyModal(false)}
                aria-label="Close policy preview"
                className="h-8 w-8 rounded-lg hover:bg-[#F7F9F8] text-[#63716E] flex items-center justify-center cursor-pointer"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="p-4 sm:p-5 overflow-y-auto space-y-3 sm:space-y-4">
              {POLICY_BRIEFING_SECTIONS.map((sec) => (
                <div
                  key={sec.id}
                  className="rounded-xl border border-[#EBECEB] bg-[#FAFBFB] p-3.5 space-y-1"
                >
                  <p className="text-xs font-bold text-[#203430]">{sec.title}</p>
                  <p className="text-xs text-[#63716E] leading-relaxed">{sec.summary}</p>
                </div>
              ))}

              <p className="text-[11px] text-[#63716E] leading-relaxed">
                Note: Recording an HR Briefing here confirms HR reviewed these onboarding guidelines with the hire. Employee self-service policy acceptance requires the employee&apos;s own sign-off.
              </p>
            </div>

            <div className="px-4 py-3 sm:px-5 sm:py-3.5 border-t border-[#EBECEB] bg-[#FAFBFB] flex flex-wrap items-center justify-between gap-2">
              <button
                type="button"
                onClick={() => {
                  onUpdateField("policyDeferredToEmployee", true);
                  onUpdateField("policyHandbookAcknowledged", false);
                  setShowPolicyModal(false);
                }}
                className="h-9 px-3.5 rounded-[10px] border border-[#DCE2E0] bg-white hover:bg-[#F7F9F8] text-xs font-semibold text-[#63716E] cursor-pointer"
              >
                Defer to Employee
              </button>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setShowPolicyModal(false)}
                  className="h-9 px-3.5 rounded-[10px] border border-[#DCE2E0] bg-white text-xs font-semibold text-[#203430] cursor-pointer"
                >
                  Close
                </button>
                <button
                  type="button"
                  onClick={() => {
                    onUpdateField("policyHandbookAcknowledged", true);
                    onUpdateField("policyDeferredToEmployee", false);
                    setShowPolicyModal(false);
                  }}
                  className="h-9 px-4 rounded-[10px] bg-[#0E4D41] hover:bg-[#0B3C32] text-white text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
                >
                  <span>Record HR Briefing</span>
                  <ArrowRight className="h-3.5 w-3.5" />
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
