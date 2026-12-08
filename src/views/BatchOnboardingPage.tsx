import * as React from "react";
import { Navigate, useNavigate, useSearchParams } from "react-router-dom";
import {
  AlertCircle,
  ArrowLeft,
  ArrowRight,
  BookOpen,
  Briefcase,
  Check,
  CheckCircle2,
  Download,
  FileSpreadsheet,
  FolderPlus,
  Info,
  Layers,
  Pencil,
  Plus,
  RotateCcw,
  ShieldAlert,
  Sliders,
  Table2,
  LayoutGrid,
  Trash2,
  Undo2,
  Users,
  X,
} from "lucide-react";
import { AppLayout } from "../components/layout/AppLayout";
import { useAuth } from "../context/AuthContext";
import { SYNTHETIC_DATA_NOTICE, useFeatureFlags } from "../lib/featureFlags";
import {
  getCollection,
  getInitials,
  initialEmployees,
  initialPayStructures,
  type Employee,
  type PayStructure,
} from "../lib/db";
import {
  ORG_DEPARTMENTS,
  POLICY_BRIEFING_SECTIONS,
  getDocumentPolicyForType,
} from "../lib/onboardingPresets";
import {
  useBatchOnboarding,
  type BatchSharedConfigInput,
  type BatchWorkflowStage,
} from "../components/onboarding/batch/useBatchOnboarding";
import {
  BatchSharedConfigDrawer,
  INITIAL_BATCH_SHARED_CONFIG,
  SharedConfigurationEditor,
  SharedConfigurationPreviewPanel,
} from "../components/onboarding/batch/BatchSharedConfigDrawer";
import { BatchEmployeeDetailDrawer } from "../components/onboarding/batch/BatchEmployeeDetailDrawer";
import { SpreadsheetImportModal } from "../components/onboarding/batch/SpreadsheetImportModal";
import { CandidateImporterModal } from "../components/onboarding/CandidateImporterModal";
import {
  OnboardingStepper,
  type StepperStageStatus,
} from "../components/onboarding/OnboardingStepper";
import {
  TeamHubSelect,
  type TeamHubSelectOption,
} from "../components/ui/TeamHubSelect";
import { TeamHubDatePicker } from "../components/ui/DatePicker";
import { cn } from "@/src/lib/utils";

export default function BatchOnboardingPage() {
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const { user, canManage } = useAuth();
  const flags = useFeatureFlags();
  const canCreateEmployee = canManage("employees");

  const batch = useBatchOnboarding({
    actorName: user?.name || "Olivia Mason",
    actorRole: user?.roleLabel || "HR Manager",
  });

  const [viewMode, setViewMode] = React.useState<"table" | "cards">("table");
  const [showSharedDrawer, setShowSharedDrawer] = React.useState(false);
  const [detailRowId, setDetailRowId] = React.useState<string | null>(null);
  const [showClearConfirm, setShowClearConfirm] = React.useState(false);
  const [showCandidateModal, setShowCandidateModal] = React.useState(false);
  const [showPolicyModal, setShowPolicyModal] = React.useState(false);
  const [showCompTooltip, setShowCompTooltip] = React.useState(false);
  const [isEditingBatchName, setIsEditingBatchName] = React.useState(false);
  const [draftNameInput, setDraftNameInput] = React.useState(batch.batchName);
  const [visitedStages, setVisitedStages] = React.useState<BatchWorkflowStage[]>([batch.stage]);
  const [sharedTemplateId, setSharedTemplateId] = React.useState("");
  const [inlineSharedCfg, setInlineSharedCfg] = React.useState<BatchSharedConfigInput>({
    ...INITIAL_BATCH_SHARED_CONFIG,
  });

  const [showCsvModal, setShowCsvModal] = React.useState(
    searchParams.get("import") === "csv"
  );

  const workspaceTopRef = React.useRef<HTMLDivElement | null>(null);

  React.useEffect(() => {
    setDraftNameInput(batch.batchName);
  }, [batch.batchName]);

  React.useEffect(() => {
    setInlineSharedCfg((prev) => ({
      ...prev,
      scope: batch.selectedRowIds.length > 0 ? "selected" : "all",
    }));
  }, [batch.selectedRowIds.length]);

  React.useEffect(() => {
    setVisitedStages((prev) => (prev.includes(batch.stage) ? prev : [...prev, batch.stage]));
  }, [batch.stage]);

  const payStructures = React.useMemo(
    () => getCollection<PayStructure[]>("db_pay_structures", initialPayStructures),
    []
  );
  const managers = React.useMemo(() => {
    return getCollection<Employee[]>("db_employees", initialEmployees).filter(
      (e) => e.status !== "Draft" && e.status !== "Cancelled" && e.status !== "Archived"
    );
  }, []);

  const departmentOptions = React.useMemo<TeamHubSelectOption[]>(
    () => ORG_DEPARTMENTS.map((d) => ({ value: d, label: d })),
    []
  );

  const employmentTypeOptions = React.useMemo<TeamHubSelectOption[]>(
    () => [
      { value: "Full-Time", label: "Full-Time" },
      { value: "Part-Time", label: "Part-Time" },
      { value: "Contract", label: "Contract" },
      { value: "Internship", label: "Internship" },
    ],
    []
  );

  const workModelOptions = React.useMemo<TeamHubSelectOption[]>(
    () => [
      { value: "On-Site", label: "On-Site" },
      { value: "Hybrid", label: "Hybrid" },
      { value: "Remote", label: "Remote" },
    ],
    []
  );

  const autoImportedRef = React.useRef(false);
  React.useEffect(() => {
    if (autoImportedRef.current) return;
    if (flags.batchOnboarding && searchParams.get("from") === "recruitment") {
      autoImportedRef.current = true;
      batch.importHiredCandidates();
    }
  }, [batch, flags.batchOnboarding, searchParams]);

  const uniqueBatchPolicies = React.useMemo(() => {
    const map = new Map<
      string,
      { id: string; label: string; tier: string; types: string[] }
    >();
    batch.rows.forEach((r) => {
      const specs = getDocumentPolicyForType(r.employmentType, r.officeLocation);
      specs.forEach((s) => {
        if (s.tier === "optional") return;
        const ex = map.get(s.id);
        if (ex) {
          if (!ex.types.includes(r.employmentType)) ex.types.push(r.employmentType);
        } else {
          map.set(s.id, {
            id: s.id,
            label: s.label,
            tier: s.tier,
            types: [r.employmentType],
          });
        }
      });
    });
    return Array.from(map.values());
  }, [batch.rows]);

  const inlineSharedDiff = React.useMemo(
    () => batch.previewSharedConfigDiff(inlineSharedCfg),
    [batch, inlineSharedCfg]
  );

  if (!canCreateEmployee) {
    return <Navigate to="/employees" replace />;
  }

  if (!flags.batchOnboarding) {
    return (
      <AppLayout
        title="Multi-Employee Onboarding"
        breadcrumbs={[
          { label: "Dashboard", href: "/" },
          { label: "Employees", href: "/employees" },
          { label: "Batch Onboarding" },
        ]}
      >
        <div className="max-w-xl mx-auto bg-white rounded-2xl border border-[#EBECEB] p-6 sm:p-8 space-y-4 text-left">
          <div className="flex items-start gap-3">
            <div className="h-10 w-10 rounded-xl bg-[#F2F4F3] text-[#0E4D41] flex items-center justify-center shrink-0">
              <Sliders className="h-5 w-5" />
            </div>
            <div>
              <h1 className="font-display text-lg font-bold text-[#203430]">
                Batch Onboarding Unavailable
              </h1>
              <p className="text-xs text-[#63716E] mt-1 leading-relaxed">
                Multi-employee batch onboarding is currently disabled in workspace capability settings. Contact your System Administrator to enable it.
              </p>
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-3 pt-2">
            <button
              type="button"
              onClick={() => navigate("/employees/new")}
              className="h-10 px-4 rounded-lg bg-[#0E4D41] hover:bg-[#0B3C32] text-white text-xs font-semibold cursor-pointer"
            >
              Open Individual Onboarding
            </button>
            <button
              type="button"
              onClick={() => navigate("/employees")}
              className="h-10 px-4 rounded-lg border border-[#DCE2E0] bg-white hover:bg-[#F7F9F8] text-xs font-semibold text-[#203430] cursor-pointer"
            >
              Back to Employees
            </button>
          </div>
        </div>
      </AppLayout>
    );
  }

  const displayedRows = batch.needsAttentionOnly
    ? batch.evaluatedRows.filter((item) => !item.isReady)
    : batch.evaluatedRows;

  const allSelected =
    displayedRows.length > 0 &&
    displayedRows.every((d) => batch.selectedRowIds.includes(d.row.rowId));

  const detailEvaluated = detailRowId
    ? batch.evaluatedRows.find((e) => e.row.rowId === detailRowId) || null
    : null;

  const hasPopulatedRoster = batch.rows.some(
    (r) => r.fullName.trim() || r.workEmail.trim() || r.jobTitle.trim()
  );
  const protectedOverridesCount = batch.rows.filter((r) =>
    Object.values(r.manualOverrides).some(Boolean)
  ).length;
  const candidateLockedCount = batch.rows.filter((r) => Boolean(r.candidateId)).length;

  const selectedReadyCount = batch.evaluatedRows.filter(
    (e) => e.isReady && batch.selectedRowIds.includes(e.row.rowId)
  ).length;

  const duplicateEmailCount = batch.evaluatedRows.filter((e) =>
    e.errors.some((err) => err.message.toLowerCase().includes("duplicate"))
  ).length;

  const allBriefingShared =
    batch.rows.length > 0 && batch.rows.every((r) => Boolean(r.policyHandbookAcknowledged));

  const goToStage = (nextStage: BatchWorkflowStage) => {
    batch.setStage(nextStage);
    window.requestAnimationFrame(() => {
      workspaceTopRef.current?.scrollIntoView({ behavior: "smooth", block: "start" });
    });
  };

  const commitInlineBatchName = () => {
    batch.renameBatch(draftNameInput.trim() || "Hiring Batch Cohort");
    setIsEditingBatchName(false);
  };

  const stageStatus = (id: BatchWorkflowStage): StepperStageStatus => {
    if (batch.stage === id) return "current";
    if (id === 1) return hasPopulatedRoster ? "completed" : "incomplete";
    if (id === 2) {
      if (visitedStages.includes(2) && hasPopulatedRoster) return "completed";
      return hasPopulatedRoster && batch.readyCount > 0 ? "completed" : "incomplete";
    }
    if (id === 3) {
      if (batch.attentionCount > 0) {
        return visitedStages.includes(3) ? "attention" : "incomplete";
      }
      return batch.readyCount > 0 ? "completed" : "incomplete";
    }
    return batch.commitSummary && batch.commitSummary.succeeded.length > 0
      ? "completed"
      : "incomplete";
  };

  const stepperStages = [
    {
      id: 1 as const,
      title: "Build Your Team",
      subtitle: `${batch.rows.length} hire${batch.rows.length === 1 ? "" : "s"} in cohort`,
      status: stageStatus(1),
    },
    {
      id: 2 as const,
      title: "Configure Together",
      subtitle: "Shared presets & defaults",
      status: stageStatus(2),
    },
    {
      id: 3 as const,
      title: "Review & Resolve",
      subtitle:
        batch.attentionCount > 0
          ? `${batch.attentionCount} need attention`
          : "All details valid",
      status: stageStatus(3),
    },
    {
      id: 4 as const,
      title: "Add Your Employees",
      subtitle: `${batch.readyCount} ready to add`,
      status: stageStatus(4),
    },
  ];

  const primaryCompDisplay =
    batch.compensationSummary.length > 0
      ? batch.compensationSummary.map(
          (g) => `${g.currency} ${g.total.toLocaleString()} / ${g.frequency}`
        )
      : ["No pay amounts set"];

  const firstUnreadyRow = batch.evaluatedRows.find((e) => !e.isReady);

  return (
    <AppLayout
      title="Multi-Employee Onboarding"
      breadcrumbs={[
        { label: "Dashboard", href: "/" },
        { label: "Employees", href: "/employees" },
        { label: "Batch Onboarding" },
      ]}
    >
      <div
        ref={workspaceTopRef}
        className="space-y-4 pb-10 max-w-[1400px] mx-auto text-left scroll-mt-20"
      >
        {/* Consolidated Workspace Header: Active Batch Name + Controls + Connected 4-Stage Stepper */}
        <div className="bg-white rounded-2xl border border-[#EBECEB] p-4 sm:p-5 space-y-4">
          <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
            <div className="flex items-start gap-3 min-w-0">
              <button
                type="button"
                onClick={() => navigate("/employees")}
                aria-label="Back to employees"
                className="h-9 w-9 rounded-lg border border-[#DCE2E0] bg-white hover:bg-[#F7F9F8] text-[#203430] flex items-center justify-center shrink-0 cursor-pointer"
              >
                <ArrowLeft className="h-4 w-4" />
              </button>

              <div className="min-w-0 flex-1 space-y-1">
                <div className="flex items-center gap-2 flex-wrap">
                  {isEditingBatchName ? (
                    <div className="flex items-center gap-1.5">
                      <input
                        type="text"
                        autoFocus
                        aria-label="Batch draft name"
                        value={draftNameInput}
                        onChange={(e) => setDraftNameInput(e.target.value)}
                        onBlur={commitInlineBatchName}
                        onKeyDown={(e) => {
                          if (e.key === "Enter") commitInlineBatchName();
                          if (e.key === "Escape") {
                            setDraftNameInput(batch.batchName);
                            setIsEditingBatchName(false);
                          }
                        }}
                        className="h-8 px-2.5 rounded-lg border border-[#0E4D41] bg-[#FAFBFB] font-display text-base font-bold text-[#203430] outline-none"
                      />
                      <button
                        type="button"
                        onMouseDown={(e) => {
                          e.preventDefault();
                          commitInlineBatchName();
                        }}
                        aria-label="Save batch name"
                        className="h-8 w-8 rounded-lg bg-[#0E4D41] text-white flex items-center justify-center cursor-pointer"
                      >
                        <Check className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  ) : (
                    <div className="flex items-center gap-1.5 min-w-0">
                      <h1 className="font-display text-[20px] font-bold text-[#203430] leading-tight truncate">
                        {batch.batchName}
                      </h1>
                      <button
                        type="button"
                        onClick={() => setIsEditingBatchName(true)}
                        aria-label="Rename batch cohort"
                        title="Rename batch cohort"
                        className="h-7 w-7 rounded-md hover:bg-[#F4F6F5] text-[#63716E] hover:text-[#0E4D41] flex items-center justify-center cursor-pointer shrink-0"
                      >
                        <Pencil className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  )}

                  <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-md bg-[#E4F2D3]/70 border border-[#DCE2E0] text-[11px] font-semibold text-[#0E4D41]">
                    <span className="h-1.5 w-1.5 rounded-full bg-[#35BFA3]" />
                    Draft · Saved locally
                  </span>

                  {batch.drafts.length > 1 && (
                    <div className="w-[175px]">
                      <TeamHubSelect
                        size="xs"
                        ariaLabel="Switch saved batch draft"
                        value={batch.activeDraftId}
                        options={batch.drafts.map((d) => ({
                          value: d.draftId,
                          label: d.name,
                          subtitle: `${d.rows.length} row${d.rows.length === 1 ? "" : "s"}`,
                        }))}
                        onChange={(id) => batch.switchDraft(id)}
                      />
                    </div>
                  )}

                  <button
                    type="button"
                    onClick={() => batch.createNewDraft()}
                    className="h-7 px-2.5 rounded-lg border border-[#DCE2E0] bg-white hover:bg-[#F7F9F8] text-[11px] font-semibold text-[#0E4D41] inline-flex items-center gap-1 cursor-pointer"
                  >
                    <FolderPlus className="h-3 w-3" />
                    New Batch
                  </button>

                  {batch.drafts.length > 1 && (
                    <button
                      type="button"
                      onClick={() => batch.deleteDraft(batch.activeDraftId)}
                      aria-label="Delete current batch draft"
                      title="Delete current batch draft"
                      className="h-7 w-7 rounded-lg border border-[#DCE2E0] bg-white hover:bg-[#F1F5F9] hover:border-[#94A3B8] text-[#63716E] hover:text-[#203430] inline-flex items-center justify-center cursor-pointer"
                    >
                      <Trash2 className="h-3 w-3" />
                    </button>
                  )}
                </div>

                <p className="text-xs text-[#63716E]">
                  Build your cohort, apply shared defaults, resolve issues, and add ready hires together.
                </p>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={() => setShowCandidateModal(true)}
                className="h-9 px-3 rounded-lg border border-[#0E4D41] bg-[#E4F2D3]/60 hover:bg-[#E4F2D3] text-[#0E4D41] text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap cursor-pointer"
              >
                <Briefcase className="h-3.5 w-3.5 shrink-0" />
                Import Hired
              </button>

              {flags.spreadsheetImport && (
                <button
                  type="button"
                  onClick={() => setShowCsvModal(true)}
                  className="h-9 px-3 rounded-lg border border-[#DCE2E0] bg-white hover:bg-[#F7F9F8] text-[#203430] text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap cursor-pointer"
                >
                  <FileSpreadsheet className="h-3.5 w-3.5 text-[#0E4D41] shrink-0" />
                  Import CSV
                </button>
              )}

              <button
                type="button"
                onClick={() => {
                  if (batch.stage === 2) {
                    setShowSharedDrawer(true);
                  } else {
                    goToStage(2);
                  }
                }}
                className={cn(
                  "h-9 px-3 rounded-lg border text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap cursor-pointer",
                  batch.stage === 2
                    ? "border-[#0E4D41] bg-[#F8FCF3] text-[#0E4D41]"
                    : "border-[#DCE2E0] bg-white hover:bg-[#F7F9F8] text-[#203430]"
                )}
              >
                <Sliders className="h-3.5 w-3.5 text-[#0E4D41] shrink-0" />
                Shared Config
                {batch.selectedRowIds.length > 0 ? ` (${batch.selectedRowIds.length})` : ""}
              </button>

              <button
                type="button"
                onClick={() => batch.addRow()}
                className="h-9 px-3 rounded-lg border border-[#DCE2E0] bg-white hover:bg-[#F7F9F8] text-[#0E4D41] text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap cursor-pointer"
              >
                <Plus className="h-3.5 w-3.5 shrink-0" />
                Add Row
              </button>
            </div>
          </div>

          <div className="pt-3 border-t border-[#EBECEB]">
            <OnboardingStepper
              stages={stepperStages}
              currentId={batch.stage}
              onSelect={(next) => goToStage(next)}
              ariaLabel="Batch onboarding workflow stages"
            />
          </div>
        </div>

        {/* Undo bar only shown when a recent shared config apply can be reverted */}
        {batch.canUndoSharedConfig && (
          <div className="rounded-xl border border-[#DCE2E0] bg-[#F8FCF3] px-4 py-2.5 flex flex-wrap items-center justify-between gap-3 text-xs text-[#203430]">
            <div className="flex items-center gap-2">
              <CheckCircle2 className="h-4 w-4 text-[#0E4D41] shrink-0" />
              <span>
                <strong>{batch.lastSharedConfigLabel || "Shared defaults applied"}.</strong> Accepted candidate offers and protected row edits were preserved.
              </span>
            </div>
            <button
              type="button"
              onClick={batch.undoLastSharedConfig}
              className="h-7 px-2.5 rounded-lg border border-[#0E4D41] bg-white hover:bg-[#E4F2D3] text-[11px] font-semibold text-[#0E4D41] inline-flex items-center gap-1 cursor-pointer shrink-0"
            >
              <Undo2 className="h-3 w-3" />
              Undo Shared Config
            </button>
          </div>
        )}

        {/* Partial / Completed Commit Result Banner */}
        {batch.commitSummary && (
          <div
            role="status"
            className="rounded-2xl border border-[#EBECEB] bg-white p-4 space-y-3"
          >
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
              <div className="flex items-center gap-2 text-xs font-bold text-[#203430]">
                <CheckCircle2 className="h-4 w-4 text-[#0E4D41] shrink-0" />
                <span>
                  {batch.commitSummary.succeeded.length} of {batch.commitSummary.totalAttempted}{" "}
                  employees successfully added
                  {batch.commitSummary.failed.length > 0
                    ? ` · ${batch.commitSummary.failed.length} unresolved row(s) retained below`
                    : ""}
                </span>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                {batch.commitSummary.failed.length > 0 && (
                  <button
                    type="button"
                    onClick={() => batch.exportErrorCsv(batch.commitSummary!)}
                    className="h-8 px-3 rounded-lg border border-[#DCE2E0] bg-white text-xs font-semibold text-[#203430] inline-flex items-center gap-1.5 cursor-pointer"
                  >
                    <Download className="h-3.5 w-3.5" />
                    Export Error CSV
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => navigate("/employees")}
                  className="h-8 px-3.5 rounded-lg bg-[#0E4D41] text-white text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
                >
                  <Users className="h-3.5 w-3.5" />
                  View Employees
                </button>
              </div>
            </div>

            {batch.commitSummary.succeeded.length > 0 && (
              <div className="flex flex-wrap gap-2 text-xs">
                {batch.commitSummary.succeeded.map((s) => (
                  <button
                    key={s.employee.id}
                    type="button"
                    onClick={() => navigate(`/employees/${s.employee.id}`)}
                    className="px-2.5 py-1 rounded-lg bg-[#F8FCF3] border border-[#DCE2E0] hover:border-[#0E4D41] text-[#0E4D41] font-medium cursor-pointer"
                  >
                    {s.employee.name} ({s.employee.id}) →
                  </button>
                ))}
              </div>
            )}

            {batch.commitSummary.failed.length > 0 && (
              <ul className="text-xs text-[#334155] bg-[#F7F9F8] border border-[#CBD5E1] rounded-xl p-3 space-y-1.5">
                {batch.commitSummary.failed.map((f) => {
                  const stillExists = batch.rows.some((r) => r.rowId === f.rowId);
                  return (
                    <li
                      key={f.rowId}
                      className="flex flex-col sm:flex-row sm:items-center justify-between gap-2"
                    >
                      <span>
                        <strong>{f.name}:</strong> {f.reasons.join("; ")}
                      </span>
                      {stillExists && (
                        <div className="flex items-center gap-1.5 shrink-0">
                          <button
                            type="button"
                            onClick={() => setDetailRowId(f.rowId)}
                            className="h-7 px-2.5 rounded-md border border-[#CBD5E1] bg-white hover:bg-[#F1F5F9] text-[11px] font-semibold text-[#203430] cursor-pointer"
                          >
                            Fix Row
                          </button>
                          <button
                            type="button"
                            onClick={() => batch.commitBatch("single", f.rowId)}
                            className="h-7 px-2.5 rounded-md bg-[#0E4D41] text-white text-[11px] font-semibold cursor-pointer"
                          >
                            Retry
                          </button>
                        </div>
                      )}
                    </li>
                  );
                })}
              </ul>
            )}
          </div>
        )}

        {/* 4-Metric KPI Summary Strip (matches Reference Image 4) */}
        <div className="grid grid-cols-1 min-[375px]:grid-cols-2 lg:grid-cols-4 gap-3 text-left">
          <div className="bg-white rounded-2xl border border-[#EBECEB] px-4 py-3 flex items-center gap-3">
            <div className="h-9 w-9 rounded-xl bg-[#F4F6F5] text-[#0E4D41] flex items-center justify-center shrink-0">
              <Users className="h-4 w-4" />
            </div>
            <div className="min-w-0">
              <span className="text-[11px] font-medium text-[#63716E] block truncate">
                Total Employees
              </span>
              <span className="text-lg font-bold text-[#203430] tabular-nums">
                {batch.rows.length}
              </span>
            </div>
          </div>

          <div className="bg-white rounded-2xl border border-[#EBECEB] px-4 py-3 flex items-center gap-3">
            <div className="h-9 w-9 rounded-xl bg-[#E4F2D3] text-[#0E4D41] flex items-center justify-center shrink-0">
              <CheckCircle2 className="h-4 w-4" />
            </div>
            <div className="min-w-0">
              <span className="text-[11px] font-medium text-[#63716E] block truncate">
                Ready to Add
              </span>
              <span className="text-lg font-bold text-[#0E4D41] tabular-nums">
                {batch.readyCount}
              </span>
            </div>
          </div>

          <div className="bg-white rounded-2xl border border-[#EBECEB] px-4 py-3 flex items-center gap-3">
            <div
              className={cn(
                "h-9 w-9 rounded-xl flex items-center justify-center shrink-0",
                batch.attentionCount > 0
                  ? "bg-[#F1F5F9] text-[#334155]"
                  : "bg-[#F4F6F5] text-[#63716E]"
              )}
            >
              <AlertCircle className="h-4 w-4" />
            </div>
            <div className="min-w-0">
              <span className="text-[11px] font-medium text-[#63716E] block truncate">
                Needs Attention
              </span>
              <span
                className={cn(
                  "text-lg font-bold tabular-nums",
                  batch.attentionCount > 0 ? "text-[#334155]" : "text-[#203430]"
                )}
              >
                {batch.attentionCount}
              </span>
            </div>
          </div>

          <div className="relative bg-white rounded-2xl border border-[#EBECEB] px-4 py-3 flex items-center gap-3">
            <div className="h-9 w-9 rounded-xl bg-[#E4F2D3]/70 text-[#0E4D41] flex items-center justify-center shrink-0">
              <Layers className="h-4 w-4" />
            </div>
            <div className="min-w-0 flex-1">
              <div className="flex items-center gap-1">
                <span className="text-[11px] font-medium text-[#63716E] truncate">
                  Draft Compensation Total
                </span>
                <button
                  type="button"
                  onClick={() => setShowCompTooltip((v) => !v)}
                  aria-label="Compensation grouping details"
                  className="text-[#63716E] hover:text-[#0E4D41] cursor-pointer shrink-0"
                >
                  <Info className="h-3.5 w-3.5" />
                </button>
              </div>
              <div className="text-xs sm:text-sm font-bold text-[#203430] tabular-nums leading-snug mt-0.5 space-y-0.5">
                {primaryCompDisplay.slice(0, 2).map((line) => (
                  <div key={line} className="truncate">
                    {line}
                  </div>
                ))}
                {primaryCompDisplay.length > 2 && (
                  <div className="text-[11px] font-medium text-[#63716E]">
                    +{primaryCompDisplay.length - 2} more pay group(s)
                  </div>
                )}
              </div>
            </div>

            {showCompTooltip && (
              <div className="absolute right-0 top-full mt-1.5 z-30 w-64 rounded-xl border border-[#DCE2E0] bg-white p-3 shadow-lg text-[11px] text-[#203430] space-y-1">
                <p className="font-bold text-[#0E4D41]">Grouped Base Cash Totals</p>
                <p className="text-[#63716E] leading-relaxed">
                  Base compensation is summed separately by currency and pay frequency (Hourly, Bi-Weekly, Monthly) and excludes employer-funded non-cash benefits.
                </p>
              </div>
            )}
          </div>
        </div>

        {/* STAGE 1: BUILD YOUR TEAM */}
        {batch.stage === 1 && (
          <div className="bg-white rounded-2xl border border-[#EBECEB] overflow-hidden">
            {/* Toolbar matching Reference Image 4 */}
            <div className="px-4 py-3 border-b border-[#EBECEB] flex flex-wrap items-center justify-between gap-3">
              <div className="flex flex-wrap items-center gap-2 text-xs">
                <span className="font-bold text-sm text-[#203430] mr-1 tabular-nums">
                  Employees ({batch.rows.length})
                </span>
                {batch.selectedRowIds.length > 0 && (
                  <span className="px-2 py-0.5 rounded-md bg-[#E4F2D3] text-[#0E4D41] text-[11px] font-semibold tabular-nums">
                    {batch.selectedRowIds.length} selected
                  </span>
                )}
                <button
                  type="button"
                  onClick={() => batch.setNeedsAttentionOnly(false)}
                  className={cn(
                    "h-8 px-3 rounded-lg border font-semibold cursor-pointer tabular-nums",
                    !batch.needsAttentionOnly
                      ? "border-[#0E4D41] bg-[#E4F2D3] text-[#0E4D41]"
                      : "border-[#DCE2E0] bg-white text-[#63716E]"
                  )}
                >
                  All ({batch.rows.length})
                </button>
                <button
                  type="button"
                  onClick={() => batch.setNeedsAttentionOnly(true)}
                  className={cn(
                    "h-8 px-3 rounded-lg border font-semibold cursor-pointer tabular-nums",
                    batch.needsAttentionOnly
                      ? "border-[#0E4D41] bg-[#F1F5F9] text-[#203430]"
                      : "border-[#DCE2E0] bg-white text-[#63716E]"
                  )}
                >
                  Needs Attention ({batch.attentionCount})
                </button>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                {batch.selectedRowIds.length > 0 && (
                  <>
                    <button
                      type="button"
                      onClick={() => goToStage(2)}
                      className="h-8 px-3 rounded-lg border border-[#0E4D41] bg-[#F8FCF3] hover:bg-[#E4F2D3] text-[#0E4D41] text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
                    >
                      <Sliders className="h-3.5 w-3.5" />
                      Edit Selected ({batch.selectedRowIds.length})
                    </button>
                    <button
                      type="button"
                      onClick={batch.removeSelectedRows}
                      className="h-8 px-2.5 rounded-lg border border-[#DCE2E0] bg-white hover:bg-[#F1F5F9] hover:border-[#94A3B8] text-[#475569] hover:text-[#203430] text-xs font-semibold inline-flex items-center gap-1 cursor-pointer"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                      Remove
                    </button>
                  </>
                )}

                <div
                  role="group"
                  aria-label="Workspace view layout"
                  className="inline-flex p-0.5 rounded-lg bg-[#F4F6F5] border border-[#EBECEB]"
                >
                  <button
                    type="button"
                    onClick={() => setViewMode("table")}
                    className={cn(
                      "h-7 px-2.5 rounded-md text-xs font-semibold inline-flex items-center gap-1 cursor-pointer",
                      viewMode === "table"
                        ? "bg-white text-[#0E4D41] shadow-2xs"
                        : "text-[#63716E]"
                    )}
                  >
                    <Table2 className="h-3.5 w-3.5" />
                    Table
                  </button>
                  <button
                    type="button"
                    onClick={() => setViewMode("cards")}
                    className={cn(
                      "h-7 px-2.5 rounded-md text-xs font-semibold inline-flex items-center gap-1 cursor-pointer",
                      viewMode === "cards"
                        ? "bg-white text-[#0E4D41] shadow-2xs"
                        : "text-[#63716E]"
                    )}
                  >
                    <LayoutGrid className="h-3.5 w-3.5" />
                    Cards
                  </button>
                </div>

                <button
                  type="button"
                  onClick={() => batch.addMultipleRows(3)}
                  className="h-8 px-2.5 rounded-lg border border-[#DCE2E0] bg-white hover:bg-[#F7F9F8] text-xs font-semibold text-[#203430] cursor-pointer hidden sm:inline-flex items-center gap-1"
                >
                  +3 Rows
                </button>

                <button
                  type="button"
                  onClick={() => setShowClearConfirm(true)}
                  className="h-8 px-2 text-xs font-semibold text-[#63716E] hover:text-[#203430] inline-flex items-center gap-1 cursor-pointer"
                >
                  <RotateCcw className="h-3 w-3" />
                  Clear Draft
                </button>
              </div>
            </div>

            {viewMode === "table" ? (
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse min-w-[900px]">
                  <thead>
                    <tr className="bg-[#FAFBFB] border-b border-[#EBECEB] text-[10.5px] font-bold uppercase tracking-wider text-[#63716E]">
                      <th className="px-2 py-3 w-8">
                        <input
                          type="checkbox"
                          aria-label="Select all visible rows"
                          checked={allSelected}
                          onChange={(e) => {
                            if (e.target.checked) {
                              batch.setSelectedRowIds(displayedRows.map((d) => d.row.rowId));
                            } else {
                              batch.setSelectedRowIds([]);
                            }
                          }}
                          className="accent-[#0E4D41]"
                        />
                      </th>
                      <th className="px-1 py-3">Employee</th>
                      <th className="px-1 py-3">Work Email</th>
                      <th className="px-1 py-3">Department</th>
                      <th className="px-1 py-3">Job Title</th>
                      <th className="px-1 py-3">Type &amp; Model</th>
                      <th className="px-1 py-3">Join Date</th>
                      <th className="px-1 py-3">Comp</th>
                      <th className="px-1 py-3 min-w-[146px]">Readiness</th>
                      <th className="px-1.5 py-3 text-center">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#EBECEB] text-xs">
                    {displayedRows.map(({ row, errors, isReady }, rowIdx) => {
                      const isSelected = batch.selectedRowIds.includes(row.rowId);
                      const rowLabel = row.fullName || `row ${rowIdx + 1}`;
                      const missingSummary = errors.map((e) => e.label).join(", ");
                      return (
                        <tr
                          key={row.rowId}
                          className={cn(
                            isSelected ? "bg-[#F8FCF3]" : "bg-white hover:bg-[#FAFBFB]"
                          )}
                        >
                          <td className="px-2 py-2.5 align-top">
                            <input
                              type="checkbox"
                              aria-label={`Select ${rowLabel}`}
                              checked={isSelected}
                              onChange={(e) => {
                                if (e.target.checked) {
                                  batch.setSelectedRowIds((prev) => [...prev, row.rowId]);
                                } else {
                                  batch.setSelectedRowIds((prev) =>
                                    prev.filter((id) => id !== row.rowId)
                                  );
                                }
                              }}
                              className="accent-[#0E4D41] mt-2.5"
                            />
                          </td>

                          <td className="px-1 py-2 align-top min-w-[118px]">
                            <div className="flex items-center gap-1.5">
                              {row.avatar ? (
                                <img
                                  src={row.avatar}
                                  alt={row.fullName || "Hire"}
                                  className="h-7 w-7 rounded-lg object-cover border border-[#DCE2E0] shrink-0"
                                />
                              ) : (
                                <span className="h-7 w-7 rounded-lg bg-[#E4F2D3] text-[#0E4D41] text-[10px] font-bold flex items-center justify-center shrink-0">
                                  {getInitials(row.fullName || "NE")}
                                </span>
                              )}
                              <input
                                type="text"
                                aria-label={`Full name for row ${rowIdx + 1}`}
                                value={row.fullName}
                                onChange={(e) =>
                                  batch.updateRowField(row.rowId, "fullName", e.target.value)
                                }
                                placeholder="Full name"
                                className="w-full h-9 px-2 rounded-lg border border-[#DCE2E0] bg-white text-xs focus:outline-none focus:border-[#0E4D41]"
                              />
                            </div>
                          </td>

                          <td className="px-1 py-2 align-top min-w-[124px]">
                            <input
                              type="email"
                              aria-label={`Work email for ${rowLabel}`}
                              value={row.workEmail}
                              onChange={(e) =>
                                batch.updateRowField(row.rowId, "workEmail", e.target.value)
                              }
                              placeholder="name@teamhub.io"
                              className="w-full h-9 px-2 rounded-lg border border-[#DCE2E0] bg-white text-xs focus:outline-none focus:border-[#0E4D41]"
                            />
                          </td>

                          <td className="px-1 py-2 align-top min-w-[104px]">
                            <TeamHubSelect
                              size="sm"
                              minMenuWidth={185}
                              ariaLabel={`Department for ${rowLabel}`}
                              value={row.department}
                              options={departmentOptions}
                              onChange={(val) =>
                                batch.updateRowField(row.rowId, "department", val)
                              }
                            />
                          </td>

                          <td className="px-1 py-2 align-top min-w-[96px]">
                            <input
                              type="text"
                              aria-label={`Job title for ${rowLabel}`}
                              value={row.jobTitle}
                              onChange={(e) =>
                                batch.updateRowField(row.rowId, "jobTitle", e.target.value)
                              }
                              placeholder="Role title"
                              className="w-full h-9 px-2 rounded-lg border border-[#DCE2E0] bg-white text-xs focus:outline-none focus:border-[#0E4D41]"
                            />
                          </td>

                          <td className="px-1 py-2 align-top space-y-1.5 min-w-[92px]">
                            <TeamHubSelect
                              size="xs"
                              minMenuWidth={145}
                              ariaLabel={`Employment type for ${rowLabel}`}
                              value={row.employmentType}
                              options={employmentTypeOptions}
                              onChange={(val) =>
                                batch.updateRowField(row.rowId, "employmentType", val, "type")
                              }
                            />
                            <TeamHubSelect
                              size="xs"
                              minMenuWidth={145}
                              ariaLabel={`Work model for ${rowLabel}`}
                              value={row.workModel}
                              options={workModelOptions}
                              onChange={(val) =>
                                batch.updateRowField(row.rowId, "workModel", val, "model")
                              }
                            />
                          </td>

                          <td className="px-1 py-2 align-top">
                            <TeamHubDatePicker
                              mode="date"
                              enableYearSelect
                              valueISO={row.joinDateISO}
                              onChangeISO={(iso) =>
                                batch.updateRowField(
                                  row.rowId,
                                  "joinDateISO",
                                  iso,
                                  "joinDateISO"
                                )
                              }
                              ariaLabel={`Joining date for ${rowLabel}`}
                              align="left"
                              buttonClassName="h-9 px-2 text-xs rounded-lg border-[#DCE2E0] w-[104px] tabular-nums"
                            />
                          </td>

                          <td className="px-1 py-2 align-top">
                            <div className="flex items-center gap-1">
                              <span className="text-[10px] font-semibold text-[#63716E]">
                                {row.currency}
                              </span>
                              <input
                                type="text"
                                inputMode="decimal"
                                aria-label={`Starting compensation for ${rowLabel}`}
                                value={row.salaryAmount}
                                onChange={(e) =>
                                  batch.updateRowField(
                                    row.rowId,
                                    "salaryAmount",
                                    e.target.value,
                                    "salary"
                                  )
                                }
                                placeholder="3000"
                                className="w-[56px] h-9 px-1.5 rounded-lg border border-[#DCE2E0] bg-white text-xs tabular-nums focus:outline-none focus:border-[#0E4D41]"
                              />
                            </div>
                            <span className="text-[10px] text-[#63716E] block mt-0.5 pl-6">
                              /{row.payFrequency}
                            </span>
                          </td>

                          <td className="px-1 py-2 align-top min-w-[146px] max-w-[180px]">
                            {isReady ? (
                              <div className="space-y-0.5">
                                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-[#E4F2D3] text-[#0E4D41] text-[11px] font-bold whitespace-nowrap">
                                  <CheckCircle2 className="h-3.5 w-3.5" />
                                  Ready
                                </span>
                                <p className="text-[10.5px] text-[#63716E] leading-snug">
                                  All requirements met
                                </p>
                              </div>
                            ) : (
                              <button
                                type="button"
                                onClick={() => setDetailRowId(row.rowId)}
                                className="text-left space-y-1 cursor-pointer group"
                              >
                                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-[#F1F5F9] border border-[#CBD5E1] text-[#334155] text-[10.5px] font-bold whitespace-nowrap">
                                  <AlertCircle className="h-3 w-3 shrink-0 text-[#475569]" />
                                  Needs Attention ({errors.length})
                                </span>
                                <p className="text-[11px] text-[#475569] leading-snug group-hover:underline">
                                  Missing: {missingSummary}
                                </p>
                              </button>
                            )}
                          </td>

                          <td className="px-1.5 py-2 align-top">
                            <div className="flex items-center justify-center gap-1">
                              <button
                                type="button"
                                onClick={() => setDetailRowId(row.rowId)}
                                aria-label={`Edit full details for ${rowLabel}`}
                                title="Edit full profile, compensation & docs"
                                className="h-9 px-2 rounded-lg border border-[#DCE2E0] bg-white hover:bg-[#F7F9F8] text-[#0E4D41] text-[11px] font-semibold inline-flex items-center gap-1 cursor-pointer whitespace-nowrap"
                              >
                                <Pencil className="h-3 w-3" />
                                Details
                              </button>
                              <button
                                type="button"
                                onClick={() => batch.removeRow(row.rowId)}
                                aria-label={`Remove ${row.fullName || "row"}`}
                                className="h-9 w-8 rounded-lg border border-[#DCE2E0] bg-white hover:bg-[#F1F5F9] hover:border-[#94A3B8] text-[#63716E] hover:text-[#203430] inline-flex items-center justify-center cursor-pointer shrink-0"
                              >
                                <Trash2 className="h-3.5 w-3.5" />
                              </button>
                            </div>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            ) : (
              /* Cards View */
              <div className="p-4 grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-3.5">
                {displayedRows.map(({ row, errors, isReady }, rowIdx) => {
                  const isSelected = batch.selectedRowIds.includes(row.rowId);
                  return (
                    <div
                      key={row.rowId}
                      className={cn(
                        "rounded-xl border p-4 space-y-3 transition-colors",
                        isSelected
                          ? "border-[#0E4D41] bg-[#F8FCF3]"
                          : "border-[#EBECEB] bg-white"
                      )}
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div className="flex items-center gap-2.5 min-w-0">
                          <input
                            type="checkbox"
                            aria-label={`Select ${row.fullName || `row ${rowIdx + 1}`}`}
                            checked={isSelected}
                            onChange={(e) => {
                              if (e.target.checked) {
                                batch.setSelectedRowIds((prev) => [...prev, row.rowId]);
                              } else {
                                batch.setSelectedRowIds((prev) =>
                                  prev.filter((id) => id !== row.rowId)
                                );
                              }
                            }}
                            className="accent-[#0E4D41]"
                          />
                          {row.avatar ? (
                            <img
                              src={row.avatar}
                              alt={row.fullName || "Hire"}
                              className="h-9 w-9 rounded-lg object-cover border border-[#DCE2E0] shrink-0"
                            />
                          ) : (
                            <span className="h-9 w-9 rounded-lg bg-[#E4F2D3] text-[#0E4D41] text-xs font-bold flex items-center justify-center shrink-0">
                              {getInitials(row.fullName || "NE")}
                            </span>
                          )}
                          <div className="min-w-0">
                            <p className="text-xs font-bold text-[#203430] truncate">
                              {row.fullName.trim() || `New Hire #${rowIdx + 1}`}
                            </p>
                            <p className="text-[11px] text-[#63716E] truncate">
                              {row.jobTitle || "Role missing"} · {row.department}
                            </p>
                          </div>
                        </div>

                        {isReady ? (
                          <span className="px-2 py-0.5 rounded-md bg-[#E4F2D3] text-[#0E4D41] text-[10.5px] font-bold shrink-0">
                            Ready
                          </span>
                        ) : (
                          <span className="px-2 py-0.5 rounded-md bg-[#F1F5F9] border border-[#CBD5E1] text-[#334155] text-[10.5px] font-bold shrink-0">
                            {errors.length} issue{errors.length > 1 ? "s" : ""}
                          </span>
                        )}
                      </div>

                      <div className="grid grid-cols-2 gap-2 text-[11.5px]">
                        <div>
                          <span className="text-[#63716E] block">Email</span>
                          <span className="font-medium text-[#203430] truncate block">
                            {row.workEmail || "Missing"}
                          </span>
                        </div>
                        <div>
                          <span className="text-[#63716E] block">Compensation</span>
                          <span className="font-semibold text-[#203430] tabular-nums block">
                            {row.salaryAmount
                              ? `${row.currency} ${Number(row.salaryAmount || 0).toLocaleString()} / ${row.payFrequency}`
                              : "Missing"}
                          </span>
                        </div>
                      </div>

                      {!isReady && (
                        <p className="text-[11px] text-[#475569] bg-[#F7F9F8] border border-[#CBD5E1] rounded-lg px-2.5 py-1.5 leading-snug">
                          Missing: {errors.map((e) => e.label).join(", ")}
                        </p>
                      )}

                      <div className="pt-2 border-t border-[#EBECEB] flex items-center justify-between gap-2">
                        <button
                          type="button"
                          onClick={() => setDetailRowId(row.rowId)}
                          className="h-8 px-3 rounded-lg border border-[#DCE2E0] bg-white hover:bg-[#F7F9F8] text-xs font-semibold text-[#0E4D41] inline-flex items-center gap-1.5 cursor-pointer"
                        >
                          <Pencil className="h-3 w-3" />
                          Edit Details &amp; Photo
                        </button>
                        <button
                          type="button"
                          onClick={() => batch.removeRow(row.rowId)}
                          aria-label={`Remove ${row.fullName || "row"}`}
                          className="h-8 w-8 rounded-lg border border-[#DCE2E0] hover:bg-[#F1F5F9] hover:border-[#94A3B8] text-[#63716E] hover:text-[#203430] inline-flex items-center justify-center cursor-pointer"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        )}

        {/* STAGE 2: CONFIGURE TOGETHER (Adaptive 2-column with Shared Configuration Preview) */}
        {batch.stage === 2 && (
          <div className="grid grid-cols-1 lg:grid-cols-[minmax(0,1fr)_340px] gap-4 items-start">
            <div className="bg-white rounded-2xl border border-[#EBECEB] p-5 space-y-5">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-4 border-b border-[#EBECEB]">
                <div>
                  <h2 className="text-sm font-bold text-[#203430]">
                    Configure Shared Defaults Together
                  </h2>
                  <p className="text-xs text-[#63716E] mt-0.5">
                    Apply placement, manager, schedule, or pay structure defaults cleanly without overwriting protected individual salaries unless checked.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setShowSharedDrawer(true)}
                  className="h-8 px-3 rounded-lg border border-[#DCE2E0] bg-white hover:bg-[#F7F9F8] text-xs font-semibold text-[#0E4D41] inline-flex items-center gap-1.5 cursor-pointer shrink-0"
                >
                  <Sliders className="h-3.5 w-3.5" />
                  Drawer View
                </button>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs">
                <div className="rounded-xl border border-[#EBECEB] bg-[#FAFBFB] p-3.5">
                  <span className="text-[#63716E] block">Targeted Rows</span>
                  <p className="text-lg font-bold text-[#203430] mt-0.5 tabular-nums">
                    {inlineSharedDiff.targetCount} of {batch.rows.length}
                  </p>
                  <p className="text-[11px] text-[#63716E] mt-0.5">
                    {batch.selectedRowIds.length > 0
                      ? `${batch.selectedRowIds.length} row(s) checked`
                      : "Applying to all draft rows"}
                  </p>
                </div>
                <div className="rounded-xl border border-[#EBECEB] bg-[#FAFBFB] p-3.5">
                  <span className="text-[#63716E] block">Protected Overrides</span>
                  <p className="text-lg font-bold text-[#0E4D41] mt-0.5 tabular-nums">
                    {protectedOverridesCount}
                  </p>
                  <p className="text-[11px] text-[#63716E] mt-0.5">
                    Individual edits kept intact
                  </p>
                </div>
                <div className="rounded-xl border border-[#EBECEB] bg-[#FAFBFB] p-3.5">
                  <span className="text-[#63716E] block">Accepted Offer Salaries</span>
                  <p className="text-lg font-bold text-[#0E4D41] mt-0.5 tabular-nums">
                    {candidateLockedCount}
                  </p>
                  <p className="text-[11px] text-[#63716E] mt-0.5">
                    Candidate offers safeguarded
                  </p>
                </div>
              </div>

              <SharedConfigurationEditor
                cfg={inlineSharedCfg}
                setCfg={setInlineSharedCfg}
                templateId={sharedTemplateId}
                setTemplateId={setSharedTemplateId}
                totalRows={batch.rows.length}
                selectedCount={batch.selectedRowIds.length}
                payStructures={payStructures}
                managers={managers}
              />

              {/* Individual Quick Customization List */}
              <div className="pt-4 border-t border-[#EBECEB] space-y-2">
                <h3 className="text-xs font-bold text-[#203430]">
                  Per-Row Configuration Snapshot
                </h3>
                <div className="divide-y divide-[#EBECEB] border border-[#EBECEB] rounded-xl overflow-hidden text-xs">
                  {batch.evaluatedRows.map(({ row }, idx) => (
                    <div
                      key={row.rowId}
                      className="px-4 py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2 bg-white"
                    >
                      <div className="min-w-0">
                        <p className="font-semibold text-[#203430] truncate">
                          {row.fullName.trim() || `Row #${idx + 1}`}
                        </p>
                        <p className="text-[11px] text-[#63716E] truncate">
                          {row.department} · {row.employmentType} ({row.workModel}) ·{" "}
                          {row.salaryAmount
                            ? `${row.currency} ${Number(row.salaryAmount || 0).toLocaleString()} / ${row.payFrequency}`
                            : "Pay pending"}
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={() => setDetailRowId(row.rowId)}
                        className="h-8 px-3 rounded-lg border border-[#DCE2E0] hover:bg-[#F7F9F8] text-xs font-semibold text-[#0E4D41] cursor-pointer shrink-0 self-start sm:self-auto"
                      >
                        Customize Row
                      </button>
                    </div>
                  ))}
                </div>
              </div>
            </div>

            <SharedConfigurationPreviewPanel
              diff={inlineSharedDiff}
              totalRows={batch.rows.length}
              canUndo={batch.canUndoSharedConfig}
              onUndo={batch.undoLastSharedConfig}
              onApply={() => batch.applySharedConfig(inlineSharedCfg)}
              onReset={() => {
                setSharedTemplateId("");
                setInlineSharedCfg({
                  ...INITIAL_BATCH_SHARED_CONFIG,
                  scope: batch.selectedRowIds.length > 0 ? "selected" : "all",
                });
              }}
            />
          </div>
        )}

        {/* STAGE 3: REVIEW & RESOLVE */}
        {batch.stage === 3 && (
          <div className="space-y-4">
            <div className="bg-white rounded-2xl border border-[#EBECEB] p-5 space-y-4">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div>
                  <h2 className="text-sm font-bold text-[#203430]">
                    Applicable Batch Compliance &amp; Policy Summary
                  </h2>
                  <p className="text-xs text-[#63716E] mt-0.5">
                    Document requirements derived from employment types and locations in this cohort.
                  </p>
                </div>
                <div className="flex flex-wrap items-center gap-2 shrink-0">
                  <button
                    type="button"
                    onClick={() => setShowPolicyModal(true)}
                    className="h-9 px-3 rounded-lg border border-[#DCE2E0] bg-white hover:bg-[#F7F9F8] text-xs font-semibold text-[#203430] inline-flex items-center gap-1.5 cursor-pointer"
                  >
                    <BookOpen className="h-3.5 w-3.5 text-[#0E4D41]" />
                    Review Policy
                  </button>
                  <button
                    type="button"
                    onClick={() => batch.markAllPolicyBriefingShared(!allBriefingShared)}
                    className={cn(
                      "h-9 px-3.5 rounded-lg border text-xs font-semibold cursor-pointer inline-flex items-center gap-1.5",
                      allBriefingShared
                        ? "border-[#0E4D41] bg-[#E4F2D3] text-[#0E4D41]"
                        : "border-[#0E4D41] bg-[#E4F2D3]/60 hover:bg-[#E4F2D3] text-[#0E4D41]"
                    )}
                  >
                    {allBriefingShared ? (
                      <>
                        <CheckCircle2 className="h-3.5 w-3.5" />
                        Policy Briefing Recorded ({batch.rows.length})
                      </>
                    ) : (
                      "Record Policy Briefing Shared for All"
                    )}
                  </button>
                </div>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-3 gap-3 text-xs">
                {uniqueBatchPolicies.map((pol) => (
                  <div
                    key={pol.id}
                    className="rounded-xl border border-[#EBECEB] bg-[#FAFBFB] p-3 space-y-1"
                  >
                    <p className="font-semibold text-[#203430]">{pol.label}</p>
                    <p className="text-[11px] text-[#63716E]">
                      {pol.tier === "required_before_activation"
                        ? "Required before start-date activation"
                        : "Due within 7 days of start"}
                    </p>
                    <p className="text-[10.5px] font-medium text-[#0E4D41]">
                      Applies to: {pol.types.join(", ")}
                    </p>
                  </div>
                ))}
              </div>
            </div>

            {duplicateEmailCount > 0 && (
              <div className="rounded-2xl border border-[#CBD5E1] bg-[#F7F9F8] px-4 py-3 flex items-start gap-2.5 text-xs text-[#203430]">
                <AlertCircle className="h-4 w-4 text-[#475569] shrink-0 mt-0.5" />
                <div>
                  <p className="font-bold">
                    {duplicateEmailCount} duplicate work email conflict
                    {duplicateEmailCount === 1 ? "" : "s"} detected
                  </p>
                  <p className="mt-0.5">
                    Update conflicting email addresses below before committing those hires.
                  </p>
                </div>
              </div>
            )}

            <div className="bg-white rounded-2xl border border-[#EBECEB] p-5 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h3 className="text-sm font-bold text-[#203430]">
                    Exception &amp; Readiness Queue
                  </h3>
                  <p className="text-xs text-[#63716E]">
                    Resolve any flagged fields below before adding employees.
                  </p>
                </div>
                <div className="flex flex-wrap items-center gap-2 text-xs">
                  {firstUnreadyRow && (
                    <button
                      type="button"
                      onClick={() => setDetailRowId(firstUnreadyRow.row.rowId)}
                      className="h-8 px-3 rounded-lg bg-[#0E4D41] hover:bg-[#0B3C32] text-white font-semibold cursor-pointer"
                    >
                      Fix Next Row
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => batch.setNeedsAttentionOnly(false)}
                    className={cn(
                      "h-8 px-3 rounded-lg border font-semibold cursor-pointer",
                      !batch.needsAttentionOnly
                        ? "border-[#0E4D41] bg-[#E4F2D3] text-[#0E4D41]"
                        : "border-[#DCE2E0] bg-white text-[#63716E]"
                    )}
                  >
                    All ({batch.rows.length})
                  </button>
                  <button
                    type="button"
                    onClick={() => batch.setNeedsAttentionOnly(true)}
                    className={cn(
                      "h-8 px-3 rounded-lg border font-semibold cursor-pointer",
                      batch.needsAttentionOnly
                        ? "border-[#0E4D41] bg-[#F1F5F9] text-[#203430]"
                        : "border-[#DCE2E0] bg-white text-[#63716E]"
                    )}
                  >
                    Needs Attention ({batch.attentionCount})
                  </button>
                </div>
              </div>

              <div className="divide-y divide-[#EBECEB] border border-[#EBECEB] rounded-xl overflow-hidden text-xs">
                {displayedRows.map(({ row, errors, warnings, isReady }, idx) => (
                  <div
                    key={row.rowId}
                    className="p-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3 bg-white"
                  >
                    <div className="space-y-1 min-w-0">
                      <div className="flex items-center gap-2 flex-wrap">
                        <span className="font-bold text-[#203430]">
                          {row.fullName.trim() || `Row #${idx + 1}`}
                        </span>
                        {isReady ? (
                          <span className="text-[11px] font-semibold text-[#0E4D41] inline-flex items-center gap-1">
                            <CheckCircle2 className="h-3.5 w-3.5 text-[#35BFA3]" />
                            Ready to add
                          </span>
                        ) : (
                          <span className="text-[11px] font-semibold text-[#334155] inline-flex items-center gap-1">
                            <AlertCircle className="h-3.5 w-3.5 text-[#475569]" />
                            {errors.length} required item{errors.length > 1 ? "s" : ""}
                          </span>
                        )}
                      </div>
                      {errors.length > 0 && (
                        <p className="text-[11.5px] text-[#475569]">
                          {errors.map((e) => `${e.label}: ${e.message}`).join(" · ")}
                        </p>
                      )}
                      {warnings.length > 0 && (
                        <p className="text-[11px] text-[#63716E]">
                          Notice: {warnings.map((w) => w.message).join(" · ")}
                        </p>
                      )}
                    </div>

                    <button
                      type="button"
                      onClick={() => setDetailRowId(row.rowId)}
                      className="h-8 px-3 rounded-lg border border-[#DCE2E0] bg-white hover:bg-[#F7F9F8] text-xs font-semibold text-[#0E4D41] cursor-pointer shrink-0 self-start sm:self-auto"
                    >
                      {isReady ? "Review Details" : "Resolve in Drawer"}
                    </button>
                  </div>
                ))}
              </div>
            </div>
          </div>
        )}

        {/* STAGE 4: ADD YOUR EMPLOYEES */}
        {batch.stage === 4 && (
          <div className="bg-white rounded-2xl border border-[#EBECEB] p-5 space-y-5">
            <div>
              <h2 className="text-sm font-bold text-[#203430]">
                Pre-Commit Summary &amp; Add Your Employees
              </h2>
              <p className="text-xs text-[#63716E] mt-0.5">
                Ready rows commit cleanly into the employee directory; any unresolved rows stay in this cohort for safe editing and retry.
              </p>
            </div>

            {batch.attentionCount > 0 && (
              <div className="rounded-xl border border-[#CBD5E1] bg-[#F7F9F8] px-4 py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs text-[#203430]">
                <div className="flex items-start gap-2">
                  <AlertCircle className="h-4 w-4 text-[#475569] shrink-0 mt-0.5" />
                  <span>
                    <strong>{batch.attentionCount} row{batch.attentionCount === 1 ? "" : "s"}</strong> still missing required details. Only verified ready rows will be added via <strong>Add Ready Employees ({batch.readyCount})</strong>; unresolved rows remain safely in this draft.
                  </span>
                </div>
                <button
                  type="button"
                  onClick={() => goToStage(3)}
                  className="h-7 px-2.5 rounded-lg border border-[#CBD5E1] bg-white hover:bg-[#F1F5F9] text-[11px] font-semibold text-[#0E4D41] cursor-pointer shrink-0 self-start sm:self-auto"
                >
                  Review Issues
                </button>
              </div>
            )}

            <div className="grid grid-cols-1 md:grid-cols-3 gap-4 text-xs">
              <div className="rounded-xl border border-[#DCE2E0] bg-[#F8FCF3] p-4 space-y-1.5">
                <span className="text-[#0E4D41] font-semibold">Ready to Add Now</span>
                <p className="text-2xl font-bold text-[#203430] tabular-nums">
                  {batch.readyCount}
                </p>
                <div className="text-[11px] text-[#63716E] space-y-0.5 tabular-nums">
                  {batch.compensationSummaryReady.length > 0 ? (
                    batch.compensationSummaryReady.map((g) => (
                      <div key={`r-${g.currency}-${g.frequency}`}>
                        {g.currency} {g.total.toLocaleString()} / {g.frequency} ({g.count})
                      </div>
                    ))
                  ) : (
                    <span>No ready compensation rows</span>
                  )}
                </div>
              </div>

              <div className="rounded-xl border border-[#EBECEB] bg-[#FAFBFB] p-4 space-y-1.5">
                <span className="text-[#63716E] font-semibold">Selected Subset</span>
                <p className="text-2xl font-bold text-[#203430] tabular-nums">
                  {selectedReadyCount} ready / {batch.selectedRowIds.length} selected
                </p>
                <div className="text-[11px] text-[#63716E] space-y-0.5 tabular-nums">
                  {batch.compensationSummarySelected.length > 0 ? (
                    batch.compensationSummarySelected.map((g) => (
                      <div key={`s-${g.currency}-${g.frequency}`}>
                        {g.currency} {g.total.toLocaleString()} / {g.frequency} ({g.count})
                      </div>
                    ))
                  ) : (
                    <span>No rows selected</span>
                  )}
                </div>
              </div>

              <div className="rounded-xl border border-[#EBECEB] bg-[#FAFBFB] p-4 space-y-1.5">
                <span className="text-[#63716E] font-semibold">Total Draft Cohort</span>
                <p className="text-2xl font-bold text-[#203430] tabular-nums">
                  {batch.rows.length} ({batch.attentionCount} attention)
                </p>
                <div className="text-[11px] text-[#63716E] space-y-0.5 tabular-nums">
                  {batch.compensationSummary.map((g) => (
                    <div key={`a-${g.currency}-${g.frequency}`}>
                      {g.currency} {g.total.toLocaleString()} / {g.frequency} ({g.count})
                    </div>
                  ))}
                </div>
              </div>
            </div>

            {/* Cohort Commit Preview List */}
            <div className="divide-y divide-[#EBECEB] border border-[#EBECEB] rounded-xl overflow-hidden text-xs">
              {batch.evaluatedRows.map(({ row, errors, isReady }, idx) => (
                <div
                  key={row.rowId}
                  className="px-4 py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2 bg-white"
                >
                  <div className="min-w-0">
                    <div className="flex items-center gap-2 flex-wrap">
                      <span className="font-bold text-[#203430]">
                        {row.fullName.trim() || `New Hire #${idx + 1}`}
                      </span>
                      {isReady ? (
                        <span className="px-2 py-0.5 rounded-md bg-[#E4F2D3] text-[#0E4D41] text-[10.5px] font-bold">
                          Will commit
                        </span>
                      ) : (
                        <span className="px-2 py-0.5 rounded-md bg-[#F1F5F9] border border-[#CBD5E1] text-[#334155] text-[10.5px] font-bold">
                          Stays in draft ({errors.length} issue{errors.length > 1 ? "s" : ""})
                        </span>
                      )}
                    </div>
                    <p className="text-[11px] text-[#63716E] mt-0.5">
                      {row.jobTitle || "Role missing"} · {row.department} ·{" "}
                      {row.salaryAmount
                        ? `${row.currency} ${Number(row.salaryAmount || 0).toLocaleString()} / ${row.payFrequency}`
                        : "Salary missing"}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => setDetailRowId(row.rowId)}
                    className="h-8 px-3 rounded-lg border border-[#DCE2E0] bg-white hover:bg-[#F7F9F8] text-xs font-semibold text-[#0E4D41] cursor-pointer shrink-0 self-start sm:self-auto"
                  >
                    {isReady ? "Inspect" : "Fix Details"}
                  </button>
                </div>
              ))}
            </div>
          </div>
        )}

        {/* Persistent Workspace-Aligned Batch Footer Navigation */}
        <div className="bg-white rounded-2xl border border-[#EBECEB] px-4 py-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2.5 text-xs text-[#63716E] tabular-nums">
            {batch.stage > 1 && (
              <button
                type="button"
                onClick={() =>
                  goToStage((batch.stage - 1) as BatchWorkflowStage)
                }
                className="h-10 px-3.5 rounded-lg border border-[#DCE2E0] bg-white hover:bg-[#F7F9F8] text-xs font-semibold text-[#203430] inline-flex items-center gap-1.5 cursor-pointer"
              >
                <ArrowLeft className="h-3.5 w-3.5" />
                Back
              </button>
            )}
            <span className="inline-flex items-center gap-1.5 text-[11px] font-medium text-[#63716E]">
              <span className="h-1.5 w-1.5 rounded-full bg-[#35BFA3]" />
              Draft auto-saved locally
            </span>
          </div>

          <div className="flex flex-wrap items-center justify-end gap-2.5 shrink-0">
            {selectedReadyCount > 0 && (
              <button
                type="button"
                disabled={batch.isCommitting}
                onClick={() => batch.commitBatch("selected_ready")}
                className="h-10 px-4 rounded-lg border border-[#0E4D41] bg-[#E4F2D3]/60 hover:bg-[#E4F2D3] text-[#0E4D41] text-xs font-semibold cursor-pointer tabular-nums"
              >
                Add Selected Ready ({selectedReadyCount})
              </button>
            )}

            {batch.stage < 4 ? (
              <>
                <button
                  type="button"
                  disabled={batch.readyCount === 0 || batch.isCommitting}
                  onClick={() => batch.commitBatch("ready_only")}
                  className="h-10 px-4 rounded-lg border border-[#DCE2E0] bg-white hover:bg-[#F7F9F8] disabled:opacity-45 text-[#0E4D41] text-xs font-semibold cursor-pointer tabular-nums"
                >
                  Add Ready Employees ({batch.readyCount})
                </button>
                <button
                  type="button"
                  onClick={() =>
                    goToStage((batch.stage + 1) as BatchWorkflowStage)
                  }
                  className="h-10 px-5 rounded-lg bg-[#0E4D41] hover:bg-[#0B3C32] text-white text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
                >
                  <span>
                    {batch.stage === 1
                      ? "Next: Configure Together"
                      : batch.stage === 2
                        ? "Next: Review & Resolve"
                        : "Next: Add Your Employees"}
                  </span>
                  <ArrowRight className="h-3.5 w-3.5" />
                </button>
              </>
            ) : (
              <>
                <button
                  type="button"
                  disabled={batch.attentionCount > 0 || batch.rows.length === 0 || batch.isCommitting}
                  onClick={() => batch.commitBatch("all")}
                  title={
                    batch.attentionCount > 0
                      ? "All employees must be ready before adding the entire batch"
                      : undefined
                  }
                  className="h-10 px-3.5 rounded-lg border border-[#DCE2E0] bg-white hover:bg-[#F7F9F8] disabled:opacity-55 disabled:cursor-not-allowed text-xs font-semibold text-[#203430] inline-flex flex-col items-center justify-center leading-tight cursor-pointer tabular-nums"
                >
                  <span>Add All Employees ({batch.rows.length})</span>
                  {batch.attentionCount > 0 && (
                    <span className="text-[9.5px] font-normal text-[#63716E]">
                      All employees must be ready
                    </span>
                  )}
                </button>

                <button
                  type="button"
                  disabled={batch.readyCount === 0 || batch.isCommitting}
                  onClick={() => batch.commitBatch("ready_only")}
                  className="h-10 px-5 rounded-lg bg-[#0E4D41] hover:bg-[#0B3C32] disabled:opacity-45 text-white text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer tabular-nums"
                >
                  <span>
                    {batch.isCommitting
                      ? "Adding Employees..."
                      : `Add Ready Employees (${batch.readyCount})`}
                  </span>
                  <ArrowRight className="h-3.5 w-3.5" />
                </button>
              </>
            )}
          </div>
        </div>

        {/* Quiet Single-Line Synthetic Demo Notice */}
        <div className="flex items-center gap-2 text-[11px] text-[#63716E] px-1">
          <ShieldAlert className="h-3.5 w-3.5 text-[#0E4D41] shrink-0" />
          <span>{SYNTHETIC_DATA_NOTICE}</span>
        </div>
      </div>

      {/* Drawers & Modals */}
      <BatchSharedConfigDrawer
        isOpen={showSharedDrawer}
        onClose={() => setShowSharedDrawer(false)}
        totalRows={batch.rows.length}
        selectedCount={batch.selectedRowIds.length}
        payStructures={payStructures}
        managers={managers}
        previewDiff={batch.previewSharedConfigDiff}
        onApply={batch.applySharedConfig}
      />

      <BatchEmployeeDetailDrawer
        evaluated={detailEvaluated}
        payStructures={payStructures}
        managers={managers}
        sensitive={
          detailEvaluated ? batch.sessionSensitiveMap[detailEvaluated.row.rowId] : undefined
        }
        onClose={() => setDetailRowId(null)}
        onUpdateField={batch.updateRowField}
        onUpdateSensitive={batch.updateRowSensitive}
        onSelectDoc={batch.selectRowDoc}
        onVerifyDoc={batch.verifyRowDocDemo}
        onDeferDoc={batch.deferRowDoc}
        onWaiveDoc={batch.waiveRowDoc}
        onRemoveDoc={batch.removeRowDoc}
        onRemoveRow={batch.removeRow}
      />

      {showPolicyModal && (
        <div className="fixed inset-0 z-[1300] bg-black/40 backdrop-blur-xs flex items-center justify-center p-4">
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="batch-policy-modal-title"
            className="w-full max-w-lg bg-white rounded-2xl border border-[#EBECEB] shadow-2xl overflow-hidden text-left"
          >
            <div className="px-5 py-4 border-b border-[#EBECEB] flex items-center justify-between">
              <div className="flex items-center gap-2">
                <BookOpen className="h-4 w-4 text-[#0E4D41]" />
                <h2
                  id="batch-policy-modal-title"
                  className="text-sm font-bold text-[#203430]"
                >
                  Batch HR Policy &amp; Privacy Briefing
                </h2>
              </div>
              <button
                type="button"
                onClick={() => setShowPolicyModal(false)}
                aria-label="Close policy briefing"
                className="h-8 w-8 rounded-lg hover:bg-[#F7F9F8] text-[#63716E] flex items-center justify-center cursor-pointer"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <div className="p-5 space-y-3 max-h-[65vh] overflow-y-auto text-xs">
              {POLICY_BRIEFING_SECTIONS.map((sec) => (
                <div
                  key={sec.id}
                  className="rounded-xl border border-[#EBECEB] bg-[#FAFBFB] p-3.5 space-y-1"
                >
                  <p className="font-bold text-[#203430]">{sec.title}</p>
                  <p className="text-[#63716E] leading-relaxed">{sec.summary}</p>
                </div>
              ))}
            </div>
            <div className="px-5 py-3.5 border-t border-[#EBECEB] bg-[#FAFBFB] flex flex-wrap items-center justify-end gap-2">
              <button
                type="button"
                onClick={() => setShowPolicyModal(false)}
                className="h-9 px-3.5 rounded-lg border border-[#DCE2E0] bg-white text-xs font-semibold text-[#203430] cursor-pointer"
              >
                Close
              </button>
              <button
                type="button"
                onClick={() => {
                  batch.markAllPolicyBriefingShared(true);
                  setShowPolicyModal(false);
                }}
                className="h-9 px-4 rounded-lg bg-[#0E4D41] hover:bg-[#0B3C32] text-white text-xs font-semibold cursor-pointer"
              >
                Record Briefing Shared for All ({batch.rows.length})
              </button>
            </div>
          </div>
        </div>
      )}

      {showClearConfirm && (
        <div className="fixed inset-0 z-[1300] bg-black/40 backdrop-blur-xs flex items-center justify-center p-4">
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="clear-batch-title"
            className="w-full max-w-sm bg-white rounded-2xl border border-[#EBECEB] shadow-2xl p-5 space-y-4 text-left"
          >
            <h2 id="clear-batch-title" className="text-sm font-bold text-[#203430]">
              Clear &ldquo;{batch.batchName}&rdquo;?
            </h2>
            <p className="text-xs text-[#63716E] leading-relaxed">
              This removes the {batch.rows.length} unsaved draft row
              {batch.rows.length === 1 ? "" : "s"} in this batch cohort. Already committed employees in the directory are not affected.
            </p>
            <div className="flex justify-end gap-2 pt-1">
              <button
                type="button"
                onClick={() => setShowClearConfirm(false)}
                className="h-9 px-3.5 rounded-lg border border-[#DCE2E0] text-xs font-semibold text-[#203430] cursor-pointer"
              >
                Keep Draft
              </button>
              <button
                type="button"
                onClick={() => {
                  batch.resetBatchWorkspace();
                  setShowClearConfirm(false);
                }}
                className="h-9 px-4 rounded-lg bg-[#203430] hover:bg-[#0E4D41] text-white text-xs font-semibold cursor-pointer"
              >
                Clear Batch Draft
              </button>
            </div>
          </div>
        </div>
      )}

      <CandidateImporterModal
        isOpen={showCandidateModal}
        multiSelect
        candidates={batch.candidates}
        alreadyInBatchCandidateIds={batch.rows
          .map((r) => r.candidateId)
          .filter((id): id is string => Boolean(id))}
        onClose={() => setShowCandidateModal(false)}
        onApplyMultiple={(chosen) =>
          batch.importHiredCandidates(chosen.map((c) => c.id))
        }
      />

      {flags.spreadsheetImport && (
        <SpreadsheetImportModal
          isOpen={showCsvModal}
          existingEmployees={batch.employees}
          onClose={() => setShowCsvModal(false)}
          onImportRows={batch.appendImportedCsvRows}
        />
      )}
    </AppLayout>
  );
}
