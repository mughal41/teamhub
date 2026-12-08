import * as React from "react";
import { Mail, Info } from "lucide-react";
import type { OnboardingFormFields } from "../../hooks/useOnboardingForm";
import {
  ORG_DEPARTMENTS,
  ORG_JOB_TITLES,
  SUPPORTED_CURRENCIES,
} from "../../lib/onboardingPresets";
import type { ValidationIssue } from "../../lib/onboardingValidation";
import { TeamHubDatePicker } from "../ui/DatePicker";
import { TeamHubCombobox, TeamHubSelect, type TeamHubSelectOption } from "../ui/TeamHubSelect";
import { cn } from "@/src/lib/utils";

const EXPIRY_OPTIONS: TeamHubSelectOption[] = [
  { value: "3", label: "3 days", subtitle: "Short invitation window" },
  { value: "7", label: "7 days", subtitle: "Recommended standard window" },
  { value: "14", label: "14 days", subtitle: "Extended invitation window" },
];

export function InviteEmployeeForm({
  fields,
  errors,
  showErrors,
  onUpdateField,
}: {
  fields: OnboardingFormFields;
  errors: ValidationIssue[];
  showErrors: boolean;
  onUpdateField: <K extends keyof OnboardingFormFields>(
    key: K,
    value: OnboardingFormFields[K],
    overrideKey?: string
  ) => void;
}) {
  const errFor = (key: string) =>
    showErrors ? errors.find((e) => e.field === key)?.message : undefined;

  const deptOptions = React.useMemo<TeamHubSelectOption[]>(
    () => ORG_DEPARTMENTS.map((d) => ({ value: d, label: d })),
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

  return (
    <div className="space-y-5 sm:space-y-6 text-left">
      <div className="rounded-xl border border-[#EBECEB] bg-[#FAFBFB] px-3.5 py-2.5 sm:px-4 sm:py-3 flex items-start gap-2.5 text-xs text-[#203430]">
        <Info className="h-4 w-4 text-[#0E4D41] shrink-0 mt-0.5" />
        <div>
          <p className="font-semibold text-[#203430]">
            Self-Service Onboarding Invite (Preview)
          </p>
          <p className="text-[11.5px] text-[#63716E] mt-0.5 leading-relaxed">
            Creates a{" "}
            <strong className="font-semibold text-[#203430]">
              Scheduled · Invitation Queued
            </strong>{" "}
            record locally so HR can test self-service invitation flows without sending external emails.
          </p>
        </div>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-4 sm:gap-5">
        <div className="space-y-1.5">
          <label htmlFor="field-fullName" className="text-[13px] font-semibold text-[#203430] block">
            Full Name <span className="text-[#0E4D41]">*</span>
          </label>
          <input
            id="field-fullName"
            type="text"
            value={fields.fullName}
            onChange={(e) => onUpdateField("fullName", e.target.value)}
            placeholder="e.g. Morgan Ellis"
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
            htmlFor="field-personalEmail"
            className="text-[13px] font-semibold text-[#203430] block"
          >
            Personal Invite Email <span className="text-[#0E4D41]">*</span>
          </label>
          <input
            id="field-personalEmail"
            type="email"
            value={fields.personalEmail}
            onChange={(e) => onUpdateField("personalEmail", e.target.value)}
            placeholder="personal.email@example.com"
            className={cn(
              "w-full h-[44px] px-3.5 rounded-[10px] border bg-white text-[14px] text-[#203430] outline-none transition-colors",
              errFor("personalEmail")
                ? "border-[#475569] bg-[#F7F9F8]"
                : "border-[#DCE2E0] focus:border-[#0E4D41]"
            )}
          />
          {errFor("personalEmail") && (
            <p className="text-[11px] font-medium text-[#334155]">{errFor("personalEmail")}</p>
          )}
        </div>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-4 sm:gap-5">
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
            onChange={(val) => onUpdateField("jobTitle", val)}
            placeholder="Type or select role title"
          />
        </div>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-3 gap-4 sm:gap-5">
        <div className="space-y-1.5 sm:order-1 xl:order-none">
          <span className="text-[13px] font-semibold text-[#203430] block">
            Planned Start Date <span className="text-[#0E4D41]">*</span>
          </span>
          <TeamHubDatePicker
            mode="date"
            enableYearSelect
            fullWidth
            valueISO={fields.joinDateISO}
            onChangeISO={(iso) => onUpdateField("joinDateISO", iso)}
            ariaLabel="Planned Start Date"
            align="left"
            buttonClassName="w-full h-[44px] text-[14px] rounded-[10px] border-[#DCE2E0]"
          />
        </div>

        <div className="space-y-1.5 sm:col-span-2 xl:col-span-1 sm:order-3 xl:order-none">
          <label
            htmlFor="field-salaryAmount"
            className="text-[13px] font-semibold text-[#203430] block"
          >
            Starting Compensation <span className="text-[#0E4D41]">*</span>
          </label>
          <div className="flex gap-2">
            <div className="w-[96px] shrink-0">
              <TeamHubSelect
                ariaLabel="Currency"
                value={fields.currency}
                options={currencyOptions}
                onChange={(val) => onUpdateField("currency", val)}
                minMenuWidth={200}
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
                "flex-1 min-w-0 h-[44px] px-3.5 rounded-[10px] border bg-white text-[14px] text-[#203430] tabular-nums outline-none transition-colors",
                errFor("salaryAmount")
                  ? "border-[#475569] bg-[#F7F9F8]"
                  : "border-[#DCE2E0] focus:border-[#0E4D41]"
              )}
            />
          </div>
        </div>

        <div className="space-y-1.5 sm:order-2 xl:order-none">
          <label
            htmlFor="field-inviteExpiryDays"
            className="text-[13px] font-semibold text-[#203430] block"
          >
            Link Expiration
          </label>
          <TeamHubSelect
            id="field-inviteExpiryDays"
            ariaLabel="Link Expiration"
            value={String(fields.inviteExpiryDays)}
            options={EXPIRY_OPTIONS}
            onChange={(val) => onUpdateField("inviteExpiryDays", Number(val))}
          />
        </div>
      </div>

      <div className="space-y-1.5">
        <label
          htmlFor="field-inviteMessage"
          className="text-[13px] font-semibold text-[#203430] flex items-center gap-1.5"
        >
          <Mail className="h-3.5 w-3.5 text-[#0E4D41]" />
          <span>Welcome Note Preview</span>
        </label>
        <textarea
          id="field-inviteMessage"
          rows={3}
          value={fields.inviteMessage}
          onChange={(e) => onUpdateField("inviteMessage", e.target.value)}
          className="w-full p-3.5 rounded-[10px] border border-[#DCE2E0] bg-white text-[13.5px] text-[#203430] resize-none outline-none focus:border-[#0E4D41]"
        />
      </div>
    </div>
  );
}
