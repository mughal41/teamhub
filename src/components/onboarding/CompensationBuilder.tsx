import * as React from "react";
import {
  AlertTriangle,
  Banknote,
  Bus,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  CreditCard,
  HeartPulse,
  Info,
  Layers,
  Lock,
  RotateCcw,
  ShieldAlert,
  Sparkles,
  Undo2,
  Utensils,
  Wifi,
} from "lucide-react";
import type { PayStructure } from "../../lib/db";
import type { OnboardingFormFields } from "../../hooks/useOnboardingForm";
import type { FieldProvenance, PresetResolutionOutput } from "../../lib/onboardingPresets";
import {
  getAllowanceEligibility,
  getBenefitEligibility,
  SUPPORTED_CURRENCIES,
} from "../../lib/onboardingPresets";
import type { ValidationIssue } from "../../lib/onboardingValidation";
import { parseNumericMoney } from "../../lib/onboardingValidation";
import {
  calculateOnboardingCompensationBreakdown,
  ONBOARDING_BENEFIT_SPECS,
  ONBOARDING_STIPEND_SPECS,
} from "../../lib/payrollResolver";
import {
  evaluatePayStructureApplicability,
  findRecommendedStructureForContext,
  PayStructureSelector,
} from "./PayStructureSelector";
import { TeamHubSelect, type TeamHubSelectOption } from "../ui/TeamHubSelect";
import { cn } from "@/src/lib/utils";

const PAY_FREQUENCIES: TeamHubSelectOption[] = [
  { value: "Monthly", label: "Monthly" },
  { value: "Bi-Weekly", label: "Bi-Weekly" },
  { value: "Hourly", label: "Hourly" },
];

const STIPEND_ICON_MAP = {
  allowanceTrans: Bus,
  allowanceMeal: Utensils,
  allowanceInternet: Wifi,
} as const;

const ALLOWANCE_ITEMS = ONBOARDING_STIPEND_SPECS.map((spec) => ({
  ...spec,
  icon: STIPEND_ICON_MAP[spec.key],
}));

const BENEFIT_ITEMS = ONBOARDING_BENEFIT_SPECS;

export function CompensationBuilder({
  fields,
  payStructures,
  presets,
  provenance,
  errors,
  showErrors,
  hasCustomDefaults,
  canUndoReset,
  showSensitiveBankFields = true,
  onUpdateField,
  onResetDefaults,
  onUndoResetDefaults,
  onToggleAllPerks,
}: {
  fields: Pick<
    OnboardingFormFields,
    | "employeeId"
    | "department"
    | "jobTitle"
    | "employmentType"
    | "workModel"
    | "payStructureId"
    | "currency"
    | "payFrequency"
    | "salaryAmount"
    | "salaryOverrideJustification"
    | "salaryPendingFinanceApproval"
    | "bankName"
    | "bankAccount"
    | "taxId"
    | "allowanceTrans"
    | "allowanceMeal"
    | "allowanceInternet"
    | "benefitHealth"
    | "benefitLife"
    | "benefitDevice"
    | "benefitTraining"
    | "benefitTuition"
    | "benefitFitness"
    | "benefitMental"
  >;
  payStructures: PayStructure[];
  presets: PresetResolutionOutput;
  provenance: Record<string, FieldProvenance>;
  errors: ValidationIssue[];
  showErrors: boolean;
  hasCustomDefaults?: boolean;
  canUndoReset?: boolean;
  showSensitiveBankFields?: boolean;
  onUpdateField: <K extends keyof OnboardingFormFields>(
    key: K,
    value: OnboardingFormFields[K],
    overrideKey?: string
  ) => void;
  onResetDefaults?: () => void;
  onUndoResetDefaults?: () => void;
  onToggleAllPerks: (selected: boolean) => void;
}) {
  const [showItemizedPayroll, setShowItemizedPayroll] = React.useState(false);
  const [expandedBenefitKey, setExpandedBenefitKey] = React.useState<string | null>(null);
  const [perkUndoSnapshot, setPerkUndoSnapshot] = React.useState<
    Partial<OnboardingFormFields> | null
  >(null);

  const selectedPayStructure = React.useMemo(
    () =>
      payStructures.find((s) => s.id === fields.payStructureId) ||
      presets.payStructure ||
      payStructures[0],
    [fields.payStructureId, payStructures, presets.payStructure]
  );

  const structureStatus = React.useMemo(
    () =>
      selectedPayStructure
        ? evaluatePayStructureApplicability(
            selectedPayStructure,
            fields.department,
            fields.employmentType
          )
        : null,
    [fields.department, fields.employmentType, selectedPayStructure]
  );

  const recommendedAlternative = React.useMemo(() => {
    if (!structureStatus || structureStatus.level !== "incompatible") return null;
    const alt = findRecommendedStructureForContext(
      payStructures,
      fields.department,
      fields.employmentType
    );
    return alt && alt.id !== selectedPayStructure?.id ? alt : null;
  }, [fields.department, fields.employmentType, payStructures, selectedPayStructure?.id, structureStatus]);

  const salaryNum = parseNumericMoney(fields.salaryAmount);
  const payrollPreview = React.useMemo(() => {
    return calculateOnboardingCompensationBreakdown({
      employee: { id: fields.employeeId, role: fields.jobTitle, dept: fields.department },
      structure: selectedPayStructure,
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
    });
  }, [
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
    selectedPayStructure,
  ]);

  const errFor = (key: string) =>
    showErrors ? errors.find((e) => e.field === key)?.message : undefined;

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

  const band = presets.salaryBand;
  const monthlyForBand = payrollPreview.monthlyEquivalentBase;
  const outOfBand =
    band.bandConfigured &&
    monthlyForBand > 0 &&
    (monthlyForBand < band.min || monthlyForBand > band.max);

  const bandPositionState =
    salaryNum <= 0
      ? "empty"
      : !band.bandConfigured
        ? "unconfigured"
        : monthlyForBand < band.min
          ? "below"
          : monthlyForBand > band.max
            ? "above"
            : "within";

  // Dynamic un-clamped track range so below-min & above-max markers visually appear OUTSIDE the green zone
  const trackMin = Math.max(
    0,
    Math.min(
      Math.round(band.min * 0.68),
      monthlyForBand > 0 ? Math.round(monthlyForBand * 0.85) : band.min
    )
  );
  const trackMax = Math.max(
    trackMin + 100,
    Math.round(band.max * 1.22),
    monthlyForBand > 0 ? Math.round(monthlyForBand * 1.12) : band.max
  );
  const toTrackPct = (val: number) =>
    Math.min(98, Math.max(2, ((val - trackMin) / (trackMax - trackMin)) * 100));

  const minPct = toTrackPct(band.min);
  const maxPct = toTrackPct(band.max);
  const markerPct = monthlyForBand > 0 ? toTrackPct(monthlyForBand) : toTrackPct(band.mid);

  const recommendedBase = presets.suggestedSalary ?? band.mid;
  const salaryVariance =
    monthlyForBand > 0 && recommendedBase > 0 ? monthlyForBand - recommendedBase : 0;

  const [showOptionalCompDetails, setShowOptionalCompDetails] = React.useState(
    () =>
      outOfBand ||
      Boolean(fields.salaryOverrideJustification.trim()) ||
      Boolean(fields.salaryPendingFinanceApproval)
  );

  React.useEffect(() => {
    if (outOfBand || fields.salaryPendingFinanceApproval) {
      setShowOptionalCompDetails(true);
    }
  }, [outOfBand, fields.salaryPendingFinanceApproval]);

  const isContractor =
    fields.employmentType === "Contract" || fields.employmentType === "Freelance";
  const bankConfigured = Boolean(fields.bankName.trim() && fields.bankAccount.trim());
  const [showPayrollInputs, setShowPayrollInputs] = React.useState(true);

  const capturePerkSnapshot = () => {
    setPerkUndoSnapshot({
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
    });
  };

  const restoreRecommendedPerksOnly = () => {
    capturePerkSnapshot();
    const isInternOrTemp =
      fields.employmentType === "Internship" || fields.employmentType === "Temporary";
    onUpdateField(
      "allowanceTrans",
      !isContractor && fields.workModel !== "Remote",
      "perks"
    );
    onUpdateField("allowanceMeal", !isContractor, "perks");
    onUpdateField(
      "allowanceInternet",
      !isContractor && (fields.workModel === "Remote" || fields.workModel === "Hybrid"),
      "perks"
    );
    onUpdateField(
      "benefitHealth",
      !isContractor && !isInternOrTemp,
      "perks"
    );
    onUpdateField("benefitLife", fields.employmentType === "Full-Time", "perks");
    onUpdateField("benefitDevice", !isContractor, "perks");
    onUpdateField("benefitTraining", !isContractor, "perks");
    onUpdateField("benefitTuition", false, "perks");
    onUpdateField("benefitFitness", fields.employmentType === "Full-Time", "perks");
    onUpdateField("benefitMental", false, "perks");
  };

  const handleUndoPerks = () => {
    if (!perkUndoSnapshot) return;
    (
      Object.entries(perkUndoSnapshot) as [keyof OnboardingFormFields, boolean][]
    ).forEach(([k, v]) => onUpdateField(k, v, "perks"));
    setPerkUndoSnapshot(null);
  };

  // Horizontal segmented bar widths for cash breakdown
  const barDenominator = Math.max(
    1,
    payrollPreview.grossMonthlyCashEarnings + payrollPreview.totalDeductions
  );
  const baseSegmentPct =
    (payrollPreview.monthlyEquivalentBase / barDenominator) * 100;
  const allowSegmentPct =
    (payrollPreview.totalCashAllowances / barDenominator) * 100;
  const deductSegmentPct =
    (payrollPreview.totalDeductions / barDenominator) * 100;

  const structureAllowanceLines = payrollPreview.allowanceLines.filter(
    (l) => l.source === "structure"
  );

  return (
    <div className="space-y-5 text-left">
      {/* 1. Compact Header & Primary Setup Row */}
      <section className="space-y-3.5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <span className="h-10 w-10 rounded-xl bg-[#EEF5EA] text-[#0E4D41] flex items-center justify-center shrink-0">
              <Banknote className="h-5 w-5" />
            </span>
            <div className="min-w-0">
              <h2 className="text-[17px] font-semibold text-[#203430] leading-snug">
                Pay Structure &amp; Base Compensation
              </h2>
              <p className="text-xs text-[#63716E]">
                Configure pay structure, starting salary, and role band alignment.
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            {canUndoReset && onUndoResetDefaults && (
              <button
                type="button"
                onClick={onUndoResetDefaults}
                className="h-8 px-3 rounded-lg border border-[#0E4D41]/30 bg-[#F3F8F1] text-xs font-semibold text-[#0E4D41] inline-flex items-center gap-1.5 cursor-pointer"
              >
                <Undo2 className="h-3.5 w-3.5" />
                Undo Reset
              </button>
            )}
            {hasCustomDefaults && onResetDefaults && (
              <button
                type="button"
                onClick={onResetDefaults}
                className="h-8 px-3 rounded-lg border border-[#DCE2E0] bg-white hover:bg-[#F7F9F8] text-xs font-semibold text-[#0E4D41] inline-flex items-center gap-1.5 cursor-pointer"
              >
                <RotateCcw className="h-3.5 w-3.5" />
                Use Recommended Defaults
              </button>
            )}
          </div>
        </div>

        {/* Responsive Aligned Setup Row */}
        <div className="grid grid-cols-12 gap-3 sm:gap-3.5 items-start">
          <div className="col-span-12 lg:col-span-5">
            <PayStructureSelector
              payStructures={payStructures}
              value={fields.payStructureId}
              department={fields.department}
              employmentType={fields.employmentType}
              provenanceLabel={provenance.payStructureId}
              showFeedbackBanner={false}
              onChange={(val) => onUpdateField("payStructureId", val, "payStructureId")}
            />
          </div>

          <div className="col-span-4 sm:col-span-3 lg:col-span-2 space-y-2">
            <label
              htmlFor="field-currency"
              className="text-[13px] font-semibold text-[#203430] block"
            >
              Currency
            </label>
            <TeamHubSelect
              id="field-currency"
              ariaLabel="Currency"
              value={fields.currency}
              options={currencyOptions}
              onChange={(val) => onUpdateField("currency", val)}
              minMenuWidth={200}
            />
          </div>

          <div className="col-span-8 sm:col-span-5 lg:col-span-3 space-y-2">
            <div className="flex items-center justify-between gap-2">
              <label
                htmlFor="field-salaryAmount"
                className="text-[13px] font-semibold text-[#203430]"
              >
                Starting Pay <span className="text-[#0E4D41]">*</span>
              </label>
              {provenance.salary && (
                <span className="text-[11px] font-medium text-[#0E4D41] truncate">
                  {provenance.salary}
                </span>
              )}
            </div>
            <div className="relative">
              <input
                id="field-salaryAmount"
                type="text"
                inputMode="decimal"
                value={fields.salaryAmount}
                onChange={(e) => onUpdateField("salaryAmount", e.target.value, "salary")}
                placeholder="e.g. 2800"
                className={cn(
                  "w-full h-[44px] pl-3.5 pr-12 rounded-[10px] border bg-white text-[14px] font-semibold text-[#203430] tabular-nums outline-none transition-colors",
                  errFor("salaryAmount")
                    ? "border-[#475569] bg-[#F7F9F8]"
                    : "border-[#DCE2E0] focus:border-[#0E4D41]"
                )}
              />
              <span className="absolute right-3 top-1/2 -translate-y-1/2 text-[11px] font-medium text-[#63716E] pointer-events-none">
                {fields.payFrequency === "Hourly"
                  ? "/hr"
                  : fields.payFrequency === "Bi-Weekly"
                    ? "/2wk"
                    : "/mo"}
              </span>
            </div>
            {errFor("salaryAmount") && (
              <p className="text-[11px] font-medium text-[#334155]">{errFor("salaryAmount")}</p>
            )}
          </div>

          <div className="col-span-12 sm:col-span-4 lg:col-span-2 space-y-2">
            <label
              htmlFor="field-payFrequency"
              className="text-[13px] font-semibold text-[#203430] block"
            >
              Frequency
            </label>
            <TeamHubSelect
              id="field-payFrequency"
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
              minMenuWidth={160}
            />
          </div>
        </div>

        {/* Recommendation / Conflict Alignment Line */}
        {selectedPayStructure && structureStatus && (
          <div
            className={cn(
              "rounded-xl border px-3.5 py-2.5 flex flex-wrap items-center justify-between gap-2.5 text-xs",
              structureStatus.level === "incompatible"
                ? "border-[#CBD5E1] bg-[#F7F9F8] text-[#203430]"
                : "border-[#DCE6DA] bg-[#F8FCF3] text-[#203430]"
            )}
          >
            <div className="flex items-start sm:items-center gap-2 min-w-0">
              {structureStatus.level === "incompatible" ? (
                <AlertTriangle className="h-4 w-4 text-[#475569] shrink-0 mt-0.5 sm:mt-0" />
              ) : (
                <CheckCircle2 className="h-4 w-4 text-[#0E4D41] shrink-0 mt-0.5 sm:mt-0" />
              )}
              <div className="min-w-0">
                <span className="font-semibold">
                  {structureStatus.badge}:{" "}
                </span>
                <span className="text-[#4B5855]">
                  {structureStatus.reason}
                  {structureAllowanceLines.length > 0
                    ? ` · Includes ${structureAllowanceLines
                        .map((a) => `${a.label} (${fields.currency} ${a.amount})`)
                        .join(", ")}`
                    : ""}
                </span>
              </div>
            </div>
            {recommendedAlternative && (
              <button
                type="button"
                onClick={() =>
                  onUpdateField("payStructureId", recommendedAlternative.id, "payStructureId")
                }
                className="h-7 px-3 rounded-lg border border-[#DCE2E0] bg-white hover:bg-[#EFF6EA] hover:border-[#0E4D41]/40 text-[11.5px] font-semibold text-[#0E4D41] cursor-pointer shrink-0 transition-colors"
              >
                Switch to {recommendedAlternative.name}
              </button>
            )}
          </div>
        )}

        {/* Salary Band Visualization Bar */}
        <div className="rounded-xl border border-[#EBECEB] bg-[#FAFBFB] px-3.5 py-2.5 sm:px-4 sm:py-3 space-y-2">
          {band.bandConfigured ? (
            <>
              <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                <span className="font-semibold text-[#203430] tabular-nums">
                  Monthly Role Band ({fields.jobTitle.trim() || fields.employmentType}):{" "}
                  {fields.currency} {band.min.toLocaleString()} – {band.max.toLocaleString()}
                </span>
                <span
                  className={cn(
                    "font-semibold inline-flex items-center gap-1",
                    bandPositionState === "within"
                      ? "text-[#0E4D41]"
                      : bandPositionState === "above" || bandPositionState === "below"
                        ? "text-[#475569]"
                        : "text-[#63716E]"
                  )}
                >
                  {bandPositionState === "within"
                    ? "Within band"
                    : bandPositionState === "above"
                      ? "Above typical band"
                      : bandPositionState === "below"
                        ? "Below typical band"
                        : "Enter starting pay"}
                </span>
              </div>

              <div className="relative h-2.5 rounded-full bg-[#E5E8E7]">
                <div
                  className="absolute top-0 bottom-0 rounded-full bg-[#35BFA3]/40"
                  style={{
                    left: `${minPct}%`,
                    width: `${Math.max(6, maxPct - minPct)}%`,
                  }}
                />
                {monthlyForBand > 0 && (
                  <div
                    aria-label={`Current monthly equivalent ${fields.currency} ${monthlyForBand.toLocaleString()}`}
                    className={cn(
                      "absolute top-1/2 -translate-y-1/2 -translate-x-1/2 h-4 w-4 rounded-full border-2 border-white shadow-xs transition-all",
                      bandPositionState === "above" || bandPositionState === "below"
                        ? "bg-[#475569]"
                        : "bg-[#0E4D41]"
                    )}
                    style={{ left: `${markerPct}%` }}
                  />
                )}
              </div>

              <div className="flex flex-wrap items-center justify-between gap-2 text-[10.5px] sm:text-[11px] text-[#63716E] tabular-nums">
                <span>
                  Min {fields.currency} {band.min.toLocaleString()}
                </span>
                <span>
                  Target Mid {fields.currency} {band.mid.toLocaleString()}
                </span>
                <span>
                  Max {fields.currency} {band.max.toLocaleString()}
                </span>
              </div>
            </>
          ) : (
            <div className="flex items-center justify-between gap-2 text-xs text-[#63716E]">
              <span className="inline-flex items-center gap-1.5">
                <Info className="h-3.5 w-3.5 text-[#0E4D41] shrink-0" />
                {band.note || "Salary band unavailable for the current configuration."}
              </span>
              <span className="font-semibold text-[#203430] tabular-nums shrink-0">
                {monthlyForBand > 0
                  ? `${fields.currency} ${monthlyForBand.toLocaleString()} / mo equiv.`
                  : "Manual entry"}
              </span>
            </div>
          )}
        </div>

        {/* Progressive Optional Compensation Details */}
        <div
          className={cn(
            "rounded-xl border transition-colors",
            outOfBand || fields.salaryPendingFinanceApproval
              ? "border-[#CBD5E1] bg-[#F7F9F8]"
              : "border-[#EBECEB] bg-white"
          )}
        >
          <button
            type="button"
            onClick={() => setShowOptionalCompDetails((v) => !v)}
            aria-expanded={showOptionalCompDetails}
            className="w-full px-3.5 py-2.5 sm:px-4 flex items-center justify-between gap-2 text-xs cursor-pointer"
          >
            <div className="flex flex-wrap items-center gap-2 min-w-0">
              <span className="font-semibold text-[#203430]">
                Optional Compensation Details
              </span>
              {outOfBand ? (
                <span className="text-[11px] font-semibold text-[#475569]">
                  · Out-of-band adjustment notice
                </span>
              ) : fields.salaryPendingFinanceApproval ? (
                <span className="text-[11px] font-semibold text-[#475569]">
                  · Flagged for Finance review
                </span>
              ) : (
                <span className="text-[11px] text-[#63716E]">
                  · Override variance note &amp; Finance review flag
                </span>
              )}
            </div>
            {showOptionalCompDetails ? (
              <ChevronUp className="h-4 w-4 text-[#63716E] shrink-0" />
            ) : (
              <ChevronDown className="h-4 w-4 text-[#63716E] shrink-0" />
            )}
          </button>

          {showOptionalCompDetails && (
            <div className="px-3.5 pb-3.5 sm:px-4 pt-2 border-t border-[#EBECEB] space-y-3">
              {monthlyForBand > 0 && recommendedBase > 0 && salaryVariance !== 0 && (
                <div className="rounded-lg bg-[#FAFBFB] border border-[#EBECEB] px-3 py-2 flex flex-wrap items-center gap-4 text-[11.5px] tabular-nums">
                  <span className="text-[#63716E]">
                    Recommended:{" "}
                    <strong className="text-[#203430]">
                      {fields.currency} {recommendedBase.toLocaleString()}/mo
                    </strong>
                  </span>
                  <span className="text-[#63716E]">
                    Proposed:{" "}
                    <strong className="text-[#203430]">
                      {fields.currency} {monthlyForBand.toLocaleString()}/mo
                    </strong>
                  </span>
                  <span
                    className={cn(
                      "font-semibold",
                      outOfBand ? "text-[#475569]" : "text-[#0E4D41]"
                    )}
                  >
                    Difference: {salaryVariance > 0 ? "+" : "-"}
                    {fields.currency} {Math.abs(salaryVariance).toLocaleString()}/mo
                  </span>
                </div>
              )}

              <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5 items-start">
                <div className="space-y-1">
                  <label
                    htmlFor="field-salaryOverrideJustification"
                    className="text-xs font-semibold text-[#203430] block"
                  >
                    Compensation Justification
                    {outOfBand ? (
                      <span className="text-[#475569] font-medium">
                        {" "}
                        · Recommended for out-of-band offer
                      </span>
                    ) : (
                      <span className="text-[#63716E] font-normal"> (Optional)</span>
                    )}
                  </label>
                  <input
                    id="field-salaryOverrideJustification"
                    type="text"
                    value={fields.salaryOverrideJustification}
                    onChange={(e) =>
                      onUpdateField("salaryOverrideJustification", e.target.value)
                    }
                    placeholder="Document approved offer scope or market adjustment"
                    className="w-full h-10 px-3 rounded-[10px] border border-[#DCE2E0] bg-white text-xs text-[#203430] outline-none focus:border-[#0E4D41]"
                  />
                </div>

                <label className="flex items-start gap-2.5 md:pt-5 text-xs text-[#203430] cursor-pointer">
                  <input
                    type="checkbox"
                    checked={fields.salaryPendingFinanceApproval}
                    onChange={(e) =>
                      onUpdateField("salaryPendingFinanceApproval", e.target.checked)
                    }
                    className="accent-[#0E4D41] h-4 w-4 mt-0.5"
                  />
                  <span>
                    <strong className="block font-semibold text-[#203430]">
                      Flag starting salary for Finance review
                    </strong>
                    <span className="text-[11px] text-[#63716E]">
                      Payroll activation waits until Finance signs off on the rate.
                    </span>
                  </span>
                </label>
              </div>
            </div>
          )}
        </div>
      </section>

      {/* 2. Prominent Estimated Monthly Cash Breakdown Card */}
      <section className="rounded-2xl border border-[#DCE6DA] bg-gradient-to-br from-[#FBFDF9] to-[#F3F8F2] p-3.5 sm:p-5 space-y-3.5 sm:space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="min-w-0">
            <h3 className="text-sm font-bold text-[#203430]">
              Estimated Monthly Cash Breakdown
            </h3>
            <p className="text-[11.5px] text-[#63716E] mt-0.5">
              {payrollPreview.structureName}
              {payrollPreview.conversionNote ? ` · ${payrollPreview.conversionNote}` : ""}
            </p>
          </div>
          <button
            type="button"
            onClick={() => setShowItemizedPayroll((v) => !v)}
            className="h-8 px-3 rounded-lg border border-[#DCE2E0] bg-white hover:bg-[#F7F9F8] text-[11.5px] font-semibold text-[#0E4D41] inline-flex items-center gap-1 cursor-pointer"
          >
            <span>{showItemizedPayroll ? "Hide formula" : "Show itemized formula"}</span>
            {showItemizedPayroll ? (
              <ChevronUp className="h-3.5 w-3.5" />
            ) : (
              <ChevronDown className="h-3.5 w-3.5" />
            )}
          </button>
        </div>

        {/* Primary Financial Strip */}
        <div className="grid grid-cols-2 md:grid-cols-5 gap-2.5 sm:gap-3 text-xs tabular-nums">
          <div className="rounded-xl bg-white/85 border border-[#EBECEB] px-3 py-2.5">
            <span className="text-[#63716E] block text-[11px]">
              {fields.payFrequency === "Monthly" ? "Base Pay" : "Monthly Base Equiv."}
            </span>
            <span className="font-semibold text-[#203430] text-[14px] mt-0.5 block">
              {fields.currency} {payrollPreview.monthlyEquivalentBase.toLocaleString()}
            </span>
          </div>
          <div className="rounded-xl bg-white/85 border border-[#EBECEB] px-3 py-2.5">
            <span className="text-[#63716E] block text-[11px]">Cash Allowances</span>
            <span className="font-semibold text-[#203430] text-[14px] mt-0.5 block">
              +{fields.currency} {payrollPreview.totalCashAllowances.toLocaleString()}
            </span>
          </div>
          <div className="rounded-xl bg-white/85 border border-[#EBECEB] px-3 py-2.5">
            <span className="text-[#63716E] block text-[11px]">Gross Cash Earnings</span>
            <span className="font-semibold text-[#203430] text-[14px] mt-0.5 block">
              {fields.currency} {payrollPreview.grossMonthlyCashEarnings.toLocaleString()}
            </span>
          </div>
          <div className="rounded-xl bg-white/85 border border-[#EBECEB] px-3 py-2.5">
            <span className="text-[#63716E] block text-[11px]">Employee Deductions</span>
            <span className="font-semibold text-[#63716E] text-[14px] mt-0.5 block">
              {payrollPreview.hasConfiguredDeductions
                ? `-${fields.currency} ${payrollPreview.totalDeductions.toLocaleString()}`
                : "Unavailable"}
            </span>
          </div>
          <div className="rounded-xl bg-[#0E4D41] text-white px-3 py-2.5 col-span-2 md:col-span-1">
            <span className="text-[#CDE8D8] block text-[11px]">Estimated Net Pay</span>
            <span className="font-bold text-[15px] mt-0.5 block">
              {payrollPreview.hasConfiguredDeductions
                ? `${fields.currency} ${payrollPreview.estimatedMonthlyNetPay.toLocaleString()}`
                : `${fields.currency} ${payrollPreview.grossMonthlyCashEarnings.toLocaleString()} gross`}
            </span>
          </div>
        </div>

        {/* Segmented Composition Bar */}
        <div className="space-y-2">
          <div className="h-2.5 w-full rounded-full bg-[#E5EBE7] overflow-hidden flex">
            {baseSegmentPct > 0 && (
              <div
                className="h-full bg-[#0E4D41]"
                style={{ width: `${baseSegmentPct}%` }}
                title="Base Pay"
              />
            )}
            {allowSegmentPct > 0 && (
              <div
                className="h-full bg-[#35BFA3]"
                style={{ width: `${allowSegmentPct}%` }}
                title="Cash Allowances"
              />
            )}
            {deductSegmentPct > 0 && (
              <div
                className="h-full bg-[#64748B]"
                style={{ width: `${deductSegmentPct}%` }}
                title="Employee Deductions"
              />
            )}
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-[#63716E]">
            <div className="flex flex-wrap items-center gap-3">
              <span className="inline-flex items-center gap-1.5">
                <span className="h-2 w-2 rounded-full bg-[#0E4D41]" />
                Base Salary
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="h-2 w-2 rounded-full bg-[#35BFA3]" />
                Cash Allowances
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="h-2 w-2 rounded-full bg-[#64748B]" />
                Deductions
              </span>
            </div>
            <span className="tabular-nums font-medium text-[#203430]">
              Non-Cash Employer Benefits: {payrollPreview.nonCashBenefits.length} active (Est.{" "}
              {fields.currency} {payrollPreview.totalNonCashBenefitsValue.toLocaleString()}/mo
              value · excluded from cash pay)
            </span>
          </div>

          {!payrollPreview.hasConfiguredDeductions && payrollPreview.deductionEstimateMessage && (
            <p className="text-[11.5px] font-medium text-[#475569] flex items-center gap-1.5">
              <Info className="h-3.5 w-3.5 shrink-0" />
              {payrollPreview.deductionEstimateMessage}
            </p>
          )}
        </div>

        {/* Expandable Itemized Calculation Details */}
        {showItemizedPayroll && (
          <div className="pt-3 border-t border-[#DCE6DA] grid grid-cols-1 md:grid-cols-2 gap-4 text-xs bg-white/75 rounded-xl p-3.5">
            <div className="space-y-1.5">
              <p className="text-[11px] font-bold uppercase tracking-wider text-[#63716E]">
                Cash Earnings Components
              </p>
              <div className="flex items-center justify-between text-[#203430] tabular-nums">
                <span>
                  {fields.payFrequency === "Monthly"
                    ? "Starting Base Salary"
                    : `Base (${fields.payFrequency} normalized)`}
                </span>
                <span className="font-semibold">
                  {fields.currency} {payrollPreview.monthlyEquivalentBase.toLocaleString()}
                </span>
              </div>
              {payrollPreview.allowanceLines.map((line) => (
                <div
                  key={line.id}
                  className="flex items-center justify-between gap-2 text-[#63716E] tabular-nums"
                >
                  <span className="truncate">
                    {line.label}
                    {line.note ? ` · ${line.note}` : ""}
                  </span>
                  <span className="font-medium text-[#203430] shrink-0">
                    +{fields.currency} {line.amount.toLocaleString()}
                  </span>
                </div>
              ))}
              {payrollPreview.skippedDuplicateNotes.map((note, idx) => (
                <p key={idx} className="text-[11px] text-[#0E4D41] pt-0.5">
                  Note: {note}
                </p>
              ))}
              <div className="pt-1.5 border-t border-[#EBECEB] flex items-center justify-between font-bold text-[#203430] tabular-nums">
                <span>Gross Cash Earnings</span>
                <span>
                  {fields.currency} {payrollPreview.grossMonthlyCashEarnings.toLocaleString()}
                </span>
              </div>
            </div>

            <div className="space-y-1.5">
              <p className="text-[11px] font-bold uppercase tracking-wider text-[#63716E]">
                Employee Deductions &amp; Employer Benefits
              </p>
              {payrollPreview.hasConfiguredDeductions ? (
                payrollPreview.deductionLines.map((line) => (
                  <div
                    key={line.id}
                    className="flex items-center justify-between gap-2 text-[#63716E] tabular-nums"
                  >
                    <span className="truncate">
                      {line.label}
                      {line.note ? ` · ${line.note}` : ""}
                    </span>
                    <span className="font-medium text-[#203430] shrink-0">
                      -{fields.currency} {line.amount.toLocaleString()}
                    </span>
                  </div>
                ))
              ) : (
                <p className="text-[#63716E]">{payrollPreview.deductionEstimateMessage}</p>
              )}
              <div className="pt-1.5 border-t border-[#EBECEB] flex items-center justify-between text-[#63716E] tabular-nums">
                <span>Non-Cash Employer Benefits</span>
                <span className="font-semibold text-[#203430]">
                  {payrollPreview.nonCashBenefits.length} active (Est. {fields.currency}{" "}
                  {payrollPreview.totalNonCashBenefitsValue.toLocaleString()}/mo)
                </span>
              </div>
            </div>
          </div>
        )}
      </section>

      {/* 3. Two-Panel Allowances & Non-Cash Employer Benefits */}
      <section className="pt-2 space-y-3.5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 className="text-sm font-bold text-[#203430]">
              Allowances &amp; Employer Benefits
            </h3>
            <p className="text-xs text-[#63716E]">
              Structure allowances and monthly stipends are paid in cash; benefits represent employer-funded coverage.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            {perkUndoSnapshot && (
              <button
                type="button"
                onClick={handleUndoPerks}
                className="h-9 sm:h-8 px-2.5 rounded-lg border border-[#0E4D41]/30 bg-[#F3F8F1] text-xs font-semibold text-[#0E4D41] inline-flex items-center gap-1 cursor-pointer"
              >
                <Undo2 className="h-3 w-3" />
                Undo
              </button>
            )}
            <button
              type="button"
              onClick={() => {
                capturePerkSnapshot();
                onToggleAllPerks(true);
              }}
              className="h-9 sm:h-8 px-2.5 rounded-lg border border-[#DCE2E0] bg-white hover:bg-[#F7F9F8] text-xs font-semibold text-[#0E4D41] cursor-pointer"
            >
              Select All Eligible
            </button>
            <button
              type="button"
              onClick={restoreRecommendedPerksOnly}
              className="h-9 sm:h-8 px-2.5 rounded-lg border border-[#DCE2E0] bg-white hover:bg-[#F7F9F8] text-xs font-medium text-[#203430] cursor-pointer"
            >
              Restore Recommended
            </button>
            <button
              type="button"
              onClick={() => {
                capturePerkSnapshot();
                onToggleAllPerks(false);
              }}
              className="h-9 sm:h-8 px-2.5 rounded-lg border border-[#DCE2E0] bg-white hover:bg-[#F7F9F8] text-xs font-medium text-[#63716E] cursor-pointer"
            >
              Clear Optional
            </button>
          </div>
        </div>

        <div className="grid grid-cols-1 xl:grid-cols-12 gap-4 items-start">
          {/* Left Panel: Cash Allowances (Pay Structure Allowances + Selectable Stipends) */}
          <div className="xl:col-span-6 rounded-xl border border-[#EBECEB] bg-white p-3 sm:p-4 space-y-3">
            <div className="flex items-center justify-between gap-2">
              <span className="text-[11.5px] font-bold uppercase tracking-wider text-[#63716E]">
                Cash Allowances
              </span>
              <span className="text-xs font-bold text-[#0E4D41] tabular-nums">
                +{fields.currency} {payrollPreview.totalCashAllowances.toLocaleString()}/mo total
              </span>
            </div>

            {structureAllowanceLines.length > 0 && (
              <div className="space-y-1.5">
                {structureAllowanceLines.map((line) => (
                  <div
                    key={line.id}
                    className="rounded-lg border border-[#E3ECE6] bg-[#F7FAF7] px-3 py-2.5 flex items-center justify-between gap-2.5"
                  >
                    <div className="flex items-center gap-2.5 min-w-0">
                      <span className="h-7 w-7 rounded-lg bg-[#E4F2D3] text-[#0E4D41] flex items-center justify-center shrink-0">
                        <Layers className="h-3.5 w-3.5" />
                      </span>
                      <div className="min-w-0">
                        <p className="text-xs font-semibold text-[#203430] leading-snug">
                          {line.label}
                        </p>
                        <p className="text-[11px] text-[#63716E] leading-snug">
                          Included by {payrollPreview.structureName}
                        </p>
                      </div>
                    </div>
                    <span className="text-xs font-bold text-[#0E4D41] tabular-nums shrink-0">
                      +{fields.currency} {line.amount.toLocaleString()}/mo
                    </span>
                  </div>
                ))}
              </div>
            )}

            <div className="space-y-2">
              {ALLOWANCE_ITEMS.map((item) => {
                const Icon = item.icon;
                const active = Boolean(fields[item.key]);
                const policy = getAllowanceEligibility(item.key, {
                  workModel: fields.workModel,
                  employmentType: fields.employmentType,
                  structure: selectedPayStructure,
                });
                const disabled = !policy.eligible;
                const covered = Boolean(policy.coveredByStructureComponent);

                return (
                  <button
                    key={item.key}
                    type="button"
                    disabled={disabled}
                    onClick={() => {
                      capturePerkSnapshot();
                      onUpdateField(item.key, !active, "perks");
                    }}
                    className={cn(
                      "w-full rounded-xl border p-3 text-left transition-colors flex items-start gap-2.5",
                      disabled
                        ? "border-[#EBECEB] bg-[#FAFBFB] opacity-75 cursor-not-allowed"
                        : active
                          ? "border-[#0E4D41] bg-[#F8FCF3] cursor-pointer"
                          : "border-[#EBECEB] bg-white hover:bg-[#FAFBFB] cursor-pointer"
                    )}
                  >
                    <span
                      className={cn(
                        "mt-0.5 h-4 w-4 rounded flex items-center justify-center border shrink-0",
                        disabled
                          ? "border-[#DCE2E0] bg-[#F1F3F2] text-[#63716E]"
                          : active
                            ? "bg-[#0E4D41] border-[#0E4D41] text-white"
                            : "border-[#DCE2E0] bg-white"
                      )}
                    >
                      {disabled ? (
                        <Lock className="h-2.5 w-2.5" />
                      ) : active ? (
                        <Check className="h-3 w-3" />
                      ) : null}
                    </span>
                    <div className="flex-1 min-w-0 space-y-1">
                      <div className="flex items-baseline justify-between gap-2">
                        <p className="text-xs font-semibold text-[#203430] inline-flex items-center gap-1.5 min-w-0">
                          <Icon className="h-3.5 w-3.5 text-[#0E4D41] shrink-0" />
                          <span>{item.label}</span>
                        </p>
                        <span
                          className={cn(
                            "text-xs font-bold tabular-nums shrink-0",
                            disabled
                              ? "text-[#63716E]"
                              : covered
                                ? "text-[#0E4D41]"
                                : "text-[#203430]"
                          )}
                        >
                          {covered
                            ? "Included above"
                            : `+$${item.amount}/mo`}
                        </span>
                      </div>
                      <p className="text-[11px] text-[#63716E] leading-snug">
                        {policy.reason
                          ? policy.reason
                          : `${item.eligibility} · ${item.formula}`}
                      </p>
                    </div>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Right Panel: Non-Cash Employer Benefits (2-Column Grid) */}
          <div className="xl:col-span-6 rounded-xl border border-[#EBECEB] bg-white p-3 sm:p-4 space-y-3">
            <div className="flex items-center justify-between gap-2">
              <span className="text-[11.5px] font-bold uppercase tracking-wider text-[#63716E] inline-flex items-center gap-1.5">
                <HeartPulse className="h-3.5 w-3.5 text-[#0E4D41]" />
                Non-Cash Employer Benefits
              </span>
              <span className="text-xs font-semibold text-[#203430] tabular-nums">
                {payrollPreview.nonCashBenefits.length} selected
              </span>
            </div>

            {isContractor && (
              <p className="text-[11.5px] text-[#475569] bg-[#F7F9F8] border border-[#CBD5E1] rounded-lg px-3 py-2">
                External contractors are ineligible for company benefit enrollments.
              </p>
            )}

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              {BENEFIT_ITEMS.map((item) => {
                const active = Boolean(fields[item.key]);
                const policy = getBenefitEligibility(item.key, {
                  employmentType: fields.employmentType,
                });
                const disabled = !policy.eligible;
                const isExpanded = expandedBenefitKey === item.key;

                return (
                  <div
                    key={item.key}
                    className={cn(
                      "rounded-xl border transition-colors",
                      disabled
                        ? "border-[#EBECEB] bg-[#FAFBFB] opacity-75"
                        : active
                          ? "border-[#0E4D41] bg-[#F8FCF3]"
                          : "border-[#EBECEB] bg-white"
                    )}
                  >
                    <div className="p-2.5 flex items-start justify-between gap-2">
                      <button
                        type="button"
                        disabled={disabled}
                        onClick={() => {
                          capturePerkSnapshot();
                          onUpdateField(item.key, !active, "perks");
                        }}
                        className={cn(
                          "flex-1 min-w-0 flex items-start gap-2 text-left",
                          disabled ? "cursor-not-allowed" : "cursor-pointer"
                        )}
                      >
                        <span
                          className={cn(
                            "mt-0.5 h-4 w-4 rounded flex items-center justify-center border shrink-0",
                            disabled
                              ? "border-[#DCE2E0] bg-[#F1F3F2] text-[#63716E]"
                              : active
                                ? "bg-[#0E4D41] border-[#0E4D41] text-white"
                                : "border-[#DCE2E0] bg-white"
                          )}
                        >
                          {disabled ? (
                            <Lock className="h-2.5 w-2.5" />
                          ) : active ? (
                            <Check className="h-3 w-3" />
                          ) : null}
                        </span>
                        <div className="min-w-0">
                          <p className="text-xs font-semibold text-[#203430] truncate">
                            {item.label}
                          </p>
                          <p className="text-[11px] text-[#63716E] tabular-nums">
                            {disabled
                              ? "Ineligible"
                              : `Est. $${item.employerMonthlyValue}/mo · ${item.badge}`}
                          </p>
                        </div>
                      </button>

                      <button
                        type="button"
                        onClick={() =>
                          setExpandedBenefitKey((prev) =>
                            prev === item.key ? null : item.key
                          )
                        }
                        aria-label={`Details for ${item.label}`}
                        aria-expanded={isExpanded}
                        className="h-6 w-6 rounded-md hover:bg-[#EEF2EF] text-[#63716E] flex items-center justify-center shrink-0 cursor-pointer"
                      >
                        <Info className="h-3.5 w-3.5" />
                      </button>
                    </div>

                    {isExpanded && (
                      <div className="px-2.5 pb-2.5 pt-1.5 border-t border-[#EBECEB] text-[11px] text-[#63716E]">
                        {policy.reason || item.coverage}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      </section>

      {/* 4. Focused Payroll Setup (Session-Only Bank & Tax Identifiers) */}
      {showSensitiveBankFields && (
        <section className="rounded-xl border border-[#EBECEB] bg-[#FAFBFB] overflow-hidden">
          <button
            type="button"
            onClick={() => setShowPayrollInputs((v) => !v)}
            aria-expanded={showPayrollInputs}
            className="w-full px-3.5 py-3 sm:px-4 flex flex-wrap items-center justify-between gap-2 text-left cursor-pointer hover:bg-[#F4F7F5]"
          >
            <div className="flex items-center gap-2.5 min-w-0">
              <CreditCard className="h-4 w-4 text-[#0E4D41] shrink-0" />
              <div>
                <p className="text-xs font-bold text-[#203430]">
                  Payroll Setup &amp; Disbursement Identifiers
                </p>
                <p className="text-[11px] text-[#63716E]">
                  {isContractor
                    ? "Optional tax identifier — contractors submit invoices rather than direct payroll bank runs."
                    : bankConfigured
                      ? `Session verified (${fields.bankName.trim()}) · Clears payroll disbursement hold`
                      : "Optional now — employee or HR can submit bank details before payroll cutoff."}
                </p>
              </div>
            </div>
            <div className="flex items-center gap-2 shrink-0">
              <span className="text-[11px] font-medium text-[#63716E] inline-flex items-center gap-1">
                <Sparkles className="h-3 w-3 text-[#0E4D41]" />
                Session-Only · Masked on Save
              </span>
              {showPayrollInputs ? (
                <ChevronUp className="h-4 w-4 text-[#63716E]" />
              ) : (
                <ChevronDown className="h-4 w-4 text-[#63716E]" />
              )}
            </div>
          </button>

          {showPayrollInputs && (
            <div className="px-3.5 pb-3.5 sm:px-4 sm:pb-4 pt-3 border-t border-[#EBECEB] bg-white space-y-3">
              <div className="rounded-lg border border-[#DCE6DA] bg-[#F8FCF3] px-3 py-2 flex items-center gap-2 text-[11.5px] text-[#2C5950]">
                <ShieldAlert className="h-4 w-4 text-[#0E4D41] shrink-0" />
                <span>
                  Bank account and tax identifiers stay in session memory only and are excluded from browser drafts.
                </span>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-3 gap-3.5">
                <div className="space-y-1.5">
                  <label htmlFor="field-bankName" className="text-xs font-semibold text-[#63716E]">
                    Bank Institution
                  </label>
                  <input
                    id="field-bankName"
                    type="text"
                    value={fields.bankName}
                    onChange={(e) => onUpdateField("bankName", e.target.value)}
                    placeholder="Institution name"
                    className="w-full h-[42px] px-3.5 rounded-[10px] border border-[#DCE2E0] bg-white text-[13.5px] outline-none focus:border-[#0E4D41]"
                  />
                </div>
                <div className="space-y-1.5">
                  <label htmlFor="field-bankAccount" className="text-xs font-semibold text-[#63716E]">
                    Account Number (Digits Only)
                  </label>
                  <input
                    id="field-bankAccount"
                    type="text"
                    value={fields.bankAccount}
                    onChange={(e) => onUpdateField("bankAccount", e.target.value)}
                    placeholder="Digits only"
                    className={cn(
                      "w-full h-[42px] px-3.5 rounded-[10px] border bg-white text-[13.5px] tabular-nums outline-none focus:border-[#0E4D41]",
                      errFor("bankAccount") ? "border-[#475569] bg-[#F7F9F8]" : "border-[#DCE2E0]"
                    )}
                  />
                  {errFor("bankAccount") && (
                    <p className="text-[11px] font-medium text-[#334155]">
                      {errFor("bankAccount")}
                    </p>
                  )}
                </div>
                <div className="space-y-1.5">
                  <label htmlFor="field-taxId" className="text-xs font-semibold text-[#63716E]">
                    Tax Identifier
                  </label>
                  <input
                    id="field-taxId"
                    type="text"
                    value={fields.taxId}
                    onChange={(e) => onUpdateField("taxId", e.target.value)}
                    placeholder="Masked on submission"
                    className="w-full h-[42px] px-3.5 rounded-[10px] border border-[#DCE2E0] bg-white text-[13.5px] outline-none focus:border-[#0E4D41]"
                  />
                </div>
              </div>
            </div>
          )}
        </section>
      )}
    </div>
  );
}
