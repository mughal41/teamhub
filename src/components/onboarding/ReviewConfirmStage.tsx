import * as React from "react";
import {
  AlertCircle,
  ArrowUpRight,
  Banknote,
  Briefcase,
  Building2,
  Calendar,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  ClipboardCheck,
  Clock,
  CreditCard,
  FileCheck2,
  FolderOpen,
  HeartPulse,
  Info,
  Pencil,
  ShieldAlert,
  ShieldCheck,
  UserCheck,
  UserRound,
} from "lucide-react";
import type { OnboardingFormFields } from "../../hooks/useOnboardingForm";
import type { PresetResolutionOutput, DocPolicySlotSpec } from "../../lib/onboardingPresets";
import type { ReadinessSummary, ValidationIssue } from "../../lib/onboardingValidation";
import {
  formatISOToTeamHubDisplay,
  parseNumericMoney,
} from "../../lib/onboardingValidation";
import type { Employee, PayStructure } from "../../lib/db";
import { getInitials } from "../../lib/db";
import type { OnboardingCompensationBreakdown } from "../../lib/payrollResolver";
import { cn } from "@/src/lib/utils";

interface ReviewConfirmStageProps {
  fields: OnboardingFormFields;
  presets: PresetResolutionOutput;
  readiness: ReadinessSummary;
  errors: ValidationIssue[];
  warnings: ValidationIssue[];
  resolvedManager:
    | { id: string; name: string; role: string; dept?: string; avatar?: string }
    | Employee
    | null;
  selectedStructure?: PayStructure;
  compBreakdown: OnboardingCompensationBreakdown;
  policySlots: DocPolicySlotSpec[];
  onEditProfile: () => void;
  onEditCompensation: () => void;
  onManageDocuments: () => void;
  onJumpToDocSlot: (slotId: string) => void;
  onFocusField: (fieldKey: string) => void;
}

export function ReviewConfirmStage({
  fields,
  readiness,
  errors,
  warnings,
  resolvedManager,
  compBreakdown,
  policySlots,
  onEditProfile,
  onEditCompensation,
  onManageDocuments,
  onJumpToDocSlot,
  onFocusField,
}: ReviewConfirmStageProps) {
  const [showMoreProfile, setShowMoreProfile] = React.useState(false);
  const [showCalcDetails, setShowCalcDetails] = React.useState(false);
  const [showDocDetails, setShowDocDetails] = React.useState(false);
  const [showOptionalDocs, setShowOptionalDocs] = React.useState(false);

  const isContractor =
    fields.employmentType === "Contract" || fields.employmentType === "Freelance";
  const isTempOrIntern =
    fields.employmentType === "Temporary" || fields.employmentType === "Internship";
  const bankConfigured = Boolean(fields.bankName.trim() && fields.bankAccount.trim());
  const salaryNum = parseNumericMoney(fields.salaryAmount);

  const hasEnteredName = Boolean(fields.fullName.trim());
  const displayName = hasEnteredName ? fields.fullName.trim() : "New Employee";
  const contactEmail = isContractor && fields.contractorNoCompanyEmail
    ? fields.personalEmail.trim()
    : fields.workEmail.trim() || fields.personalEmail.trim();

  const formattedJoinDate = fields.joinDateISO
    ? formatISOToTeamHubDisplay(fields.joinDateISO)
    : "Not set";

  // Split validation errors by stage for subtle affected card highlights & jump hints
  const stage1FieldSet = new Set([
    "fullName",
    "workEmail",
    "personalEmail",
    "department",
    "jobTitle",
    "joinDateISO",
    "contractEndDateISO",
    "employeeId",
    "phone",
  ]);
  const stage2FieldSet = new Set([
    "salaryAmount",
    "salaryOverrideJustification",
    "payStructureId",
    "bankAccount",
  ]);
  const hasStage1Errors = errors.some((e) => stage1FieldSet.has(e.field));
  const hasStage2Errors = errors.some((e) => stage2FieldSet.has(e.field));
  const registrationReady = readiness.isReadyToSubmit && errors.length === 0;

  // Document & Compliance classification (strictly excludes Optional from mandatory math;
  // deferred & Selected Locally do NOT count as resolved/verified)
  const isDocResolved = React.useCallback(
    (slotId: string) => {
      const doc = fields.uploadedDocs[slotId];
      return Boolean(doc && (doc.state === "Verified" || doc.state === "Waived"));
    },
    [fields.uploadedDocs]
  );

  const activationSlots = React.useMemo(
    () =>
      policySlots.filter(
        (s) => s.tier === "required_before_activation" || s.tier === "required_before_creation"
      ),
    [policySlots]
  );
  const dueWindowSlots = React.useMemo(
    () => policySlots.filter((s) => s.tier === "due_within_window"),
    [policySlots]
  );
  const optionalSlots = React.useMemo(
    () => policySlots.filter((s) => s.tier === "optional"),
    [policySlots]
  );

  const missingPreActivation = activationSlots.filter((s) => !isDocResolved(s.id));
  const mandatoryDocTotal = activationSlots.length + dueWindowSlots.length + (!isContractor ? 1 : 0) + 1;
  const mandatoryDocCompleted =
    activationSlots.filter((s) => isDocResolved(s.id)).length +
    dueWindowSlots.filter((s) => isDocResolved(s.id)).length +
    (!isContractor && bankConfigured ? 1 : 0) +
    (fields.policyHandbookAcknowledged ? 1 : 0);
  const mandatoryDocOutstanding = Math.max(0, mandatoryDocTotal - mandatoryDocCompleted);
  const mandatoryDocPct =
    mandatoryDocTotal > 0 ? Math.round((mandatoryDocCompleted / mandatoryDocTotal) * 100) : 100;

  // SVG rings
  const regPct =
    readiness.totalRequiredCount > 0
      ? Math.round((readiness.completedRequiredCount / readiness.totalRequiredCount) * 100)
      : 100;
  const docRingR = 23;
  const docRingC = 2 * Math.PI * docRingR;
  const docRingOffset = docRingC * (1 - mandatoryDocPct / 100);

  const getDocStatusText = (slot: DocPolicySlotSpec) => {
    const doc = fields.uploadedDocs[slot.id];
    if (!doc) return "Pending";
    if (doc.state === "Selected Locally") return "Uploaded · awaiting verification";
    if (doc.state === "Completed Later") return slot.tier === "optional" ? "Skipped" : "Deferred";
    return doc.state;
  };

  // Extra optional profile details for Show More Details
  const hasExtendedProfileInfo = Boolean(
    fields.birthDateISO ||
      fields.phone.trim() ||
      fields.address.trim() ||
      fields.emergencyName.trim() ||
      fields.emergencyPhone.trim() ||
      fields.contractEndDateISO ||
      (fields.gender && fields.gender !== "Prefer not to say")
  );

  return (
    <div className="space-y-5 sm:space-y-6 text-left">
      {/* 1. Compact Review & Confirm Section Heading */}
      <header className="flex items-start sm:items-center gap-3 sm:gap-3.5">
        <div className="h-10 w-10 sm:h-11 sm:w-11 rounded-xl bg-[#EEF5EA] text-[#0E4D41] flex items-center justify-center shrink-0">
          <ClipboardCheck className="h-5 w-5 sm:h-5.5 sm:w-5.5" />
        </div>
        <div className="min-w-0">
          <h2 className="font-display text-[20px] sm:text-[24px] font-semibold text-[#182B27] tracking-tight leading-tight">
            Review &amp; Confirm
          </h2>
          <p className="text-[13px] sm:text-[13.5px] text-[#5C6E69] mt-0.5 leading-snug">
            Review your employee&apos;s details, compensation and outstanding requirements before adding them to TeamHub.
          </p>
        </div>
      </header>

      {/* 2. Full-Width Employee Identity & Readiness Overview Strip */}
      <section
        aria-label="Employee overview"
        className="rounded-[14px] border border-[#DCE6DA] bg-[#F7FAF5] p-3.5 sm:p-5"
      >
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-[minmax(0,1.65fr)_minmax(0,0.85fr)_minmax(0,1fr)_minmax(0,1.25fr)] gap-3.5 sm:gap-4 lg:gap-0 lg:divide-x lg:divide-[#DCE6DF] items-center">
          {/* Area 1: Employee Identity */}
          <div className="flex items-center gap-3.5 min-w-0 lg:pr-5">
            {fields.avatar ? (
              <img
                src={fields.avatar}
                alt={displayName}
                referrerPolicy="no-referrer"
                className="h-[60px] w-[60px] rounded-full object-cover ring-2 ring-white shadow-xs shrink-0"
              />
            ) : (
              <div className="h-[60px] w-[60px] rounded-full bg-[#DCEFD0] ring-2 ring-white text-[#0E4D41] flex items-center justify-center font-display text-[19px] font-bold shrink-0">
                {hasEnteredName ? getInitials(fields.fullName) : "NE"}
              </div>
            )}
            <div className="min-w-0">
              <p
                className={cn(
                  "font-display text-[18px] sm:text-[19px] font-bold tracking-tight truncate",
                  hasEnteredName ? "text-[#142924]" : "text-[#475569]"
                )}
              >
                {hasEnteredName ? displayName : "Name required"}
              </p>
              <p className="text-[13px] font-medium text-[#354B46] truncate">
                {fields.jobTitle.trim() || "Job title not set"}
              </p>
              <p className="text-[11.5px] text-[#5C6E69] tabular-nums mt-0.5 truncate">
                {fields.employeeId
                  ? `${fields.employeeId} · Confirmed on save`
                  : "Employee ID assigned on save"}
              </p>
            </div>
          </div>

          {/* Area 2: Joining Date */}
          <div className="flex items-center gap-3 min-w-0 lg:px-5">
            <span className="h-9 w-9 rounded-[10px] bg-white border border-[#DCE6DF] text-[#0E4D41] flex items-center justify-center shrink-0">
              <Calendar className="h-4 w-4" />
            </span>
            <div className="min-w-0">
              <span className="text-[11.5px] font-medium text-[#5E706C] block">
                Joining Date
              </span>
              <span className="text-[13.5px] font-semibold text-[#182B27] tabular-nums block truncate">
                {formattedJoinDate}
              </span>
            </div>
          </div>

          {/* Area 3: Work Arrangement */}
          <div className="flex items-center gap-3 min-w-0 lg:px-5">
            <span className="h-9 w-9 rounded-[10px] bg-white border border-[#DCE6DF] text-[#0E4D41] flex items-center justify-center shrink-0">
              <Briefcase className="h-4 w-4" />
            </span>
            <div className="min-w-0">
              <span className="text-[11.5px] font-medium text-[#5E706C] block">
                Work Arrangement
              </span>
              <span className="text-[13.5px] font-semibold text-[#182B27] block truncate">
                {fields.employmentType} · {fields.workModel}
              </span>
            </div>
          </div>

          {/* Area 4: Registration Readiness */}
          <div className="flex items-center justify-between gap-3 min-w-0 lg:pl-5">
            <div className="flex items-center gap-2.5 min-w-0">
              {registrationReady ? (
                <span className="h-9 w-9 rounded-full bg-[#DCEFD0] text-[#0E4D41] flex items-center justify-center shrink-0">
                  <CheckCircle2 className="h-4.5 w-4.5" />
                </span>
              ) : (
                <div className="relative h-9 w-9 shrink-0">
                  <svg className="h-9 w-9 -rotate-90" viewBox="0 0 36 36" aria-hidden="true">
                    <circle cx="18" cy="18" r="14" fill="none" stroke="#DCE6DF" strokeWidth="3.5" />
                    <circle
                      cx="18"
                      cy="18"
                      r="14"
                      fill="none"
                      stroke="#35BFA3"
                      strokeWidth="3.5"
                      strokeLinecap="round"
                      strokeDasharray={2 * Math.PI * 14}
                      strokeDashoffset={2 * Math.PI * 14 * (1 - regPct / 100)}
                    />
                  </svg>
                  <span className="absolute inset-0 flex items-center justify-center text-[10px] font-bold text-[#203430] tabular-nums">
                    {regPct}%
                  </span>
                </div>
              )}
              <div className="min-w-0">
                <span className="text-[11.5px] font-medium text-[#5E706C] block">
                  Registration
                </span>
                <span className="text-[12.5px] font-semibold text-[#203430] tabular-nums block">
                  {readiness.completedRequiredCount}/{readiness.totalRequiredCount} details
                </span>
              </div>
            </div>

            <span
              className={cn(
                "text-[12.5px] font-bold inline-flex items-center gap-1.5 shrink-0",
                registrationReady ? "text-[#0E4D41]" : "text-[#475569]"
              )}
            >
              {registrationReady ? (
                <>
                  <CheckCircle2 className="h-4 w-4 text-[#1F9D82]" />
                  <span>Ready to Add</span>
                </>
              ) : (
                <>
                  <AlertCircle className="h-4 w-4 text-[#475569]" />
                  <span>Needs Attention</span>
                </>
              )}
            </span>
          </div>
        </div>
      </section>

      {/* Conditional Concise Registration Issue Strip (Section 13) */}
      {errors.length > 0 && (
        <div
          role="region"
          aria-label="Registration readiness gate"
          className="rounded-xl border border-[#CBD5E1] bg-[#F7F9F8] px-4 py-3 flex flex-col md:flex-row md:items-center justify-between gap-3"
        >
          <div className="flex items-start gap-2.5 min-w-0">
            <AlertCircle className="h-4.5 w-4.5 text-[#0E4D41] shrink-0 mt-0.5" />
            <div className="min-w-0">
              <p className="text-[13px] font-semibold text-[#182B27]">
                {errors.length} detail{errors.length === 1 ? "" : "s"} need{errors.length === 1 ? "s" : ""} your attention before adding this employee.
              </p>
              <p className="text-xs text-[#5C6E69] mt-0.5">
                Select a field below to jump directly to its section and complete it.
              </p>
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-2 shrink-0 pl-7 md:pl-0">
            {errors.map((err, idx) => (
              <button
                key={`${err.field}-${idx}`}
                type="button"
                onClick={() => onFocusField(err.field)}
                className="h-8 px-3 rounded-lg border border-[#DCE2E0] bg-white hover:bg-[#EFF6EA] hover:border-[#0E4D41]/40 text-xs font-semibold text-[#0E4D41] inline-flex items-center gap-1.5 cursor-pointer transition-colors"
              >
                <span>{err.label}</span>
                <ArrowUpRight className="h-3.5 w-3.5" />
              </button>
            ))}
          </div>
        </div>
      )}

      {/* 3. Balanced Two-Column Review Workspace (~46:54 giving Compensation generous numeric space) */}
      <div className="grid grid-cols-1 lg:grid-cols-[minmax(0,46fr)_minmax(0,54fr)] gap-4 sm:gap-5 lg:gap-6 items-stretch">
        {/* TOP-LEFT: Profile & Placement Review Card */}
        <section
          aria-label="Profile & Placement review"
          className={cn(
            "rounded-[14px] border bg-white p-3.5 sm:p-6 flex flex-col justify-between gap-4 transition-colors",
            hasStage1Errors ? "border-[#94A3B8] ring-1 ring-[#CBD5E1]/70" : "border-[#E2E8E5]"
          )}
        >
          <div className="space-y-4">
            <div className="flex flex-wrap sm:flex-nowrap items-start justify-between gap-3">
              <div className="flex items-start gap-3 min-w-[180px] flex-1">
                <div className="h-10 w-10 rounded-xl bg-[#EEF5EA] text-[#0E4D41] flex items-center justify-center shrink-0">
                  <UserRound className="h-5 w-5" />
                </div>
                <div className="min-w-0">
                  <h3 className="text-[16px] sm:text-[17px] font-semibold text-[#182B27] leading-snug">
                    Profile &amp; Placement
                  </h3>
                  <p className="text-[12.5px] text-[#63716E] mt-0.5">
                    Core employee details and team setup.
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={onEditProfile}
                className="h-9 px-3 rounded-[10px] border border-[#DCE2E0] bg-white hover:bg-[#F7F9F8] text-xs font-semibold text-[#0E4D41] inline-flex items-center gap-1.5 cursor-pointer shrink-0 transition-colors"
              >
                <Pencil className="h-3.5 w-3.5" />
                <span>Edit</span>
              </button>
            </div>

            <dl className="divide-y divide-[#EEF2F0] text-[13px]">
              <div className="py-2.5 flex items-center justify-between gap-4">
                <dt className="text-[#5E706C] shrink-0">Department</dt>
                <dd className="font-semibold text-[#1D302C] text-right truncate">
                  {fields.department || "Not assigned"}
                </dd>
              </div>
              <div className="py-2.5 flex items-center justify-between gap-4">
                <dt className="text-[#5E706C] shrink-0">Job Title</dt>
                <dd
                  className={cn(
                    "font-semibold text-right truncate",
                    fields.jobTitle.trim() ? "text-[#1D302C]" : "text-[#475569]"
                  )}
                >
                  {fields.jobTitle.trim() || "Job title needed"}
                </dd>
              </div>
              <div className="py-2.5 flex flex-col sm:flex-row sm:items-center justify-between gap-0.5 sm:gap-4">
                <dt className="text-[#5E706C] shrink-0">
                  {isContractor && fields.contractorNoCompanyEmail
                    ? "Contact Email"
                    : "Work Email"}
                </dt>
                <dd
                  className={cn(
                    "font-semibold text-left sm:text-right break-all sm:truncate",
                    contactEmail ? "text-[#1D302C]" : "text-[#475569]"
                  )}
                >
                  {contactEmail || "Email required"}
                </dd>
              </div>
              <div className="py-2.5 flex items-center justify-between gap-4">
                <dt className="text-[#5E706C] shrink-0">Reporting Manager</dt>
                <dd className="font-semibold text-[#1D302C] text-right min-w-0">
                  {resolvedManager ? (
                    <span className="inline-flex items-center gap-2 min-w-0 justify-end">
                      {resolvedManager.avatar ? (
                        <img
                          src={resolvedManager.avatar}
                          alt=""
                          referrerPolicy="no-referrer"
                          className="h-5 w-5 rounded-full object-cover border border-[#DCE2E0] shrink-0"
                        />
                      ) : (
                        <span className="h-5 w-5 rounded-full bg-[#E4F2D3] text-[#0E4D41] text-[9px] font-bold flex items-center justify-center shrink-0">
                          {getInitials(resolvedManager.name)}
                        </span>
                      )}
                      <span className="truncate">{resolvedManager.name}</span>
                    </span>
                  ) : (
                    <span className="text-[#63716E] font-medium">Unassigned</span>
                  )}
                </dd>
              </div>
              <div className="py-2.5 flex items-center justify-between gap-4">
                <dt className="text-[#5E706C] shrink-0">Office Location</dt>
                <dd className="font-semibold text-[#1D302C] text-right truncate">
                  {fields.officeLocation || "Not set"}
                </dd>
              </div>
              <div className="py-2.5 flex flex-col sm:flex-row sm:items-center justify-between gap-0.5 sm:gap-4">
                <dt className="text-[#5E706C] shrink-0">Arrangement &amp; Start</dt>
                <dd className="font-semibold text-[#1D302C] text-left sm:text-right tabular-nums">
                  {fields.employmentType} · {fields.workModel} · {formattedJoinDate}
                </dd>
              </div>
            </dl>

            {showMoreProfile && (
              <dl className="rounded-xl border border-[#EBECEB] bg-[#FAFBFB] px-3.5 py-2 divide-y divide-[#EEF2F0] text-xs">
                <div className="py-2 flex items-center justify-between gap-3">
                  <dt className="text-[#63716E]">Phone</dt>
                  <dd className="font-medium text-[#203430] tabular-nums">
                    {fields.phone.trim() ? `${fields.phoneCountry} ${fields.phone.trim()}` : "Not provided"}
                  </dd>
                </div>
                <div className="py-2 flex items-center justify-between gap-3">
                  <dt className="text-[#63716E]">Date of Birth</dt>
                  <dd className="font-medium text-[#203430] tabular-nums">
                    {fields.birthDateISO ? formatISOToTeamHubDisplay(fields.birthDateISO) : "Not provided"}
                  </dd>
                </div>
                {isTempOrIntern && (
                  <div className="py-2 flex items-center justify-between gap-3">
                    <dt className="text-[#63716E]">Term End Date</dt>
                    <dd
                      className={cn(
                        "font-medium tabular-nums",
                        fields.contractEndDateISO ? "text-[#203430]" : "text-[#475569]"
                      )}
                    >
                      {fields.contractEndDateISO
                        ? formatISOToTeamHubDisplay(fields.contractEndDateISO)
                        : "Required"}
                    </dd>
                  </div>
                )}
                <div className="py-2 flex items-center justify-between gap-3">
                  <dt className="text-[#63716E]">Mailing Address</dt>
                  <dd className="font-medium text-[#203430] text-right truncate max-w-[60%]">
                    {fields.address.trim() || "Not provided"}
                  </dd>
                </div>
                <div className="py-2 flex items-center justify-between gap-3">
                  <dt className="text-[#63716E]">Emergency Contact</dt>
                  <dd className="font-medium text-[#203430] text-right truncate max-w-[60%]">
                    {fields.emergencyName.trim()
                      ? `${fields.emergencyName.trim()}${fields.emergencyPhone.trim() ? ` · ${fields.emergencyPhone.trim()}` : ""}`
                      : "Not provided"}
                  </dd>
                </div>
              </dl>
            )}
          </div>

          <div className="pt-2 border-t border-[#F0F4F2] flex items-center justify-between gap-2">
            <button
              type="button"
              onClick={() => setShowMoreProfile((v) => !v)}
              className="text-xs font-semibold text-[#0E4D41] hover:underline inline-flex items-center gap-1 cursor-pointer"
            >
              <span>{showMoreProfile ? "Hide More Details" : "Show More Details"}</span>
              {showMoreProfile ? (
                <ChevronUp className="h-3.5 w-3.5" />
              ) : (
                <ChevronDown className="h-3.5 w-3.5" />
              )}
            </button>
            <span className="text-[11px] text-[#63716E]">
              {hasExtendedProfileInfo ? "Additional contact info saved" : "Optional personal info"}
            </span>
          </div>
        </section>

        {/* TOP-RIGHT: Compensation & Benefits Review Card */}
        <section
          aria-label="Compensation & Benefits review"
          className={cn(
            "rounded-[14px] border bg-white p-3.5 sm:p-6 flex flex-col justify-between gap-4 transition-colors",
            hasStage2Errors ? "border-[#94A3B8] ring-1 ring-[#CBD5E1]/70" : "border-[#E2E8E5]"
          )}
        >
          <div className="space-y-4">
            <div className="flex flex-wrap sm:flex-nowrap items-start justify-between gap-3">
              <div className="flex items-start gap-3 min-w-[180px] flex-1">
                <div className="h-10 w-10 rounded-xl bg-[#EEF5EA] text-[#0E4D41] flex items-center justify-center shrink-0">
                  <Banknote className="h-5 w-5" />
                </div>
                <div className="min-w-0">
                  <h3 className="text-[16px] sm:text-[17px] font-semibold text-[#182B27] leading-snug">
                    Compensation &amp; Benefits
                  </h3>
                  <p className="text-[12.5px] text-[#63716E] mt-0.5">
                    Pay structure, allowances and benefits.
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={onEditCompensation}
                className="h-9 px-3 rounded-[10px] border border-[#DCE2E0] bg-white hover:bg-[#F7F9F8] text-xs font-semibold text-[#0E4D41] inline-flex items-center gap-1.5 cursor-pointer shrink-0 transition-colors"
              >
                <Pencil className="h-3.5 w-3.5" />
                <span>Edit Pay</span>
              </button>
            </div>

            {/* Single Horizontal Financial Summary Strip (Strongest emphasis on Estimated Net Pay) */}
            <div className="rounded-xl border border-[#DCE6DA] bg-white overflow-hidden grid grid-cols-2 sm:grid-cols-4 tabular-nums">
              <div className="p-3 sm:p-3.5 space-y-1 border-b border-r sm:border-b-0 border-[#EBECEB]">
                <span className="text-[11px] font-medium text-[#5E706C] block">Base Salary</span>
                <span
                  className={cn(
                    "text-[15px] font-semibold block leading-tight",
                    salaryNum > 0 ? "text-[#182B27]" : "text-[#475569]"
                  )}
                >
                  {salaryNum > 0
                    ? `${fields.currency} ${salaryNum.toLocaleString()}`
                    : "Not entered"}
                </span>
                <span className="text-[11px] text-[#63716E] block">
                  {salaryNum > 0 ? `/ ${fields.payFrequency}` : "Base required"}
                </span>
              </div>

              <div className="p-3 sm:p-3.5 space-y-1 border-b sm:border-b-0 sm:border-r border-[#EBECEB]">
                <span className="text-[11px] font-medium text-[#5E706C] block">
                  Cash Allowances
                </span>
                <span className="text-[15px] font-semibold text-[#182B27] block leading-tight">
                  +{fields.currency} {compBreakdown.totalCashAllowances.toLocaleString()}
                </span>
                <span className="text-[11px] text-[#63716E] block">/ Monthly</span>
              </div>

              <div className="p-3 sm:p-3.5 space-y-1 border-r border-[#EBECEB]">
                <span className="text-[11px] font-medium text-[#5E706C] block">
                  Gross Cash Earnings
                </span>
                <span className="text-[15px] font-semibold text-[#182B27] block leading-tight">
                  {salaryNum > 0
                    ? `${fields.currency} ${compBreakdown.grossMonthlyCashEarnings.toLocaleString()}`
                    : "Unavailable"}
                </span>
                <span className="text-[11px] text-[#63716E] block">/ Monthly</span>
              </div>

              <div className="p-3 sm:p-3.5 space-y-1 bg-[#EFF6EA]">
                <span className="text-[11px] font-semibold text-[#0E4D41] block">
                  Estimated Net Pay
                </span>
                <span className="text-[17px] font-bold text-[#0E4D41] block leading-tight">
                  {salaryNum > 0
                    ? `${fields.currency} ${compBreakdown.estimatedMonthlyNetPay.toLocaleString()}`
                    : "Unavailable"}
                </span>
                <span className="text-[11px] text-[#2C5950] block">
                  {salaryNum > 0 ? "/ Monthly est." : "Enter base pay"}
                </span>
              </div>
            </div>

            {/* Compact Supporting Metadata */}
            <dl className="divide-y divide-[#EEF2F0] text-[12.5px]">
              <div className="py-2 flex flex-col sm:flex-row sm:items-center justify-between gap-0.5 sm:gap-3">
                <dt className="text-[#5E706C] inline-flex items-center gap-1.5 shrink-0">
                  <Building2 className="h-3.5 w-3.5 text-[#0E4D41]" />
                  <span>Pay Structure</span>
                </dt>
                <dd className="font-semibold text-[#1D302C] text-left sm:text-right">
                  {compBreakdown.structureName}
                  {compBreakdown.conversionNote ? ` · ${compBreakdown.conversionNote}` : ""}
                </dd>
              </div>

              <div className="py-2 flex flex-col sm:flex-row sm:items-center justify-between gap-0.5 sm:gap-3">
                <dt className="text-[#5E706C] inline-flex items-center gap-1.5 shrink-0">
                  <CreditCard className="h-3.5 w-3.5 text-[#0E4D41]" />
                  <span>Payroll Setup</span>
                </dt>
                <dd className="font-semibold text-[#1D302C] text-left sm:text-right">
                  {isContractor
                    ? "Contractor invoicing"
                    : bankConfigured
                      ? `${fields.bankName.trim()} (Session verified)`
                      : "Pending employee or HR setup"}
                </dd>
              </div>

              {fields.salaryPendingFinanceApproval && (
                <div className="py-2 flex items-center justify-between gap-3">
                  <dt className="text-[#5E706C]">Finance Approval</dt>
                  <dd className="font-semibold text-[#475569]">
                    Flagged for Finance review
                  </dd>
                </div>
              )}

              <div className="py-2 flex flex-col sm:flex-row sm:items-start justify-between gap-0.5 sm:gap-3">
                <dt className="text-[#5E706C] inline-flex items-center gap-1.5 shrink-0 pt-0.5">
                  <HeartPulse className="h-3.5 w-3.5 text-[#0E4D41]" />
                  <span>Employer Benefits</span>
                </dt>
                <dd className="text-left sm:text-right min-w-0">
                  {compBreakdown.nonCashBenefits.length > 0 ? (
                    <span className="font-semibold text-[#1D302C]">
                      {compBreakdown.nonCashBenefits.map((b) => b.label).join(", ")}{" "}
                      <span className="font-normal text-[#63716E]">
                        ({fields.currency} {compBreakdown.totalNonCashBenefitsValue.toLocaleString()}/mo non-cash · excluded from cash)
                      </span>
                    </span>
                  ) : (
                    <span className="text-[#63716E]">None selected</span>
                  )}
                </dd>
              </div>
            </dl>

            {/* Expandable Authoritative Calculation Breakdown */}
            {showCalcDetails && (
              <div className="rounded-xl border border-[#DCE6DA] bg-[#FAFBFB] p-3.5 grid grid-cols-1 md:grid-cols-2 gap-4 text-xs tabular-nums">
                <div className="space-y-1.5">
                  <p className="font-bold text-[#203430]">Monthly Cash Earnings</p>
                  <div className="flex justify-between text-[#203430]">
                    <span>Base Compensation</span>
                    <span className="font-semibold">
                      {fields.currency} {compBreakdown.monthlyEquivalentBase.toLocaleString()}
                    </span>
                  </div>
                  {compBreakdown.allowanceLines.length > 0 ? (
                    compBreakdown.allowanceLines.map((line) => (
                      <div key={line.id} className="flex justify-between text-[#5E706C]">
                        <span>+ {line.label}</span>
                        <span>
                          +{fields.currency} {line.amount.toLocaleString()}
                        </span>
                      </div>
                    ))
                  ) : (
                    <p className="text-[11px] text-[#63716E]">No cash allowances applied.</p>
                  )}
                  <div className="flex justify-between font-semibold text-[#203430] pt-1.5 border-t border-[#E6ECE9]">
                    <span>= Gross Cash Earnings</span>
                    <span>
                      {fields.currency} {compBreakdown.grossMonthlyCashEarnings.toLocaleString()}
                    </span>
                  </div>
                  {compBreakdown.skippedDuplicateNotes.map((note, idx) => (
                    <p key={idx} className="text-[11px] text-[#0E4D41] pt-0.5">
                      • {note}
                    </p>
                  ))}
                </div>

                <div className="space-y-1.5">
                  <p className="font-bold text-[#203430]">Deductions &amp; Employer Benefits</p>
                  {compBreakdown.deductionLines.length > 0 ? (
                    compBreakdown.deductionLines.map((line) => (
                      <div key={line.id} className="flex justify-between text-[#5E706C]">
                        <span>− {line.label}</span>
                        <span>
                          -{fields.currency} {line.amount.toLocaleString()}
                        </span>
                      </div>
                    ))
                  ) : (
                    <p className="text-[11px] text-[#63716E]">
                      {compBreakdown.deductionEstimateMessage ||
                        "Estimate unavailable — no active deductions configured on this structure."}
                    </p>
                  )}
                  <div className="flex justify-between font-bold text-[#0E4D41] pt-1.5 border-t border-[#E6ECE9]">
                    <span>= Estimated Net Pay</span>
                    <span>
                      {salaryNum > 0
                        ? `${fields.currency} ${compBreakdown.estimatedMonthlyNetPay.toLocaleString()}`
                        : "Unavailable"}
                    </span>
                  </div>
                  {compBreakdown.nonCashBenefits.length > 0 && (
                    <div className="pt-1.5 border-t border-[#E6ECE9] text-[11px] text-[#5E706C] flex justify-between">
                      <span>Non-Cash Employer Benefits</span>
                      <span className="font-semibold text-[#203430]">
                        {fields.currency} {compBreakdown.totalNonCashBenefitsValue.toLocaleString()}/mo
                      </span>
                    </div>
                  )}
                </div>
              </div>
            )}
          </div>

          <div className="pt-2 border-t border-[#F0F4F2] flex items-center justify-between gap-2">
            <button
              type="button"
              onClick={() => setShowCalcDetails((v) => !v)}
              className="text-xs font-semibold text-[#0E4D41] hover:underline inline-flex items-center gap-1 cursor-pointer"
            >
              <span>
                {showCalcDetails ? "Hide Calculation Details" : "Show Calculation Details"}
              </span>
              {showCalcDetails ? (
                <ChevronUp className="h-3.5 w-3.5" />
              ) : (
                <ChevronDown className="h-3.5 w-3.5" />
              )}
            </button>
            <span className="text-[11px] text-[#63716E]">
              Authoritative payroll estimate
            </span>
          </div>
        </section>

        {/* BOTTOM-LEFT: Documents & Policies Readiness Card */}
        <section
          aria-label="Documents & Policies review"
          className="rounded-[14px] border border-[#E2E8E5] bg-white p-3.5 sm:p-6 flex flex-col justify-between gap-4"
        >
          <div className="space-y-4">
            <div className="flex flex-wrap sm:flex-nowrap items-start justify-between gap-3">
              <div className="flex items-start gap-3 min-w-[190px] flex-1">
                <div className="h-10 w-10 rounded-xl bg-[#EEF5EA] text-[#0E4D41] flex items-center justify-center shrink-0">
                  <FileCheck2 className="h-5 w-5" />
                </div>
                <div className="min-w-0">
                  <h3 className="text-[16px] sm:text-[17px] font-semibold text-[#182B27] leading-snug">
                    Documents &amp; Policies
                  </h3>
                  <p className="text-[12.5px] text-[#63716E] mt-0.5">
                    Required records and acknowledgements.
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={onManageDocuments}
                className="h-9 px-3 rounded-[10px] border border-[#DCE2E0] bg-white hover:bg-[#F7F9F8] text-xs font-semibold text-[#0E4D41] inline-flex items-center gap-1.5 cursor-pointer shrink-0 whitespace-nowrap transition-colors"
              >
                <span>Manage Requirements</span>
              </button>
            </div>

            {/* Unified Horizontal Readiness Component */}
            {mandatoryDocTotal === 0 ? (
              <div className="rounded-xl border border-[#DCE6DA] bg-[#F7FAF5] p-4 flex items-center gap-3 text-xs text-[#203430]">
                <CheckCircle2 className="h-5 w-5 text-[#0E4D41] shrink-0" />
                <div>
                  <p className="font-semibold">No Mandatory Requirements</p>
                  <p className="text-[#63716E] mt-0.5">
                    {optionalSlots.length} optional supporting records available.
                  </p>
                </div>
              </div>
            ) : (
              <div className="rounded-xl border border-[#DCE6DA] bg-[#F7FAF5] p-3.5 sm:p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div className="flex items-center gap-3 min-w-0">
                  <div className="relative h-14 w-14 shrink-0">
                    <svg className="h-14 w-14 -rotate-90" viewBox="0 0 56 56" aria-hidden="true">
                      <circle
                        cx="28"
                        cy="28"
                        r={docRingR}
                        fill="none"
                        stroke="#DCE6DF"
                        strokeWidth="5"
                      />
                      <circle
                        cx="28"
                        cy="28"
                        r={docRingR}
                        fill="none"
                        stroke="#0E4D41"
                        strokeWidth="5"
                        strokeLinecap="round"
                        strokeDasharray={docRingC}
                        strokeDashoffset={docRingOffset}
                      />
                    </svg>
                    <span className="absolute inset-0 flex items-center justify-center text-[13px] font-bold text-[#0E4D41] tabular-nums">
                      {mandatoryDocPct}%
                    </span>
                  </div>

                  <div className="min-w-0">
                    <p className="text-[13px] font-bold text-[#182B27] leading-snug">
                      {missingPreActivation.length > 0
                        ? "Activation Readiness"
                        : "Mandatory Readiness"}
                    </p>
                    <p className="text-xs text-[#4C605B] tabular-nums mt-0.5 whitespace-nowrap">
                      {mandatoryDocCompleted} of {mandatoryDocTotal} resolved
                    </p>
                  </div>
                </div>

                <div className="grid grid-cols-3 sm:flex sm:items-center divide-x divide-[#DCE6DF] border-t sm:border-t-0 sm:border-l border-[#DCE6DF] pt-2.5 sm:pt-0 sm:pl-3.5 shrink-0 tabular-nums">
                  <div className="pr-2.5 sm:pr-3">
                    <span className="text-[11px] text-[#5E706C] block">Completed</span>
                    <span className="text-base font-bold text-[#0E4D41]">{mandatoryDocCompleted}</span>
                  </div>
                  <div className="px-2.5 sm:px-3">
                    <span className="text-[11px] text-[#5E706C] block">Outstanding</span>
                    <span
                      className={cn(
                        "text-base font-bold",
                        mandatoryDocOutstanding > 0 ? "text-[#475569]" : "text-[#0E4D41]"
                      )}
                    >
                      {mandatoryDocOutstanding}
                    </span>
                  </div>
                  <div className="pl-2.5 sm:pl-3">
                    <span className="text-[11px] text-[#5E706C] block">Optional</span>
                    <span className="text-base font-bold text-[#3B4A47]">{optionalSlots.length}</span>
                  </div>
                </div>
              </div>
            )}

            {/* Expandable Requirement Details */}
            {showDocDetails && (
              <div className="space-y-3 pt-1">
                {activationSlots.length > 0 && (
                  <div className="space-y-1.5">
                    <p className="text-[11px] font-semibold uppercase tracking-wider text-[#5E706C]">
                      Required Before Activation
                    </p>
                    {activationSlots.map((slot) => {
                      const done = isDocResolved(slot.id);
                      return (
                        <div
                          key={slot.id}
                          className="rounded-lg border border-[#EBECEB] bg-[#FAFBFB] px-3 py-2 flex items-center justify-between gap-2 text-xs"
                        >
                          <span className="font-medium text-[#203430] truncate">{slot.label}</span>
                          {done ? (
                            <span className="text-[11px] font-semibold text-[#0E4D41] shrink-0">
                              {getDocStatusText(slot)}
                            </span>
                          ) : (
                            <button
                              type="button"
                              onClick={() => onJumpToDocSlot(slot.id)}
                              className="text-[11px] font-semibold text-[#475569] hover:text-[#0E4D41] hover:underline inline-flex items-center gap-1 cursor-pointer shrink-0"
                            >
                              <span>{getDocStatusText(slot)}</span>
                              <ArrowUpRight className="h-3 w-3" />
                            </button>
                          )}
                        </div>
                      );
                    })}
                  </div>
                )}

                {!isContractor && (
                  <div className="space-y-1.5">
                    <p className="text-[11px] font-semibold uppercase tracking-wider text-[#5E706C]">
                      Required for Payroll Setup
                    </p>
                    <div className="rounded-lg border border-[#EBECEB] bg-[#FAFBFB] px-3 py-2 flex items-center justify-between gap-2 text-xs">
                      <span className="font-medium text-[#203430] truncate">
                        Payroll Disbursement Details
                      </span>
                      {bankConfigured ? (
                        <span className="text-[11px] font-semibold text-[#0E4D41] shrink-0">
                          Configured (Session)
                        </span>
                      ) : (
                        <button
                          type="button"
                          onClick={() => onJumpToDocSlot("chk-payroll-bank")}
                          className="text-[11px] font-semibold text-[#475569] hover:text-[#0E4D41] hover:underline inline-flex items-center gap-1 cursor-pointer shrink-0"
                        >
                          <span>Pending bank details</span>
                          <ArrowUpRight className="h-3 w-3" />
                        </button>
                      )}
                    </div>
                  </div>
                )}

                <div className="space-y-1.5">
                  <p className="text-[11px] font-semibold uppercase tracking-wider text-[#5E706C]">
                    Mandatory Requirements Due Later
                  </p>
                  {dueWindowSlots.map((slot) => {
                    const done = isDocResolved(slot.id);
                    return (
                      <div
                        key={slot.id}
                        className="rounded-lg border border-[#EBECEB] bg-[#FAFBFB] px-3 py-2 flex items-center justify-between gap-2 text-xs"
                      >
                        <span className="font-medium text-[#203430] truncate">{slot.label}</span>
                        {done ? (
                          <span className="text-[11px] font-semibold text-[#0E4D41] shrink-0">
                            {getDocStatusText(slot)}
                          </span>
                        ) : (
                          <button
                            type="button"
                            onClick={() => onJumpToDocSlot(slot.id)}
                            className="text-[11px] font-semibold text-[#475569] hover:text-[#0E4D41] hover:underline inline-flex items-center gap-1 cursor-pointer shrink-0"
                          >
                            <span>{getDocStatusText(slot)}</span>
                            <ArrowUpRight className="h-3 w-3" />
                          </button>
                        )}
                      </div>
                    );
                  })}
                  <div className="rounded-lg border border-[#EBECEB] bg-[#FAFBFB] px-3 py-2 flex items-center justify-between gap-2 text-xs">
                    <span className="font-medium text-[#203430] truncate">
                      Company Policy &amp; Privacy Briefing
                    </span>
                    {fields.policyHandbookAcknowledged ? (
                      <span className="text-[11px] font-semibold text-[#0E4D41] shrink-0">
                        HR Briefing Recorded
                      </span>
                    ) : (
                      <button
                        type="button"
                        onClick={() => onJumpToDocSlot("chk-ack-handbook")}
                        className="text-[11px] font-semibold text-[#475569] hover:text-[#0E4D41] hover:underline inline-flex items-center gap-1 cursor-pointer shrink-0"
                      >
                        <span>
                          {fields.policyDeferredToEmployee ? "Deferred to Employee" : "Pending"}
                        </span>
                        <ArrowUpRight className="h-3 w-3" />
                      </button>
                    )}
                  </div>
                </div>

                {optionalSlots.length > 0 && (
                  <div className="rounded-lg border border-[#EBECEB] bg-[#FAFBFB]/60 overflow-hidden">
                    <button
                      type="button"
                      onClick={() => setShowOptionalDocs((v) => !v)}
                      aria-expanded={showOptionalDocs}
                      className="w-full px-3 py-2 flex items-center justify-between text-xs font-medium text-[#4B5855] hover:bg-[#F5F7F6] cursor-pointer"
                    >
                      <span className="inline-flex items-center gap-1.5">
                        <FolderOpen className="h-3.5 w-3.5 text-[#63716E]" />
                        Optional Supporting Documents ({optionalSlots.length})
                      </span>
                      {showOptionalDocs ? (
                        <ChevronUp className="h-3.5 w-3.5" />
                      ) : (
                        <ChevronDown className="h-3.5 w-3.5" />
                      )}
                    </button>
                    {showOptionalDocs && (
                      <div className="px-3 pb-2.5 pt-1 border-t border-[#EBECEB] space-y-1 text-xs">
                        {optionalSlots.map((slot) => (
                          <div key={slot.id} className="flex justify-between gap-2 py-0.5">
                            <span className="text-[#3B4A47] truncate">{slot.label}</span>
                            <span className="text-[11px] text-[#63716E] shrink-0">
                              {fields.uploadedDocs[slot.id]
                                ? getDocStatusText(slot)
                                : "Not provided"}
                            </span>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                )}
              </div>
            )}
          </div>

          <div className="pt-2 border-t border-[#F0F4F2] flex flex-wrap items-center justify-between gap-2">
            <button
              type="button"
              onClick={() => setShowDocDetails((v) => !v)}
              className="text-xs font-semibold text-[#0E4D41] hover:underline inline-flex items-center gap-1 cursor-pointer whitespace-nowrap"
            >
              <span>{showDocDetails ? "Hide Requirements" : "View Requirements"}</span>
              {showDocDetails ? (
                <ChevronUp className="h-3.5 w-3.5" />
              ) : (
                <ChevronDown className="h-3.5 w-3.5" />
              )}
            </button>
            <span className="text-[11px] text-[#63716E]">
              Optional records excluded from mandatory %
            </span>
          </div>
        </section>

        {/* BOTTOM-RIGHT: Activation & Next Steps Card */}
        <section
          aria-label="Activation & Next Steps"
          className="rounded-[14px] border border-[#E2E8E5] bg-white p-3.5 sm:p-6 flex flex-col justify-between gap-4"
        >
          <div className="space-y-4">
            <div className="flex items-start gap-3">
              <div className="h-10 w-10 rounded-xl bg-[#EEF5EA] text-[#0E4D41] flex items-center justify-center shrink-0">
                <ShieldCheck className="h-5 w-5" />
              </div>
              <div className="min-w-0">
                <h3 className="text-[16px] sm:text-[17px] font-semibold text-[#182B27] leading-snug">
                  Activation &amp; Next Steps
                </h3>
                <p className="text-[12.5px] text-[#63716E] mt-0.5">
                  What happens after you add this employee.
                </p>
              </div>
            </div>

            <ul className="space-y-3 text-[13px]">
              {/* Row 1: Profile creation status & activation condition */}
              <li className="flex items-start gap-3">
                {missingPreActivation.length === 0 ? (
                  <CheckCircle2 className="h-4.5 w-4.5 text-[#1F9D82] shrink-0 mt-0.5" />
                ) : (
                  <Clock className="h-4.5 w-4.5 text-[#475569] shrink-0 mt-0.5" />
                )}
                <div className="min-w-0">
                  <p className="font-medium text-[#1D302C] leading-snug">
                    {missingPreActivation.length > 0
                      ? "Employee profile will be created in Scheduled status."
                      : `Activation is ready for ${formattedJoinDate} once added.`}
                  </p>
                  {missingPreActivation.length > 0 && (
                    <p className="text-xs text-[#63716E] mt-0.5">
                      {missingPreActivation.map((s) => s.label).join(", ")} must be verified before activation.
                    </p>
                  )}
                </div>
              </li>

              {/* Row 2: Payroll disbursement condition */}
              <li className="flex items-start gap-3">
                {isContractor || bankConfigured ? (
                  <CheckCircle2 className="h-4.5 w-4.5 text-[#1F9D82] shrink-0 mt-0.5" />
                ) : (
                  <Clock className="h-4.5 w-4.5 text-[#475569] shrink-0 mt-0.5" />
                )}
                <div className="min-w-0">
                  <p className="font-medium text-[#1D302C] leading-snug">
                    {isContractor
                      ? "Contractor payments follow invoice scheduling without employee payroll holds."
                      : bankConfigured
                        ? "Payroll disbursement details are ready for open payroll runs."
                        : "Payroll setup requires bank institution and account details."}
                  </p>
                  {!isContractor && !bankConfigured && (
                    <p className="text-xs text-[#63716E] mt-0.5">
                      You can add the employee now and supply bank details before payroll cutoff.
                    </p>
                  )}
                </div>
              </li>

              {/* Row 3: Policy acknowledgement & follow-up */}
              <li className="flex items-start gap-3">
                {fields.policyHandbookAcknowledged ? (
                  <CheckCircle2 className="h-4.5 w-4.5 text-[#1F9D82] shrink-0 mt-0.5" />
                ) : (
                  <Clock className="h-4.5 w-4.5 text-[#475569] shrink-0 mt-0.5" />
                )}
                <div className="min-w-0">
                  <p className="font-medium text-[#1D302C] leading-snug">
                    {fields.policyHandbookAcknowledged
                      ? "HR orientation policy briefing is recorded on the onboarding checklist."
                      : "Outstanding policy acknowledgements remain assigned for follow-up."}
                  </p>
                </div>
              </li>

              {/* Row 4: Neutral post-save tracking */}
              <li className="flex items-start gap-3">
                <Info className="h-4.5 w-4.5 text-[#586A66] shrink-0 mt-0.5" />
                <div className="min-w-0">
                  <p className="text-[#4B5855] leading-snug">
                    You can manage remaining onboarding records and employee acknowledgements directly from their TeamHub profile after creation.
                  </p>
                </div>
              </li>
            </ul>
          </div>

          {warnings.length > 0 && (
            <div className="rounded-xl border border-[#CBD5E1] bg-[#F7F9F8] px-3.5 py-2.5 text-xs text-[#203430] space-y-1">
              <p className="font-semibold inline-flex items-center gap-1.5">
                <UserCheck className="h-3.5 w-3.5 text-[#0E4D41]" />
                Advisory notices ({warnings.length})
              </p>
              {warnings.map((w, i) => (
                <p key={`${w.field}-${i}`}>• {w.message}</p>
              ))}
            </div>
          )}
        </section>
      </div>

      {/* 4. Conditional Compact Full-Width Outstanding Activation Notice (Section 11) */}
      {missingPreActivation.length > 0 && errors.length === 0 && (
        <section
          aria-label="Outstanding activation notice"
          className="rounded-xl border border-[#DCE2E0] bg-[#F7F9F8] px-4 py-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
        >
          <div className="flex items-start gap-3 min-w-0">
            <ShieldAlert className="h-4.5 w-4.5 text-[#0E4D41] shrink-0 mt-0.5" />
            <div className="min-w-0">
              <p className="text-[13px] font-semibold text-[#203430]">
                Pre-activation verification pending
              </p>
              <p className="text-xs text-[#5C6E69] mt-0.5">
                {missingPreActivation[0].label} must be verified before the employee can become active. You can add the employee now and complete verification before their start date.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => onJumpToDocSlot(missingPreActivation[0].id)}
            className="h-9 px-3.5 rounded-[10px] border border-[#DCE2E0] bg-white hover:bg-[#EFF6EA] hover:border-[#0E4D41]/40 text-xs font-semibold text-[#0E4D41] inline-flex items-center gap-1.5 cursor-pointer shrink-0 self-start sm:self-auto transition-colors"
          >
            <span>View Requirement</span>
            <ArrowUpRight className="h-3.5 w-3.5" />
          </button>
        </section>
      )}
    </div>
  );
}
