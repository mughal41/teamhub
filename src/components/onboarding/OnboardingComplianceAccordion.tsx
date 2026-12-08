import * as React from "react";
import {
  AlertCircle,
  AlertTriangle,
  ArrowDownRight,
  CalendarClock,
  Check,
  CheckCircle2,
  ChevronDown,
  ClipboardCheck,
  Clock,
  FileText,
  History,
  KeyRound,
  Landmark,
  MinusCircle,
  MoreHorizontal,
  ShieldAlert,
  ShieldCheck,
  Upload,
} from "lucide-react";
import { cn } from "@/src/lib/utils";
import type { Employee } from "../../lib/db";
import {
  getCalmOnboardingBadge,
  isChecklistItemComplete,
  type OnboardingChecklistItem,
} from "../../lib/onboardingLifecycle";
import { POLICY_BRIEFING_SECTIONS } from "../../lib/onboardingPresets";

export interface OnboardingComplianceAccordionProps {
  employee: Employee;
  operationalDateISO: string;
  canEditEmployee: boolean;
  isExpanded: boolean;
  onToggleExpand: () => void;
  onCompleteOrVerifyItem: (item: OnboardingChecklistItem) => void;
  onAttachDoc: (item: OnboardingChecklistItem, file: File) => void;
  onDeferItem: (item: OnboardingChecklistItem) => void;
  onRecordPolicyBriefing: (item: OnboardingChecklistItem) => void;
  bankInputTargetId: string | null;
  bankFormName: string;
  bankFormAccount: string;
  bankFormError: string | null;
  onBankFormNameChange: (val: string) => void;
  onBankFormAccountChange: (val: string) => void;
  onSaveInlineBankDetails: (item: OnboardingChecklistItem) => void;
  onCloseBankForm: () => void;
  waiveTargetId: string | null;
  waiveReason: string;
  waiveError: string | null;
  onStartWaive: (itemId: string | null) => void;
  onWaiveReasonChange: (val: string) => void;
  onConfirmWaive: (itemId: string) => void;
  onOpenHistory: () => void;
  onResumeDraft?: (draftId: string) => void;
}

export function OnboardingComplianceAccordion({
  employee,
  operationalDateISO,
  canEditEmployee,
  isExpanded,
  onToggleExpand,
  onCompleteOrVerifyItem,
  onAttachDoc,
  onDeferItem,
  onRecordPolicyBriefing,
  bankInputTargetId,
  bankFormName,
  bankFormAccount,
  bankFormError,
  onBankFormNameChange,
  onBankFormAccountChange,
  onSaveInlineBankDetails,
  onCloseBankForm,
  waiveTargetId,
  waiveReason,
  waiveError,
  onStartWaive,
  onWaiveReasonChange,
  onConfirmWaive,
  onOpenHistory,
  onResumeDraft,
}: OnboardingComplianceAccordionProps) {
  const panelId = React.useId();
  const collapsibleInnerRef = React.useRef<HTMLDivElement | null>(null);
  const fileInputRefs = React.useRef<Record<string, HTMLInputElement | null>>({});

  const [openRowMenuId, setOpenRowMenuId] = React.useState<string | null>(null);
  const [policyReviewRowId, setPolicyReviewRowId] = React.useState<string | null>(null);
  const [docInfoRowId, setDocInfoRowId] = React.useState<string | null>(null);
  const [showCompletedGroup, setShowCompletedGroup] = React.useState(false);

  // Reset transient row UI when switching employees
  React.useEffect(() => {
    setOpenRowMenuId(null);
    setPolicyReviewRowId(null);
    setDocInfoRowId(null);
    setShowCompletedGroup(false);
  }, [employee.id]);

  // Keep collapsed content non-interactive & unfocusable when closed
  React.useEffect(() => {
    if (collapsibleInnerRef.current) {
      collapsibleInnerRef.current.inert = !isExpanded;
    }
  }, [isExpanded]);

  // Close row overflow menu on outside click or Escape
  React.useEffect(() => {
    if (!openRowMenuId) return;
    const onPointerDown = (e: MouseEvent) => {
      const target = e.target as HTMLElement;
      if (!target.closest("[data-row-menu]")) {
        setOpenRowMenuId(null);
      }
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") setOpenRowMenuId(null);
    };
    document.addEventListener("mousedown", onPointerDown);
    document.addEventListener("keydown", onKeyDown);
    return () => {
      document.removeEventListener("mousedown", onPointerDown);
      document.removeEventListener("keydown", onKeyDown);
    };
  }, [openRowMenuId]);

  const calm = getCalmOnboardingBadge(employee);
  const lc = employee.lifecycle;
  const isContractor = employee.type === "Contract" || employee.type === "Freelance";
  const bankMissing = !employee.bankAccount && !isContractor;
  const uploadedDocs = employee.uploadedDocs || {};

  // Exclude optional items strictly from mandatory denominator & progress
  const mandatoryItems = React.useMemo(() => {
    const raw = (employee.onboardingChecklist || []).filter(
      (item) => item.tier !== "optional"
    );
    const rankTier = (t: string) =>
      t === "required_before_creation"
        ? 0
        : t === "required_before_activation"
          ? 1
          : t === "due_within_window"
            ? 2
            : 3;

    return [...raw].sort((a, b) => {
      const aDone = isChecklistItemComplete(a, uploadedDocs, bankMissing);
      const bDone = isChecklistItemComplete(b, uploadedDocs, bankMissing);
      if (aDone !== bDone) return aDone ? 1 : -1;
      const tierDiff = rankTier(a.tier) - rankTier(b.tier);
      if (tierDiff !== 0) return tierDiff;
      // Prioritize overdue/earliest due date, then payroll before general window items
      const aDue = a.dueDateISO || "9999-12-31";
      const bDue = b.dueDateISO || "9999-12-31";
      if (aDue !== bDue) return aDue.localeCompare(bDue);
      if (a.category === "payroll" && b.category !== "payroll") return -1;
      if (b.category === "payroll" && a.category !== "payroll") return 1;
      return 0;
    });
  }, [bankMissing, employee.onboardingChecklist, uploadedDocs]);

  const outstandingItems = React.useMemo(
    () =>
      mandatoryItems.filter(
        (item) => !isChecklistItemComplete(item, uploadedDocs, bankMissing)
      ),
    [bankMissing, mandatoryItems, uploadedDocs]
  );

  const completedItems = React.useMemo(
    () =>
      mandatoryItems.filter((item) =>
        isChecklistItemComplete(item, uploadedDocs, bankMissing)
      ),
    [bankMissing, mandatoryItems, uploadedDocs]
  );

  const totalCount = mandatoryItems.length;
  const completedCount = completedItems.length;
  const remainingCount = outstandingItems.length;
  const progressPct =
    totalCount > 0 ? Math.round((completedCount / totalCount) * 100) : 0;

  const blockerCount = outstandingItems.filter(
    (item) =>
      item.tier === "required_before_activation" ||
      item.tier === "required_before_creation"
  ).length;

  const nextActionItem = outstandingItems[0] || null;

  const focusChecklistRow = (itemId: string) => {
    const row = document.getElementById(`checklist-row-${itemId}`);
    if (!row) return;
    row.scrollIntoView({ behavior: "smooth", block: "center" });
    row.classList.add("ring-2", "ring-[#0E4D41]/40", "ring-inset");
    const firstBtn = row.querySelector<HTMLButtonElement>("button[data-row-primary]");
    if (firstBtn) {
      firstBtn.focus({ preventScroll: true });
    }
    window.setTimeout(() => {
      row.classList.remove("ring-2", "ring-[#0E4D41]/40", "ring-inset");
    }, 1500);
  };

  const formatDueText = (item: OnboardingChecklistItem) => {
    if (
      item.tier === "required_before_activation" ||
      item.tier === "required_before_creation"
    ) {
      return item.dueDateISO ? `Due before ${item.dueDateISO}` : "Due before joining";
    }
    return `Due ${item.dueDateISO || operationalDateISO}`;
  };

  const getTierLabel = (item: OnboardingChecklistItem) => {
    if (
      item.tier === "required_before_activation" ||
      item.tier === "required_before_creation"
    ) {
      return "Required before activation";
    }
    if (item.category === "payroll") return "Required before payroll";
    return "Required onboarding";
  };

  return (
    <section
      id="onboarding-readiness-section"
      aria-label="Onboarding and Compliance Readiness"
      className="bg-white rounded-2xl border border-[#EBECEB] shadow-2xs"
    >
      {/* Collapsed / Persistent Accordion Header */}
      <button
        type="button"
        aria-expanded={isExpanded}
        aria-controls={panelId}
        onClick={onToggleExpand}
        className={cn(
          "w-full min-h-[82px] px-5 sm:px-6 py-3.5 sm:py-4 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 text-left transition-colors duration-150 cursor-pointer",
          isExpanded
            ? "rounded-t-2xl bg-white hover:bg-[#FAFDFB]"
            : "rounded-2xl bg-white hover:bg-[#FAFDFB]",
          "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0E4D41]/40 focus-visible:ring-inset"
        )}
      >
        <div className="flex items-start sm:items-center gap-3.5 min-w-0">
          <div className="h-10 w-10 sm:h-11 sm:w-11 rounded-xl bg-[#EEF5EE] text-[#0E4D41] flex items-center justify-center shrink-0">
            <ClipboardCheck className="h-5 w-5" />
          </div>

          <div className="min-w-0 space-y-0.5">
            <div className="flex flex-wrap items-center gap-x-2.5 gap-y-0.5">
              <h2 className="text-[15.5px] font-semibold text-[#203430] leading-snug">
                {employee.complianceReviewStartedAt
                  ? "Compliance Review Checklist"
                  : "Onboarding & Compliance Readiness"}
              </h2>

              <span
                className={cn(
                  "inline-flex items-center gap-1.5 text-xs font-medium",
                  calm.tone === "blocked" || blockerCount > 0
                    ? "text-[#475569]"
                    : calm.tone === "ready"
                      ? "text-[#0E4D41]"
                      : "text-[#5F6F6B]"
                )}
              >
                {calm.tone === "blocked" || blockerCount > 0 ? (
                  <AlertTriangle className="h-3.5 w-3.5 shrink-0" />
                ) : (
                  <Clock className="h-3.5 w-3.5 shrink-0" />
                )}
                <span>
                  {calm.primaryLabel}
                  {calm.tone === "blocked" || blockerCount > 0
                    ? " · Action needed"
                    : calm.secondaryHint
                      ? ` · ${calm.secondaryHint}`
                      : ""}
                </span>
              </span>

              {employee.rehireOfEmployeeId && (
                <span className="text-xs text-[#63716E]">
                  · Linked Rehire ({employee.rehireOfEmployeeId})
                </span>
              )}
            </div>

            <p className="text-[12.5px] text-[#63716E] leading-snug">
              {remainingCount > 0
                ? `${remainingCount} requirement${remainingCount === 1 ? "" : "s"} remaining${
                    blockerCount > 0
                      ? " · Verification required before activation"
                      : nextActionItem?.id === "chk-payroll-bank"
                        ? " · Payroll bank details required"
                        : ""
                  }`
                : "Mandatory requirements complete"}
            </p>
          </div>
        </div>

        <div className="flex items-center justify-between sm:justify-end gap-3.5 shrink-0 pl-[54px] sm:pl-0">
          {totalCount > 0 && (
            <div className="flex items-center gap-2.5">
              <div
                className="w-28 sm:w-[132px] h-2 rounded-full bg-[#E6EBE8] overflow-hidden"
                role="progressbar"
                aria-valuenow={progressPct}
                aria-valuemin={0}
                aria-valuemax={100}
                aria-label="Onboarding completion progress"
              >
                <div
                  className="h-full rounded-full bg-[#0E4D41] transition-all duration-300 motion-reduce:transition-none"
                  style={{ width: `${progressPct}%` }}
                />
              </div>
              <span className="text-[12.5px] font-semibold text-[#203430] tabular-nums whitespace-nowrap">
                {completedCount}/{totalCount} ({progressPct}%)
              </span>
            </div>
          )}

          <ChevronDown
            aria-hidden="true"
            className={cn(
              "h-5 w-5 text-[#5F6F6B] transition-transform duration-200 motion-reduce:transition-none shrink-0",
              isExpanded && "rotate-180"
            )}
          />
        </div>
      </button>

      {/* Zero-footprint Collapsible Body (height collapses completely to 0px when closed) */}
      <div
        id={panelId}
        aria-hidden={!isExpanded}
        className={cn(
          "grid transition-[grid-template-rows,opacity] duration-200 ease-[cubic-bezier(0.16,1,0.3,1)] motion-reduce:transition-none",
          isExpanded
            ? "grid-rows-[1fr] opacity-100"
            : "grid-rows-[0fr] opacity-0 pointer-events-none"
        )}
      >
        <div ref={collapsibleInnerRef} className="overflow-hidden min-h-0">
          {/* Independent Readiness Dimensions Metadata Strip */}
          {lc && (
            <div className="border-t border-b border-[#EBECEB] bg-[#FAFBFB] px-5 sm:px-6 py-2.5 flex flex-wrap items-center justify-between gap-x-6 gap-y-2 text-xs">
              <div className="flex flex-wrap items-center gap-x-5 gap-y-1.5 text-[#5F6F6B]">
                <span className="inline-flex items-center gap-1.5">
                  {lc.complianceReadiness === "Restricted (Blocked)" ? (
                    <ShieldAlert className="h-3.5 w-3.5 text-[#475569] shrink-0" />
                  ) : lc.complianceReadiness === "Pending Requirements" ? (
                    <Clock className="h-3.5 w-3.5 text-[#5F6F6B] shrink-0" />
                  ) : (
                    <ShieldCheck className="h-3.5 w-3.5 text-[#0E4D41] shrink-0" />
                  )}
                  <span>Compliance:</span>
                  <strong
                    className={cn(
                      "font-semibold",
                      lc.complianceReadiness === "Restricted (Blocked)"
                        ? "text-[#334155]"
                        : lc.complianceReadiness === "Ready" ||
                            lc.complianceReadiness === "Waived (Authorized)"
                          ? "text-[#0E4D41]"
                          : "text-[#203430]"
                    )}
                  >
                    {lc.complianceReadiness}
                  </strong>
                </span>

                <span className="inline-flex items-center gap-1.5">
                  <Landmark className="h-3.5 w-3.5 text-[#5F6F6B] shrink-0" />
                  <span>Payroll:</span>
                  <strong className="font-semibold text-[#203430]">
                    {lc.payrollReadiness}
                  </strong>
                </span>

                <span className="inline-flex items-center gap-1.5">
                  <KeyRound className="h-3.5 w-3.5 text-[#5F6F6B] shrink-0" />
                  <span>Access:</span>
                  <strong className="font-semibold text-[#203430]">
                    {lc.accessReadiness}
                  </strong>
                </span>
              </div>

              <div className="flex flex-wrap items-center gap-3">
                {canEditEmployee && employee.parkedContinuationDraftId && onResumeDraft && (
                  <button
                    type="button"
                    onClick={() => onResumeDraft(employee.parkedContinuationDraftId!)}
                    className="text-xs font-semibold text-[#0E4D41] hover:underline cursor-pointer"
                  >
                    Resume Full Setup Draft
                  </button>
                )}
                <button
                  type="button"
                  onClick={onOpenHistory}
                  className="inline-flex items-center gap-1.5 text-xs font-medium text-[#5F6F6B] hover:text-[#203430] cursor-pointer"
                >
                  <History className="h-3.5 w-3.5" />
                  <span>Onboarding History</span>
                </button>
              </div>
            </div>
          )}

          <div className="px-5 sm:px-6 py-4 space-y-3.5">
            {/* Recommended Next Requirement Banner (Click focuses corresponding row) */}
            {nextActionItem && (
              <button
                type="button"
                onClick={() => focusChecklistRow(nextActionItem.id)}
                className="w-full rounded-xl bg-[#F4F9F2] hover:bg-[#ECF5E9] border border-[#DCE8D8] px-4 py-2.5 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-left transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0E4D41]/40"
              >
                <div className="flex items-start sm:items-center gap-2.5 min-w-0">
                  <AlertCircle className="h-4 w-4 text-[#0E4D41] shrink-0 mt-0.5 sm:mt-0" />
                  <div className="min-w-0 text-xs">
                    <span className="font-semibold text-[#0E4D41]">
                      Recommended next step:
                    </span>{" "}
                    <span className="font-semibold text-[#203430]">
                      {nextActionItem.label}
                    </span>
                    <span className="text-[#5F6F6B]">
                      {" "}
                      · {getTierLabel(nextActionItem)} · {formatDueText(nextActionItem)}
                    </span>
                  </div>
                </div>
                <span className="inline-flex items-center gap-1 text-xs font-semibold text-[#0E4D41] shrink-0 pl-6 sm:pl-0">
                  <span>Focus item</span>
                  <ArrowDownRight className="h-3.5 w-3.5" />
                </span>
              </button>
            )}

            {/* Structured Checklist Rows */}
            {outstandingItems.length > 0 && (
              <div className="rounded-xl border border-[#EBECEB] divide-y divide-[#EBECEB] bg-white">
                {outstandingItems.map((item) => {
                  const doc = item.docSlotId ? uploadedDocs[item.docSlotId] : undefined;
                  const isBlocker =
                    item.tier === "required_before_activation" ||
                    item.tier === "required_before_creation";
                  const isBankItem = item.id === "chk-payroll-bank" && bankMissing;
                  const isPolicyItem = item.id === "chk-ack-handbook";
                  const isExpired =
                    Boolean(doc) &&
                    (doc!.state === "Expired" ||
                      Boolean(doc!.expiresAt && doc!.expiresAt < operationalDateISO));
                  const isRejected = doc?.state === "Rejected";
                  const isAwaitingVerification =
                    doc?.state === "Selected Locally" ||
                    doc?.state === "Uploaded" ||
                    doc?.state === "Awaiting Verification" ||
                    doc?.state === "Security Scan Pending";
                  const isDeferred = doc?.state === "Completed Later";

                  const isTopAction = item.id === nextActionItem?.id;
                  const isAddingBankThis = bankInputTargetId === item.id;
                  const isWaivingThis = waiveTargetId === item.id;
                  const isPolicyReviewOpen = policyReviewRowId === item.id;
                  const isDocInfoOpen = docInfoRowId === item.id;
                  const isRowMenuOpen = openRowMenuId === item.id;

                  const canDefer =
                    Boolean(item.docSlotId) && !isBlocker && !isDeferred;
                  const hasSecondaryMenu =
                    Boolean(item.docSlotId) || isPolicyItem || !item.statutoryLocked;

                  const statusText = isExpired
                    ? "Expired"
                    : isRejected
                      ? "Rejected"
                      : isAwaitingVerification
                        ? "Awaiting Verification"
                        : isDeferred
                          ? "Deferred"
                          : isBlocker
                            ? "Blocks Activation"
                            : isBankItem
                              ? "Bank details required"
                              : isPolicyItem
                                ? "Awaiting acknowledgement"
                                : "Pending";

                  const statusToneClass =
                    isExpired || isRejected
                      ? "text-[#334155]"
                      : isBlocker || isAwaitingVerification
                        ? "text-[#475569]"
                        : "text-[#5F6F6B]";

                  return (
                    <div
                      key={item.id}
                      id={`checklist-row-${item.id}`}
                      className="px-4 py-3.5 transition-shadow duration-200 bg-white first:rounded-t-xl last:rounded-b-xl"
                    >
                      <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
                        <div className="flex items-start gap-3 min-w-0">
                          {/* Semantic requirement icon */}
                          <div
                            className={cn(
                              "h-8 w-8 rounded-lg border flex items-center justify-center shrink-0 mt-0.5",
                              isExpired || isRejected
                                ? "bg-[#E2E8F0] border-[#CBD5E1] text-[#334155]"
                                : isBlocker || isAwaitingVerification
                                  ? "bg-[#F1F5F9] border-[#CBD5E1] text-[#475569]"
                                  : "bg-[#F4F6F5] border-[#E4E8E6] text-[#4E5E5A]"
                            )}
                          >
                            {isExpired || isRejected ? (
                              <AlertCircle className="h-4 w-4" />
                            ) : isBlocker ? (
                              <AlertTriangle className="h-4 w-4" />
                            ) : isAwaitingVerification ? (
                              <Clock className="h-4 w-4" />
                            ) : isDeferred ? (
                              <CalendarClock className="h-4 w-4" />
                            ) : isBankItem ? (
                              <Landmark className="h-4 w-4" />
                            ) : isPolicyItem ? (
                              <ShieldCheck className="h-4 w-4" />
                            ) : (
                              <FileText className="h-4 w-4" />
                            )}
                          </div>

                          <div className="min-w-0">
                            <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
                              <p className="text-[13.5px] font-semibold text-[#203430] leading-snug">
                                {item.label}
                              </p>
                              <span
                                className={cn(
                                  "text-xs font-medium",
                                  statusToneClass
                                )}
                              >
                                · {statusText}
                              </span>
                            </div>

                            <p className="text-xs text-[#63716E] mt-0.5 leading-snug">
                              Owner: {item.ownerLabel || "HR Onboarding"} ·{" "}
                              {formatDueText(item)}
                              {item.statutoryLocked ? " · Policy required" : ""}
                            </p>

                            {doc && (
                              <p className="text-[11.5px] text-[#4E5E5A] mt-1 truncate">
                                File: {doc.name} ({doc.size}) ·{" "}
                                <span className="font-medium text-[#203430]">
                                  {doc.state === "Selected Locally"
                                    ? "Selected locally (awaiting verification)"
                                    : doc.state}
                                </span>
                              </p>
                            )}
                          </div>
                        </div>

                        {canEditEmployee && (
                          <div className="flex items-center gap-1.5 sm:shrink-0 pl-11 md:pl-0">
                            <button
                              type="button"
                              data-row-primary="true"
                              onClick={() => {
                                if (isPolicyItem) {
                                  setPolicyReviewRowId((curr) =>
                                    curr === item.id ? null : item.id
                                  );
                                  return;
                                }
                                onCompleteOrVerifyItem(item);
                              }}
                              className={cn(
                                "h-8 px-3 rounded-lg text-xs font-semibold cursor-pointer transition-colors inline-flex items-center gap-1.5 whitespace-nowrap shrink-0",
                                isTopAction
                                  ? "bg-[#0E4D41] hover:bg-[#0B3C32] text-white"
                                  : "border border-[#DCE2E0] bg-white hover:bg-[#F7F9F8] text-[#203430]"
                              )}
                            >
                              {isBankItem && <Landmark className="h-3.5 w-3.5" />}
                              {isBankItem
                                ? isAddingBankThis
                                  ? "Close Bank Form"
                                  : "Add Bank Details"
                                : isPolicyItem
                                  ? isPolicyReviewOpen
                                    ? "Close Policy"
                                    : "Review Policy"
                                  : item.docSlotId
                                    ? "Verify Document (Demo)"
                                    : "Mark Complete"}
                            </button>

                            {item.docSlotId && (
                              <input
                                ref={(el) => {
                                  fileInputRefs.current[item.id] = el;
                                }}
                                type="file"
                                accept=".pdf,.png,.jpg,.jpeg"
                                className="hidden"
                                aria-label={`Upload document for ${item.label}`}
                                onChange={(e) => {
                                  const f = e.target.files?.[0];
                                  if (f) onAttachDoc(item, f);
                                  e.target.value = "";
                                }}
                              />
                            )}

                            {hasSecondaryMenu && (
                              <div className="relative" data-row-menu="true">
                                <button
                                  type="button"
                                  aria-label={`More actions for ${item.label}`}
                                  aria-expanded={isRowMenuOpen}
                                  onClick={() =>
                                    setOpenRowMenuId(isRowMenuOpen ? null : item.id)
                                  }
                                  className="h-8 w-8 rounded-lg border border-transparent hover:border-[#DCE2E0] hover:bg-[#F7F9F8] text-[#63716E] hover:text-[#203430] inline-flex items-center justify-center cursor-pointer transition-colors"
                                >
                                  <MoreHorizontal className="h-4 w-4" />
                                </button>

                                {isRowMenuOpen && (
                                  <div
                                    role="menu"
                                    className="animate-popover-in origin-top-right absolute right-0 top-full mt-1.5 w-52 rounded-xl bg-white border border-[#DCE2E0] shadow-lg py-1 z-40"
                                  >
                                    {item.docSlotId && (
                                      <button
                                        type="button"
                                        role="menuitem"
                                        onClick={() => {
                                          setOpenRowMenuId(null);
                                          fileInputRefs.current[item.id]?.click();
                                        }}
                                        className="w-full px-3 py-2 text-left text-xs font-medium text-[#203430] hover:bg-[#F7F9F8] flex items-center gap-2 cursor-pointer"
                                      >
                                        <Upload className="h-3.5 w-3.5 text-[#5F6F6B]" />
                                        <span>
                                          {doc ? "Replace Document" : "Upload Document"}
                                        </span>
                                      </button>
                                    )}

                                    {doc && (
                                      <button
                                        type="button"
                                        role="menuitem"
                                        onClick={() => {
                                          setOpenRowMenuId(null);
                                          setDocInfoRowId(
                                            isDocInfoOpen ? null : item.id
                                          );
                                        }}
                                        className="w-full px-3 py-2 text-left text-xs font-medium text-[#203430] hover:bg-[#F7F9F8] flex items-center gap-2 cursor-pointer"
                                      >
                                        <FileText className="h-3.5 w-3.5 text-[#5F6F6B]" />
                                        <span>View Document</span>
                                      </button>
                                    )}

                                    {isPolicyItem && (
                                      <button
                                        type="button"
                                        role="menuitem"
                                        onClick={() => {
                                          setOpenRowMenuId(null);
                                          setPolicyReviewRowId(null);
                                          onRecordPolicyBriefing(item);
                                        }}
                                        className="w-full px-3 py-2 text-left text-xs font-medium text-[#203430] hover:bg-[#F7F9F8] flex items-center gap-2 cursor-pointer"
                                      >
                                        <ShieldCheck className="h-3.5 w-3.5 text-[#0E4D41]" />
                                        <span>Record HR Briefing</span>
                                      </button>
                                    )}

                                    {canDefer && (
                                      <button
                                        type="button"
                                        role="menuitem"
                                        onClick={() => {
                                          setOpenRowMenuId(null);
                                          onDeferItem(item);
                                        }}
                                        className="w-full px-3 py-2 text-left text-xs font-medium text-[#203430] hover:bg-[#F7F9F8] flex items-center gap-2 cursor-pointer"
                                      >
                                        <CalendarClock className="h-3.5 w-3.5 text-[#5F6F6B]" />
                                        <span>Complete Later</span>
                                      </button>
                                    )}

                                    {!item.statutoryLocked && (
                                      <button
                                        type="button"
                                        role="menuitem"
                                        onClick={() => {
                                          setOpenRowMenuId(null);
                                          onStartWaive(isWaivingThis ? null : item.id);
                                        }}
                                        className="w-full px-3 py-2 text-left text-xs font-medium text-[#5F6F6B] hover:text-[#203430] hover:bg-[#F7F9F8] flex items-center gap-2 cursor-pointer border-t border-[#EBECEB] mt-1 pt-2"
                                      >
                                        <MinusCircle className="h-3.5 w-3.5" />
                                        <span>
                                          {isWaivingThis ? "Cancel Waiver" : "Waive Requirement"}
                                        </span>
                                      </button>
                                    )}
                                  </div>
                                )}
                              </div>
                            )}
                          </div>
                        )}
                      </div>

                      {/* Inline Document Details Panel */}
                      {isDocInfoOpen && doc && (
                        <div className="mt-3 pt-3 border-t border-[#EBECEB] pl-11 flex flex-wrap items-center justify-between gap-2 text-xs text-[#5F6F6B]">
                          <div>
                            <span className="font-semibold text-[#203430]">{doc.name}</span>{" "}
                            · {doc.size} · Status: {doc.state} · Local demo metadata only
                          </div>
                          <button
                            type="button"
                            onClick={() => setDocInfoRowId(null)}
                            className="text-xs font-medium text-[#0E4D41] hover:underline cursor-pointer"
                          >
                            Hide
                          </button>
                        </div>
                      )}

                      {/* Inline Policy Briefing Drawer */}
                      {isPolicyReviewOpen && isPolicyItem && (
                        <div className="mt-3 pt-3 border-t border-[#EBECEB] pl-11 space-y-3">
                          <div className="rounded-xl bg-[#FAFBFB] border border-[#EBECEB] p-3.5 space-y-2.5">
                            <div className="flex flex-wrap items-center justify-between gap-2">
                              <p className="text-xs font-semibold text-[#203430]">
                                Employee Handbook &amp; Privacy Briefing Summary
                              </p>
                              <span className="text-[11px] text-[#63716E]">
                                Logged as HR briefing (employee self-acknowledgement tracked separately)
                              </span>
                            </div>
                            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                              {POLICY_BRIEFING_SECTIONS.map((sec) => (
                                <div
                                  key={sec.id}
                                  className="rounded-lg bg-white border border-[#EBECEB] p-2.5 space-y-1"
                                >
                                  <p className="text-[11.5px] font-semibold text-[#203430]">
                                    {sec.title}
                                  </p>
                                  <p className="text-[11px] text-[#63716E] leading-relaxed">
                                    {sec.summary}
                                  </p>
                                </div>
                              ))}
                            </div>
                            <div className="flex flex-wrap items-center justify-end gap-2 pt-1">
                              <button
                                type="button"
                                onClick={() => setPolicyReviewRowId(null)}
                                className="h-8 px-3 rounded-lg border border-[#DCE2E0] bg-white hover:bg-[#F7F9F8] text-xs font-medium text-[#5F6F6B] cursor-pointer"
                              >
                                Close
                              </button>
                              <button
                                type="button"
                                onClick={() => {
                                  setPolicyReviewRowId(null);
                                  onRecordPolicyBriefing(item);
                                }}
                                className="h-8 px-3.5 rounded-lg bg-[#0E4D41] hover:bg-[#0B3C32] text-white text-xs font-semibold cursor-pointer"
                              >
                                Record HR Briefing
                              </button>
                            </div>
                          </div>
                        </div>
                      )}

                      {/* Inline Masked Bank Disbursement Form */}
                      {isAddingBankThis && (
                        <div className="mt-3 pt-3 border-t border-[#EBECEB] pl-11 space-y-2">
                          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                            <input
                              type="text"
                              value={bankFormName}
                              onChange={(e) => onBankFormNameChange(e.target.value)}
                              placeholder="Bank name (e.g. Demo Metro Bank)"
                              aria-label="Bank name"
                              className="h-9 px-3 rounded-lg border border-[#DCE2E0] text-xs text-[#203430] outline-none focus:border-[#0E4D41]"
                            />
                            <input
                              type="text"
                              value={bankFormAccount}
                              onChange={(e) => onBankFormAccountChange(e.target.value)}
                              placeholder="Demo account number (masked on save)"
                              aria-label="Demo account number"
                              className="h-9 px-3 rounded-lg border border-[#DCE2E0] text-xs text-[#203430] outline-none focus:border-[#0E4D41]"
                            />
                          </div>
                          {bankFormError && (
                            <p className="text-[11px] text-[#334155] font-medium">
                              {bankFormError}
                            </p>
                          )}
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <span className="text-[11px] text-[#63716E]">
                              Masked to last 4 characters when stored.
                            </span>
                            <div className="flex items-center gap-2">
                              <button
                                type="button"
                                onClick={onCloseBankForm}
                                className="h-8 px-3 rounded-lg border border-[#DCE2E0] bg-white hover:bg-[#F7F9F8] text-xs font-medium text-[#5F6F6B] cursor-pointer"
                              >
                                Cancel
                              </button>
                              <button
                                type="button"
                                onClick={() => onSaveInlineBankDetails(item)}
                                className="h-8 px-3.5 rounded-lg bg-[#0E4D41] hover:bg-[#0B3C32] text-white text-xs font-semibold cursor-pointer"
                              >
                                Save Masked Bank Details
                              </button>
                            </div>
                          </div>
                        </div>
                      )}

                      {/* Inline HR Waiver Justification Form */}
                      {isWaivingThis && (
                        <div className="mt-3 pt-3 border-t border-[#EBECEB] pl-11 flex flex-col sm:flex-row sm:items-start gap-2">
                          <div className="flex-1 space-y-1">
                            <input
                              type="text"
                              value={waiveReason}
                              onChange={(e) => onWaiveReasonChange(e.target.value)}
                              placeholder="Enter HR waiver justification (min 5 chars)..."
                              aria-label="HR waiver justification"
                              className="w-full h-9 px-3 rounded-lg border border-[#DCE2E0] text-xs text-[#203430] outline-none focus:border-[#0E4D41]"
                            />
                            {waiveError && (
                              <p className="text-[11px] text-[#334155] font-medium">
                                {waiveError}
                              </p>
                            )}
                          </div>
                          <div className="flex items-center gap-2 shrink-0">
                            <button
                              type="button"
                              onClick={() => onStartWaive(null)}
                              className="h-9 px-3 rounded-lg border border-[#DCE2E0] bg-white hover:bg-[#F7F9F8] text-xs font-medium text-[#5F6F6B] cursor-pointer"
                            >
                              Cancel
                            </button>
                            <button
                              type="button"
                              onClick={() => onConfirmWaive(item.id)}
                              className="h-9 px-3.5 rounded-lg bg-[#0E4D41] hover:bg-[#0B3C32] text-white text-xs font-semibold cursor-pointer"
                            >
                              Confirm Waiver
                            </button>
                          </div>
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            )}

            {/* Collapsible Completed Requirements Group while others remain open */}
            {completedItems.length > 0 && (
              <div className="rounded-xl border border-[#EBECEB] bg-[#FAFBFB] overflow-hidden">
                <button
                  type="button"
                  aria-expanded={showCompletedGroup}
                  onClick={() => setShowCompletedGroup((prev) => !prev)}
                  className="w-full px-4 py-2.5 flex items-center justify-between text-xs font-medium text-[#4E5E5A] hover:bg-[#F3F5F4] transition-colors cursor-pointer"
                >
                  <span className="inline-flex items-center gap-2">
                    <CheckCircle2 className="h-3.5 w-3.5 text-[#0E4D41]" />
                    <span>
                      Completed Requirements ({completedItems.length})
                    </span>
                  </span>
                  <ChevronDown
                    className={cn(
                      "h-4 w-4 text-[#63716E] transition-transform duration-150",
                      showCompletedGroup && "rotate-180"
                    )}
                  />
                </button>

                {showCompletedGroup && (
                  <div className="divide-y divide-[#EBECEB] border-t border-[#EBECEB] bg-white">
                    {completedItems.map((item) => {
                      const doc = item.docSlotId
                        ? uploadedDocs[item.docSlotId]
                        : undefined;
                      const actor = item.waived
                        ? item.waivedBy
                        : doc?.verifiedBy || item.completedBy;
                      const when = item.waived
                        ? item.waivedAt
                        : doc?.updatedAt || item.completedAt;
                      return (
                        <div
                          key={item.id}
                          className="px-4 py-2.5 flex flex-col sm:flex-row sm:items-center justify-between gap-1.5 text-xs"
                        >
                          <div className="flex items-start gap-2.5 min-w-0">
                            <span
                              className={cn(
                                "h-5 w-5 rounded-full flex items-center justify-center shrink-0 mt-0.5",
                                item.waived
                                  ? "bg-[#F2F4F3] text-[#63716E]"
                                  : "bg-[#E4F2D3] text-[#0E4D41]"
                              )}
                            >
                              <Check className="h-3 w-3" />
                            </span>
                            <div className="min-w-0">
                              <p className="font-medium text-[#203430]">
                                {item.label}{" "}
                                <span
                                  className={cn(
                                    "font-medium",
                                    item.waived ? "text-[#63716E]" : "text-[#0E4D41]"
                                  )}
                                >
                                  · {item.waived ? "Waived" : doc ? "Verified" : "Completed"}
                                </span>
                              </p>
                              {(item.waiverReason || doc?.name || actor || when) && (
                                <p className="text-[11px] text-[#63716E] mt-0.5">
                                  {item.waived
                                    ? `Reason: ${item.waiverReason || "Authorized exception"}`
                                    : doc?.name
                                      ? `${doc.name}`
                                      : "Requirement satisfied"}
                                  {actor ? ` · By ${actor}` : ""}
                                  {when ? ` · ${new Date(when).toLocaleDateString()}` : ""}
                                </p>
                              )}
                            </div>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            )}
          </div>
        </div>
      </div>
    </section>
  );
}
