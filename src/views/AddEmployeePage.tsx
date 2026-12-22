import * as React from "react";
import { Navigate, useNavigate, useSearchParams } from "react-router-dom";
import {
  ArrowLeft,
  ArrowRight,
  Briefcase,
  Check,
  FlaskConical,
  FolderOpen,
  Layers,
  Loader2,
  MoreHorizontal,
  RotateCcw,
  Save,
  Send,
  Sparkles,
  Zap,
} from "lucide-react";
import { AppLayout } from "../components/layout/AppLayout";
import { useAuth } from "../context/AuthContext";
import { SYNTHETIC_DATA_NOTICE, useFeatureFlags } from "../lib/featureFlags";
import { useOnboardingForm, type FullSetupStage, type OnboardingMode } from "../hooks/useOnboardingForm";
import { LegacyAddEmployeeWizard } from "./LegacyAddEmployeeWizard";
import { QuickAddForm } from "../components/onboarding/QuickAddForm";
import { FullSetupForm } from "../components/onboarding/FullSetupForm";
import { InviteEmployeeForm } from "../components/onboarding/InviteEmployeeForm";
import { LivePreviewPanel } from "../components/onboarding/LivePreviewPanel";
import { OnboardingStepper } from "../components/onboarding/OnboardingStepper";
import { DraftRecoveryBanner } from "../components/onboarding/DraftRecoveryBanner";
import { DraftManagerDrawer } from "../components/onboarding/DraftManagerDrawer";
import { CandidateImporterModal } from "../components/onboarding/CandidateImporterModal";
import { ValidationSummaryBanner } from "../components/onboarding/ValidationSummaryBanner";
import { OnboardingConfirmationView } from "../components/onboarding/OnboardingConfirmationView";
import { ONBOARDING_TEMPLATES } from "../lib/onboardingPresets";
import { TeamHubSelect, type TeamHubSelectOption } from "../components/ui/TeamHubSelect";
import { cn } from "@/src/lib/utils";
import { LiveAddEmployeeView } from "./people/LiveAddEmployeeView";

export default function AddEmployeePage() {
  const { isApiMode } = useAuth();
  if (isApiMode) return <LiveAddEmployeeView />;
  return <DemoAddEmployeePage />;
}

const FULL_SETUP_STAGE_META: Record<
  FullSetupStage,
  { title: string; subtitle: string; stepSubtitle: string }
> = {
  1: {
    title: "Profile & Placement",
    subtitle: "Core identity, role assignment, reporting line, and planned start date.",
    stepSubtitle: "Identity, role & start date",
  },
  2: {
    title: "Compensation & Benefits",
    subtitle: "Select a pay structure, set starting base compensation, allowances, and benefits.",
    stepSubtitle: "Structure, pay & perks",
  },
  3: {
    title: "Documents & Policies",
    subtitle: "Work through required items in order. Eligible items can be deferred or waived by HR.",
    stepSubtitle: "Compliance & policies",
  },
  4: {
    title: "Review & Confirm",
    subtitle: "Verify identity, compensation formula, and pre-start requirements before adding.",
    stepSubtitle: "Verify & add employee",
  },
};

function DemoAddEmployeePage() {
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const { user, canManage } = useAuth();
  const flags = useFeatureFlags();
  const canCreateEmployee = canManage("employees");

  const initialLegacyMode = searchParams.get("legacy") === "true";
  const [useLegacyForm, setUseLegacyForm] = React.useState(initialLegacyMode);

  const [showDraftDrawer, setShowDraftDrawer] = React.useState(false);
  const [showCandidateModal, setShowCandidateModal] = React.useState(false);
  const [showLeaveModal, setShowLeaveModal] = React.useState(false);
  const [showOverflowMenu, setShowOverflowMenu] = React.useState(false);
  const [statusToast, setStatusToast] = React.useState<string | null>(null);
  const overflowRef = React.useRef<HTMLDivElement>(null);

  const showToast = React.useCallback((message: string) => {
    setStatusToast(message);
  }, []);

  React.useEffect(() => {
    if (!statusToast) return;
    const t = window.setTimeout(() => setStatusToast(null), 2800);
    return () => window.clearTimeout(t);
  }, [statusToast]);

  React.useEffect(() => {
    if (!showLeaveModal) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setShowLeaveModal(false);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [showLeaveModal]);

  const workspaceContainerRef = React.useRef<HTMLDivElement>(null);
  const stageHeadingRef = React.useRef<HTMLHeadingElement>(null);
  const [isCompactWorkspace, setIsCompactWorkspace] = React.useState(false);

  // ResizeObserver adaptive layout (wide >= 920px vs compact < 920px)
  React.useEffect(() => {
    const el = workspaceContainerRef.current;
    if (!el || typeof ResizeObserver === "undefined") return;
    const check = () => {
      setIsCompactWorkspace(el.getBoundingClientRect().width < 920);
    };
    check();
    const ro = new ResizeObserver(check);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  React.useEffect(() => {
    if (!showOverflowMenu) return;
    const onDown = (e: MouseEvent) => {
      if (overflowRef.current && !overflowRef.current.contains(e.target as Node)) {
        setShowOverflowMenu(false);
      }
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setShowOverflowMenu(false);
    };
    document.addEventListener("mousedown", onDown);
    window.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onDown);
      window.removeEventListener("keydown", onKey);
    };
  }, [showOverflowMenu]);

  const queryMode = searchParams.get("mode");
  const initialMode: OnboardingMode | null =
    queryMode === "invite" || queryMode === "full_setup" || queryMode === "quick_add"
      ? queryMode
      : null;

  const onboarding = useOnboardingForm({
    ownerUserId: user?.roleId || "hr_manager",
    actorName: user?.name || "Olivia Mason",
    actorRole: user?.roleLabel || "HR Manager",
    initialMode,
    initialDraftId: searchParams.get("draftId"),
    initialLegacyEmpDraftId: searchParams.get("id"),
    initialCandidateId: searchParams.get("candidateId"),
  });

  // Fallback away from Invite mode if feature flag is disabled
  React.useEffect(() => {
    if (onboarding.mode === "invite" && !flags.selfServiceInvites) {
      onboarding.setMode("quick_add");
    }
  }, [flags.selfServiceInvites, onboarding.mode, onboarding.setMode]);

  const templateOptions = React.useMemo<TeamHubSelectOption[]>(
    () => [
      {
        value: "",
        label: "Smart Role Defaults",
        subtitle: "Automatically matches department & role",
      },
      ...ONBOARDING_TEMPLATES.map((t) => ({
        value: t.id,
        label: t.name,
        subtitle: `${t.employmentType} · ${t.workModel}`,
      })),
    ],
    []
  );

  const stepperStages = React.useMemo(
    () =>
      ([1, 2, 3, 4] as const).map((id) => ({
        id,
        title: FULL_SETUP_STAGE_META[id].title,
        subtitle: FULL_SETUP_STAGE_META[id].stepSubtitle,
        status: onboarding.stageStatus[id],
      })),
    [onboarding.stageStatus]
  );

  const [returnToReview, setReturnToReview] = React.useState(false);

  const navigateStage = React.useCallback(
    (nextStage: FullSetupStage) => {
      if (nextStage === 4) {
        setReturnToReview(false);
      }
      onboarding.setFullSetupPart(nextStage);
      window.requestAnimationFrame(() => {
        workspaceContainerRef.current?.scrollIntoView({ behavior: "smooth", block: "start" });
        stageHeadingRef.current?.focus({ preventScroll: true });
      });
    },
    [onboarding]
  );

  const editFromReview = React.useCallback(
    (targetStage: FullSetupStage) => {
      setReturnToReview(true);
      onboarding.setFullSetupPart(targetStage);
      window.requestAnimationFrame(() => {
        workspaceContainerRef.current?.scrollIntoView({ behavior: "smooth", block: "start" });
        stageHeadingRef.current?.focus({ preventScroll: true });
      });
    },
    [onboarding]
  );

  const jumpFromReviewToDocSlot = React.useCallback(
    (slotId: string) => {
      setReturnToReview(true);
      onboarding.jumpToDocSlot(slotId);
    },
    [onboarding]
  );

  const focusElementSafely = React.useCallback((containerOrControl: HTMLElement | null) => {
    if (!containerOrControl) return;
    containerOrControl.scrollIntoView({ behavior: "smooth", block: "center" });
    const focusable = containerOrControl.matches(
      "input, select, textarea, button, [tabindex]:not([tabindex='-1'])"
    )
      ? containerOrControl
      : containerOrControl.querySelector<HTMLElement>(
          "input, select, textarea, button, [tabindex]:not([tabindex='-1'])"
        ) || containerOrControl;
    if (typeof focusable.focus === "function") {
      focusable.focus({ preventScroll: true });
    }
    focusable.classList.add("ring-2", "ring-[#35BFA3]", "ring-offset-1");
    window.setTimeout(() => {
      focusable.classList.remove("ring-2", "ring-[#35BFA3]", "ring-offset-1");
    }, 1100);
  }, []);

  const focusField = React.useCallback(
    (fieldKey: string) => {
      const s3DocSlots = new Set([
        "chk-payroll-bank",
        "chk-ack-handbook",
        "id",
        "contract",
        "offer",
        "cv",
      ]);
      if (onboarding.mode === "full_setup" && s3DocSlots.has(fieldKey)) {
        onboarding.jumpToDocSlot(fieldKey);
        return;
      }

      const target =
        document.getElementById(`field-${fieldKey}`) ||
        document.querySelector<HTMLElement>(`#field-${fieldKey} button, #field-${fieldKey} input`);
      if (target) {
        focusElementSafely(target);
        return;
      }
      if (onboarding.mode === "full_setup") {
        const s2Fields = new Set([
          "salaryAmount",
          "salaryOverrideJustification",
          "payStructureId",
          "bankName",
          "bankAccount",
          "taxId",
        ]);
        const targetStage: FullSetupStage = s2Fields.has(fieldKey) ? 2 : 1;
        onboarding.setFullSetupPart(targetStage);
        window.setTimeout(() => {
          const delayed =
            document.getElementById(`field-${fieldKey}`) ||
            document.querySelector<HTMLElement>(
              `#field-${fieldKey} button, #field-${fieldKey} input`
            );
          focusElementSafely(delayed);
        }, 80);
      }
    },
    [focusElementSafely, onboarding]
  );

  const handleBackNavigation = () => {
    if (
      !onboarding.committedResult &&
      (onboarding.isDirty || onboarding.hasSensitiveSessionOnlyData)
    ) {
      setShowLeaveModal(true);
      return;
    }
    navigate("/employees");
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const res = await onboarding.submitOnboarding();
    if (!res.ok && res.errors && res.errors.length > 0) {
      focusField(res.errors[0].field);
    }
  };

  if (!canCreateEmployee) {
    return <Navigate to="/employees" replace />;
  }

  const isStage4 = onboarding.mode === "full_setup" && onboarding.fullSetupPart === 4;

  const stageHeaderTitle =
    onboarding.mode === "quick_add"
      ? "Employee essentials"
      : onboarding.mode === "invite"
        ? "Invite Employee"
        : isStage4
          ? "Add Employee"
          : FULL_SETUP_STAGE_META[onboarding.fullSetupPart].title;

  const stageHeaderSubtitle =
    onboarding.mode === "quick_add"
      ? `Set up your new team member with essential details · Cycle: ${onboarding.operationalDates.cycleLabel}`
      : onboarding.mode === "invite"
        ? `Prepare a self-service invitation preview · Cycle: ${onboarding.operationalDates.cycleLabel}`
        : isStage4
          ? `Final pre-submission review · Cycle: ${onboarding.operationalDates.cycleLabel}`
          : FULL_SETUP_STAGE_META[onboarding.fullSetupPart].subtitle;

  const stageSubmitBlocked =
    onboarding.isSubmitting ||
    (isStage4 && onboarding.validation.errors.length > 0);

  const modeCards: Array<{
    id: OnboardingMode;
    title: string;
    subtitle: string;
    icon: React.ComponentType<{ className?: string }>;
  }> = [
    {
      id: "quick_add",
      title: "Quick Add",
      subtitle: "Essentials only",
      icon: Zap,
    },
    {
      id: "full_setup",
      title: "Full Setup",
      subtitle: "Guided 4-stage flow",
      icon: Layers,
    },
    ...(flags.selfServiceInvites
      ? [
          {
            id: "invite" as const,
            title: "Invite Employee",
            subtitle: "Self-service preview",
            icon: Send,
          },
        ]
      : []),
  ];

  const showSmartRoleDefaults =
    onboarding.mode === "quick_add" ||
    (onboarding.mode === "full_setup" && onboarding.fullSetupPart <= 2);

  return (
    <AppLayout
      title="Add Employee"
      breadcrumbs={[
        { label: "Dashboard", href: "/" },
        { label: "Employees", href: "/employees" },
        { label: "Add Employee" },
      ]}
    >
      <div
        ref={workspaceContainerRef}
        className="space-y-3 sm:space-y-4 pb-2 sm:pb-14 lg:pb-8 max-w-[1440px] mx-auto scroll-mt-20"
      >
        {useLegacyForm && flags.legacyOnboardingFallback ? (
          <LegacyAddEmployeeWizard onSwitchToModern={() => setUseLegacyForm(false)} />
        ) : onboarding.committedResult ? (
          <OnboardingConfirmationView
            result={onboarding.committedResult}
            onOpenProfile={(empId, focus) =>
              navigate(
                focus && focus !== "profile"
                  ? `/employees/${empId}?focus=${focus}`
                  : `/employees/${empId}`
              )
            }
            onAddAnother={() => {
              onboarding.startFresh();
              showToast("Started a clean onboarding form.");
            }}
            onReuseConfig={(cfg) => {
              onboarding.reuseConfiguration(cfg);
              showToast("Department & pay structure reused — personal fields kept blank.");
            }}
            onBackToEmployees={() => navigate("/employees")}
            onContinueSetup={(contDraftId) => {
              const target = onboarding.drafts.find((d) => d.draftId === contDraftId);
              if (target) {
                onboarding.resumeDraft(target);
              }
            }}
          />
        ) : (
          <>
            {/* 1. Workspace Heading & Consistent Top-Right Toolbar */}
            <div className="flex flex-col md:flex-row md:items-center justify-between gap-2.5 sm:gap-3">
              <div className="flex items-start gap-2.5 sm:gap-3 min-w-0">
                <button
                  type="button"
                  onClick={handleBackNavigation}
                  aria-label="Back to employees"
                  className="h-9 w-9 mt-0.5 rounded-[10px] border border-[#DCE2E0] bg-white hover:bg-[#F7F9F8] text-[#203430] flex items-center justify-center shrink-0 cursor-pointer transition-colors"
                >
                  <ArrowLeft className="h-4 w-4" />
                </button>
                <div className="min-w-0">
                  <div className="flex items-center gap-2 sm:gap-2.5 flex-wrap">
                    <h1
                      ref={stageHeadingRef}
                      tabIndex={-1}
                      className="font-display text-[19.5px] sm:text-[23px] font-bold text-[#203430] tracking-tight leading-tight outline-none"
                    >
                      {stageHeaderTitle}
                    </h1>
                    {onboarding.saveStatus === "saving" && (
                      <span className="text-[11.5px] font-medium text-[#63716E]">
                        Saving locally...
                      </span>
                    )}
                    {onboarding.saveStatus === "saved" && onboarding.lastSavedAt && (
                      <span className="inline-flex items-center gap-1 rounded-md bg-[#EAF3E3] border border-[#D4E6C8] px-2 py-0.5 text-[11px] font-semibold text-[#0E4D41]">
                        <Check className="h-3 w-3 text-[#0E4D41]" />
                        Saved locally
                      </span>
                    )}
                    {onboarding.saveStatus === "error" && (
                      <span className="text-[11.5px] font-medium text-[#475569]">
                        Save failed
                      </span>
                    )}
                  </div>
                  <p className="text-[12.5px] sm:text-[13px] text-[#63716E] mt-0.5 leading-snug">
                    {stageHeaderSubtitle}
                  </p>
                </div>
              </div>

              {/* Consistent Top-Right Action Toolbar */}
              <div className="flex items-center gap-2 w-full md:w-auto shrink-0">
                <button
                  type="button"
                  onClick={() => setShowCandidateModal(true)}
                  className="flex-1 sm:flex-initial h-10 sm:h-9 px-2.5 sm:px-3.5 rounded-[10px] border border-[#0E4D41]/45 bg-[#EFF6E9] hover:bg-[#E4F2D3] text-[#0E4D41] text-xs font-semibold inline-flex items-center justify-center gap-1.5 cursor-pointer whitespace-nowrap transition-colors"
                >
                  <Briefcase className="h-3.5 w-3.5 shrink-0" />
                  <span>Import Hired Candidate</span>
                </button>

                <button
                  type="button"
                  onClick={() => setShowDraftDrawer(true)}
                  className="h-10 sm:h-9 px-3 sm:px-3.5 rounded-[10px] border border-[#DCE2E0] bg-white hover:bg-[#F7F9F8] text-[#203430] text-xs font-semibold inline-flex items-center justify-center gap-1.5 cursor-pointer whitespace-nowrap tabular-nums transition-colors shrink-0"
                >
                  <FolderOpen className="h-3.5 w-3.5 text-[#63716E] shrink-0" />
                  <span>Drafts ({onboarding.drafts.length})</span>
                </button>

                {flags.legacyOnboardingFallback && (
                  <div ref={overflowRef} className="relative shrink-0">
                    <button
                      type="button"
                      onClick={() => setShowOverflowMenu((v) => !v)}
                      aria-label="More onboarding options"
                      aria-expanded={showOverflowMenu}
                      className="h-10 w-10 sm:h-9 sm:w-9 rounded-[10px] border border-[#DCE2E0] bg-white hover:bg-[#F7F9F8] text-[#63716E] hover:text-[#203430] flex items-center justify-center cursor-pointer transition-colors"
                    >
                      <MoreHorizontal className="h-4 w-4" />
                    </button>

                    {showOverflowMenu && (
                      <div className="absolute right-0 top-11 z-40 w-56 bg-white rounded-2xl border border-[#EBECEB] shadow-xl p-1.5 text-xs">
                        <button
                          type="button"
                          onClick={() => {
                            setShowOverflowMenu(false);
                            setUseLegacyForm(true);
                          }}
                          className="w-full text-left px-3 py-2 rounded-xl hover:bg-[#F7F9F8] text-[#203430] font-medium cursor-pointer"
                        >
                          Switch to Legacy Form
                        </button>
                      </div>
                    )}
                  </div>
                )}
              </div>
            </div>

            {/* 2. Prominent Icon-Led Onboarding Mode Cards Region */}
            <div className="rounded-xl sm:rounded-2xl border border-[#EBECEB] bg-gradient-to-r from-white via-white to-[#F4F8F2] p-2 sm:p-3">
              <div
                role="tablist"
                aria-label="Onboarding setup mode"
                className={cn(
                  "grid gap-2 sm:gap-3",
                  modeCards.length === 3
                    ? "grid-cols-2 md:grid-cols-3"
                    : "grid-cols-2"
                )}
              >
                {modeCards.map((card, idx) => {
                  const Icon = card.icon;
                  const isSelected = onboarding.mode === card.id;
                  const isThirdInviteMobile = modeCards.length === 3 && idx === 2;
                  return (
                    <button
                      key={card.id}
                      type="button"
                      role="tab"
                      aria-selected={isSelected}
                      onClick={() => onboarding.setMode(card.id)}
                      className={cn(
                        "w-full min-h-[54px] sm:min-h-[76px] px-2.5 py-2 md:p-3 lg:p-4 rounded-xl border text-left transition-all duration-150 cursor-pointer flex items-center gap-1.5 md:gap-2.5 lg:gap-3.5",
                        isThirdInviteMobile && "col-span-2 md:col-span-1",
                        isSelected
                          ? "bg-[#F3F8F1] border-[1.5px] border-[#0E4D41] shadow-2xs"
                          : "bg-white border-[#DCE2E0] hover:border-[#B8C4C0] hover:bg-[#FAFBFB]"
                      )}
                    >
                      <Icon
                        className={cn(
                          "h-4.5 w-4.5 sm:h-5 sm:w-5 lg:h-6 lg:w-6 shrink-0 transition-colors duration-150",
                          isSelected ? "text-[#0E4D41]" : "text-[#4B5855]"
                        )}
                      />
                      <div className="min-w-0 flex-1">
                        <span
                          className={cn(
                            "text-[13px] md:text-[13.5px] lg:text-[15.5px] font-semibold block leading-tight transition-colors duration-150 truncate",
                            isSelected ? "text-[#0E4D41]" : "text-[#203430]"
                          )}
                        >
                          {card.title}
                        </span>
                        <span
                          className={cn(
                            "text-[10.5px] md:text-[11px] lg:text-[12.5px] block mt-0.5 leading-snug transition-colors duration-150 lg:truncate",
                            isSelected ? "text-[#2C5950]" : "text-[#63716E]"
                          )}
                        >
                          {card.subtitle}
                        </span>
                      </div>
                      {isSelected && (
                        <span
                          aria-hidden="true"
                          className="h-4.5 w-4.5 sm:h-5 sm:w-5 rounded-full bg-[#0E4D41] text-white flex items-center justify-center shrink-0"
                        >
                          <Check className="h-2.5 w-2.5 sm:h-3 sm:w-3 stroke-[2.75]" />
                        </span>
                      )}
                    </button>
                  );
                })}
              </div>
            </div>

            {/* 3. Compact Environment Notice & Right-Aligned Smart Role Defaults Toolbar */}
            <div className="rounded-xl border border-[#EBECEB] bg-white px-3 py-2.5 sm:px-4 flex flex-col md:flex-row md:items-center justify-between gap-2.5 sm:gap-3">
              <div className="flex items-start sm:items-center gap-2 sm:gap-2.5 min-w-0 text-[11.5px] sm:text-xs">
                <span className="h-6 w-6 sm:h-7 sm:w-7 rounded-lg bg-[#EEF5EA] text-[#0E4D41] flex items-center justify-center shrink-0 mt-0.5 sm:mt-0">
                  <FlaskConical className="h-3.5 w-3.5" />
                </span>
                <div className="flex flex-col sm:flex-row sm:items-center gap-0.5 sm:gap-2 min-w-0">
                  <span className="font-semibold text-[#203430] whitespace-nowrap shrink-0">
                    Demo environment
                  </span>
                  <span aria-hidden="true" className="text-[#DCE2E0] hidden sm:inline shrink-0">
                    |
                  </span>
                  <span className="text-[#63716E] leading-snug">{SYNTHETIC_DATA_NOTICE}</span>
                </div>
              </div>

              {showSmartRoleDefaults && (
                <div className="w-full md:w-[235px] shrink-0">
                  <TeamHubSelect
                    ariaLabel="Apply role template"
                    size="sm"
                    value={onboarding.templateId || ""}
                    options={templateOptions}
                    onChange={(val) => onboarding.applyTemplate(val || null)}
                    renderTriggerValue={(selected) => (
                      <span className="inline-flex items-center gap-1.5 truncate">
                        <Sparkles className="h-3.5 w-3.5 text-[#0E4D41] shrink-0" />
                        <span className="truncate font-semibold text-[#203430]">
                          {selected?.label || "Smart Role Defaults"}
                        </span>
                      </span>
                    )}
                  />
                </div>
              )}
            </div>

            {/* 4. Connected Four-Stage Stepper (Full Setup only, hidden in Quick Add & Invite) */}
            {onboarding.mode === "full_setup" && (
              <OnboardingStepper
                stages={stepperStages}
                currentId={onboarding.fullSetupPart}
                onSelect={navigateStage}
                ariaLabel="Full setup onboarding stages"
              />
            )}

            {/* Draft Recovery Banner (suppressed when activeDraftId is active) */}
            <DraftRecoveryBanner
              drafts={onboarding.drafts}
              activeDraftId={onboarding.activeDraftId}
              pendingTx={onboarding.pendingTx}
              onResumeDraft={onboarding.resumeDraft}
              onOpenDraftManager={() => setShowDraftDrawer(true)}
              onStartFresh={onboarding.startFresh}
              onRepairPendingTx={onboarding.repairPendingTx}
            />

            {onboarding.selectedCandidate && (
              <div className="rounded-xl border border-[#0E4D41]/25 bg-[#F8FCF3] px-4 py-2.5 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs">
                <span className="text-[#0E4D41] font-semibold">
                  Imported hired candidate: {onboarding.selectedCandidate.name} (
                  {onboarding.selectedCandidate.id}) — Accepted offer locked in compensation.
                </span>
                {onboarding.canUndoImport && (
                  <button
                    type="button"
                    onClick={onboarding.undoCandidateImport}
                    className="h-8 px-3 rounded-lg border border-[#0E4D41] bg-white text-[#0E4D41] text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer self-start sm:self-auto"
                  >
                    <RotateCcw className="h-3 w-3" />
                    Undo Import
                  </button>
                )}
              </div>
            )}

            {/* 5. Balanced Workspace (Full width on Stage 4 Review & Confirm; ~69% / ~31% on Stages 1-3, Quick Add, Invite) */}
            <form
              onSubmit={handleSubmit}
              noValidate
              className={cn(
                "grid gap-3.5 sm:gap-5 lg:gap-6 items-start",
                isStage4 || isCompactWorkspace
                  ? "grid-cols-1"
                  : "grid-cols-[minmax(0,69fr)_minmax(300px,31fr)]"
              )}
            >
              {!isStage4 && isCompactWorkspace && (
                <LivePreviewPanel
                  mode={onboarding.mode}
                  fullSetupPart={onboarding.fullSetupPart}
                  stageStatus={onboarding.stageStatus}
                  fields={onboarding.fields}
                  presets={onboarding.presets}
                  readiness={onboarding.readiness}
                  checklist={onboarding.effectiveChecklist}
                  uploadedDocs={onboarding.fields.uploadedDocs}
                  compactMode
                  onFocusField={focusField}
                  onJumpToDocSlot={onboarding.jumpToDocSlot}
                  onPartChange={navigateStage}
                />
              )}

              <div className="bg-white rounded-xl sm:rounded-[14px] border border-[#EBECEB] min-w-0">
                <div className="space-y-5 sm:space-y-6 p-3.5 sm:p-6">
                  {!isStage4 && (
                    <ValidationSummaryBanner
                      errors={onboarding.validation.errors}
                      warnings={onboarding.validation.warnings}
                      showErrors={onboarding.submitAttempted}
                      formerMatches={onboarding.validation.namesakeMatches.formerMatches}
                      linkedRehireId={onboarding.fields.rehireOfEmployeeId}
                      linkedRehireConfirmed={onboarding.fields.linkedRehireConfirmed}
                      onFocusField={focusField}
                      onLinkRehire={onboarding.linkRehireEmployee}
                      onConfirmNewHire={onboarding.confirmDistinctNewHire}
                    />
                  )}

                  {onboarding.mode === "quick_add" && (
                    <QuickAddForm
                      fields={onboarding.fields}
                      presets={onboarding.presets}
                      provenance={onboarding.fieldProvenance}
                      errors={onboarding.validation.errors}
                      showErrors={onboarding.submitAttempted}
                      hiddenRetainedGroups={onboarding.hiddenRetainedGroups}
                      includeHiddenExtended={onboarding.includeHiddenExtended}
                      hasCustomDefaults={onboarding.hasCustomDefaults}
                      canUndoReset={onboarding.canUndoReset}
                      onToggleIncludeHidden={onboarding.setIncludeHiddenExtended}
                      onUpdateField={onboarding.updateField}
                      onResetDefaults={onboarding.resetSuggestedDefaults}
                      onUndoResetDefaults={onboarding.undoResetDefaults}
                      onSwitchToFullSetup={() => onboarding.setMode("full_setup")}
                    />
                  )}

                  {onboarding.mode === "full_setup" && (
                    <FullSetupForm
                      part={onboarding.fullSetupPart}
                      stageStatus={onboarding.stageStatus}
                      onPartChange={navigateStage}
                      fields={onboarding.fields}
                      templateId={onboarding.templateId}
                      presets={onboarding.presets}
                      provenance={onboarding.fieldProvenance}
                      readiness={onboarding.readiness}
                      errors={onboarding.validation.errors}
                      warnings={onboarding.validation.warnings}
                      showErrors={onboarding.submitAttempted}
                      hasCustomDefaults={onboarding.hasCustomDefaults}
                      canUndoReset={onboarding.canUndoReset}
                      focusedDocSlotId={onboarding.focusedDocSlotId}
                      onClearFocusedDocSlot={() => onboarding.setFocusedDocSlotId(null)}
                      onJumpToDocSlot={onboarding.jumpToDocSlot}
                      onEditFromReview={editFromReview}
                      onJumpFromReviewToDocSlot={jumpFromReviewToDocSlot}
                      onUpdateField={onboarding.updateField}
                      onApplyTemplate={onboarding.applyTemplate}
                      onResetDefaults={onboarding.resetSuggestedDefaults}
                      onUndoResetDefaults={onboarding.undoResetDefaults}
                      onToggleAllPerks={onboarding.toggleAllPerks}
                      onSelectLocalDoc={onboarding.selectLocalDocument}
                      onVerifyLocalDoc={onboarding.verifyLocalDocumentDemo}
                      onDeferLocalDoc={onboarding.deferLocalDocument}
                      onWaiveLocalDoc={onboarding.waiveLocalDocument}
                      onRemoveLocalDoc={onboarding.removeLocalDocument}
                      onFocusField={focusField}
                    />
                  )}

                  {onboarding.mode === "invite" && flags.selfServiceInvites && (
                    <InviteEmployeeForm
                      fields={onboarding.fields}
                      errors={onboarding.validation.errors}
                      showErrors={onboarding.submitAttempted}
                      onUpdateField={onboarding.updateField}
                    />
                  )}
                </div>

                {/* 6. Consistent Docked Sticky Desktop Navigation Footer */}
                <div className="hidden lg:flex sticky bottom-0 z-20 items-center justify-between rounded-b-[14px] border-t border-[#EBECEB] bg-white/95 backdrop-blur-md px-5 sm:px-6 py-3.5 shadow-[0_-4px_16px_-6px_rgba(14,77,65,0.08)]">
                  <div className="flex items-center gap-2">
                    {onboarding.mode === "full_setup" && onboarding.fullSetupPart > 1 ? (
                      <button
                        type="button"
                        onClick={() =>
                          navigateStage((onboarding.fullSetupPart - 1) as FullSetupStage)
                        }
                        className="h-10 px-4 rounded-[10px] border border-[#DCE2E0] bg-white hover:bg-[#F7F9F8] text-xs font-semibold text-[#203430] inline-flex items-center gap-1.5 cursor-pointer transition-colors"
                      >
                        <ArrowLeft className="h-3.5 w-3.5" />
                        <span>
                          {onboarding.fullSetupPart === 2
                            ? "Back to Profile"
                            : onboarding.fullSetupPart === 3
                              ? "Back to Compensation"
                              : "Back to Documents"}
                        </span>
                      </button>
                    ) : (
                      <button
                        type="button"
                        onClick={handleBackNavigation}
                        className="h-10 px-4 rounded-[10px] border border-[#DCE2E0] bg-white hover:bg-[#F7F9F8] text-xs font-semibold text-[#203430] cursor-pointer transition-colors"
                      >
                        Cancel
                      </button>
                    )}
                  </div>

                  <div className="flex items-center gap-2.5">
                    <button
                      type="button"
                      onClick={() => {
                        const ok = onboarding.saveDraftNow();
                        showToast(
                          ok
                            ? "Draft saved locally (bank & tax fields excluded for privacy)."
                            : "Unable to save draft locally."
                        );
                      }}
                      className="h-10 px-4 rounded-[10px] border border-[#DCE2E0] bg-white hover:bg-[#F7F9F8] text-xs font-semibold text-[#203430] inline-flex items-center gap-1.5 cursor-pointer transition-colors"
                    >
                      <Save className="h-3.5 w-3.5 text-[#63716E]" />
                      Save Draft
                    </button>

                    {onboarding.mode === "full_setup" && onboarding.fullSetupPart < 4 && returnToReview && (
                      <button
                        type="button"
                        onClick={() => navigateStage(4)}
                        className="h-10 px-4 rounded-[10px] border border-[#0E4D41] bg-[#EFF6EA] hover:bg-[#E4F2D3] text-xs font-semibold text-[#0E4D41] inline-flex items-center gap-1.5 cursor-pointer transition-colors"
                      >
                        <span>Return to Review</span>
                        <ArrowRight className="h-3.5 w-3.5" />
                      </button>
                    )}

                    {onboarding.mode === "full_setup" && onboarding.fullSetupPart < 4 ? (
                      <button
                        key="desktop-stage-next"
                        type="button"
                        onClick={() =>
                          navigateStage((onboarding.fullSetupPart + 1) as FullSetupStage)
                        }
                        className="h-10 px-5 rounded-[10px] bg-[#0E4D41] hover:bg-[#0B3C32] text-white text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer transition-colors"
                      >
                        <span>
                          {onboarding.fullSetupPart === 1
                            ? "Continue to Compensation"
                            : onboarding.fullSetupPart === 2
                              ? "Continue to Documents"
                              : "Continue to Review"}
                        </span>
                        <ArrowRight className="h-3.5 w-3.5" />
                      </button>
                    ) : (
                      <button
                        key="desktop-final-submit"
                        type="submit"
                        disabled={stageSubmitBlocked}
                        title={
                          isStage4 && onboarding.validation.errors.length > 0
                            ? "Complete remaining required fields before adding this employee"
                            : undefined
                        }
                        className="h-11 min-w-[162px] px-6 rounded-[10px] bg-[#0E4D41] hover:bg-[#0B3C32] disabled:opacity-45 disabled:cursor-not-allowed text-white text-[13px] font-semibold inline-flex items-center justify-center gap-2 cursor-pointer transition-colors"
                      >
                        {onboarding.isSubmitting && (
                          <Loader2 className="h-4 w-4 animate-spin shrink-0" />
                        )}
                        <span>
                          {onboarding.isSubmitting
                            ? "Adding Employee..."
                            : onboarding.mode === "invite"
                              ? "Queue Invite Preview"
                              : "Add Employee"}
                        </span>
                        {!onboarding.isSubmitting &&
                          (isStage4 ? (
                            <Check className="h-4 w-4 stroke-[2.5]" />
                          ) : (
                            <ArrowRight className="h-3.5 w-3.5" />
                          ))}
                      </button>
                    )}
                  </div>
                </div>
              </div>

              {!isStage4 && !isCompactWorkspace && (
                <LivePreviewPanel
                  mode={onboarding.mode}
                  fullSetupPart={onboarding.fullSetupPart}
                  stageStatus={onboarding.stageStatus}
                  fields={onboarding.fields}
                  presets={onboarding.presets}
                  readiness={onboarding.readiness}
                  checklist={onboarding.effectiveChecklist}
                  uploadedDocs={onboarding.fields.uploadedDocs}
                  compactMode={false}
                  onFocusField={focusField}
                  onJumpToDocSlot={onboarding.jumpToDocSlot}
                  onPartChange={navigateStage}
                />
              )}

              {/* Compact Mobile Sticky Action Bar (<= 15% viewport height) */}
              <div className="lg:hidden fixed bottom-0 left-0 right-0 z-40 bg-white/95 backdrop-blur-md border-t border-[#EBECEB] px-3 sm:px-4 py-2 sm:py-2.5 flex items-center justify-between gap-2 shadow-[0_-4px_16px_-6px_rgba(14,77,65,0.08)]">
                <div className="min-w-0">
                  <p className="text-[11px] font-semibold text-[#203430] tabular-nums truncate">
                    {onboarding.mode === "full_setup" ? (
                      <>
                        <span className="sm:hidden">
                          Step {onboarding.fullSetupPart}/4 · {onboarding.readiness.completedRequiredCount}/{onboarding.readiness.totalRequiredCount}
                        </span>
                        <span className="hidden sm:inline">
                          Step {onboarding.fullSetupPart} of 4 · {onboarding.readiness.completedRequiredCount}/{onboarding.readiness.totalRequiredCount} ready
                        </span>
                      </>
                    ) : (
                      <>
                        <span className="sm:hidden">
                          {onboarding.readiness.completedRequiredCount}/{onboarding.readiness.totalRequiredCount} ready
                        </span>
                        <span className="hidden sm:inline">
                          {onboarding.readiness.completedRequiredCount}/{onboarding.readiness.totalRequiredCount} details ready
                        </span>
                      </>
                    )}
                  </p>
                </div>
                <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
                  {onboarding.mode === "full_setup" && onboarding.fullSetupPart > 1 ? (
                    <button
                      type="button"
                      onClick={() =>
                        navigateStage((onboarding.fullSetupPart - 1) as FullSetupStage)
                      }
                      className="h-10 px-3 sm:px-3.5 rounded-[10px] border border-[#DCE2E0] bg-white text-xs font-semibold text-[#203430] cursor-pointer"
                    >
                      Back
                    </button>
                  ) : (
                    <button
                      type="button"
                      onClick={handleBackNavigation}
                      className="h-10 px-3 sm:px-3.5 rounded-[10px] border border-[#DCE2E0] bg-white text-xs font-semibold text-[#203430] cursor-pointer"
                    >
                      Cancel
                    </button>
                  )}
                  {onboarding.mode === "full_setup" && onboarding.fullSetupPart < 4 ? (
                    <>
                      {returnToReview && (
                        <button
                          type="button"
                          onClick={() => navigateStage(4)}
                          className="h-10 px-2.5 sm:px-3 rounded-[10px] border border-[#0E4D41] bg-[#EFF6EA] text-xs font-semibold text-[#0E4D41] inline-flex items-center gap-1 cursor-pointer"
                        >
                          <span>Review</span>
                          <ArrowRight className="h-3 w-3" />
                        </button>
                      )}
                      <button
                        key="mobile-stage-next"
                        type="button"
                        onClick={() =>
                          navigateStage((onboarding.fullSetupPart + 1) as FullSetupStage)
                        }
                        className="h-10 px-3.5 sm:px-4 rounded-[10px] bg-[#0E4D41] hover:bg-[#0B3C32] text-white text-xs font-semibold cursor-pointer"
                      >
                        Continue
                      </button>
                    </>
                  ) : (
                    <button
                      key="mobile-final-submit"
                      type="submit"
                      disabled={stageSubmitBlocked}
                      className="h-10 min-w-[112px] sm:min-w-[126px] px-4 sm:px-5 rounded-[10px] bg-[#0E4D41] hover:bg-[#0B3C32] disabled:opacity-45 text-white text-xs font-semibold inline-flex items-center justify-center gap-1.5 cursor-pointer"
                    >
                      {onboarding.isSubmitting && (
                        <Loader2 className="h-3.5 w-3.5 animate-spin shrink-0" />
                      )}
                      <span>
                        {onboarding.isSubmitting
                          ? "Saving..."
                          : onboarding.mode === "invite"
                            ? "Queue Invite"
                            : "Add Employee"}
                      </span>
                    </button>
                  )}
                </div>
              </div>
            </form>
          </>
        )}
      </div>

      {/* Drawers & Modals */}
      <DraftManagerDrawer
        isOpen={showDraftDrawer}
        drafts={onboarding.drafts}
        onClose={() => setShowDraftDrawer(false)}
        onResume={onboarding.resumeDraft}
        onDelete={onboarding.removeDraft}
      />

      <CandidateImporterModal
        isOpen={showCandidateModal}
        candidates={onboarding.candidates}
        analyzeCandidate={onboarding.analyzeCandidate}
        onClose={() => setShowCandidateModal(false)}
        onApplyCandidate={onboarding.applyCandidateImport}
      />

      {/* Smart Leave Protection Modal */}
      {showLeaveModal && (
        <div className="animate-backdrop-in fixed inset-0 z-[1300] bg-black/40 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="fixed inset-0" onClick={() => setShowLeaveModal(false)} />
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="leave-modal-title"
            className="animate-modal-in relative z-10 w-full max-w-md bg-white rounded-2xl border border-[#EBECEB] shadow-2xl overflow-hidden text-left"
          >
            <div className="px-5 py-4 border-b border-[#EBECEB] bg-[#FAFBFB]">
              <h2 id="leave-modal-title" className="text-sm font-bold text-[#203430]">
                Leave onboarding workspace?
              </h2>
            </div>
            <div className="p-5">
              <p className="text-xs text-[#63716E] leading-relaxed">
                Your non-sensitive fields are automatically saved in local drafts.
                {onboarding.hasSensitiveSessionOnlyData
                  ? " Session-only Bank and Tax entries will be cleared for privacy when leaving this screen."
                  : ""}
              </p>
            </div>
            <div className="px-5 py-3.5 border-t border-[#EBECEB] bg-[#FAFBFB] flex flex-wrap justify-end gap-2">
              <button
                type="button"
                onClick={() => setShowLeaveModal(false)}
                className="h-9 px-3.5 rounded-[10px] border border-[#DCE2E0] bg-white hover:bg-[#F7F9F8] text-xs font-semibold text-[#203430] cursor-pointer"
              >
                Keep Editing
              </button>
              <button
                type="button"
                onClick={() => {
                  setShowLeaveModal(false);
                  navigate("/employees");
                }}
                className="h-9 px-4 rounded-[10px] bg-[#0E4D41] hover:bg-[#0B3C32] text-white text-xs font-semibold cursor-pointer"
              >
                Leave &amp; Keep Safe Draft
              </button>
            </div>
          </div>
        </div>
      )}

      {statusToast && (
        <div
          role="status"
          aria-live="polite"
          className="animate-fade-up fixed bottom-20 lg:bottom-6 right-4 sm:right-6 z-50 rounded-xl bg-[#0E4D41] text-white text-xs font-semibold px-4 py-2.5 shadow-xl flex items-center gap-2 max-w-[calc(100vw-2rem)]"
        >
          <Check className="h-3.5 w-3.5 text-[#35BFA3] shrink-0" />
          <span>{statusToast}</span>
        </div>
      )}
    </AppLayout>
  );
}
