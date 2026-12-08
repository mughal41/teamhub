import * as React from "react";
import {
  AlertTriangle,
  ArrowRight,
  Calendar,
  CalendarClock,
  Check,
  CircleDollarSign,
  Copy,
  CreditCard,
  FileCheck2,
  Flag,
  Layers,
  MoreHorizontal,
  Plus,
  Printer,
  Send,
  ShieldCheck,
  UserCheck,
  Users,
} from "lucide-react";
import type {
  OnboardingCommitResult,
  ReusableOrgOnboardingConfig,
} from "../../hooks/useOnboardingForm";
import { getCalmOnboardingBadge } from "../../lib/onboardingLifecycle";
import { parseNumericMoney } from "../../lib/onboardingValidation";
import { getInitials } from "../../lib/db";
import { cn } from "@/src/lib/utils";

export type ProfileFocusSection = "checklist" | "payroll" | "policy" | "profile";

interface NextStepCardItem {
  id: string;
  title: string;
  description: string;
  meta: string;
  priority?: boolean;
  icon: React.ComponentType<{ className?: string }>;
  focus?: ProfileFocusSection;
  actionLabel?: string;
}

export function OnboardingConfirmationView({
  result,
  onOpenProfile,
  onAddAnother,
  onReuseConfig,
  onBackToEmployees,
  onContinueSetup,
}: {
  result: OnboardingCommitResult;
  onOpenProfile: (empId: string, focus?: ProfileFocusSection) => void;
  onAddAnother: () => void;
  onReuseConfig?: (config: ReusableOrgOnboardingConfig) => void;
  onBackToEmployees: () => void;
  onContinueSetup?: (draftId: string) => void;
}) {
  const {
    employee,
    nextStepHint,
    continuationDraftId,
    isFutureJoin,
    isInviteMode,
    bankConfigured,
    isContractor,
    policyAcknowledged,
    financeApprovalPending,
    pendingPreActivationCount,
    pendingWindowDocsCount,
    payStructureName,
    reusableOrgConfig,
  } = result;

  const badge = getCalmOnboardingBadge(employee);
  const [showMore, setShowMore] = React.useState(false);
  const [copiedId, setCopiedId] = React.useState(false);
  const moreMenuRef = React.useRef<HTMLDivElement>(null);

  React.useEffect(() => {
    if (!showMore) return;
    const onDown = (e: MouseEvent) => {
      if (moreMenuRef.current && !moreMenuRef.current.contains(e.target as Node)) {
        setShowMore(false);
      }
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setShowMore(false);
    };
    document.addEventListener("mousedown", onDown);
    window.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onDown);
      window.removeEventListener("keydown", onKey);
    };
  }, [showMore]);

  const handleCopyId = async () => {
    try {
      await navigator.clipboard.writeText(employee.id);
    } catch {
      // Clipboard API fallback not needed in DOM tests; confirm visually either way
    }
    setCopiedId(true);
    window.setTimeout(() => setCopiedId(false), 2400);
  };

  const firstName = React.useMemo(() => {
    const cleaned = String(employee.name || "").trim();
    if (!cleaned) return "The employee";
    return cleaned.split(/\s+/)[0];
  }, [employee.name]);

  const hasUploadedPortrait = Boolean(
    employee.avatar && !employee.avatar.startsWith("data:image/svg+xml")
  );

  const formattedSalaryDisplay = React.useMemo(() => {
    const rawNum = parseNumericMoney(employee.salary || "");
    const curr = employee.currency || "USD";
    const freq = employee.payFrequency || "Monthly";
    if (rawNum > 0) {
      return `${curr} ${rawNum.toLocaleString()} / ${freq}`;
    }
    return `${employee.salary || `${curr} 0`} / ${freq}`;
  }, [employee.currency, employee.payFrequency, employee.salary]);

  const checklist = employee.onboardingChecklist || [];
  const blockingItems = React.useMemo(
    () =>
      checklist.filter(
        (c) =>
          (c.tier === "required_before_activation" || c.tier === "required_before_creation") &&
          !c.completed &&
          !c.waived
      ),
    [checklist]
  );

  const bankChecklistItem = checklist.find((c) => c.id === "chk-payroll-bank");
  const payrollPending =
    !isContractor && !bankConfigured && !bankChecklistItem?.waived;
  const policyPending = !policyAcknowledged;
  const effectivePreActivationPending = Math.max(
    blockingItems.length,
    pendingPreActivationCount
  );
  const activationBlocked =
    employee.lifecycle?.complianceReadiness === "Restricted (Blocked)" ||
    effectivePreActivationPending > 0;

  // Dynamic, truthful Next-Step cards strictly grounded in actual employee record state
  const nextSteps = React.useMemo<NextStepCardItem[]>(() => {
    const steps: NextStepCardItem[] = [];

    if (activationBlocked) {
      const topMissing =
        blockingItems.length > 0
          ? blockingItems
              .slice(0, 2)
              .map((i) => i.label)
              .join(", ")
          : "pre-activation identity & work eligibility documents";

      steps.push({
        id: "step-pre-activation",
        title: "Verify Pre-Activation Documents",
        description: `Review and verify ${topMissing} on the employee profile to unlock activation.`,
        meta: `${effectivePreActivationPending} required item${effectivePreActivationPending === 1 ? "" : "s"} pending`,
        priority: true,
        icon: FileCheck2,
        focus: "checklist",
        actionLabel: "Open Checklist",
      });

      if (payrollPending) {
        steps.push({
          id: "step-payroll",
          title: "Complete Payroll Setup",
          description:
            "Add masked disbursement bank and tax details so this hire is eligible for the payroll run.",
          meta: "Required before payroll",
          icon: CreditCard,
          focus: "payroll",
          actionLabel: "Add Bank Details",
        });
      } else if (policyPending) {
        steps.push({
          id: "step-policy",
          title: "Record Policy Orientation",
          description:
            "Log the HR policy & privacy briefing or track employee acknowledgement within 7 days.",
          meta: "Due within 7 days",
          icon: ShieldCheck,
          focus: "policy",
          actionLabel: "Open Policy Check",
        });
      } else if (pendingWindowDocsCount > 0) {
        steps.push({
          id: "step-window-docs",
          title: "First-Week Compliance",
          description: `${pendingWindowDocsCount} supporting onboarding document${pendingWindowDocsCount === 1 ? "" : "s"} due within 7 days of joining.`,
          meta: "Within first week",
          icon: CalendarClock,
          focus: "checklist",
          actionLabel: "View Requirements",
        });
      }

      if (isInviteMode) {
        steps.push({
          id: "step-invite-preview",
          title: "Self-Service Invite Preview",
          description:
            "Invitation preview is queued locally for testing — no external email was sent.",
          meta: "Preview queue · Local only",
          icon: Send,
          focus: "profile",
          actionLabel: "Review Record",
        });
      } else {
        steps.push({
          id: "step-activation-outcome",
          title: isFutureJoin ? "Scheduled for Start Date" : "Profile Activation",
          description: isFutureJoin
            ? `${firstName}'s record stays Scheduled until ${employee.joinDate} and will not auto-activate early.`
            : "Once pre-activation items are verified, the profile automatically transitions to Active.",
          meta: isFutureJoin ? `Starts ${employee.joinDate}` : "Auto-readies on verify",
          icon: UserCheck,
          focus: "checklist",
          actionLabel: "Check Status",
        });
      }

      return steps.slice(0, 3);
    }

    // Activation gates are clear; check Payroll Setup (Scenario B)
    if (payrollPending) {
      steps.push({
        id: "step-payroll-priority",
        title: "Complete Payroll Setup",
        description:
          "Pre-activation checks are clear. Add disbursement bank & tax ID to remove the payroll hold.",
        meta: "Action needed before payroll",
        priority: true,
        icon: CreditCard,
        focus: "payroll",
        actionLabel: "Set Up Payroll",
      });
    }

    if (policyPending || pendingWindowDocsCount > 0) {
      steps.push({
        id: "step-first-week",
        title:
          pendingWindowDocsCount > 0
            ? "First-Week Onboarding Items"
            : "Company Policy & Privacy Briefing",
        description:
          pendingWindowDocsCount > 0
            ? `${pendingWindowDocsCount} first-week document${pendingWindowDocsCount === 1 ? "" : "s"}${policyPending ? " and policy acknowledgement" : ""} due within 7 days of joining.`
            : "Record HR policy briefing or track employee acknowledgement during first-week orientation.",
        meta: "Due within 7 days",
        priority: !payrollPending,
        icon: CalendarClock,
        focus: policyPending ? "policy" : "checklist",
        actionLabel: "Review Items",
      });
    }

    if (isInviteMode) {
      steps.push({
        id: "step-invite-queue",
        title: "Invitation Queued (Preview)",
        description:
          "Self-service invitation preview was created locally. No external email was delivered.",
        meta: "Demo preview mode",
        priority: steps.length === 0,
        icon: Send,
        focus: "profile",
        actionLabel: "Open Profile",
      });
    }

    if (isFutureJoin && steps.length < 3) {
      steps.push({
        id: "step-future-start",
        title: `Scheduled for ${employee.joinDate}`,
        description: `${firstName} is scheduled for a future start date and will remain Scheduled until day one.`,
        meta: "Planned future start",
        priority: steps.length === 0,
        icon: Calendar,
        focus: "profile",
        actionLabel: "Review Profile",
      });
    }

    if (financeApprovalPending && steps.length < 3) {
      steps.push({
        id: "step-finance-review",
        title: "Pending Finance Review",
        description:
          "Compensation override note is logged for Finance review ahead of first payroll.",
        meta: "Salary band review",
        icon: CircleDollarSign,
        focus: "profile",
        actionLabel: "View Compensation",
      });
    }

    return steps.slice(0, 3);
  }, [
    activationBlocked,
    blockingItems,
    effectivePreActivationPending,
    employee.joinDate,
    financeApprovalPending,
    firstName,
    isFutureJoin,
    isInviteMode,
    payrollPending,
    pendingWindowDocsCount,
    policyPending,
  ]);

  const isFullyReadyZeroTasks =
    !activationBlocked &&
    !payrollPending &&
    !policyPending &&
    pendingWindowDocsCount === 0 &&
    !financeApprovalPending &&
    !isInviteMode &&
    !isFutureJoin;

  const primaryCtaConfig = React.useMemo<{
    label: string;
    focus: ProfileFocusSection;
  }>(() => {
    if (activationBlocked) {
      return {
        label: "Complete Pre-Activation Checklist",
        focus: "checklist",
      };
    }
    if (payrollPending) {
      return {
        label: "Complete Payroll Setup",
        focus: "payroll",
      };
    }
    return {
      label: "View Employee Profile",
      focus: "profile",
    };
  }, [activationBlocked, payrollPending]);

  const statusToneClasses =
    badge.tone === "blocked" || activationBlocked
      ? {
          iconWrap: "bg-[#F1F5F9] border border-[#CBD5E1] text-[#334155]",
          valueText: "text-[#203430]",
          Icon: AlertTriangle,
        }
      : badge.tone === "scheduled" || isFutureJoin || isInviteMode
        ? {
            iconWrap: "bg-[#F2F6F4] border border-[#DCE2E0] text-[#0E4D41]",
            valueText: "text-[#203430]",
            Icon: CalendarClock,
          }
        : {
            iconWrap: "bg-[#E4F2D3] border border-[#CFE5C6] text-[#0E4D41]",
            valueText: "text-[#0E4D41]",
            Icon: ShieldCheck,
          };

  const StatusIcon = statusToneClasses.Icon;

  return (
    <div className="onboarding-summary-print relative w-full max-w-[1120px] mx-auto pt-2 sm:pt-4 pb-8 text-left">
      {/* Subtle Non-Interactive Sage Botanical Background Accents (Success Screen Only) */}
      <div
        aria-hidden="true"
        className="print-hidden pointer-events-none select-none absolute -top-2 inset-x-0 h-[320px] overflow-hidden -z-0"
      >
        <svg
          viewBox="0 0 1200 320"
          fill="none"
          preserveAspectRatio="none"
          className="w-full h-full opacity-75"
        >
          <path
            d="M-40 165C95 90 215 110 345 145C460 176 585 95 725 75C885 52 1030 132 1240 60V0H-40V165Z"
            fill="url(#thSuccessWaveTop)"
          />
          <path
            d="M-20 40C140 125 270 35 430 62"
            stroke="#CFE5C6"
            strokeWidth="1.5"
            strokeLinecap="round"
            opacity="0.7"
          />
          <path
            d="M845 38C965 92 1080 36 1215 78"
            stroke="#B9DEC5"
            strokeWidth="1.5"
            strokeLinecap="round"
            opacity="0.65"
          />
          <defs>
            <linearGradient
              id="thSuccessWaveTop"
              x1="0"
              y1="0"
              x2="1200"
              y2="240"
              gradientUnits="userSpaceOnUse"
            >
              <stop offset="0%" stopColor="#EEF6EA" stopOpacity="0.85" />
              <stop offset="50%" stopColor="#F8FCF5" stopOpacity="0.2" />
              <stop offset="100%" stopColor="#E9F4EC" stopOpacity="0.75" />
            </linearGradient>
          </defs>
        </svg>
      </div>

      <div className="relative z-10 space-y-6 sm:space-y-7">
        {/* 1. Premium Success Hero */}
        <header className="text-center space-y-3.5 px-2 sm:px-6 pt-2">
          <div className="relative inline-flex items-center justify-center">
            {/* Subtle decorative accent rays */}
            <svg
              aria-hidden="true"
              viewBox="0 0 112 112"
              fill="none"
              className="print-hidden pointer-events-none absolute -inset-4 w-[104px] h-[104px] text-[#35BFA3]/45"
            >
              <path d="M56 6V15" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" />
              <path d="M90 19L83 26" stroke="#85C79A" strokeWidth="2" strokeLinecap="round" />
              <path d="M22 19L29 26" stroke="#85C79A" strokeWidth="2" strokeLinecap="round" />
              <path d="M103 56H94" stroke="#B6DBB8" strokeWidth="2" strokeLinecap="round" />
              <path d="M18 56H9" stroke="#B6DBB8" strokeWidth="2" strokeLinecap="round" />
            </svg>

            <div className="animate-success-pop h-[72px] w-[72px] rounded-[20px] bg-[#E4F2D3] border border-[#CFE5C6] ring-[6px] ring-[#F4F9F1] flex items-center justify-center text-[#0E4D41] shadow-2xs">
              <svg
                viewBox="0 0 36 36"
                fill="none"
                aria-hidden="true"
                className="h-9 w-9"
              >
                <path
                  d="M8.5 18.5L15 25L27.5 11.5"
                  stroke="#0E4D41"
                  strokeWidth="3.2"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  className="animate-check-draw"
                />
              </svg>
            </div>
          </div>

          <div className="animate-fade-up space-y-1.5">
            <h1 className="font-display text-[24px] sm:text-[34px] font-bold text-[#203430] tracking-[-0.02em] leading-tight">
              Employee successfully added!
            </h1>
            <p className="text-[14px] sm:text-[15.5px] text-[#5F6F6B] max-w-2xl mx-auto leading-relaxed">
              {isInviteMode
                ? `${firstName}'s onboarding record and local invitation preview are ready in TeamHub. Here's what happens next.`
                : `${firstName}'s profile is now in TeamHub. Here's what happens next.`}
            </p>
          </div>
        </header>

        {/* 2. Employee Summary Card */}
        <section
          aria-label="New employee summary"
          className="animate-fade-up-d1 bg-white rounded-2xl border border-[#DCE6DF] shadow-[0_8px_30px_-16px_rgba(14,77,65,0.12)] overflow-hidden"
        >
          {/* Upper Identity */}
          <div className="p-4 sm:p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-3.5 sm:gap-4">
            <div className="flex items-center gap-3.5 sm:gap-4 min-w-0">
              {hasUploadedPortrait ? (
                <img
                  src={employee.avatar}
                  alt={employee.name}
                  referrerPolicy="no-referrer"
                  className="h-16 w-16 sm:h-[76px] sm:w-[76px] rounded-2xl object-cover border border-[#DCE2E0] shrink-0 bg-[#F4F8F2]"
                />
              ) : (
                <div className="h-16 w-16 sm:h-[76px] sm:w-[76px] rounded-2xl bg-[#E4F2D3] border border-[#CFE5C6] text-[#0E4D41] flex items-center justify-center font-display text-xl sm:text-2xl font-bold shrink-0">
                  {getInitials(employee.name)}
                </div>
              )}

              <div className="min-w-0 space-y-1">
                <h2 className="font-display text-[19px] sm:text-[22px] font-bold text-[#203430] truncate leading-tight">
                  {employee.name}
                </h2>
                <p className="text-[13.5px] text-[#4B5855] font-medium truncate">
                  {employee.role} · {employee.dept}
                </p>
                <p className="text-xs text-[#63716E] flex flex-wrap items-center gap-x-2 gap-y-0.5">
                  <span>{employee.type}</span>
                  <span aria-hidden="true" className="text-[#CBD4D1]">
                    ·
                  </span>
                  <span>{employee.model}</span>
                  {employee.email && (
                    <>
                      <span aria-hidden="true" className="text-[#CBD4D1]">
                        ·
                      </span>
                      <span className="truncate">{employee.email}</span>
                    </>
                  )}
                </p>
              </div>
            </div>

            <div className="flex sm:flex-col items-center sm:items-end justify-between sm:justify-center gap-2 shrink-0 pt-2.5 sm:pt-0 border-t sm:border-t-0 border-[#F0F2F1] w-full sm:w-auto">
              <div className="inline-flex items-center justify-between gap-1.5 rounded-xl bg-[#F5F8F6] border border-[#DCE6DF] pl-3 pr-1.5 py-1.5 w-full sm:w-auto">
                <div className="inline-flex items-center gap-1.5 min-w-0">
                  <span className="text-[11px] font-medium text-[#63716E]">Employee ID</span>
                  <span className="text-xs font-bold text-[#203430] tabular-nums">
                    {employee.id}
                  </span>
                </div>
                <button
                  type="button"
                  onClick={handleCopyId}
                  aria-label={copiedId ? "Employee ID copied" : "Copy Employee ID"}
                  className="print-hidden h-7 px-2 rounded-lg bg-white hover:bg-[#EAF3E3] border border-[#DCE2E0] text-[11px] font-semibold text-[#0E4D41] inline-flex items-center gap-1 cursor-pointer transition-colors"
                >
                  {copiedId ? (
                    <>
                      <Check className="h-3 w-3 text-[#0E4D41]" />
                      <span>Copied</span>
                    </>
                  ) : (
                    <>
                      <Copy className="h-3 w-3" />
                      <span>Copy</span>
                    </>
                  )}
                </button>
              </div>
              <span
                role="status"
                aria-live="polite"
                className="text-[11px] font-medium text-[#0E4D41] min-h-[16px]"
              >
                {copiedId
                  ? "Employee ID copied"
                  : isInviteMode
                    ? "Self-service invite queued (preview)"
                    : ""}
              </span>
            </div>
          </div>

          {/* Lower Employment Summary (3 Balanced Columns with Clean Vertical Dividers) */}
          <div className="border-t border-[#EBECEB] bg-[#FAFBFB]/75 grid grid-cols-1 md:grid-cols-3 divide-y md:divide-y-0 md:divide-x divide-[#EBECEB]">
            <div className="px-4 py-3.5 sm:px-5 sm:py-4 flex items-start gap-3 sm:gap-3.5">
              <div className="h-10 w-10 rounded-xl bg-[#EEF5EA] border border-[#DCE6DA] text-[#0E4D41] flex items-center justify-center shrink-0">
                <Calendar className="h-4.5 w-4.5" />
              </div>
              <div className="min-w-0">
                <span className="text-[11.5px] font-medium text-[#63716E] block">
                  Planned Start Date
                </span>
                <span className="text-[14.5px] font-bold text-[#203430] mt-0.5 block tabular-nums">
                  {employee.joinDate}
                </span>
                <span className="text-[11.5px] text-[#63716E] mt-0.5 block">
                  {isFutureJoin ? "Scheduled future start date" : "Current onboarding cycle"}
                </span>
              </div>
            </div>

            <div className="px-4 py-3.5 sm:px-5 sm:py-4 flex items-start gap-3 sm:gap-3.5">
              <div className="h-10 w-10 rounded-xl bg-[#EEF5EA] border border-[#DCE6DA] text-[#0E4D41] flex items-center justify-center shrink-0">
                <CircleDollarSign className="h-4.5 w-4.5" />
              </div>
              <div className="min-w-0">
                <span className="text-[11.5px] font-medium text-[#63716E] block">
                  Starting Compensation
                </span>
                <span className="text-[14.5px] font-bold text-[#203430] mt-0.5 block tabular-nums">
                  {formattedSalaryDisplay}
                </span>
                <span className="text-[11.5px] text-[#63716E] mt-0.5 block truncate">
                  {financeApprovalPending ? "Pending Finance review" : payStructureName}
                </span>
              </div>
            </div>

            <div className="px-4 py-3.5 sm:px-5 sm:py-4 flex items-start gap-3 sm:gap-3.5">
              <div
                className={cn(
                  "h-10 w-10 rounded-xl flex items-center justify-center shrink-0",
                  statusToneClasses.iconWrap
                )}
              >
                <StatusIcon className="h-4.5 w-4.5" />
              </div>
              <div className="min-w-0">
                <span className="text-[11.5px] font-medium text-[#63716E] block">
                  Employment Record Status
                </span>
                <span
                  className={cn(
                    "text-[14.5px] font-bold mt-0.5 block",
                    statusToneClasses.valueText
                  )}
                >
                  {badge.primaryLabel}
                </span>
                <span className="text-[11.5px] text-[#63716E] mt-0.5 block">
                  {badge.secondaryHint ||
                    employee.lifecycle?.payrollReadiness ||
                    "Ready in directory"}
                </span>
              </div>
            </div>
          </div>
        </section>

        {/* 3 & 4. Dedicated "What happens next" + Connected Contextual Next-Step Cards */}
        <section
          aria-label="What happens next"
          className="animate-fade-up-d2 space-y-4"
        >
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 px-0.5">
            <div className="flex items-start gap-3">
              <div className="h-9 w-9 rounded-xl bg-[#EEF5EA] border border-[#DCE6DA] text-[#0E4D41] flex items-center justify-center shrink-0 mt-0.5">
                <Flag className="h-4 w-4" />
              </div>
              <div>
                <h2 className="font-display text-[17px] font-bold text-[#203430] leading-snug">
                  What happens next
                </h2>
                <p className="text-[13px] text-[#5F6F6B] mt-0.5 leading-relaxed">
                  {nextStepHint}
                </p>
              </div>
            </div>
          </div>

          {isFullyReadyZeroTasks ? (
            <div className="rounded-2xl border border-[#CFE5C6] bg-[#F6FAF2] p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
              <div className="flex items-start gap-3.5">
                <div className="h-10 w-10 rounded-xl bg-[#E4F2D3] text-[#0E4D41] flex items-center justify-center shrink-0">
                  <ShieldCheck className="h-5 w-5" />
                </div>
                <div>
                  <p className="text-[14px] font-bold text-[#0E4D41]">
                    All mandatory onboarding requirements are verified
                  </p>
                  <p className="text-[12.5px] text-[#4C605B] mt-0.5 leading-relaxed">
                    {firstName}&apos;s profile is Active, compliance checks are resolved, and disbursement details are ready for open payroll runs.
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => onOpenProfile(employee.id, "profile")}
                className="h-10 px-4 rounded-xl bg-white border border-[#DCE2E0] hover:border-[#0E4D41]/50 hover:bg-[#FAFBFB] text-xs font-semibold text-[#0E4D41] inline-flex items-center justify-center gap-1.5 cursor-pointer shrink-0 transition-colors w-full sm:w-auto"
              >
                <span>Open Employee Profile</span>
                <ArrowRight className="h-3.5 w-3.5" />
              </button>
            </div>
          ) : (
            <div
              className={cn(
                "grid gap-3.5 sm:gap-4 items-stretch",
                nextSteps.length === 1
                  ? "grid-cols-1"
                  : nextSteps.length === 2
                    ? "grid-cols-1 md:grid-cols-2"
                    : "grid-cols-1 md:grid-cols-3"
              )}
            >
              {nextSteps.map((step, index) => {
                const Icon = step.icon;
                const isLast = index === nextSteps.length - 1;
                const showConnector = nextSteps.length > 1 && !isLast;
                return (
                  <div key={step.id} className="relative flex flex-col">
                    {showConnector && (
                      <div
                        aria-hidden="true"
                        className="hidden md:block absolute top-8 -right-4 w-4 h-[1.5px] bg-[#CFE0D5] z-0"
                      />
                    )}
                    <button
                      type="button"
                      onClick={() => onOpenProfile(employee.id, step.focus || "profile")}
                      className={cn(
                        "group relative z-10 w-full flex-1 rounded-2xl border p-4 sm:p-4.5 text-left flex flex-col justify-between gap-3.5 sm:gap-4 transition-all duration-150 cursor-pointer outline-none focus-visible:ring-2 focus-visible:ring-[#0E4D41]/30",
                        step.priority
                          ? "bg-[#F7FBF3] border-[#9EC5A8] shadow-[0_2px_12px_-6px_rgba(14,77,65,0.14)] hover:border-[#0E4D41] hover:-translate-y-0.5"
                          : "bg-white border-[#DCE2E0] hover:border-[#9EC5A8] hover:bg-[#FCFDFB] hover:-translate-y-0.5"
                      )}
                    >
                      <div className="space-y-3">
                        <div className="flex items-center justify-between gap-2">
                          <div className="flex items-center gap-2.5">
                            {nextSteps.length > 1 && (
                              <span
                                className={cn(
                                  "h-6 w-6 rounded-full text-[11px] font-bold flex items-center justify-center shrink-0 tabular-nums",
                                  step.priority
                                    ? "bg-[#0E4D41] text-white"
                                    : "bg-[#EEF5EA] text-[#0E4D41] border border-[#CFE5C6]"
                                )}
                              >
                                {index + 1}
                              </span>
                            )}
                            <span
                              className={cn(
                                "h-8 w-8 rounded-xl flex items-center justify-center shrink-0",
                                step.priority
                                  ? "bg-[#E4F2D3] text-[#0E4D41]"
                                  : "bg-[#F4F7F5] text-[#0E4D41]"
                              )}
                            >
                              <Icon className="h-4 w-4" />
                            </span>
                          </div>

                          <span
                            className={cn(
                              "text-[11px] font-semibold",
                              step.priority ? "text-[#0E4D41]" : "text-[#63716E]"
                            )}
                          >
                            {step.meta}
                          </span>
                        </div>

                        <div>
                          <h3 className="text-[14.5px] font-bold text-[#203430] group-hover:text-[#0E4D41] transition-colors leading-snug">
                            {step.title}
                          </h3>
                          <p className="text-[12.5px] text-[#5F6F6B] mt-1 leading-relaxed">
                            {step.description}
                          </p>
                        </div>
                      </div>

                      <div className="flex items-center justify-between pt-2.5 border-t border-[#EBECEB]/80 text-xs font-semibold text-[#0E4D41]">
                        <span>{step.actionLabel || "Review"}</span>
                        <ArrowRight className="h-3.5 w-3.5 transition-transform duration-150 group-hover:translate-x-0.5" />
                      </div>
                    </button>
                  </div>
                );
              })}
            </div>
          )}
        </section>

        {/* Optional Quick-Add Deferred Continuation Draft Notice */}
        {continuationDraftId && onContinueSetup && (
          <div className="animate-fade-up-d2 rounded-2xl border border-[#DCE2E0] bg-white px-5 py-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs">
            <span className="text-[#4B5855] leading-relaxed">
              Extended Full Setup fields parked from Quick Add are safely saved in a linked continuation draft.
            </span>
            <button
              type="button"
              onClick={() => onContinueSetup(continuationDraftId)}
              className="h-10 px-4 rounded-xl border border-[#0E4D41] bg-[#F8FCF3] hover:bg-[#E4F2D3] text-[#0E4D41] font-semibold cursor-pointer shrink-0 transition-colors"
            >
              Resume Deferred Setup
            </button>
          </div>
        )}

        {/* 5. Redesigned Final Actions Row */}
        <footer className="print-hidden animate-fade-up-d3 pt-3 border-t border-[#EBECEB] flex flex-col lg:flex-row lg:items-center justify-between gap-3">
          <button
            type="button"
            onClick={() => onOpenProfile(employee.id, primaryCtaConfig.focus)}
            className="h-11 sm:h-12 px-6 rounded-[12px] bg-[#0E4D41] hover:bg-[#0B3C32] active:scale-[0.99] text-white text-[13px] font-semibold inline-flex items-center justify-center gap-2 cursor-pointer whitespace-nowrap shrink-0 transition-all shadow-2xs outline-none focus-visible:ring-2 focus-visible:ring-[#0E4D41]/35 w-full lg:w-auto"
          >
            <span>{primaryCtaConfig.label}</span>
            <ArrowRight className="h-4 w-4 shrink-0" />
          </button>

          <div className="flex flex-col sm:flex-row sm:flex-wrap items-stretch sm:items-center gap-2.5 w-full lg:w-auto lg:justify-end">
            <button
              type="button"
              onClick={onAddAnother}
              className="h-11 px-4 rounded-[12px] border border-[#DCE2E0] bg-white hover:bg-[#F7F9F8] hover:border-[#B8C4C0] text-[13px] font-semibold text-[#203430] inline-flex items-center justify-center gap-1.5 whitespace-nowrap cursor-pointer transition-colors outline-none focus-visible:ring-2 focus-visible:ring-[#0E4D41]/25 w-full sm:w-auto"
            >
              <Plus className="h-4 w-4 shrink-0 text-[#0E4D41]" />
              <span>Add Another Employee</span>
            </button>

            {onReuseConfig && (
              <button
                type="button"
                onClick={() => onReuseConfig(reusableOrgConfig)}
                title="Start a new employee using the same department, employment type, work model, and pay structure (personal details stay blank)"
                className="h-11 px-4 rounded-[12px] border border-[#DCE2E0] bg-white hover:bg-[#F7F9F8] hover:border-[#B8C4C0] text-[13px] font-semibold text-[#203430] inline-flex items-center justify-center gap-1.5 whitespace-nowrap cursor-pointer transition-colors outline-none focus-visible:ring-2 focus-visible:ring-[#0E4D41]/25 w-full sm:w-auto"
              >
                <Layers className="h-4 w-4 shrink-0 text-[#0E4D41]" />
                <span>Reuse Configuration</span>
              </button>
            )}

            <div className="flex items-center gap-2.5 w-full sm:w-auto">
              <button
                type="button"
                onClick={onBackToEmployees}
                className="h-11 px-4 rounded-[12px] border border-[#DCE2E0] bg-white hover:bg-[#F7F9F8] hover:border-[#B8C4C0] text-[13px] font-semibold text-[#203430] inline-flex items-center justify-center gap-1.5 whitespace-nowrap cursor-pointer transition-colors outline-none focus-visible:ring-2 focus-visible:ring-[#0E4D41]/25 flex-1 sm:flex-initial"
              >
                <Users className="h-4 w-4 shrink-0 text-[#63716E]" />
                <span>Back to Employees</span>
              </button>

              <div ref={moreMenuRef} className="relative shrink-0">
                <button
                  type="button"
                  onClick={() => setShowMore((v) => !v)}
                  aria-label="More onboarding actions"
                  aria-expanded={showMore}
                  aria-haspopup="menu"
                  className="h-11 w-11 rounded-[12px] border border-[#DCE2E0] bg-white hover:bg-[#F7F9F8] hover:border-[#B8C4C0] text-[#5F6F6B] hover:text-[#203430] flex items-center justify-center cursor-pointer transition-colors outline-none focus-visible:ring-2 focus-visible:ring-[#0E4D41]/25"
                >
                  <MoreHorizontal className="h-4 w-4" />
                </button>
                {showMore && (
                  <div
                    role="menu"
                    className="animate-popover-in absolute right-0 bottom-[52px] z-30 w-56 max-w-[calc(100vw-2rem)] bg-white border border-[#EBECEB] rounded-2xl shadow-xl p-1.5 text-xs space-y-0.5"
                  >
                  <button
                    type="button"
                    role="menuitem"
                    onClick={() => {
                      setShowMore(false);
                      onOpenProfile(employee.id, "profile");
                    }}
                    className="w-full text-left px-3 py-2.5 rounded-xl hover:bg-[#F7F9F8] text-[#203430] font-medium flex items-center gap-2 cursor-pointer"
                  >
                    <UserCheck className="h-3.5 w-3.5 text-[#0E4D41]" />
                    <span>View Employee Profile</span>
                  </button>
                  <button
                    type="button"
                    role="menuitem"
                    onClick={() => {
                      setShowMore(false);
                      handleCopyId();
                    }}
                    className="w-full text-left px-3 py-2.5 rounded-xl hover:bg-[#F7F9F8] text-[#203430] font-medium flex items-center gap-2 cursor-pointer"
                  >
                    <Copy className="h-3.5 w-3.5 text-[#0E4D41]" />
                    <span>Copy Employee ID ({employee.id})</span>
                  </button>
                  <button
                    type="button"
                    role="menuitem"
                    onClick={() => {
                      setShowMore(false);
                      window.print();
                    }}
                    className="w-full text-left px-3 py-2.5 rounded-xl hover:bg-[#F7F9F8] text-[#203430] font-medium flex items-center gap-2 cursor-pointer"
                  >
                    <Printer className="h-3.5 w-3.5 text-[#0E4D41]" />
                    <span>Print Onboarding Summary</span>
                  </button>
                </div>
              )}
              </div>
            </div>
          </div>
        </footer>
      </div>
    </div>
  );
}
