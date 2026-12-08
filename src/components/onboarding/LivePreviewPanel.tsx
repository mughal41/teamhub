import * as React from "react";
import {
  AlertCircle,
  ArrowUpRight,
  BadgeCheck,
  Banknote,
  Briefcase,
  Building2,
  Calendar,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Clock,
  CreditCard,
  Eye,
  HeartPulse,
  ShieldCheck,
  UserCheck,
} from "lucide-react";
import type {
  FullSetupStage,
  OnboardingFormFields,
  OnboardingMode,
} from "../../hooks/useOnboardingForm";
import type { OnboardingChecklistItem, DocumentRecordMeta } from "../../lib/onboardingLifecycle";
import { getDocumentPolicyForType, type PresetResolutionOutput } from "../../lib/onboardingPresets";
import type { ReadinessSummary } from "../../lib/onboardingValidation";
import { formatISOToTeamHubDisplay, parseNumericMoney } from "../../lib/onboardingValidation";
import { getCollection, getInitials, initialPayStructures, type PayStructure } from "../../lib/db";
import { calculateOnboardingCompensationBreakdown } from "../../lib/payrollResolver";
import type { StepperStageStatus } from "./OnboardingStepper";
import { cn } from "@/src/lib/utils";

const STAGE_LABELS: Record<FullSetupStage, string> = {
  1: "Profile & Placement",
  2: "Compensation & Benefits",
  3: "Documents & Policies",
  4: "Review & Confirm",
};

interface DetailRowProps {
  icon: React.ComponentType<{ className?: string }>;
  label: string;
  value: React.ReactNode;
  emphasized?: boolean;
  mutedValue?: boolean;
}

function PreviewDetailRow({
  icon: Icon,
  label,
  value,
  emphasized = false,
  mutedValue = false,
}: DetailRowProps) {
  return (
    <div className="py-2.5 first:pt-1 last:pb-1 flex items-center justify-between gap-3">
      <div className="flex items-center gap-2.5 shrink-0">
        <span
          className={cn(
            "h-7 w-7 rounded-[8px] flex items-center justify-center shrink-0",
            emphasized ? "bg-[#E9F3E3] text-[#0E4D41]" : "bg-[#F3F6F4] text-[#4C605B]"
          )}
        >
          <Icon className="h-3.5 w-3.5" />
        </span>
        <span className="text-[12.5px] font-medium text-[#586A66] whitespace-nowrap">{label}</span>
      </div>
      <div
        className={cn(
          "text-[13px] text-right tabular-nums min-w-0 truncate",
          mutedValue
            ? "font-medium text-[#6B7B77]"
            : emphasized
              ? "font-bold text-[#0E4D41]"
              : "font-semibold text-[#1D302C]"
        )}
      >
        {value}
      </div>
    </div>
  );
}

export function LivePreviewPanel({
  mode,
  fullSetupPart,
  stageStatus,
  fields,
  presets,
  readiness,
  checklist,
  uploadedDocs,
  compactMode,
  onFocusField,
  onJumpToDocSlot,
  onPartChange,
}: {
  mode: OnboardingMode;
  fullSetupPart: FullSetupStage;
  stageStatus?: Record<FullSetupStage, StepperStageStatus>;
  fields: OnboardingFormFields;
  presets: PresetResolutionOutput;
  readiness: ReadinessSummary;
  checklist: OnboardingChecklistItem[];
  uploadedDocs: Record<string, DocumentRecordMeta>;
  compactMode: boolean;
  onFocusField: (field: string) => void;
  onJumpToDocSlot?: (slotId: string) => void;
  onPartChange?: (part: FullSetupStage) => void;
}) {
  const [expandedCompact, setExpandedCompact] = React.useState(false);

  const salaryNum = parseNumericMoney(fields.salaryAmount);
  const isContractor =
    fields.employmentType === "Contract" || fields.employmentType === "Freelance";
  const bankConfigured = Boolean(fields.bankName.trim() && fields.bankAccount.trim());

  const payStructures = React.useMemo(
    () => getCollection<PayStructure[]>("db_pay_structures", initialPayStructures),
    []
  );
  const activeStructure = React.useMemo(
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
        structure: activeStructure,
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
      activeStructure,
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
    ]
  );

  const preActivationItems = React.useMemo(
    () =>
      checklist.filter(
        (c) => c.tier === "required_before_activation" || c.tier === "required_before_creation"
      ),
    [checklist]
  );

  const isDocDone = (item: OnboardingChecklistItem) => {
    if (item.waived) return true;
    if (item.docSlotId) {
      const doc = uploadedDocs[item.docSlotId];
      return Boolean(doc && (doc.state === "Verified" || doc.state === "Waived"));
    }
    return item.completed;
  };

  const pendingRequiredFields = readiness.requiredFields.filter((f) => !f.filled);
  const progressPct =
    readiness.totalRequiredCount > 0
      ? Math.round((readiness.completedRequiredCount / readiness.totalRequiredCount) * 100)
      : 100;

  const hasEnteredName = Boolean(fields.fullName.trim());
  const displayName = hasEnteredName ? fields.fullName.trim() : "New Employee";
  const roleText = fields.jobTitle.trim() || "Role not set";
  const departmentText = fields.department || "Department";
  const activeEmail =
    mode === "invite"
      ? (fields.personalEmail || fields.workEmail).trim()
      : (fields.workEmail || fields.personalEmail).trim();

  // Stage 3 Document & Compliance breakdown (mandatory strictly excludes optional)
  const docSummary = React.useMemo(() => {
    const policySlots = getDocumentPolicyForType(fields.employmentType, fields.officeLocation);
    const mandatorySlots = policySlots.filter((s) => s.tier !== "optional");
    const optionalSlots = policySlots.filter((s) => s.tier === "optional");

    let completed = 0;
    let deferred = 0;
    let pending = 0;
    const outstanding: Array<{
      id: string;
      label: string;
      tierText: string;
      stateLabel: string;
      jumpId: string;
    }> = [];

    mandatorySlots.forEach((slot) => {
      const doc = uploadedDocs[slot.id];
      if (doc && (doc.state === "Verified" || doc.state === "Waived")) {
        completed += 1;
      } else if (doc && doc.state === "Completed Later") {
        deferred += 1;
        outstanding.push({
          id: slot.id,
          label: slot.label,
          tierText:
            slot.tier === "required_before_activation"
              ? "Required before activation"
              : "Due within 7 days",
          stateLabel: "Deferred",
          jumpId: slot.id,
        });
      } else {
        pending += 1;
        outstanding.push({
          id: slot.id,
          label: slot.label,
          tierText:
            slot.tier === "required_before_activation"
              ? "Required before activation"
              : "Due within 7 days",
          stateLabel: doc?.state === "Selected Locally" ? "Verify (Demo)" : "Pending",
          jumpId: slot.id,
        });
      }
    });

    const totalMandatory = mandatorySlots.length + (!isContractor ? 1 : 0) + 1;
    if (!isContractor) {
      if (bankConfigured) completed += 1;
      else {
        pending += 1;
        outstanding.push({
          id: "chk-payroll-bank",
          label: "Payroll Disbursement Details",
          tierText: "Required before payroll",
          stateLabel: "Pending",
          jumpId: "chk-payroll-bank",
        });
      }
    }

    if (fields.policyHandbookAcknowledged) {
      completed += 1;
    } else if (fields.policyDeferredToEmployee) {
      deferred += 1;
      outstanding.push({
        id: "chk-ack-handbook",
        label: "Policy & Privacy Briefing",
        tierText: "Due within 7 days",
        stateLabel: "Deferred",
        jumpId: "chk-ack-handbook",
      });
    } else {
      pending += 1;
      outstanding.push({
        id: "chk-ack-handbook",
        label: "Policy & Privacy Briefing",
        tierText: "Due within 7 days",
        stateLabel: "Pending",
        jumpId: "chk-ack-handbook",
      });
    }

    return {
      totalMandatory,
      completed,
      pending,
      deferred,
      optionalCount: optionalSlots.length,
      outstanding,
      pct: totalMandatory > 0 ? Math.round((completed / totalMandatory) * 100) : 100,
    };
  }, [
    bankConfigured,
    fields.employmentType,
    fields.officeLocation,
    fields.policyDeferredToEmployee,
    fields.policyHandbookAcknowledged,
    isContractor,
    uploadedDocs,
  ]);

  const isStage2 = mode === "full_setup" && fullSetupPart === 2;
  const isStage3 = mode === "full_setup" && fullSetupPart === 3;
  const isStage4 = mode === "full_setup" && fullSetupPart === 4;

  const formattedCompensation =
    salaryNum > 0
      ? `${fields.currency} ${salaryNum.toLocaleString()} / ${fields.payFrequency}`
      : "Not entered";

  const formattedJoinDate = fields.joinDateISO
    ? formatISOToTeamHubDisplay(fields.joinDateISO)
    : "Starts not set";

  const remainingLabel =
    readiness.remainingRequiredCount === 0
      ? "Ready"
      : `${readiness.remainingRequiredCount} ${
          readiness.remainingRequiredCount === 1 ? "item" : "items"
        } left`;

  const pendingPreActivationCount = preActivationItems.filter((item) => !isDocDone(item)).length;

  const managerValue = presets.reportingManager ? (
    <span className="inline-flex items-center gap-1.5 min-w-0 justify-end">
      {presets.reportingManager.avatar ? (
        <img
          src={presets.reportingManager.avatar}
          alt=""
          referrerPolicy="no-referrer"
          className="h-5 w-5 rounded-full object-cover shrink-0 border border-[#DCE2E0]"
        />
      ) : (
        <span className="h-5 w-5 rounded-full bg-[#E4F2D3] text-[#0E4D41] text-[9px] font-bold flex items-center justify-center shrink-0">
          {getInitials(presets.reportingManager.name)}
        </span>
      )}
      <span className="truncate">{presets.reportingManager.name}</span>
    </span>
  ) : (
    "Unassigned"
  );

  const content = (
    <div className="space-y-4 sm:space-y-5 text-left">
      {/* Section A — Preview Header */}
      <header className="flex items-center gap-3">
        <div className="h-9 w-9 rounded-[10px] bg-[#EEF5EA] text-[#0E4D41] flex items-center justify-center shrink-0">
          <Eye className="h-4.5 w-4.5" />
        </div>
        <div className="min-w-0">
          <h2 className="text-[15px] font-semibold text-[#203430] leading-tight">
            Employee Live Preview
          </h2>
          <p className="text-[12px] text-[#63716E] mt-0.5 leading-snug">
            How this employee will appear in TeamHub.
          </p>
        </div>
      </header>

      {/* Section B — Employee Identity Card (Primary Visual Anchor — Identical across Stages 1-4) */}
      <section
        aria-label="Employee identity preview"
        className="rounded-[14px] border border-[#CCE0C2] bg-gradient-to-br from-[#F1F7EC] via-[#F7FBF3] to-[#E8F3E1] p-3.5 sm:p-4 shadow-[0_3px_12px_-4px_rgba(14,77,65,0.09)]"
      >
        <div className="flex items-center gap-3 sm:gap-3.5">
          {fields.avatar ? (
            <img
              src={fields.avatar}
              alt={displayName}
              referrerPolicy="no-referrer"
              className="h-12 w-12 sm:h-[60px] sm:w-[60px] rounded-full object-cover ring-2 ring-white shadow-xs shrink-0"
            />
          ) : (
            <div className="h-12 w-12 sm:h-[60px] sm:w-[60px] rounded-full bg-[#DCEFD0] ring-2 ring-white text-[#0E4D41] flex items-center justify-center font-display text-[17px] sm:text-[19px] font-bold tracking-tight shrink-0 shadow-xs">
              {hasEnteredName ? getInitials(fields.fullName) : "NE"}
            </div>
          )}

          <div className="min-w-0 flex-1 space-y-1">
            <p
              className={cn(
                "font-display text-[17px] sm:text-[18.5px] font-bold tracking-tight leading-tight truncate",
                hasEnteredName ? "text-[#142924]" : "text-[#384D48]"
              )}
            >
              {displayName}
            </p>

            <p className="text-[12.5px] font-medium text-[#2F4540] flex items-start gap-1.5 leading-snug">
              <Briefcase className="h-3.5 w-3.5 text-[#0E4D41] shrink-0 mt-0.5" />
              <span className="break-words">
                {roleText} · {departmentText}
              </span>
            </p>

            <p className="text-[11.5px] font-semibold text-[#0E4D41] flex items-center gap-1.5 tabular-nums leading-snug pt-0.5">
              <BadgeCheck className="h-3.5 w-3.5 text-[#1F9D82] shrink-0" />
              <span>
                {fields.employeeId
                  ? `${fields.employeeId} · Assigned on save`
                  : "ID auto-assigned on save"}
              </span>
            </p>

            <p className="text-[11.5px] text-[#556863] truncate">
              {activeEmail
                ? `${activeEmail} · ${fields.officeLocation || "Primary office"}`
                : `${fields.officeLocation || "Primary office"} · Work email pending`}
            </p>
          </div>
        </div>
      </section>

      {/* Section C — Stage-Aware Key Context */}
      <section aria-label="Key employee details" className="pt-0.5">
        <div className="divide-y divide-[#EEF2F0]">
          <PreviewDetailRow
            icon={Calendar}
            label="Joining Date"
            value={formattedJoinDate}
            mutedValue={!fields.joinDateISO}
          />
          <PreviewDetailRow
            icon={UserCheck}
            label="Reporting Manager"
            mutedValue={!presets.reportingManager}
            value={managerValue}
          />
          <PreviewDetailRow
            icon={Building2}
            label="Work Arrangement"
            value={`${fields.employmentType} · ${fields.workModel}`}
          />
          {/* Stage 3 omits salary/compensation repetition; Stage 2 showcases the dedicated Live Compensation Card below */}
          {!isStage2 && !isStage3 && (
            <PreviewDetailRow
              icon={Banknote}
              label="Compensation"
              value={formattedCompensation}
              emphasized={salaryNum > 0}
              mutedValue={salaryNum <= 0}
            />
          )}
        </div>
      </section>

      {/* Section D — Stage-Specific Interactive Focus Surface */}
      {isStage2 ? (
        <>
          <section
            aria-label="Live compensation summary"
            className="rounded-[14px] border border-[#CCE0C2] bg-[#F6FAF2] p-3.5 sm:p-4 space-y-3"
          >
            <div className="flex items-start justify-between gap-2">
              <div>
                <span className="text-[11px] font-semibold uppercase tracking-wider text-[#4C605B]">
                  Estimated Monthly Net Pay
                </span>
                <p className="font-display text-[22px] font-bold text-[#0E4D41] tabular-nums leading-tight mt-0.5">
                  {salaryNum > 0
                    ? `${fields.currency} ${compBreakdown.estimatedMonthlyNetPay.toLocaleString()}`
                    : "Pending base pay"}
                  {salaryNum > 0 && (
                    <span className="text-xs font-medium text-[#586A66]"> / mo</span>
                  )}
                </p>
              </div>
              <span className="text-[11px] font-semibold text-[#0E4D41] tabular-nums text-right">
                {compBreakdown.structureName}
              </span>
            </div>

            <dl className="space-y-1.5 pt-2.5 border-t border-[#DFEAE0] text-xs tabular-nums">
              <div className="flex items-center justify-between text-[#203430]">
                <dt>Base ({fields.payFrequency})</dt>
                <dd className="font-semibold">
                  {salaryNum > 0
                    ? `${fields.currency} ${compBreakdown.monthlyEquivalentBase.toLocaleString()}`
                    : "—"}
                </dd>
              </div>
              <div className="flex items-center justify-between text-[#203430]">
                <dt>Cash Allowances</dt>
                <dd className="font-semibold text-[#0E4D41]">
                  +{fields.currency} {compBreakdown.totalCashAllowances.toLocaleString()}
                </dd>
              </div>
              <div className="flex items-center justify-between text-[#586A66]">
                <dt>Gross Cash Earnings</dt>
                <dd className="font-semibold text-[#203430]">
                  {fields.currency} {compBreakdown.grossMonthlyCashEarnings.toLocaleString()}
                </dd>
              </div>
              <div className="flex items-center justify-between text-[#586A66]">
                <dt>Deductions</dt>
                <dd className="font-medium">
                  {compBreakdown.hasConfiguredDeductions
                    ? `-${fields.currency} ${compBreakdown.totalDeductions.toLocaleString()}`
                    : "None configured"}
                </dd>
              </div>
            </dl>

            <div className="pt-2.5 border-t border-[#DFEAE0] flex flex-wrap items-center justify-between gap-x-2 gap-y-1 text-[11.5px]">
              <span className="inline-flex items-center gap-1.5 text-[#3B4A47] font-medium">
                <HeartPulse className="h-3.5 w-3.5 text-[#0E4D41] shrink-0" />
                Employer Benefits (Non-Cash)
              </span>
              <span className="font-semibold text-[#203430] tabular-nums">
                {compBreakdown.nonCashBenefits.length > 0
                  ? `${compBreakdown.nonCashBenefits.length} active · ${fields.currency} ${compBreakdown.totalNonCashBenefitsValue.toLocaleString()}/mo`
                  : "None selected"}
              </span>
            </div>
          </section>

          <section
            aria-label="Compensation and payroll readiness"
            className="pt-3 border-t border-[#EDF1EF] space-y-2.5"
          >
            <div className="flex items-center justify-between gap-2 text-[12px]">
              <span className="inline-flex items-center gap-1.5 font-semibold text-[#203430]">
                <CreditCard className="h-3.5 w-3.5 text-[#0E4D41]" />
                Payroll Disbursement
              </span>
              <span
                className={cn(
                  "text-[11.5px] font-semibold",
                  isContractor || bankConfigured ? "text-[#0E4D41]" : "text-[#475569]"
                )}
              >
                {isContractor
                  ? "Contractor invoicing"
                  : bankConfigured
                    ? `${fields.bankName.trim()} (Session)`
                    : "Pending bank details"}
              </span>
            </div>

            {pendingRequiredFields.length > 0 && (
              <div className="flex flex-wrap gap-1.5 pt-1">
                {pendingRequiredFields.map((f) => (
                  <button
                    key={f.key}
                    type="button"
                    onClick={() => onFocusField(f.key)}
                    className="inline-flex items-center gap-1 rounded-lg border border-[#C9D7D0] bg-white px-2.5 py-1 text-[11px] font-semibold text-[#1D322D] hover:border-[#0E4D41] hover:bg-[#EAF4E3] hover:text-[#0E4D41] cursor-pointer"
                  >
                    <span>Missing: {f.label}</span>
                    <ArrowUpRight className="h-3 w-3 text-[#0E4D41]" />
                  </button>
                ))}
              </div>
            )}
          </section>
        </>
      ) : isStage3 ? (
        <>
          {/* Stage 3 Section D: Document & Policy Readiness */}
          <section
            aria-label="Document and policy readiness"
            className="rounded-[14px] border border-[#DAE5DF] bg-[#F5F9F6] p-3.5 sm:p-4 space-y-3"
          >
            <div className="flex items-baseline justify-between gap-2">
              <h3 className="text-[13.5px] font-bold text-[#1A2E2A]">
                Document &amp; Policy Readiness
              </h3>
              <span className="text-[12px] font-bold text-[#0E4D41] tabular-nums shrink-0">
                {docSummary.completed}/{docSummary.totalMandatory} resolved
              </span>
            </div>

            <div
              role="progressbar"
              aria-valuenow={docSummary.pct}
              aria-valuemin={0}
              aria-valuemax={100}
              aria-label="Document and policy readiness progress"
              className="h-2 w-full rounded-full bg-[#DFEAE4] overflow-hidden"
            >
              <div
                className="h-full rounded-full bg-[#0E4D41] transition-all duration-200"
                style={{ width: `${docSummary.pct}%` }}
              />
            </div>

            <div className="grid grid-cols-3 divide-x divide-[#DCE6DF] bg-white/85 rounded-xl border border-[#E2EAE6] py-2 text-[11px] tabular-nums">
              <div className="px-2.5">
                <span className="text-[#5E706C] block">Completed</span>
                <span className="font-bold text-[#0E4D41] text-[13px]">{docSummary.completed}</span>
              </div>
              <div className="px-2.5">
                <span className="text-[#5E706C] block">Pending</span>
                <span className="font-bold text-[#475569] text-[13px]">{docSummary.pending}</span>
              </div>
              <div className="px-2.5">
                <span className="text-[#5E706C] block">Deferred</span>
                <span className="font-bold text-[#203430] text-[13px]">{docSummary.deferred}</span>
              </div>
            </div>

            {docSummary.outstanding.length > 0 ? (
              <div className="space-y-1.5 pt-0.5">
                <p className="text-[11px] font-medium text-[#556863]">
                  Jump to an item in the checklist:
                </p>
                {docSummary.outstanding.map((item) => (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => onJumpToDocSlot?.(item.jumpId)}
                    className="w-full rounded-lg border border-[#D4E0DA] bg-white hover:bg-[#EAF4E3] hover:border-[#0E4D41] px-3 py-2 flex items-center justify-between gap-2 text-left cursor-pointer transition-colors duration-150"
                  >
                    <div className="min-w-0">
                      <p className="text-[11.5px] font-semibold text-[#1D302C] truncate">
                        {item.label}
                      </p>
                      <p className="text-[10.5px] text-[#5E706C] truncate">{item.tierText}</p>
                    </div>
                    <span
                      className={cn(
                        "text-[10.5px] font-semibold shrink-0",
                        item.stateLabel === "Deferred" ? "text-[#4B5855]" : "text-[#475569]"
                      )}
                    >
                      {item.stateLabel}
                    </span>
                  </button>
                ))}
              </div>
            ) : (
              <p className="text-[12px] font-medium text-[#0E4D41] flex items-center gap-1.5">
                <CheckCircle2 className="h-4 w-4 text-[#1F9D82] shrink-0" />
                <span>All mandatory compliance items are resolved.</span>
              </p>
            )}

            <p className="text-[11px] text-[#63716E] pt-0.5">
              {docSummary.optionalCount} optional supporting records excluded from mandatory readiness.
            </p>
          </section>

          {/* Stage 3 Section E: Before Day-1 Activation Card */}
          <section
            aria-label="Before Day-1 Activation"
            className={cn(
              "rounded-[14px] border p-3.5 space-y-2",
              pendingPreActivationCount > 0
                ? "border-[#DCE2E0] bg-[#F7F9F8]"
                : "border-[#CFE5C6] bg-[#F7FAF5]"
            )}
          >
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2 min-w-0">
                <ShieldCheck
                  className={cn(
                    "h-4 w-4 shrink-0",
                    pendingPreActivationCount > 0 ? "text-[#475569]" : "text-[#0E4D41]"
                  )}
                />
                <h3 className="text-[12.5px] font-bold text-[#203430] truncate">
                  Before Day-1 Activation
                </h3>
              </div>
              <span
                className={cn(
                  "text-[11px] font-semibold tabular-nums shrink-0",
                  pendingPreActivationCount > 0 ? "text-[#475569]" : "text-[#0E4D41]"
                )}
              >
                {pendingPreActivationCount > 0 ? `${pendingPreActivationCount} pending` : "Clear"}
              </span>
            </div>

            <p className="text-[11.5px] text-[#4C5E5A] leading-relaxed">
              {pendingPreActivationCount > 0
                ? "You can add this employee now in Scheduled status and verify required activation items before Day 1."
                : !isContractor && !bankConfigured
                  ? "Activation gates are clear. Payroll setup waits for bank details."
                  : "All Day-1 activation requirements are satisfied."}
            </p>
          </section>
        </>
      ) : (
        <>
          {/* Section 4 — Registration Readiness (Stage 1 / Quick Add / Invite / Stage 4) */}
          <section
            aria-label="Registration readiness"
            className="rounded-[14px] border border-[#DAE5DF] bg-[#F5F9F6] p-3.5 sm:p-4 space-y-3"
          >
            <div className="flex items-baseline justify-between gap-2">
              <h3 className="text-[13.5px] font-bold text-[#1A2E2A]">
                Registration readiness
              </h3>
              <div className="flex items-center gap-1.5 text-[12px] tabular-nums shrink-0">
                <span
                  className={cn(
                    "font-semibold",
                    readiness.isReadyToSubmit ? "text-[#0E4D41]" : "text-[#475569]"
                  )}
                >
                  {remainingLabel}
                </span>
                <span aria-hidden="true" className="text-[#BAC8C2]">
                  ·
                </span>
                <span className="font-bold text-[#0E4D41]">
                  {readiness.completedRequiredCount}/{readiness.totalRequiredCount}
                </span>
              </div>
            </div>

            <div
              role="progressbar"
              aria-valuenow={progressPct}
              aria-valuemin={0}
              aria-valuemax={100}
              aria-label="Registration readiness progress"
              className="h-2 w-full rounded-full bg-[#DFEAE4] overflow-hidden"
            >
              <div
                className={cn(
                  "h-full rounded-full transition-all duration-200",
                  readiness.isReadyToSubmit ? "bg-[#0E4D41]" : "bg-[#27A68B]"
                )}
                style={{ width: `${progressPct}%` }}
              />
            </div>

            {pendingRequiredFields.length > 0 ? (
              <div className="space-y-2 pt-0.5">
                <p className="text-[11.5px] text-[#556863]">
                  Click a missing item to jump directly to its field
                </p>
                <div className="flex flex-wrap gap-2">
                  {pendingRequiredFields.map((f) => (
                    <button
                      key={f.key}
                      type="button"
                      onClick={() => onFocusField(f.key)}
                      className="group inline-flex items-center gap-1.5 rounded-lg border border-[#C9D7D0] bg-white px-3 py-1.5 text-[12px] font-semibold text-[#1D322D] shadow-[0_1px_2px_rgba(14,77,65,0.05)] hover:border-[#0E4D41] hover:bg-[#EAF4E3] hover:text-[#0E4D41] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0E4D41] focus-visible:ring-offset-1 transition-all duration-150 cursor-pointer"
                    >
                      <span>{f.label}</span>
                      <ArrowUpRight className="h-3.5 w-3.5 text-[#0E4D41] transition-transform duration-150 group-hover:translate-x-0.5 group-hover:-translate-y-0.5" />
                    </button>
                  ))}
                </div>
              </div>
            ) : (
              <p className="text-[12px] font-medium text-[#0E4D41] flex items-center gap-1.5">
                <CheckCircle2 className="h-4 w-4 text-[#1F9D82] shrink-0" />
                <span>Core profile and compensation details are complete.</span>
              </p>
            )}

            {/* Stage 4 Context: Interactive 4-Stage Review Verification */}
            {isStage4 && stageStatus && (
              <div className="pt-3 border-t border-[#DFEAE4] space-y-2">
                <div className="flex items-center justify-between gap-2 text-[12px]">
                  <span className="font-bold text-[#1A2E2A]">Setup Stages</span>
                  <span className="font-semibold text-[#0E4D41] tabular-nums">
                    {
                      ([1, 2, 3, 4] as const).filter((id) => stageStatus[id] === "completed")
                        .length
                    }{" "}
                    of 4 verified
                  </span>
                </div>
                <div className="space-y-1.5">
                  {([1, 2, 3, 4] as const).map((id) => {
                    const st = stageStatus[id];
                    return (
                      <button
                        key={id}
                        type="button"
                        onClick={() => onPartChange?.(id)}
                        className={cn(
                          "w-full rounded-lg px-3 py-2 flex items-center justify-between gap-2 text-[12px] text-left cursor-pointer transition-colors duration-150 border",
                          id === 4
                            ? "bg-[#EAF4E3] border-[#BBD6AC] font-semibold text-[#0E4D41]"
                            : "bg-white hover:bg-[#F1F7EE] border-[#DCE5E0] text-[#203430]"
                        )}
                      >
                        <span className="inline-flex items-center gap-2 min-w-0 truncate">
                          {st === "completed" ? (
                            <CheckCircle2 className="h-3.5 w-3.5 text-[#1F9D82] shrink-0" />
                          ) : st === "attention" ? (
                            <AlertCircle className="h-3.5 w-3.5 text-[#475569] shrink-0" />
                          ) : st === "reviewed_with_outstanding" ? (
                            <Clock className="h-3.5 w-3.5 text-[#2C5950] shrink-0" />
                          ) : (
                            <span className="h-4 w-4 rounded-full bg-[#0E4D41] text-white text-[10px] font-bold flex items-center justify-center shrink-0 tabular-nums">
                              {id}
                            </span>
                          )}
                          <span className="truncate">{STAGE_LABELS[id]}</span>
                        </span>
                        <span className="text-[11px] font-medium text-[#586A66] shrink-0">
                          {st === "completed"
                            ? "Ready"
                            : st === "reviewed_with_outstanding"
                              ? "Items open"
                              : st === "attention"
                                ? "Fix needed"
                                : id === 4
                                  ? "Reviewing"
                                  : "Incomplete"}
                        </span>
                      </button>
                    );
                  })}
                </div>
              </div>
            )}
          </section>

          {/* Section 5 — Before Day-1 Activation */}
          <section
            aria-label="Before Day-1 Activation"
            className="pt-4 border-t border-[#EDF1EF] space-y-2.5"
          >
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2 min-w-0">
                <ShieldCheck className="h-4 w-4 text-[#0E4D41] shrink-0" />
                <h3 className="text-[13px] font-bold text-[#203430] truncate">
                  Before Day-1 Activation
                </h3>
              </div>
              <span
                className={cn(
                  "text-[11px] font-semibold tabular-nums shrink-0",
                  pendingPreActivationCount > 0 ? "text-[#475569]" : "text-[#0E4D41]"
                )}
              >
                {pendingPreActivationCount > 0
                  ? `${pendingPreActivationCount} pending`
                  : "All clear"}
              </span>
            </div>

            <p className="text-[11.5px] text-[#5C6E69] leading-relaxed">
              {isStage4 && !readiness.isReadyToSubmit
                ? "Complete the missing registration fields above before adding this employee."
                : pendingPreActivationCount > 0
                  ? "Add this employee now, then complete pre-activation verification before their start date."
                  : !isContractor && !bankConfigured
                    ? "Pre-activation compliance checks passed. Payroll setup waits for bank details."
                    : "Pre-activation compliance requirements are verified and ready for start date."}
            </p>

            {preActivationItems.length > 0 && (
              <div className="space-y-1.5">
                {preActivationItems.map((item) => {
                  const done = isDocDone(item);
                  const canJumpToDoc =
                    mode === "full_setup" && Boolean(item.docSlotId) && Boolean(onJumpToDocSlot);
                  const rowClass = cn(
                    "w-full rounded-[10px] border px-3 py-2 flex items-center justify-between gap-2.5 text-left transition-colors duration-150",
                    done ? "border-[#DCEAD7] bg-[#F7FBF5]" : "border-[#DCE2E0] bg-[#F7F9F8]",
                    canJumpToDoc && "hover:border-[#0E4D41]/45 cursor-pointer"
                  );

                  const inner = (
                    <>
                      <span className="inline-flex items-center gap-2 min-w-0">
                        {done ? (
                          <CheckCircle2 className="h-3.5 w-3.5 text-[#1F9D82] shrink-0" />
                        ) : (
                          <Clock className="h-3.5 w-3.5 text-[#475569] shrink-0" />
                        )}
                        <span
                          className={cn(
                            "text-[12px] truncate",
                            done ? "font-medium text-[#0E4D41]" : "font-medium text-[#203430]"
                          )}
                        >
                          {item.label}
                        </span>
                      </span>
                      <span
                        className={cn(
                          "text-[11.5px] font-semibold shrink-0",
                          done ? "text-[#0E4D41]" : "text-[#475569]"
                        )}
                      >
                        {done ? "Verified" : "Pending"}
                      </span>
                    </>
                  );

                  return canJumpToDoc && item.docSlotId ? (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => onJumpToDocSlot?.(item.docSlotId!)}
                      className={rowClass}
                    >
                      {inner}
                    </button>
                  ) : (
                    <div key={item.id} className={rowClass}>
                      {inner}
                    </div>
                  );
                })}
              </div>
            )}
          </section>
        </>
      )}
    </div>
  );

  if (compactMode) {
    return (
      <div className="rounded-[16px] bg-white border border-[#E2E8E5] shadow-[0_2px_10px_-4px_rgba(14,77,65,0.06)] overflow-hidden">
        <button
          type="button"
          onClick={() => setExpandedCompact((v) => !v)}
          aria-expanded={expandedCompact}
          className="w-full px-3.5 py-2.5 sm:px-4 sm:py-3 flex items-center justify-between gap-2.5 sm:gap-3 text-left cursor-pointer hover:bg-[#FAFDF9] transition-colors"
        >
          <div className="flex items-center gap-3 min-w-0">
            {fields.avatar ? (
              <img
                src={fields.avatar}
                alt={displayName}
                referrerPolicy="no-referrer"
                className="h-10 w-10 rounded-full object-cover border border-[#CCE0C2] shrink-0"
              />
            ) : (
              <div className="h-10 w-10 rounded-full bg-[#DCEFD0] text-[#0E4D41] flex items-center justify-center font-display text-xs font-bold shrink-0">
                {hasEnteredName ? getInitials(fields.fullName) : "NE"}
              </div>
            )}
            <div className="min-w-0">
              <p className="text-[13px] font-bold text-[#203430] truncate">
                {displayName} ·{" "}
                <span className="tabular-nums text-[#0E4D41]">
                  {isStage3
                    ? `${docSummary.completed}/${docSummary.totalMandatory} docs resolved`
                    : `${readiness.completedRequiredCount}/${readiness.totalRequiredCount} ready`}
                </span>
              </p>
              <p className="text-[11.5px] text-[#63716E] truncate">
                {roleText} · {departmentText}
              </p>
            </div>
          </div>
          <div className="flex items-center gap-1.5 shrink-0">
            <span className="text-[12px] font-semibold text-[#0E4D41]">
              {expandedCompact ? "Hide" : "Preview"}
            </span>
            {expandedCompact ? (
              <ChevronUp className="h-4 w-4 text-[#0E4D41]" />
            ) : (
              <ChevronDown className="h-4 w-4 text-[#0E4D41]" />
            )}
          </div>
        </button>
        {expandedCompact && (
          <div className="px-3.5 pb-4 pt-3 sm:px-4 sm:pb-5 border-t border-[#EDF1EF]">{content}</div>
        )}
      </div>
    );
  }

  return (
    <aside
      aria-label="Live Onboarding Summary"
      className="bg-white rounded-[16px] border border-[#E2E8E5] shadow-[0_2px_12px_-4px_rgba(14,77,65,0.06)] p-5 sm:p-6 sticky top-6"
    >
      {content}
    </aside>
  );
}
