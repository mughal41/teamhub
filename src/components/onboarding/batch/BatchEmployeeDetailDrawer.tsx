import * as React from "react";
import { AlertCircle, CheckCircle2, Trash2, X } from "lucide-react";
import type { Employee, PayStructure } from "../../../lib/db";
import {
  ORG_DEPARTMENTS,
  ORG_JOB_TITLES,
  getOrganizationRuntimeConfig,
  resolveOnboardingPresets,
} from "../../../lib/onboardingPresets";
import type { BatchEvaluatedRow, BatchRowItem } from "./useBatchOnboarding";
import type { OnboardingFormFields } from "../../../hooks/useOnboardingForm";
import { parseNumericMoney } from "../../../lib/onboardingValidation";
import { EmployeePhotoUploader } from "../EmployeePhotoUploader";
import { CompensationBuilder } from "../CompensationBuilder";
import { PolicyDocUploader } from "../PolicyDocUploader";
import {
  TeamHubCombobox,
  TeamHubSelect,
  buildPeopleOptions,
  type TeamHubSelectOption,
} from "../../ui/TeamHubSelect";
import { TeamHubDatePicker } from "../../ui/DatePicker";
import { cn } from "@/src/lib/utils";

export function BatchEmployeeDetailDrawer({
  evaluated,
  payStructures,
  managers,
  sensitive,
  onClose,
  onUpdateField,
  onUpdateSensitive,
  onSelectDoc,
  onVerifyDoc,
  onDeferDoc,
  onWaiveDoc,
  onRemoveDoc,
  onRemoveRow,
}: {
  evaluated: BatchEvaluatedRow | null;
  payStructures: PayStructure[];
  managers: Employee[];
  sensitive?: { bankName: string; bankAccount: string; taxId: string };
  onClose: () => void;
  onUpdateField: <K extends keyof BatchRowItem>(
    rowId: string,
    key: K,
    value: BatchRowItem[K],
    markOverride?: keyof BatchRowItem["manualOverrides"]
  ) => void;
  onUpdateSensitive: (
    rowId: string,
    key: "bankName" | "bankAccount" | "taxId",
    value: string
  ) => void;
  onSelectDoc: (rowId: string, slotId: string, file: File) => void;
  onVerifyDoc: (rowId: string, slotId: string) => void;
  onDeferDoc: (rowId: string, slotId: string) => void;
  onWaiveDoc: (rowId: string, slotId: string, reason: string) => void;
  onRemoveDoc: (rowId: string, slotId: string) => void;
  onRemoveRow: (rowId: string) => void;
}) {
  const [activeTab, setActiveTab] = React.useState<"profile" | "comp" | "docs">("profile");
  const orgConfig = React.useMemo(() => getOrganizationRuntimeConfig(), []);

  React.useEffect(() => {
    if (!evaluated) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [evaluated, onClose]);

  const row = evaluated?.row;
  const presets = React.useMemo(() => {
    if (!row) return null;
    return resolveOnboardingPresets({
      dept: row.department,
      role: row.jobTitle,
      employmentType: row.employmentType,
      workModel: row.workModel,
      payStructureId: row.payStructureId,
      payFrequency: row.payFrequency,
      reportingManagerId: row.reportingManagerId,
      baseSalary: parseNumericMoney(row.salaryAmount),
      manualOverrides: row.manualOverrides,
    });
  }, [row]);

  if (!evaluated || !row || !presets) return null;

  const isContractor =
    row.employmentType === "Contract" || row.employmentType === "Freelance";
  const isTempOrIntern =
    row.employmentType === "Temporary" || row.employmentType === "Internship";

  const deptOptions: TeamHubSelectOption[] = ORG_DEPARTMENTS.map((d) => ({
    value: d,
    label: d,
  }));
  const roleSuggestions: TeamHubSelectOption[] = (ORG_JOB_TITLES[row.department] || []).map(
    (r) => ({ value: r, label: r, subtitle: row.department })
  );
  const managerOptions = buildPeopleOptions(managers, true);
  const locationOptions: TeamHubSelectOption[] = orgConfig.officeLocations.map((loc) => ({
    value: loc,
    label: loc,
  }));

  const mapCompensationUpdate = <K extends keyof OnboardingFormFields>(
    key: K,
    val: OnboardingFormFields[K],
    overrideKey?: string
  ) => {
    if (key === "bankName" || key === "bankAccount" || key === "taxId") {
      onUpdateSensitive(row.rowId, key, String(val));
      return;
    }
    onUpdateField(
      row.rowId,
      key as unknown as keyof BatchRowItem,
      val as unknown as BatchRowItem[keyof BatchRowItem],
      overrideKey as keyof BatchRowItem["manualOverrides"] | undefined
    );
  };

  const toggleAllRowPerks = (selected: boolean) => {
    onUpdateField(row.rowId, "allowanceTrans", selected, "perks");
    onUpdateField(row.rowId, "allowanceMeal", selected, "perks");
    onUpdateField(row.rowId, "allowanceInternet", selected, "perks");
    onUpdateField(row.rowId, "benefitHealth", selected, "perks");
    onUpdateField(row.rowId, "benefitLife", selected, "perks");
    onUpdateField(row.rowId, "benefitDevice", selected, "perks");
    onUpdateField(row.rowId, "benefitTraining", selected, "perks");
    onUpdateField(row.rowId, "benefitTuition", selected, "perks");
    onUpdateField(row.rowId, "benefitFitness", selected, "perks");
    onUpdateField(row.rowId, "benefitMental", selected, "perks");
  };

  return (
    <div className="animate-backdrop-in fixed inset-0 z-[1300] bg-black/40 backdrop-blur-xs flex justify-end">
      <div className="fixed inset-0" onClick={onClose} />
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="batch-detail-drawer-title"
        className="animate-drawer-in relative z-10 w-full max-w-2xl bg-white h-full border-l border-[#EBECEB] shadow-2xl flex flex-col text-left"
      >
        <div className="px-5 py-4 border-b border-[#EBECEB] flex items-center justify-between gap-3 shrink-0">
          <div className="min-w-0">
            <div className="flex items-center gap-2 flex-wrap">
              <h2
                id="batch-detail-drawer-title"
                className="text-sm font-bold text-[#203430] truncate"
              >
                {row.fullName.trim() || "New Batch Employee"}
              </h2>
              {evaluated.isReady ? (
                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-[#E4F2D3] text-[#0E4D41] text-[10.5px] font-bold">
                  <CheckCircle2 className="h-3 w-3" />
                  Ready
                </span>
              ) : (
                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-[#F1F5F9] border border-[#CBD5E1] text-[#334155] text-[10.5px] font-bold">
                  <AlertCircle className="h-3 w-3 text-[#475569]" />
                  {evaluated.errors.length} issue{evaluated.errors.length === 1 ? "" : "s"}
                </span>
              )}
            </div>
            <p className="text-[11.5px] text-[#63716E] truncate mt-0.5">
              {row.jobTitle || "Role pending"} · {row.department} · Row edits sync automatically.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close employee detail drawer"
            className="h-8 w-8 rounded-lg hover:bg-[#F7F9F8] text-[#63716E] flex items-center justify-center cursor-pointer"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Subtabs */}
        <div className="px-5 pt-3 border-b border-[#EBECEB] flex items-center gap-2 shrink-0 bg-[#FAFBFB]">
          {(
            [
              { id: "profile", label: "Profile & Placement" },
              { id: "comp", label: "Compensation & Benefits" },
              { id: "docs", label: "Documents & Notes" },
            ] as const
          ).map((t) => (
            <button
              key={t.id}
              type="button"
              onClick={() => setActiveTab(t.id)}
              className={cn(
                "px-3 py-2 text-xs font-semibold border-b-2 transition-colors cursor-pointer",
                activeTab === t.id
                  ? "border-[#0E4D41] text-[#0E4D41]"
                  : "border-transparent text-[#63716E] hover:text-[#203430]"
              )}
            >
              {t.label}
            </button>
          ))}
        </div>

        <div className="flex-1 overflow-y-auto p-5 space-y-5">
          {!evaluated.isReady && (
            <div className="rounded-xl border border-[#CBD5E1] bg-[#F7F9F8] p-3 text-xs text-[#334155] space-y-1">
              <p className="font-semibold">Required details remaining:</p>
              {evaluated.errors.map((err, i) => (
                <p key={`${err.field}-${i}`}>
                  • <strong>{err.label}:</strong> {err.message}
                </p>
              ))}
            </div>
          )}

          {activeTab === "profile" && (
            <div className="space-y-4">
              <EmployeePhotoUploader
                employeeName={row.fullName || "New Employee"}
                value={row.avatar}
                onChange={(nextAvatar) => onUpdateField(row.rowId, "avatar", nextAvatar)}
                variant="card"
                shape="rounded"
                label="Employee Photo (Optional)"
              />

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5 text-xs">
                <div className="space-y-1">
                  <label className="font-semibold text-[#203430] block">Full Name *</label>
                  <input
                    type="text"
                    value={row.fullName}
                    onChange={(e) => onUpdateField(row.rowId, "fullName", e.target.value)}
                    placeholder="Full legal name"
                    className="w-full h-10 px-3 rounded-[10px] border border-[#DCE2E0] text-[13px] outline-none focus:border-[#0E4D41]"
                  />
                </div>

                <div className="space-y-1">
                  <label className="font-semibold text-[#203430] block">
                    {isContractor && row.contractorNoCompanyEmail
                      ? "Contractor Contact Email *"
                      : "Work Email *"}
                  </label>
                  <input
                    type="email"
                    value={
                      isContractor && row.contractorNoCompanyEmail
                        ? row.personalEmail || ""
                        : row.workEmail
                    }
                    onChange={(e) =>
                      onUpdateField(
                        row.rowId,
                        isContractor && row.contractorNoCompanyEmail
                          ? "personalEmail"
                          : "workEmail",
                        e.target.value
                      )
                    }
                    placeholder="name@company.com"
                    className="w-full h-10 px-3 rounded-[10px] border border-[#DCE2E0] text-[13px] outline-none focus:border-[#0E4D41]"
                  />
                  {isContractor && (
                    <label className="inline-flex items-center gap-1.5 pt-0.5 text-[11px] text-[#63716E] cursor-pointer">
                      <input
                        type="checkbox"
                        checked={row.contractorNoCompanyEmail}
                        onChange={(e) =>
                          onUpdateField(
                            row.rowId,
                            "contractorNoCompanyEmail",
                            e.target.checked
                          )
                        }
                        className="accent-[#0E4D41]"
                      />
                      <span>No company email</span>
                    </label>
                  )}
                </div>

                <div className="space-y-1">
                  <label className="font-semibold text-[#203430] block">Department *</label>
                  <TeamHubSelect
                    size="sm"
                    ariaLabel="Detail Department"
                    value={row.department}
                    options={deptOptions}
                    onChange={(val) => onUpdateField(row.rowId, "department", val)}
                  />
                </div>

                <div className="space-y-1">
                  <label className="font-semibold text-[#203430] block">Job Title *</label>
                  <TeamHubCombobox
                    ariaLabel="Detail Job Title"
                    value={row.jobTitle}
                    suggestions={roleSuggestions}
                    placeholder="Role title"
                    onChange={(val) => onUpdateField(row.rowId, "jobTitle", val)}
                  />
                </div>

                <div className="space-y-1">
                  <label className="font-semibold text-[#203430] block">Employment Type</label>
                  <TeamHubSelect
                    size="sm"
                    ariaLabel="Detail Employment Type"
                    value={row.employmentType}
                    options={[
                      { value: "Full-Time", label: "Full-Time" },
                      { value: "Part-Time", label: "Part-Time" },
                      { value: "Contract", label: "Contract" },
                      { value: "Internship", label: "Internship" },
                      { value: "Temporary", label: "Temporary" },
                    ]}
                    onChange={(val) =>
                      onUpdateField(row.rowId, "employmentType", val, "type")
                    }
                  />
                </div>

                <div className="space-y-1">
                  <label className="font-semibold text-[#203430] block">Work Model</label>
                  <TeamHubSelect
                    size="sm"
                    ariaLabel="Detail Work Model"
                    value={row.workModel}
                    options={[
                      { value: "On-Site", label: "On-Site" },
                      { value: "Hybrid", label: "Hybrid" },
                      { value: "Remote", label: "Remote" },
                    ]}
                    onChange={(val) => onUpdateField(row.rowId, "workModel", val, "model")}
                  />
                </div>

                <div className="space-y-1">
                  <label className="font-semibold text-[#203430] block">Office Location</label>
                  <TeamHubSelect
                    size="sm"
                    ariaLabel="Detail Office Location"
                    value={row.officeLocation}
                    options={locationOptions}
                    onChange={(val) => onUpdateField(row.rowId, "officeLocation", val)}
                  />
                </div>

                <div className="space-y-1">
                  <label className="font-semibold text-[#203430] block">Reporting Manager</label>
                  <TeamHubSelect
                    size="sm"
                    searchable
                    searchPlaceholder="Search managers..."
                    ariaLabel="Detail Reporting Manager"
                    value={row.reportingManagerId}
                    options={managerOptions}
                    onChange={(val) =>
                      onUpdateField(
                        row.rowId,
                        "reportingManagerId",
                        val,
                        "reportingManagerId"
                      )
                    }
                  />
                </div>

                <div className="space-y-1">
                  <span className="font-semibold text-[#203430] block">Joining Date *</span>
                  <TeamHubDatePicker
                    mode="date"
                    enableYearSelect
                    fullWidth
                    valueISO={row.joinDateISO}
                    onChangeISO={(iso) =>
                      onUpdateField(row.rowId, "joinDateISO", iso, "joinDateISO")
                    }
                    ariaLabel="Detail Joining Date"
                    align="left"
                    buttonClassName="w-full h-10 text-xs rounded-[10px] border-[#DCE2E0]"
                  />
                </div>

                {isTempOrIntern && (
                  <div className="space-y-1">
                    <span className="font-semibold text-[#203430] block">Term End Date</span>
                    <TeamHubDatePicker
                      mode="date"
                      enableYearSelect
                      fullWidth
                      valueISO={row.contractEndDateISO || ""}
                      onChangeISO={(iso) =>
                        onUpdateField(row.rowId, "contractEndDateISO", iso)
                      }
                      ariaLabel="Detail Term End Date"
                      align="left"
                      buttonClassName="w-full h-10 text-xs rounded-[10px] border-[#DCE2E0]"
                    />
                  </div>
                )}
              </div>
            </div>
          )}

          {activeTab === "comp" && (
            <CompensationBuilder
              fields={{
                employeeId: row.rowId,
                department: row.department,
                jobTitle: row.jobTitle,
                employmentType: row.employmentType,
                workModel: row.workModel,
                payStructureId: row.payStructureId,
                currency: row.currency,
                payFrequency: row.payFrequency,
                salaryAmount: row.salaryAmount,
                salaryOverrideJustification: row.salaryOverrideJustification || "",
                salaryPendingFinanceApproval: Boolean(row.salaryPendingFinanceApproval),
                bankName: sensitive?.bankName || "",
                bankAccount: sensitive?.bankAccount || "",
                taxId: sensitive?.taxId || "",
                allowanceTrans: Boolean(row.allowanceTrans),
                allowanceMeal: Boolean(row.allowanceMeal),
                allowanceInternet: Boolean(row.allowanceInternet),
                benefitHealth: Boolean(row.benefitHealth),
                benefitLife: Boolean(row.benefitLife),
                benefitDevice: Boolean(row.benefitDevice),
                benefitTraining: Boolean(row.benefitTraining),
                benefitTuition: Boolean(row.benefitTuition),
                benefitFitness: Boolean(row.benefitFitness),
                benefitMental: Boolean(row.benefitMental),
              }}
              payStructures={payStructures}
              presets={presets}
              provenance={{
                salary: row.candidateId
                  ? "Imported"
                  : row.manualOverrides.salary
                    ? "Customized"
                    : "Suggested",
                payStructureId: row.manualOverrides.payStructureId ? "Customized" : "Suggested",
              }}
              errors={evaluated.errors}
              showErrors
              onUpdateField={mapCompensationUpdate}
              onToggleAllPerks={toggleAllRowPerks}
            />
          )}

          {activeTab === "docs" && (
            <div className="space-y-5">
              <PolicyDocUploader
                employmentType={row.employmentType}
                officeLocation={row.officeLocation}
                uploadedDocs={row.uploadedDocs || {}}
                policyHandbookAcknowledged={Boolean(row.policyHandbookAcknowledged)}
                onUpdatePolicyState={({ acknowledged }) =>
                  onUpdateField(row.rowId, "policyHandbookAcknowledged", acknowledged)
                }
                onSelectFile={(slotId, file) => onSelectDoc(row.rowId, slotId, file)}
                onVerifyDemo={(slotId) => onVerifyDoc(row.rowId, slotId)}
                onDefer={(slotId) => onDeferDoc(row.rowId, slotId)}
                onWaive={(slotId, reason) => onWaiveDoc(row.rowId, slotId, reason)}
                onRemoveFile={(slotId) => onRemoveDoc(row.rowId, slotId)}
              />

              <div className="space-y-1.5 text-xs">
                <label className="font-semibold text-[#203430] block">
                  HR Onboarding Note (Optional)
                </label>
                <textarea
                  rows={2}
                  value={row.notes || ""}
                  onChange={(e) => onUpdateField(row.rowId, "notes", e.target.value)}
                  placeholder="Optional start-day logistics or supervisor note"
                  className="w-full p-3 rounded-xl border border-[#DCE2E0] bg-white text-xs text-[#203430] outline-none focus:border-[#0E4D41]"
                />
              </div>
            </div>
          )}
        </div>

        <div className="px-5 py-3.5 border-t border-[#EBECEB] bg-[#FAFBFB] flex items-center justify-between gap-2 shrink-0">
          <button
            type="button"
            onClick={() => {
              onRemoveRow(row.rowId);
              onClose();
            }}
            className="h-9 px-3 rounded-lg border border-[#DCE2E0] bg-white hover:bg-[#F1F5F9] hover:border-[#94A3B8] text-[#475569] hover:text-[#203430] text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
          >
            <Trash2 className="h-3.5 w-3.5" />
            Remove from Batch
          </button>

          <button
            type="button"
            onClick={onClose}
            className="h-9 px-5 rounded-lg bg-[#0E4D41] hover:bg-[#0B3C32] text-white text-xs font-semibold cursor-pointer"
          >
            Done Editing
          </button>
        </div>
      </div>
    </div>
  );
}
