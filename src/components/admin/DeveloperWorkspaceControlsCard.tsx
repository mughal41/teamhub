import * as React from "react";
import { RotateCcw, Sliders, Lock } from "lucide-react";
import { cn } from "@/src/lib/utils";
import {
  FEATURE_FLAG_META,
  type FeatureFlagKey,
  resetDevFeatureFlags,
  setDevFeatureFlag,
  useFeatureFlags,
} from "../../lib/featureFlags";
import {
  resetRuntimeTopStatVariants,
  setRuntimeGlobalTopStatVariant,
  useTopStatVariant,
} from "../../lib/topStatConfig";

const TOGGLEABLE_KEYS: Extract<
  FeatureFlagKey,
  "batchOnboarding" | "spreadsheetImport" | "selfServiceInvites"
>[] = ["batchOnboarding", "spreadsheetImport", "selfServiceInvites"];

const INTEGRATION_KEYS: Extract<
  FeatureFlagKey,
  "externalEmailOutbox" | "secureDocumentVault" | "electronicSignatures" | "onboardingAutomation"
>[] = [
  "externalEmailOutbox",
  "secureDocumentVault",
  "electronicSignatures",
  "onboardingAutomation",
];

export function DeveloperWorkspaceControlsCard({
  onChanged,
  showPlannedIntegrations = true,
  className,
}: {
  onChanged?: (message: string) => void;
  showPlannedIntegrations?: boolean;
  className?: string;
}) {
  const flags = useFeatureFlags();
  const topStatVariant = useTopStatVariant();

  const handleToggle = (
    key: Extract<FeatureFlagKey, "batchOnboarding" | "spreadsheetImport" | "selfServiceInvites">,
    next: boolean
  ) => {
    setDevFeatureFlag(key, next);
    const meta = FEATURE_FLAG_META[key];
    onChanged?.(`${meta.label} ${next ? "enabled" : "disabled"}`);
  };

  const handleToggleTopStatStyle = () => {
    const next = topStatVariant === "header-band" ? "classic" : "header-band";
    setRuntimeGlobalTopStatVariant(next);
    onChanged?.(
      `Top KPI card style switched to ${next === "header-band" ? "Header Band" : "Classic"}`
    );
  };

  const handleReset = () => {
    resetDevFeatureFlags();
    resetRuntimeTopStatVariants();
    onChanged?.("Reset workspace capability flags and card theme to defaults");
  };

  return (
    <section
      aria-label="Developer and Prototype Capability Controls"
      className={cn(
        "bg-white rounded-[16px] border border-slate-100 p-4 sm:p-5 shadow-2xs space-y-4",
        className
      )}
    >
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-3 border-b border-[#EBECEB]">
        <div className="flex items-start gap-2.5">
          <div className="h-8 w-8 rounded-xl bg-[#E4F2D3] text-[#0E4D41] flex items-center justify-center shrink-0 mt-0.5">
            <Sliders className="h-4 w-4" />
          </div>
          <div>
            <h3 className="text-sm font-bold text-[#203430]">
              Workspace &amp; Prototype Capabilities
            </h3>
            <p className="text-xs text-[#63716E] mt-0.5">
              Authorized administrator controls for onboarding workflows and simulated environment capabilities.
            </p>
          </div>
        </div>

        <button
          type="button"
          onClick={handleReset}
          className="h-8 px-3 rounded-lg bg-white border border-[#DCE2E0] hover:bg-[#F7F9F8] text-[#203430] text-xs font-semibold inline-flex items-center gap-1.5 shrink-0 cursor-pointer self-start sm:self-auto"
        >
          <RotateCcw className="h-3.5 w-3.5 text-[#0E4D41]" />
          Reset to Defaults
        </button>
      </div>

      <div className="grid grid-cols-1 gap-2.5">
        <div className="flex items-start justify-between gap-4 p-3.5 rounded-xl border border-[#EBECEB] bg-[#FAFBFB]">
          <div className="min-w-0 space-y-1">
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-xs font-bold text-[#203430]">
                Top KPI Cards Header Band Style
              </span>
              <span className="text-[10.5px] font-semibold px-2 py-0.5 rounded-md bg-[#E4F2D3] text-[#0E4D41]">
                {topStatVariant === "header-band" ? "Header Band" : "Classic"}
              </span>
              <span className="text-[11px] font-medium text-[#63716E]">
                · UI Theme (Reversible)
              </span>
            </div>
            <p className="text-xs text-[#63716E] leading-relaxed">
              Switches top KPI bar cards across pages between the colored header-band layout and the classic white card layout.
            </p>
          </div>

          <button
            type="button"
            role="switch"
            aria-checked={topStatVariant === "header-band"}
            aria-label="Toggle Top KPI Cards Header Band Style"
            onClick={handleToggleTopStatStyle}
            className={cn(
              "relative inline-flex h-6 w-11 shrink-0 rounded-full border-2 border-transparent transition-colors mt-0.5 cursor-pointer",
              topStatVariant === "header-band" ? "bg-[#0E4D41]" : "bg-slate-300"
            )}
          >
            <span
              className={cn(
                "pointer-events-none inline-block h-5 w-5 transform rounded-full bg-white shadow-sm transition",
                topStatVariant === "header-band" ? "translate-x-5" : "translate-x-0"
              )}
            />
          </button>
        </div>

        {TOGGLEABLE_KEYS.map((key) => {
          const meta = FEATURE_FLAG_META[key];
          const active = flags[key];
          const disabledByParent = key === "spreadsheetImport" && !flags.batchOnboarding;
          return (
            <div
              key={key}
              className="flex items-start justify-between gap-4 p-3.5 rounded-xl border border-[#EBECEB] bg-[#FAFBFB]"
            >
              <div className="min-w-0 space-y-1">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="text-xs font-bold text-[#203430]">{meta.label}</span>
                  <span className="text-[10.5px] font-semibold px-2 py-0.5 rounded-md bg-[#E4F2D3] text-[#0E4D41]">
                    {meta.badge}
                  </span>
                  <span className="text-[11px] font-medium text-[#63716E]">
                    · {meta.environment}
                  </span>
                </div>
                <p className="text-xs text-[#63716E] leading-relaxed">{meta.description}</p>
                <p className="text-[11px] text-[#63716E]">
                  <strong className="font-semibold text-[#203430]">Dependencies:</strong>{" "}
                  {meta.dependencies}
                </p>
              </div>

              <button
                type="button"
                role="switch"
                aria-checked={active}
                aria-label={`Toggle ${meta.label}`}
                disabled={disabledByParent}
                onClick={() => handleToggle(key, !active)}
                className={cn(
                  "relative inline-flex h-6 w-11 shrink-0 rounded-full border-2 border-transparent transition-colors mt-0.5",
                  disabledByParent
                    ? "bg-slate-200 opacity-50 cursor-not-allowed"
                    : active
                      ? "bg-[#0E4D41] cursor-pointer"
                      : "bg-slate-300 cursor-pointer"
                )}
              >
                <span
                  className={cn(
                    "pointer-events-none inline-block h-5 w-5 transform rounded-full bg-white shadow-sm transition",
                    active ? "translate-x-5" : "translate-x-0"
                  )}
                />
              </button>
            </div>
          );
        })}
      </div>

      {showPlannedIntegrations && (
        <div className="space-y-2 pt-1">
          <p className="text-[11px] font-bold uppercase tracking-wider text-[#63716E]">
            External Integrations &amp; Simulated Services
          </p>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5">
            {INTEGRATION_KEYS.map((key) => {
              const meta = FEATURE_FLAG_META[key];
              return (
                <div
                  key={key}
                  className="p-3 rounded-xl border border-[#EBECEB] bg-white space-y-1"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-semibold text-[#203430] truncate">
                      {meta.label}
                    </span>
                    <span className="inline-flex items-center gap-1 text-[10.5px] font-medium text-[#63716E] shrink-0">
                      <Lock className="h-3 w-3" />
                      {meta.badge}
                    </span>
                  </div>
                  <p className="text-[11px] text-[#63716E] leading-snug">{meta.dependencies}</p>
                </div>
              );
            })}
          </div>
        </div>
      )}
    </section>
  );
}
