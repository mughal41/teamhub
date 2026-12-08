import * as React from "react";
import {
  CalendarClock,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Clock,
  CreditCard,
  Eye,
  FileCheck2,
  FolderOpen,
  MoreHorizontal,
  ShieldCheck,
  Trash2,
  Undo2,
  X,
} from "lucide-react";
import type { DocumentRecordMeta } from "../../lib/onboardingLifecycle";
import { getDocumentPolicyForType, type DocPolicySlotSpec } from "../../lib/onboardingPresets";
import { DocumentRequirementCard } from "./DocumentRequirementCard";
import { cn } from "@/src/lib/utils";

type FilterTab = "to_complete" | "completed" | "optional" | "all";

interface UndoActionState {
  label: string;
  undo: () => void;
}

export function PolicyDocUploader({
  employmentType,
  officeLocation,
  uploadedDocs,
  focusedSlotId: externalFocusedSlotId,
  onClearFocusedSlot,
  bankConfigured = true,
  isPayrollEligible = false,
  bankName = "",
  bankAccount = "",
  taxId = "",
  onUpdateBankField,
  policyHandbookAcknowledged = false,
  policyDeferredToEmployee = false,
  onOpenPolicyModal,
  onUpdatePolicyState,
  onSelectFile,
  onVerifyDemo,
  onDefer,
  onWaive,
  onRemoveFile,
}: {
  employmentType: string;
  officeLocation: string;
  uploadedDocs: Record<string, DocumentRecordMeta>;
  focusedSlotId?: string | null;
  onClearFocusedSlot?: () => void;
  bankConfigured?: boolean;
  isPayrollEligible?: boolean;
  bankName?: string;
  bankAccount?: string;
  taxId?: string;
  onUpdateBankField?: (field: "bankName" | "bankAccount" | "taxId", val: string) => void;
  policyHandbookAcknowledged?: boolean;
  policyDeferredToEmployee?: boolean;
  onOpenPolicyModal?: () => void;
  onUpdatePolicyState?: (next: { acknowledged: boolean; deferred: boolean }) => void;
  onSelectFile: (slotId: string, file: File) => void;
  onVerifyDemo: (slotId: string) => void;
  onDefer?: (slotId: string) => void;
  onWaive?: (slotId: string, reason: string) => void;
  onRemoveFile: (slotId: string) => void;
}) {
  const slots = React.useMemo(
    () => getDocumentPolicyForType(employmentType, officeLocation),
    [employmentType, officeLocation]
  );

  const isDocResolved = React.useCallback(
    (slotId: string) => {
      const doc = uploadedDocs[slotId];
      return Boolean(doc && (doc.state === "Verified" || doc.state === "Waived"));
    },
    [uploadedDocs]
  );

  const activationSlots = React.useMemo(
    () =>
      slots.filter(
        (s) => s.tier === "required_before_activation" || s.tier === "required_before_creation"
      ),
    [slots]
  );
  const dueWindowSlots = React.useMemo(
    () => slots.filter((s) => s.tier === "due_within_window"),
    [slots]
  );
  const optionalSlots = React.useMemo(
    () => slots.filter((s) => s.tier === "optional"),
    [slots]
  );

  // Mandatory readiness math (strictly excludes Optional supporting records)
  const mandatoryStats = React.useMemo(() => {
    const activationPending = activationSlots.filter((s) => !isDocResolved(s.id)).length;
    let total = activationSlots.length + dueWindowSlots.length + 1; // +1 Policy Briefing
    let resolved =
      activationSlots.filter((s) => isDocResolved(s.id)).length +
      dueWindowSlots.filter((s) => isDocResolved(s.id)).length +
      (policyHandbookAcknowledged ? 1 : 0);

    if (isPayrollEligible) {
      total += 1;
      if (bankConfigured) resolved += 1;
    }

    const outstanding = Math.max(0, total - resolved);
    const pct = total > 0 ? Math.round((resolved / total) * 100) : 100;
    return { total, resolved, outstanding, activationPending, pct };
  }, [
    activationSlots,
    bankConfigured,
    dueWindowSlots,
    isDocResolved,
    isPayrollEligible,
    policyHandbookAcknowledged,
  ]);

  // Priority queue for "Next Up" (never highlights optional)
  const nextUpId = React.useMemo(() => {
    const creationPending = slots.find(
      (s) => s.tier === "required_before_creation" && !isDocResolved(s.id)
    );
    if (creationPending) return creationPending.id;

    const activationPending = slots.find(
      (s) => s.tier === "required_before_activation" && !isDocResolved(s.id)
    );
    if (activationPending) return activationPending.id;

    if (isPayrollEligible && !bankConfigured) return "chk-payroll-bank";

    const duePending = dueWindowSlots.find((s) => !isDocResolved(s.id));
    if (duePending) return duePending.id;

    if (!policyHandbookAcknowledged) return "chk-ack-handbook";
    return null;
  }, [
    bankConfigured,
    dueWindowSlots,
    isDocResolved,
    isPayrollEligible,
    policyHandbookAcknowledged,
    slots,
  ]);

  const [activeFilter, setActiveFilter] = React.useState<FilterTab>("to_complete");
  // Single-item progressive disclosure: only ONE checklist item expanded at a time
  const [expandedItemId, setExpandedItemId] = React.useState<string | null>(() => {
    if (nextUpId && activationSlots.some((s) => s.id === nextUpId)) return nextUpId;
    if (nextUpId === "chk-payroll-bank") return "chk-payroll-bank";
    return activationSlots[0]?.id || null;
  });
  const [upcomingOpen, setUpcomingOpen] = React.useState<boolean>(() =>
    Boolean(
      nextUpId &&
        (dueWindowSlots.some((s) => s.id === nextUpId) || nextUpId === "chk-ack-handbook")
    )
  );
  const [optionalOpen, setOptionalOpen] = React.useState<boolean>(false);
  const [focusedItemId, setFocusedItemId] = React.useState<string | null>(null);
  const [policyMenuOpen, setPolicyMenuOpen] = React.useState(false);
  const [payrollMenuOpen, setPayrollMenuOpen] = React.useState(false);
  const [undoAction, setUndoAction] = React.useState<UndoActionState | null>(null);

  const policyMenuRef = React.useRef<HTMLDivElement>(null);
  const payrollMenuRef = React.useRef<HTMLDivElement>(null);

  React.useEffect(() => {
    if (!policyMenuOpen && !payrollMenuOpen) return;
    const onDown = (e: MouseEvent) => {
      if (
        policyMenuOpen &&
        policyMenuRef.current &&
        !policyMenuRef.current.contains(e.target as Node)
      ) {
        setPolicyMenuOpen(false);
      }
      if (
        payrollMenuOpen &&
        payrollMenuRef.current &&
        !payrollMenuRef.current.contains(e.target as Node)
      ) {
        setPayrollMenuOpen(false);
      }
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        setPolicyMenuOpen(false);
        setPayrollMenuOpen(false);
      }
    };
    document.addEventListener("mousedown", onDown);
    window.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onDown);
      window.removeEventListener("keydown", onKey);
    };
  }, [payrollMenuOpen, policyMenuOpen]);

  // Respond cleanly to jump links from Stage 4 or LivePreviewPanel
  React.useEffect(() => {
    if (!externalFocusedSlotId) return;
    setActiveFilter("all");
    if (externalFocusedSlotId === "chk-payroll-bank") {
      setExpandedItemId("chk-payroll-bank");
      setFocusedItemId("chk-payroll-bank");
      window.setTimeout(() => {
        document
          .getElementById("doc-slot-payroll")
          ?.scrollIntoView({ behavior: "smooth", block: "center" });
      }, 60);
      onClearFocusedSlot?.();
      return;
    }

    if (externalFocusedSlotId === "chk-ack-handbook") {
      setUpcomingOpen(true);
      setExpandedItemId("chk-ack-handbook");
      setFocusedItemId("chk-ack-handbook");
      window.setTimeout(() => {
        document
          .getElementById("stage3-policy-briefing")
          ?.scrollIntoView({ behavior: "smooth", block: "center" });
      }, 60);
      onClearFocusedSlot?.();
      return;
    }

    const targetSpec = slots.find((s) => s.id === externalFocusedSlotId);
    if (targetSpec) {
      if (targetSpec.tier === "due_within_window") setUpcomingOpen(true);
      if (targetSpec.tier === "optional") setOptionalOpen(true);
      setExpandedItemId(targetSpec.id);
      setFocusedItemId(targetSpec.id);
      window.setTimeout(() => {
        document
          .getElementById(`doc-slot-${targetSpec.id}`)
          ?.scrollIntoView({ behavior: "smooth", block: "center" });
      }, 60);
    }
    onClearFocusedSlot?.();
  }, [externalFocusedSlotId, onClearFocusedSlot, slots]);

  // Counts for Filter Tabs
  const resolvedOptionalCount = optionalSlots.filter((s) => isDocResolved(s.id)).length;
  const completedCount = mandatoryStats.resolved + resolvedOptionalCount;
  const toCompleteCount = mandatoryStats.outstanding;
  const allCount = mandatoryStats.total + optionalSlots.length;

  const toggleSingleExpanded = (id: string) => {
    setExpandedItemId((prev) => (prev === id ? null : id));
  };

  // Reversible action wrappers with Inline Undo
  const handleVerifyWithUndo = (slot: DocPolicySlotSpec) => {
    const prevDoc = uploadedDocs[slot.id];
    onVerifyDemo(slot.id);
    if (prevDoc) {
      setUndoAction({
        label: `${slot.label} marked as Verified (Demo).`,
        undo: () => {
          // Restore previous local selection state if verified accidentally
          onRemoveFile(slot.id);
        },
      });
    }
  };

  const handleDeferWithUndo = (slot: DocPolicySlotSpec) => {
    if (!onDefer) return;
    onDefer(slot.id);
    setUndoAction({
      label:
        slot.tier === "optional"
          ? `${slot.label} skipped for now.`
          : `${slot.label} marked to complete later.`,
      undo: () => onRemoveFile(slot.id),
    });
  };

  const handleRemoveWithUndo = (slot: DocPolicySlotSpec) => {
    const hadState = uploadedDocs[slot.id]?.state;
    onRemoveFile(slot.id);
    if (hadState === "Completed Later") {
      setUndoAction({
        label: `${slot.label} returned to Pending.`,
        undo: () => onDefer?.(slot.id),
      });
    } else if (hadState) {
      setUndoAction({
        label: `${slot.label} record removed.`,
        undo: () => setUndoAction(null),
      });
    }
  };

  // Filter visibility logic (zero duplicated items across sections)
  const filterSlotMatch = (slot: DocPolicySlotSpec) => {
    const resolved = isDocResolved(slot.id);
    if (activeFilter === "to_complete") return !resolved;
    if (activeFilter === "completed") return resolved;
    if (activeFilter === "optional") return slot.tier === "optional";
    return true;
  };

  const visibleActivationSlots = activationSlots.filter(filterSlotMatch);
  const showPayrollRow =
    isPayrollEligible &&
    (activeFilter === "all" ||
      (activeFilter === "to_complete" && !bankConfigured) ||
      (activeFilter === "completed" && bankConfigured));

  const visibleDueWindowSlots = dueWindowSlots.filter(filterSlotMatch);
  const showPolicyRow =
    activeFilter === "all" ||
    (activeFilter === "to_complete" && !policyHandbookAcknowledged) ||
    (activeFilter === "completed" && policyHandbookAcknowledged);

  const visibleOptionalSlots =
    activeFilter === "optional"
      ? optionalSlots
      : activeFilter === "completed"
        ? optionalSlots.filter((s) => isDocResolved(s.id))
        : activeFilter === "all"
          ? optionalSlots
          : [];

  // SVG Ring geometry (68x68)
  const ringRadius = 28;
  const ringCircumference = 2 * Math.PI * ringRadius;
  const ringOffset = ringCircumference * (1 - mandatoryStats.pct / 100);

  const policyStatusLabel = policyHandbookAcknowledged
    ? "HR Briefing Recorded"
    : policyDeferredToEmployee
      ? "Deferred to Employee"
      : "Pending";

  const mainChecklistEmpty =
    visibleActivationSlots.length === 0 &&
    !showPayrollRow &&
    visibleDueWindowSlots.length === 0 &&
    !showPolicyRow &&
    visibleOptionalSlots.length === 0;

  return (
    <div className="space-y-4 sm:space-y-5">
      {/* Compact Stage Section Heading */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
        <div className="flex items-start gap-3">
          <div className="h-10 w-10 rounded-xl bg-[#EEF5EA] text-[#0E4D41] flex items-center justify-center shrink-0">
            <FileCheck2 className="h-5 w-5" />
          </div>
          <div>
            <h2 className="text-[17px] font-semibold text-[#203430] leading-snug">
              Documents &amp; Policies
            </h2>
            <p className="text-xs text-[#63716E] mt-0.5">
              Review required documents and policies to get your employee ready for their first day.
            </p>
          </div>
        </div>
        <span className="text-[11px] font-medium text-[#63716E] pl-13 sm:pl-0 shrink-0">
          Local Demo Metadata Only
        </span>
      </div>

      {/* 1. Unified Readiness Summary Card (Circular Progress Ring + 3 Clean Metrics) */}
      <div className="rounded-2xl border border-[#DCE6DA] bg-[#F7FAF5] px-3.5 py-3.5 sm:px-5 sm:py-4 flex flex-col md:flex-row md:items-center justify-between gap-3.5 sm:gap-4">
        <div className="flex items-center gap-3 sm:gap-4 min-w-0">
          <div className="relative h-[68px] w-[68px] shrink-0">
            <svg className="h-[68px] w-[68px] -rotate-90" viewBox="0 0 68 68" aria-hidden="true">
              <circle
                cx="34"
                cy="34"
                r={ringRadius}
                fill="none"
                stroke="#DCE6DF"
                strokeWidth="5.5"
              />
              <circle
                cx="34"
                cy="34"
                r={ringRadius}
                fill="none"
                stroke="#0E4D41"
                strokeWidth="5.5"
                strokeLinecap="round"
                strokeDasharray={ringCircumference}
                strokeDashoffset={ringOffset}
                className="transition-all duration-300"
              />
            </svg>
            <div className="absolute inset-0 flex items-center justify-center">
              <span className="text-[15px] font-bold text-[#0E4D41] tabular-nums">
                {mandatoryStats.pct}%
              </span>
            </div>
          </div>

          <div className="min-w-0">
            <h3 className="text-[15.5px] font-bold text-[#1D302C] leading-snug">
              {mandatoryStats.activationPending > 0
                ? "Activation Readiness"
                : "Mandatory Readiness"}
            </h3>
            <p className="text-[12.5px] text-[#4C605B] mt-0.5 tabular-nums">
              {mandatoryStats.resolved} of {mandatoryStats.total} mandatory requirements resolved
            </p>
            <p className="text-[11px] text-[#63716E] mt-0.5">
              {mandatoryStats.activationPending > 0
                ? `${mandatoryStats.activationPending} pre-activation item pending verification before Day 1.`
                : "Pre-activation gates clear — employee can be activated on start date."}
            </p>
          </div>
        </div>

        <div className="grid grid-cols-3 divide-x divide-[#DCE6DF] border-t md:border-t-0 md:border-l border-[#DCE6DF] pt-3 md:pt-0 md:pl-5 shrink-0 tabular-nums">
          <div className="pr-2.5 sm:pr-4">
            <span className="text-[11px] font-medium text-[#5E706C] block">Completed</span>
            <span className="text-lg font-bold text-[#0E4D41] mt-0.5 block">
              {mandatoryStats.resolved}
            </span>
          </div>
          <div className="px-2.5 sm:px-4">
            <span className="text-[11px] font-medium text-[#5E706C] block">Outstanding</span>
            <span
              className={cn(
                "text-lg font-bold mt-0.5 block",
                mandatoryStats.outstanding > 0 ? "text-[#475569]" : "text-[#0E4D41]"
              )}
            >
              {mandatoryStats.outstanding}
            </span>
          </div>
          <div className="pl-2.5 sm:pl-4">
            <span className="text-[11px] font-medium text-[#5E706C] block">Optional</span>
            <span className="text-lg font-bold text-[#3B4A47] mt-0.5 block">
              {optionalSlots.length}
            </span>
          </div>
        </div>
      </div>

      {/* 2. Clean Interactive Filter Row */}
      <div
        role="tablist"
        aria-label="Filter compliance requirements"
        className="grid grid-cols-2 sm:flex sm:flex-wrap items-center gap-2"
      >
        {(
          [
            { key: "to_complete", label: `To Complete (${toCompleteCount})` },
            { key: "completed", label: `Completed (${completedCount})` },
            { key: "optional", label: `Optional (${optionalSlots.length})` },
            { key: "all", label: `All (${allCount})` },
          ] as const
        ).map((tab) => {
          const isSelected = activeFilter === tab.key;
          return (
            <button
              key={tab.key}
              type="button"
              role="tab"
              aria-selected={isSelected}
              onClick={() => {
                setActiveFilter(tab.key);
                if (tab.key === "optional") setOptionalOpen(true);
                if (tab.key === "completed") setUpcomingOpen(true);
              }}
              className={cn(
                "h-9 px-2.5 sm:px-3.5 rounded-[10px] text-xs font-semibold transition-colors cursor-pointer tabular-nums border text-center",
                isSelected
                  ? "bg-[#0E4D41] border-[#0E4D41] text-white shadow-2xs"
                  : "bg-white border-[#DCE2E0] text-[#4B5855] hover:bg-[#F7F9F8] hover:text-[#203430]"
              )}
            >
              {tab.label}
            </button>
          );
        })}
      </div>

      {/* Inline Undo Feedback Bar for Reversible Stage 3 Actions */}
      {undoAction && (
        <div
          role="status"
          className="rounded-xl border border-[#CFE5C6] bg-[#F4F9F1] px-4 py-2.5 flex items-center justify-between gap-3 text-xs"
        >
          <span className="font-medium text-[#203430]">{undoAction.label}</span>
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => {
                undoAction.undo();
                setUndoAction(null);
              }}
              className="h-7 px-2.5 rounded-lg border border-[#0E4D41] bg-white text-[#0E4D41] font-semibold inline-flex items-center gap-1 cursor-pointer hover:bg-[#E4F2D3]/50"
            >
              <Undo2 className="h-3 w-3" />
              <span>Undo</span>
            </button>
            <button
              type="button"
              onClick={() => setUndoAction(null)}
              aria-label="Dismiss undo notice"
              className="h-7 w-7 rounded-lg text-[#63716E] hover:bg-white inline-flex items-center justify-center cursor-pointer"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </div>
        </div>
      )}

      {/* 3. Prioritized Main Checklist */}
      {mainChecklistEmpty ? (
        <div className="rounded-xl border border-[#CFE5C6] bg-[#F8FCF3] px-5 py-6 text-center space-y-2">
          <CheckCircle2 className="h-6 w-6 text-[#0E4D41] mx-auto" />
          <p className="text-sm font-semibold text-[#203430]">
            {activeFilter === "to_complete"
              ? "All mandatory documents and policies are resolved."
              : "No items match this filter yet."}
          </p>
          <p className="text-xs text-[#63716E]">
            {activeFilter === "to_complete"
              ? "Review completed items or optional records using the tabs above."
              : "Switch back to All or To Complete to view active compliance requirements."}
          </p>
        </div>
      ) : (
        <div className="space-y-3">
          {/* Activation-Blocking Documents */}
          {visibleActivationSlots.map((slot) => (
            <DocumentRequirementCard
              key={slot.id}
              slot={slot}
              doc={uploadedDocs[slot.id]}
              isFocused={focusedItemId === slot.id}
              isNextUp={nextUpId === slot.id}
              expanded={expandedItemId === slot.id}
              onToggleExpand={toggleSingleExpanded}
              onSelectFile={onSelectFile}
              onVerifyDemo={() => handleVerifyWithUndo(slot)}
              onDefer={onDefer ? () => handleDeferWithUndo(slot) : undefined}
              onWaive={onWaive}
              onRemoveFile={() => handleRemoveWithUndo(slot)}
            />
          ))}

          {/* Payroll Disbursement Details Row (Interactive Bank + Tax Setup Shared with Stage 2) */}
          {showPayrollRow && (
            <div
              id="doc-slot-payroll"
              className={cn(
                "rounded-xl border transition-all",
                nextUpId === "chk-payroll-bank" && !bankConfigured
                  ? "border-[#9EC5A8] bg-[#F6FAF2] shadow-[0_1px_6px_-2px_rgba(14,77,65,0.08)]"
                  : bankConfigured
                    ? "border-[#CFE5C6] bg-[#F8FCF3]"
                    : focusedItemId === "chk-payroll-bank"
                      ? "border-[#0E4D41] ring-1 ring-[#35BFA3]/40 bg-[#FAFDF9]"
                      : "border-[#DCE2E0] bg-white"
              )}
            >
              <div className="px-3 py-3 sm:px-4 sm:py-3.5 min-h-[68px] sm:min-h-[72px] flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 sm:gap-3">
                <button
                  type="button"
                  onClick={() => toggleSingleExpanded("chk-payroll-bank")}
                  aria-expanded={expandedItemId === "chk-payroll-bank"}
                  className="flex items-start gap-2.5 sm:gap-3 min-w-0 flex-1 text-left cursor-pointer group"
                >
                  <div
                    className={cn(
                      "h-9 w-9 rounded-[10px] flex items-center justify-center shrink-0 mt-0.5",
                      bankConfigured
                        ? "bg-[#E4F2D3] text-[#0E4D41]"
                        : nextUpId === "chk-payroll-bank"
                          ? "bg-[#E4F2D3] text-[#0E4D41]"
                          : "bg-[#F2F6F4] text-[#0E4D41]"
                    )}
                  >
                    <CreditCard className="h-4.5 w-4.5" />
                  </div>
                  <div className="min-w-0 flex-1 space-y-0.5">
                    <div className="flex items-center gap-1.5 sm:gap-2 flex-wrap">
                      <span className="text-[13.5px] font-semibold text-[#203430] group-hover:text-[#0E4D41] transition-colors">
                        Payroll Disbursement Details
                      </span>
                      {nextUpId === "chk-payroll-bank" && !bankConfigured && (
                        <span className="px-1.5 py-0.5 rounded-[4px] bg-[#E4F2D3]/85 text-[#0E4D41] text-[10.5px] font-bold tracking-tight">
                          Next Up
                        </span>
                      )}
                    </div>
                    <p className="text-[12px] text-[#5F6F6B] line-clamp-1">
                      {bankConfigured
                        ? `${bankName.trim()} · Account ending in ${bankAccount.trim().slice(-4) || "****"} (session-only, synced with Compensation)`
                        : "Add bank institution, account number, and tax ID to clear payroll run hold."}
                    </p>
                    <div className="flex items-center gap-2 text-[11px] pt-0.5">
                      <span
                        className={cn(
                          "font-semibold",
                          bankConfigured ? "text-[#0E4D41]" : "text-[#475569]"
                        )}
                      >
                        {bankConfigured ? "Configured (Session)" : "Pending"}
                      </span>
                      <span aria-hidden="true" className="text-[#CBD4D1]">
                        ·
                      </span>
                      <span className="text-[#63716E]">Required before payroll</span>
                    </div>
                  </div>
                </button>

                <div className="flex items-center justify-between sm:justify-end gap-1.5 shrink-0 pt-2.5 sm:pt-0 border-t border-[#EEF2EF] sm:border-t-0 w-full sm:w-auto">
                  <button
                    type="button"
                    onClick={() => toggleSingleExpanded("chk-payroll-bank")}
                    className={cn(
                      "h-9 px-3.5 rounded-[10px] text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap transition-colors",
                      nextUpId === "chk-payroll-bank" && !bankConfigured
                        ? "bg-[#0E4D41] hover:bg-[#0B3C32] text-white"
                        : "border border-[#DCE2E0] bg-white hover:bg-[#F7F9F8] text-[#203430]"
                    )}
                  >
                    <span>{bankConfigured ? "Review Details" : "Add Details"}</span>
                  </button>

                  <div className="flex items-center gap-1.5 shrink-0">
                    {onUpdateBankField && (bankName.trim() || bankAccount.trim() || taxId.trim()) && (
                      <div ref={payrollMenuRef} className="relative">
                        <button
                          type="button"
                          onClick={() => setPayrollMenuOpen((v) => !v)}
                          aria-label="More actions for Payroll Disbursement Details"
                          aria-expanded={payrollMenuOpen}
                          className="h-9 w-9 rounded-[10px] border border-[#DCE2E0] bg-white hover:bg-[#F7F9F8] text-[#5F6F6B] inline-flex items-center justify-center cursor-pointer"
                        >
                          <MoreHorizontal className="h-4 w-4" />
                        </button>
                        {payrollMenuOpen && (
                          <div
                            role="menu"
                            className="absolute right-0 top-10 z-30 w-48 rounded-xl border border-[#DCE2E0] bg-white shadow-lg p-1.5 text-xs"
                          >
                            <button
                              type="button"
                              role="menuitem"
                              onClick={() => {
                                setPayrollMenuOpen(false);
                                const prev = { bankName, bankAccount, taxId };
                                onUpdateBankField("bankName", "");
                                onUpdateBankField("bankAccount", "");
                                onUpdateBankField("taxId", "");
                                setUndoAction({
                                  label: "Session bank and tax fields cleared.",
                                  undo: () => {
                                    onUpdateBankField("bankName", prev.bankName);
                                    onUpdateBankField("bankAccount", prev.bankAccount);
                                    onUpdateBankField("taxId", prev.taxId);
                                  },
                                });
                              }}
                              className="w-full px-3 py-2 rounded-lg text-left text-[#475569] hover:bg-[#F1F5F9] hover:text-[#203430] font-medium flex items-center gap-2 cursor-pointer"
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                              <span>Clear Bank Details</span>
                            </button>
                          </div>
                        )}
                      </div>
                    )}

                    <button
                      type="button"
                      onClick={() => toggleSingleExpanded("chk-payroll-bank")}
                      aria-expanded={expandedItemId === "chk-payroll-bank"}
                      aria-label={
                        expandedItemId === "chk-payroll-bank"
                          ? "Collapse Payroll Disbursement Details"
                          : "Expand Payroll Disbursement Details"
                      }
                      className="h-9 w-9 rounded-[10px] border border-[#DCE2E0] bg-white hover:bg-[#F7F9F8] text-[#5F6F6B] inline-flex items-center justify-center cursor-pointer"
                    >
                      {expandedItemId === "chk-payroll-bank" ? (
                        <ChevronUp className="h-4 w-4" />
                      ) : (
                        <ChevronDown className="h-4 w-4" />
                      )}
                    </button>
                  </div>
                </div>
              </div>

              {expandedItemId === "chk-payroll-bank" && onUpdateBankField && (
                <div className="px-3 pb-3.5 pt-3 sm:px-4 sm:pb-4 border-t border-[#E6ECE9] bg-white/80 rounded-b-xl space-y-3">
                  <p className="text-[11.5px] text-[#5F6F6B]">
                    Entries stay in this browser session only and are masked on submission — never saved in local drafts.
                  </p>
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                    <div className="space-y-1">
                      <label
                        htmlFor="stage3-bankName"
                        className="text-xs font-semibold text-[#203430] block"
                      >
                        Bank Institution
                      </label>
                      <input
                        id="stage3-bankName"
                        type="text"
                        value={bankName}
                        onChange={(e) => onUpdateBankField("bankName", e.target.value)}
                        placeholder="e.g. First National Bank"
                        className="w-full h-10 px-3 rounded-[10px] border border-[#DCE2E0] bg-white text-xs text-[#203430] outline-none focus:border-[#0E4D41]"
                      />
                    </div>
                    <div className="space-y-1">
                      <label
                        htmlFor="stage3-bankAccount"
                        className="text-xs font-semibold text-[#203430] block"
                      >
                        Account Number
                      </label>
                      <input
                        id="stage3-bankAccount"
                        type="text"
                        value={bankAccount}
                        onChange={(e) => onUpdateBankField("bankAccount", e.target.value)}
                        placeholder="Digits only (session-only)"
                        className="w-full h-10 px-3 rounded-[10px] border border-[#DCE2E0] bg-white text-xs text-[#203430] tabular-nums outline-none focus:border-[#0E4D41]"
                      />
                    </div>
                    <div className="space-y-1">
                      <label
                        htmlFor="stage3-taxId"
                        className="text-xs font-semibold text-[#203430] block"
                      >
                        Tax / SSN ID
                      </label>
                      <input
                        id="stage3-taxId"
                        type="text"
                        value={taxId}
                        onChange={(e) => onUpdateBankField("taxId", e.target.value)}
                        placeholder="Masked on submission"
                        className="w-full h-10 px-3 rounded-[10px] border border-[#DCE2E0] bg-white text-xs text-[#203430] tabular-nums outline-none focus:border-[#0E4D41]"
                      />
                    </div>
                  </div>
                </div>
              )}
            </div>
          )}

          {/* 4. Collapsible Upcoming Requirements Group (Due within 7 days — never duplicated) */}
          {(visibleDueWindowSlots.length > 0 || showPolicyRow) && (
            <section
              aria-label="Upcoming Requirements"
              className="rounded-xl border border-[#DCE2E0] bg-white overflow-hidden"
            >
              <button
                type="button"
                onClick={() => setUpcomingOpen((v) => !v)}
                aria-expanded={upcomingOpen}
                className="w-full px-3.5 py-3 sm:px-4 flex items-center justify-between gap-3 bg-[#FAFBFB] hover:bg-[#F5F8F6] transition-colors cursor-pointer text-left"
              >
                <div className="flex items-center gap-2.5 min-w-0">
                  <span className="h-7 w-7 rounded-lg bg-[#EFF4F1] text-[#0E4D41] flex items-center justify-center shrink-0">
                    <CalendarClock className="h-4 w-4" />
                  </span>
                  <div className="min-w-0">
                    <span className="text-[13px] font-bold text-[#203430] block">
                      Upcoming Requirements ({visibleDueWindowSlots.length + (showPolicyRow ? 1 : 0)})
                    </span>
                    <span className="text-[11px] text-[#63716E] block">
                      Due within 7 days of joining · Pre-boarding &amp; orientation packet
                    </span>
                  </div>
                </div>
                {upcomingOpen ? (
                  <ChevronUp className="h-4 w-4 text-[#63716E] shrink-0" />
                ) : (
                  <ChevronDown className="h-4 w-4 text-[#63716E] shrink-0" />
                )}
              </button>

              {upcomingOpen && (
                <div className="p-3 sm:p-3.5 space-y-2.5 sm:space-y-3 border-t border-[#EBECEB]">
                  {visibleDueWindowSlots.map((slot) => (
                    <DocumentRequirementCard
                      key={slot.id}
                      slot={slot}
                      doc={uploadedDocs[slot.id]}
                      isFocused={focusedItemId === slot.id}
                      isNextUp={nextUpId === slot.id}
                      expanded={expandedItemId === slot.id}
                      onToggleExpand={toggleSingleExpanded}
                      onSelectFile={onSelectFile}
                      onVerifyDemo={() => handleVerifyWithUndo(slot)}
                      onDefer={onDefer ? () => handleDeferWithUndo(slot) : undefined}
                      onWaive={onWaive}
                      onRemoveFile={() => handleRemoveWithUndo(slot)}
                    />
                  ))}

                  {/* Company Policy & Privacy Briefing Unified Row */}
                  {showPolicyRow && (
                    <div
                      id="stage3-policy-briefing"
                      className={cn(
                        "rounded-xl border transition-all",
                        nextUpId === "chk-ack-handbook" && !policyHandbookAcknowledged
                          ? "border-[#9EC5A8] bg-[#F6FAF2] shadow-[0_1px_6px_-2px_rgba(14,77,65,0.08)]"
                          : policyHandbookAcknowledged
                            ? "border-[#CFE5C6] bg-[#F8FCF3]"
                            : focusedItemId === "chk-ack-handbook"
                              ? "border-[#0E4D41] ring-1 ring-[#35BFA3]/40 bg-[#FAFDF9]"
                              : "border-[#DCE2E0] bg-white"
                      )}
                    >
                      <div className="px-3 py-3 sm:px-4 sm:py-3.5 min-h-[68px] sm:min-h-[72px] flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 sm:gap-3">
                        <button
                          type="button"
                          onClick={() => toggleSingleExpanded("chk-ack-handbook")}
                          aria-expanded={expandedItemId === "chk-ack-handbook"}
                          className="flex items-start gap-2.5 sm:gap-3 min-w-0 flex-1 text-left cursor-pointer group"
                        >
                          <div
                            className={cn(
                              "h-9 w-9 rounded-[10px] flex items-center justify-center shrink-0 mt-0.5",
                              policyHandbookAcknowledged
                                ? "bg-[#E4F2D3] text-[#0E4D41]"
                                : "bg-[#F2F6F4] text-[#0E4D41]"
                            )}
                          >
                            <ShieldCheck className="h-4.5 w-4.5" />
                          </div>
                          <div className="min-w-0 flex-1 space-y-0.5">
                            <div className="flex items-center gap-1.5 sm:gap-2 flex-wrap">
                              <span className="text-[13.5px] font-semibold text-[#203430] group-hover:text-[#0E4D41] transition-colors">
                                Company Policy &amp; Privacy Briefing
                              </span>
                              {nextUpId === "chk-ack-handbook" && !policyHandbookAcknowledged && (
                                <span className="px-1.5 py-0.5 rounded-[4px] bg-[#E4F2D3]/85 text-[#0E4D41] text-[10.5px] font-bold tracking-tight">
                                  Next Up
                                </span>
                              )}
                            </div>
                            <p className="text-[12px] text-[#5F6F6B] line-clamp-1">
                              Code of Conduct, Data Privacy Notice, and IT Acceptable Use orientation.
                            </p>
                            <div className="flex items-center gap-2 text-[11px] pt-0.5">
                              <span
                                className={cn(
                                  "font-semibold",
                                  policyHandbookAcknowledged
                                    ? "text-[#0E4D41]"
                                    : policyDeferredToEmployee
                                      ? "text-[#63716E]"
                                      : "text-[#475569]"
                                )}
                              >
                                {policyStatusLabel}
                              </span>
                              <span aria-hidden="true" className="text-[#CBD4D1]">
                                ·
                              </span>
                              <span className="text-[#63716E]">
                                Due within 7 days · Employee signs separately
                              </span>
                            </div>
                          </div>
                        </button>

                        <div className="flex items-center justify-between sm:justify-end gap-1.5 shrink-0 pt-2.5 sm:pt-0 border-t border-[#EEF2EF] sm:border-t-0 w-full sm:w-auto">
                          <button
                            type="button"
                            onClick={() => onOpenPolicyModal?.()}
                            className={cn(
                              "h-9 px-3.5 rounded-[10px] text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap transition-colors",
                              nextUpId === "chk-ack-handbook" && !policyHandbookAcknowledged
                                ? "bg-[#0E4D41] hover:bg-[#0B3C32] text-white"
                                : "border border-[#DCE2E0] bg-white hover:bg-[#F7F9F8] text-[#203430]"
                            )}
                          >
                            <Eye className="h-3.5 w-3.5 shrink-0" />
                            <span>Review Policy</span>
                          </button>

                          <div className="flex items-center gap-1.5 shrink-0">
                            {onUpdatePolicyState && (
                              <div ref={policyMenuRef} className="relative">
                                <button
                                  type="button"
                                  onClick={() => setPolicyMenuOpen((v) => !v)}
                                  aria-label="More actions for Company Policy & Privacy Briefing"
                                  aria-expanded={policyMenuOpen}
                                  className="h-9 w-9 rounded-[10px] border border-[#DCE2E0] bg-white hover:bg-[#F7F9F8] text-[#5F6F6B] inline-flex items-center justify-center cursor-pointer"
                                >
                                  <MoreHorizontal className="h-4 w-4" />
                                </button>

                                {policyMenuOpen && (
                                  <div
                                    role="menu"
                                    className="absolute right-0 top-10 z-30 w-52 rounded-xl border border-[#DCE2E0] bg-white shadow-lg p-1.5 text-xs space-y-0.5"
                                  >
                                    {!policyHandbookAcknowledged && (
                                      <button
                                        type="button"
                                        role="menuitem"
                                        onClick={() => {
                                          setPolicyMenuOpen(false);
                                          const prev = {
                                            acknowledged: policyHandbookAcknowledged,
                                            deferred: policyDeferredToEmployee,
                                          };
                                          onUpdatePolicyState({ acknowledged: true, deferred: false });
                                          setUndoAction({
                                            label: "HR Policy Briefing recorded.",
                                            undo: () => onUpdatePolicyState(prev),
                                          });
                                        }}
                                        className="w-full px-3 py-2 rounded-lg text-left text-[#203430] hover:bg-[#F4F8F6] font-medium flex items-center gap-2 cursor-pointer"
                                      >
                                        <CheckCircle2 className="h-3.5 w-3.5 text-[#0E4D41]" />
                                        <span>Record HR Briefing</span>
                                      </button>
                                    )}

                                    {!policyDeferredToEmployee && (
                                      <button
                                        type="button"
                                        role="menuitem"
                                        onClick={() => {
                                          setPolicyMenuOpen(false);
                                          const prev = {
                                            acknowledged: policyHandbookAcknowledged,
                                            deferred: policyDeferredToEmployee,
                                          };
                                          onUpdatePolicyState({ acknowledged: false, deferred: true });
                                          setUndoAction({
                                            label: "Policy acknowledgement deferred to employee self-service.",
                                            undo: () => onUpdatePolicyState(prev),
                                          });
                                        }}
                                        className="w-full px-3 py-2 rounded-lg text-left text-[#203430] hover:bg-[#F4F8F6] font-medium flex items-center gap-2 cursor-pointer"
                                      >
                                        <Clock className="h-3.5 w-3.5 text-[#5F6F6B]" />
                                        <span>Defer to Employee</span>
                                      </button>
                                    )}

                                    {(policyHandbookAcknowledged || policyDeferredToEmployee) && (
                                      <button
                                        type="button"
                                        role="menuitem"
                                        onClick={() => {
                                          setPolicyMenuOpen(false);
                                          const prev = {
                                            acknowledged: policyHandbookAcknowledged,
                                            deferred: policyDeferredToEmployee,
                                          };
                                          onUpdatePolicyState({ acknowledged: false, deferred: false });
                                          setUndoAction({
                                            label: "Policy briefing status reset to Pending.",
                                            undo: () => onUpdatePolicyState(prev),
                                          });
                                        }}
                                        className="w-full px-3 py-2 rounded-lg text-left text-[#475569] hover:bg-[#F1F5F9] hover:text-[#203430] font-medium flex items-center gap-2 cursor-pointer"
                                      >
                                        <Trash2 className="h-3.5 w-3.5" />
                                        <span>Clear Status</span>
                                      </button>
                                    )}
                                  </div>
                                )}
                              </div>
                            )}

                            <button
                              type="button"
                              onClick={() => toggleSingleExpanded("chk-ack-handbook")}
                              aria-expanded={expandedItemId === "chk-ack-handbook"}
                              aria-label={
                                expandedItemId === "chk-ack-handbook"
                                  ? "Collapse Company Policy & Privacy Briefing"
                                  : "Expand Company Policy & Privacy Briefing"
                              }
                              className="h-9 w-9 rounded-[10px] border border-[#DCE2E0] bg-white hover:bg-[#F7F9F8] text-[#5F6F6B] inline-flex items-center justify-center cursor-pointer"
                            >
                              {expandedItemId === "chk-ack-handbook" ? (
                                <ChevronUp className="h-4 w-4" />
                              ) : (
                                <ChevronDown className="h-4 w-4" />
                              )}
                            </button>
                          </div>
                        </div>
                      </div>

                      {expandedItemId === "chk-ack-handbook" && (
                        <div className="px-3 pb-3.5 pt-3 sm:px-4 sm:pb-4 border-t border-[#E6ECE9] bg-white/80 rounded-b-xl flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                          <p className="text-[11.5px] text-[#5F6F6B] leading-relaxed">
                            HR cannot sign policies on an employee&apos;s behalf. Record that HR completed the orientation briefing here; the employee completes legal e-signature separately.
                          </p>
                          {onUpdatePolicyState && (
                            <div className="flex flex-wrap items-center gap-2 shrink-0">
                              {!policyHandbookAcknowledged && (
                                <button
                                  type="button"
                                  onClick={() =>
                                    onUpdatePolicyState({ acknowledged: true, deferred: false })
                                  }
                                  className="h-8 px-3 rounded-lg bg-[#0E4D41] hover:bg-[#0B3C32] text-white text-xs font-semibold cursor-pointer"
                                >
                                  Record HR Briefing
                                </button>
                              )}
                              {!policyDeferredToEmployee && !policyHandbookAcknowledged && (
                                <button
                                  type="button"
                                  onClick={() =>
                                    onUpdatePolicyState({ acknowledged: false, deferred: true })
                                  }
                                  className="h-8 px-3 rounded-lg border border-[#DCE2E0] bg-white hover:bg-[#F7F9F8] text-xs font-medium text-[#4B5855] cursor-pointer"
                                >
                                  Defer to Employee
                                </button>
                              )}
                            </div>
                          )}
                        </div>
                      )}
                    </div>
                  )}
                </div>
              )}
            </section>
          )}

          {/* 5. Collapsible Optional Supporting Documents Group */}
          {visibleOptionalSlots.length > 0 && (
            <section
              aria-label="Optional Supporting Documents"
              className="rounded-xl border border-[#EBECEB] bg-[#FAFBFB]/75 overflow-hidden"
            >
              <button
                type="button"
                onClick={() => setOptionalOpen((v) => !v)}
                aria-expanded={optionalOpen}
                className="w-full px-3.5 py-3 sm:px-4 flex items-center justify-between gap-3 hover:bg-[#F5F7F6] transition-colors cursor-pointer text-left"
              >
                <div className="flex items-center gap-2.5 min-w-0">
                  <span className="h-7 w-7 rounded-lg bg-[#F0F2F1] text-[#5F6F6B] flex items-center justify-center shrink-0">
                    <FolderOpen className="h-4 w-4" />
                  </span>
                  <div className="min-w-0">
                    <span className="text-[13px] font-semibold text-[#3B4A47] block">
                      Optional Supporting Documents ({visibleOptionalSlots.length})
                    </span>
                    <span className="text-[11px] text-[#63716E] block">
                      Excluded from mandatory activation readiness
                    </span>
                  </div>
                </div>
                {optionalOpen ? (
                  <ChevronUp className="h-4 w-4 text-[#63716E] shrink-0" />
                ) : (
                  <ChevronDown className="h-4 w-4 text-[#63716E] shrink-0" />
                )}
              </button>

              {optionalOpen && (
                <div className="p-3 sm:p-3.5 space-y-2.5 border-t border-[#EBECEB] bg-white">
                  {visibleOptionalSlots.map((slot) => (
                    <DocumentRequirementCard
                      key={slot.id}
                      slot={slot}
                      doc={uploadedDocs[slot.id]}
                      isFocused={focusedItemId === slot.id}
                      isNextUp={false}
                      expanded={expandedItemId === slot.id}
                      onToggleExpand={toggleSingleExpanded}
                      onSelectFile={onSelectFile}
                      onVerifyDemo={() => handleVerifyWithUndo(slot)}
                      onDefer={onDefer ? () => handleDeferWithUndo(slot) : undefined}
                      onWaive={onWaive}
                      onRemoveFile={() => handleRemoveWithUndo(slot)}
                    />
                  ))}
                </div>
              )}
            </section>
          )}
        </div>
      )}
    </div>
  );
}
