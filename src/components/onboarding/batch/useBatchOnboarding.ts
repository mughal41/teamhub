import * as React from "react";
import {
  getCollection,
  saveCollection,
  initialEmployees,
  initialCandidates,
  initialOverrides,
  initialPayStructures,
  generateInitialsAvatarDataUri,
  type Candidate,
  type Employee,
  type EmployeeCompensationOverride,
  type PayStructure,
} from "../../../lib/db";
import { logAudit } from "../../../lib/audit";
import { logAuditEvent, setEmployeeManager } from "../../../lib/auditLog";
import {
  computeLifecycleFromOnboarding,
  type DocumentRecordMeta,
  type PolicyAckRecord,
} from "../../../lib/onboardingLifecycle";
import {
  buildDefaultChecklist,
  getDocumentPolicyForType,
  getOperationalDateConfig,
  getOrganizationRuntimeConfig,
  resolveOnboardingPresets,
  suggestCompanyWorkEmail,
} from "../../../lib/onboardingPresets";
import {
  allocateNextEmployeeId,
  escapeCsvExportCell,
  formatISOToTeamHubDisplay,
  parseNumericMoney,
  validateOnboardingSubmission,
  type ValidationIssue,
} from "../../../lib/onboardingValidation";
import { runWithCrossTabLock } from "../../../hooks/useOnboardingForm";
import { calculateOnboardingCompensationBreakdown } from "../../../lib/payrollResolver";

export const BATCH_DRAFT_STORAGE_KEY = "onboarding_batch_drafts_v1";
export const BATCH_DRAFTS_V2_KEY = "onboarding_batch_drafts_v2";

export type BatchWorkflowStage = 1 | 2 | 3 | 4;

export interface BatchRowItem {
  rowId: string;
  candidateId?: string;
  avatar?: string;
  fullName: string;
  workEmail: string;
  contractorNoCompanyEmail: boolean;
  personalEmail?: string;
  phone?: string;
  department: string;
  jobTitle: string;
  employmentType: string;
  workModel: string;
  joinDateISO: string;
  contractEndDateISO?: string;
  currency: string;
  payFrequency: "Monthly" | "Bi-Weekly" | "Hourly";
  salaryAmount: string;
  salaryOverrideJustification?: string;
  salaryPendingFinanceApproval?: boolean;
  payStructureId: string;
  reportingManagerId: string;
  officeLocation: string;
  allowanceTrans?: boolean;
  allowanceMeal?: boolean;
  allowanceInternet?: boolean;
  benefitHealth?: boolean;
  benefitLife?: boolean;
  benefitDevice?: boolean;
  benefitTraining?: boolean;
  benefitTuition?: boolean;
  benefitFitness?: boolean;
  benefitMental?: boolean;
  uploadedDocs?: Record<string, DocumentRecordMeta>;
  policyHandbookAcknowledged?: boolean;
  bankAccountLast4?: string;
  notes?: string;
  manualOverrides: {
    salary?: boolean;
    type?: boolean;
    model?: boolean;
    payStructureId?: boolean;
    reportingManagerId?: boolean;
    joinDateISO?: boolean;
    currency?: boolean;
    payFrequency?: boolean;
    perks?: boolean;
  };
}

export interface BatchDraftRecord {
  draftId: string;
  name: string;
  updatedAt: string;
  stage: BatchWorkflowStage;
  rows: BatchRowItem[];
}

export interface BatchEvaluatedRow {
  row: BatchRowItem;
  errors: ValidationIssue[];
  warnings: ValidationIssue[];
  isReady: boolean;
}

export interface BatchCommitSummary {
  totalAttempted: number;
  succeeded: { rowId: string; employee: Employee }[];
  failed: { rowId: string; name: string; reasons: string[] }[];
  committedAt: string;
}

export interface BatchSharedConfigInput {
  scope?: "selected" | "all";
  department?: string;
  employmentType?: string;
  workModel?: string;
  officeLocation?: string;
  joinDateISO?: string;
  currency?: string;
  payFrequency?: "Monthly" | "Bi-Weekly" | "Hourly" | "";
  payStructureId?: string;
  reportingManagerId?: string;
  salaryAmount?: string;
  overwriteManualSalary?: boolean;
  overwriteManualFields?: boolean;
}

export interface SharedConfigPreviewDiff {
  targetCount: number;
  affectedRowIds: string[];
  changedFieldsCount: number;
  protectedOverrideCount: number;
  candidateOfferProtectedCount: number;
  beforeReadyCount: number;
  projectedReadyCount: number;
  plannedChanges: { label: string; value: string }[];
}

export interface CompensationGroupTotal {
  currency: string;
  frequency: string;
  total: number;
  count: number;
}

function makeBatchRowId(): string {
  return `ROW-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`;
}

function makeBatchDraftId(): string {
  return `BDRF-${Date.now().toString(36).toUpperCase()}-${Math.random()
    .toString(36)
    .slice(2, 5)
    .toUpperCase()}`;
}

export function createBlankBatchRow(overrides?: Partial<BatchRowItem>): BatchRowItem {
  const opDates = getOperationalDateConfig();
  const orgCfg = getOrganizationRuntimeConfig();
  const dept = overrides?.department || "Operations";
  const role = overrides?.jobTitle || "";
  const resolved = resolveOnboardingPresets({ dept, role });

  return {
    rowId: makeBatchRowId(),
    avatar: "",
    fullName: "",
    workEmail: "",
    contractorNoCompanyEmail: false,
    department: dept,
    jobTitle: role,
    employmentType: resolved.employmentType,
    workModel: resolved.workModel,
    joinDateISO: opDates.defaultJoinDateISO,
    contractEndDateISO: "",
    currency: orgCfg.currency || "USD",
    payFrequency: resolved.payFrequency,
    salaryAmount: resolved.suggestedSalary ? String(resolved.suggestedSalary) : "",
    salaryOverrideJustification: "",
    salaryPendingFinanceApproval: false,
    payStructureId: resolved.payStructure?.id || "STRUC-001",
    reportingManagerId: resolved.reportingManager?.id || "",
    officeLocation: orgCfg.officeLocations[0] || "Austin, TX",
    allowanceTrans: resolved.allowanceTrans,
    allowanceMeal: resolved.allowanceMeal,
    allowanceInternet: resolved.allowanceInternet,
    benefitHealth: resolved.benefitHealth,
    benefitLife: resolved.benefitLife,
    benefitDevice: resolved.benefitDevice,
    benefitTraining: resolved.benefitTraining,
    benefitTuition: resolved.benefitTuition,
    benefitFitness: resolved.benefitFitness,
    benefitMental: resolved.benefitMental,
    uploadedDocs: {},
    policyHandbookAcknowledged: false,
    notes: "",
    manualOverrides: {},
    ...overrides,
  };
}

function loadInitialBatchDrafts(): BatchDraftRecord[] {
  if (typeof window === "undefined") {
    return [
      {
        draftId: makeBatchDraftId(),
        name: "Hiring Batch Cohort",
        updatedAt: new Date().toISOString(),
        stage: 1,
        rows: [createBlankBatchRow()],
      },
    ];
  }
  try {
    const rawV2 = localStorage.getItem(BATCH_DRAFTS_V2_KEY);
    if (rawV2) {
      const parsed = JSON.parse(rawV2);
      if (Array.isArray(parsed) && parsed.length > 0) {
        return parsed.map((d: BatchDraftRecord) => ({
          ...d,
          stage: (Math.min(4, Math.max(1, Number(d.stage) || 1)) as BatchWorkflowStage),
          rows: Array.isArray(d.rows) && d.rows.length > 0 ? d.rows : [createBlankBatchRow()],
        }));
      }
    }
    const rawV1 = localStorage.getItem(BATCH_DRAFT_STORAGE_KEY);
    if (rawV1) {
      const parsedV1 = JSON.parse(rawV1);
      if (Array.isArray(parsedV1) && parsedV1.length > 0) {
        return [
          {
            draftId: makeBatchDraftId(),
            name: "Hiring Batch Cohort",
            updatedAt: new Date().toISOString(),
            stage: 1,
            rows: parsedV1,
          },
        ];
      }
    }
  } catch {
    /* ignore */
  }
  return [
    {
      draftId: makeBatchDraftId(),
      name: "Hiring Batch Cohort",
      updatedAt: new Date().toISOString(),
      stage: 1,
      rows: [createBlankBatchRow()],
    },
  ];
}

function summarizeCompensation(list: BatchRowItem[]): CompensationGroupTotal[] {
  const groups = new Map<string, CompensationGroupTotal>();
  list.forEach((r) => {
    const amt = parseNumericMoney(r.salaryAmount);
    if (amt <= 0) return;
    const key = `${r.currency || "USD"}|${r.payFrequency || "Monthly"}`;
    const existing = groups.get(key) || {
      currency: r.currency || "USD",
      frequency: r.payFrequency || "Monthly",
      total: 0,
      count: 0,
    };
    existing.total += amt;
    existing.count += 1;
    groups.set(key, existing);
  });
  return Array.from(groups.values());
}

export function useBatchOnboarding(options: {
  actorName: string;
  actorRole: string;
}) {
  const [employees, setEmployees] = React.useState<Employee[]>(() =>
    getCollection<Employee[]>("db_employees", initialEmployees)
  );
  const [candidates, setCandidates] = React.useState<Candidate[]>(() =>
    getCollection<Candidate[]>("db_candidates", initialCandidates)
  );

  const initialDrafts = React.useMemo(() => loadInitialBatchDrafts(), []);
  const [drafts, setDrafts] = React.useState<BatchDraftRecord[]>(initialDrafts);
  const [activeDraftId, setActiveDraftId] = React.useState<string>(initialDrafts[0].draftId);

  const activeDraft = React.useMemo(
    () => drafts.find((d) => d.draftId === activeDraftId) || drafts[0],
    [activeDraftId, drafts]
  );

  const rows = activeDraft.rows;
  const stage = activeDraft.stage;
  const batchName = activeDraft.name;

  // Session-only sensitive fields per row (NEVER persisted to localStorage)
  const [sessionSensitiveMap, setSessionSensitiveMap] = React.useState<
    Record<string, { bankName: string; bankAccount: string; taxId: string }>
  >({});

  const [selectedRowIds, setSelectedRowIds] = React.useState<string[]>([]);
  const [needsAttentionOnly, setNeedsAttentionOnly] = React.useState(false);
  const [isCommitting, setIsCommitting] = React.useState(false);
  const [commitSummary, setCommitSummary] = React.useState<BatchCommitSummary | null>(null);
  const [sharedConfigUndoSnapshot, setSharedConfigUndoSnapshot] = React.useState<{
    label: string;
    rows: BatchRowItem[];
  } | null>(null);
  const commitLockRef = React.useRef(false);

  React.useEffect(() => {
    const sync = () => {
      setEmployees(getCollection<Employee[]>("db_employees", initialEmployees));
      setCandidates(getCollection<Candidate[]>("db_candidates", initialCandidates));
    };
    window.addEventListener("db_updated", sync);
    window.addEventListener("storage", sync);
    return () => {
      window.removeEventListener("db_updated", sync);
      window.removeEventListener("storage", sync);
    };
  }, []);

  // Persist named drafts safely (never write bankName/bankAccount/taxId)
  React.useEffect(() => {
    try {
      localStorage.setItem(BATCH_DRAFTS_V2_KEY, JSON.stringify(drafts));
      localStorage.setItem(BATCH_DRAFT_STORAGE_KEY, JSON.stringify(rows));
    } catch {
      /* ignore quota */
    }
  }, [drafts, rows]);

  const setRows = React.useCallback(
    (updater: BatchRowItem[] | ((prev: BatchRowItem[]) => BatchRowItem[])) => {
      setDrafts((prevDrafts) =>
        prevDrafts.map((d) => {
          if (d.draftId !== activeDraft.draftId) return d;
          const nextRows =
            typeof updater === "function" ? updater(d.rows) : updater;
          return {
            ...d,
            rows: nextRows,
            updatedAt: new Date().toISOString(),
          };
        })
      );
    },
    [activeDraft.draftId]
  );

  const setStage = React.useCallback(
    (nextStage: BatchWorkflowStage) => {
      setDrafts((prevDrafts) =>
        prevDrafts.map((d) =>
          d.draftId === activeDraft.draftId
            ? { ...d, stage: nextStage, updatedAt: new Date().toISOString() }
            : d
        )
      );
    },
    [activeDraft.draftId]
  );

  const renameBatch = React.useCallback(
    (name: string) => {
      setDrafts((prevDrafts) =>
        prevDrafts.map((d) =>
          d.draftId === activeDraft.draftId
            ? { ...d, name: name || "Untitled Batch", updatedAt: new Date().toISOString() }
            : d
        )
      );
    },
    [activeDraft.draftId]
  );

  const createNewDraft = React.useCallback((name?: string) => {
    const newDraft: BatchDraftRecord = {
      draftId: makeBatchDraftId(),
      name: (name || "").trim() || `Hiring Batch ${new Date().toLocaleDateString()}`,
      updatedAt: new Date().toISOString(),
      stage: 1,
      rows: [createBlankBatchRow()],
    };
    setDrafts((prev) => [newDraft, ...prev]);
    setActiveDraftId(newDraft.draftId);
    setSelectedRowIds([]);
    setCommitSummary(null);
    setSharedConfigUndoSnapshot(null);
  }, []);

  const switchDraft = React.useCallback((draftId: string) => {
    setActiveDraftId(draftId);
    setSelectedRowIds([]);
    setCommitSummary(null);
    setSharedConfigUndoSnapshot(null);
  }, []);

  const deleteDraft = React.useCallback(
    (draftId: string) => {
      setDrafts((prev) => {
        const remaining = prev.filter((d) => d.draftId !== draftId);
        if (remaining.length === 0) {
          const fresh: BatchDraftRecord = {
            draftId: makeBatchDraftId(),
            name: "Hiring Batch Cohort",
            updatedAt: new Date().toISOString(),
            stage: 1,
            rows: [createBlankBatchRow()],
          };
          setActiveDraftId(fresh.draftId);
          return [fresh];
        }
        if (activeDraft.draftId === draftId) {
          setActiveDraftId(remaining[0].draftId);
        }
        return remaining;
      });
      setSelectedRowIds([]);
    },
    [activeDraft.draftId]
  );

  const orgConfig = React.useMemo(() => getOrganizationRuntimeConfig(), [employees]);
  const opDates = React.useMemo(() => getOperationalDateConfig(), []);

  // Evaluate every row (including intra-batch duplicate work email detection)
  const evaluatedRows: BatchEvaluatedRow[] = React.useMemo(() => {
    const seenEmails = new Map<string, string>();
    rows.forEach((r) => {
      const em = (
        r.contractorNoCompanyEmail && r.personalEmail
          ? r.personalEmail
          : r.workEmail
      )
        .trim()
        .toLowerCase();
      if (em && !seenEmails.has(em)) seenEmails.set(em, r.rowId);
    });

    return rows.map((row) => {
      const sensitive = sessionSensitiveMap[row.rowId];
      const res = validateOnboardingSubmission({
        mode: "quick_add",
        fullName: row.fullName,
        workEmail: row.workEmail,
        contractorNoCompanyEmail: row.contractorNoCompanyEmail,
        personalEmail: row.personalEmail || row.workEmail,
        phone: row.phone,
        department: row.department,
        jobTitle: row.jobTitle,
        employmentType: row.employmentType,
        workModel: row.workModel,
        joinDateISO: row.joinDateISO,
        contractEndDateISO: row.contractEndDateISO,
        currency: row.currency,
        payFrequency: row.payFrequency,
        salaryAmount: row.salaryAmount,
        salaryOverrideJustification: row.salaryOverrideJustification,
        bankAccount: sensitive?.bankAccount,
        employees,
      });

      const errors = [...res.errors];
      const em = (
        row.contractorNoCompanyEmail && row.personalEmail
          ? row.personalEmail
          : row.workEmail
      )
        .trim()
        .toLowerCase();
      if (em && seenEmails.get(em) !== row.rowId) {
        errors.push({
          field: "workEmail",
          label: "Work Email",
          message: "Duplicate email within this batch.",
          severity: "error",
        });
      }

      return {
        row,
        errors,
        warnings: res.warnings,
        isReady: errors.length === 0,
      };
    });
  }, [employees, rows, sessionSensitiveMap]);

  const readyCount = React.useMemo(
    () => evaluatedRows.filter((e) => e.isReady).length,
    [evaluatedRows]
  );
  const attentionCount = evaluatedRows.length - readyCount;

  const compensationSummary = React.useMemo(
    () => summarizeCompensation(rows),
    [rows]
  );
  const compensationSummaryReady = React.useMemo(
    () =>
      summarizeCompensation(
        evaluatedRows.filter((e) => e.isReady).map((e) => e.row)
      ),
    [evaluatedRows]
  );
  const compensationSummarySelected = React.useMemo(
    () =>
      summarizeCompensation(
        rows.filter((r) => selectedRowIds.includes(r.rowId))
      ),
    [rows, selectedRowIds]
  );

  const addRow = React.useCallback(
    (partial?: Partial<BatchRowItem>) => {
      const created = createBlankBatchRow(partial);
      setRows((prev) => [...prev, created]);
      return created.rowId;
    },
    [setRows]
  );

  const addMultipleRows = React.useCallback(
    (count: number) => {
      const clamped = Math.min(20, Math.max(1, count));
      const nextBatch = Array.from({ length: clamped }, () => createBlankBatchRow());
      setRows((prev) => [...prev, ...nextBatch]);
    },
    [setRows]
  );

  const removeRow = React.useCallback(
    (rowId: string) => {
      setRows((prev) => {
        const next = prev.filter((r) => r.rowId !== rowId);
        return next.length > 0 ? next : [createBlankBatchRow()];
      });
      setSelectedRowIds((prev) => prev.filter((id) => id !== rowId));
    },
    [setRows]
  );

  const removeSelectedRows = React.useCallback(() => {
    if (selectedRowIds.length === 0) return;
    const toRemove = new Set(selectedRowIds);
    setRows((prev) => {
      const next = prev.filter((r) => !toRemove.has(r.rowId));
      return next.length > 0 ? next : [createBlankBatchRow()];
    });
    setSelectedRowIds([]);
  }, [selectedRowIds, setRows]);

  const updateRowSensitive = React.useCallback(
    (
      rowId: string,
      key: "bankName" | "bankAccount" | "taxId",
      value: string
    ) => {
      setSessionSensitiveMap((prev) => ({
        ...prev,
        [rowId]: {
          bankName: prev[rowId]?.bankName || "",
          bankAccount: prev[rowId]?.bankAccount || "",
          taxId: prev[rowId]?.taxId || "",
          [key]: value,
        },
      }));
      if (key === "bankAccount") {
        const digits = value.replace(/\D/g, "");
        setRows((prev) =>
          prev.map((r) =>
            r.rowId === rowId
              ? {
                  ...r,
                  bankAccountLast4: digits.length >= 4 ? digits.slice(-4) : undefined,
                }
              : r
          )
        );
      }
    },
    [setRows]
  );

  const updateRowField = React.useCallback(
    <K extends keyof BatchRowItem>(
      rowId: string,
      key: K,
      value: BatchRowItem[K],
      markOverride?: keyof BatchRowItem["manualOverrides"]
    ) => {
      setRows((prev) =>
        prev.map((row) => {
          if (row.rowId !== rowId) return row;
          const next: BatchRowItem = {
            ...row,
            [key]: value,
            manualOverrides: markOverride
              ? { ...row.manualOverrides, [markOverride]: true }
              : row.manualOverrides,
          };
          if (key === "fullName" && !row.workEmail.trim()) {
            const suggested = suggestCompanyWorkEmail(String(value), orgConfig.emailDomain);
            if (suggested) next.workEmail = suggested;
          }
          if (key === "department" || key === "jobTitle") {
            const resolved = resolveOnboardingPresets({
              dept: next.department,
              role: next.jobTitle,
              employmentType: next.employmentType,
              workModel: next.workModel,
              payStructureId: next.payStructureId,
              reportingManagerId: next.reportingManagerId,
              baseSalary: parseNumericMoney(next.salaryAmount),
              manualOverrides: next.manualOverrides,
            });
            if (!next.manualOverrides.type) next.employmentType = resolved.employmentType;
            if (!next.manualOverrides.model) next.workModel = resolved.workModel;
            if (!next.manualOverrides.payStructureId && resolved.payStructure) {
              next.payStructureId = resolved.payStructure.id;
            }
            if (!next.manualOverrides.reportingManagerId) {
              next.reportingManagerId = resolved.reportingManager?.id || "";
            }
            if (!next.manualOverrides.salary && resolved.suggestedSalary) {
              next.salaryAmount = String(resolved.suggestedSalary);
            }
          }
          return next;
        })
      );
    },
    [orgConfig.emailDomain, setRows]
  );

  const selectRowDoc = React.useCallback(
    (rowId: string, slotId: string, file: File) => {
      setRows((prev) =>
        prev.map((r) => {
          if (r.rowId !== rowId) return r;
          const specs = getDocumentPolicyForType(r.employmentType, r.officeLocation);
          const spec = specs.find((s) => s.id === slotId);
          const sizeText =
            file.size >= 1024 * 1024
              ? `${(file.size / (1024 * 1024)).toFixed(2)} MB`
              : `${Math.max(1, Math.round(file.size / 1024))} KB`;
          return {
            ...r,
            uploadedDocs: {
              ...(r.uploadedDocs || {}),
              [slotId]: {
                slotId,
                label: spec?.label || slotId,
                name: file.name,
                size: sizeText,
                mimeType: file.type || "application/octet-stream",
                state: "Selected Locally",
                tier: spec?.tier || "optional",
                localDemoOnly: true,
                statutoryLocked: spec?.statutoryLocked,
                updatedAt: new Date().toISOString(),
              },
            },
          };
        })
      );
    },
    [setRows]
  );

  const verifyRowDocDemo = React.useCallback(
    (rowId: string, slotId: string) => {
      setRows((prev) =>
        prev.map((r) => {
          if (r.rowId !== rowId) return r;
          const existing = r.uploadedDocs?.[slotId];
          if (!existing) return r;
          return {
            ...r,
            uploadedDocs: {
              ...(r.uploadedDocs || {}),
              [slotId]: {
                ...existing,
                state: "Verified",
                verifiedBy: options.actorName,
                updatedAt: new Date().toISOString(),
              },
            },
          };
        })
      );
    },
    [options.actorName, setRows]
  );

  const deferRowDoc = React.useCallback(
    (rowId: string, slotId: string) => {
      setRows((prev) =>
        prev.map((r) => {
          if (r.rowId !== rowId) return r;
          const specs = getDocumentPolicyForType(r.employmentType, r.officeLocation);
          const spec = specs.find((s) => s.id === slotId);
          return {
            ...r,
            uploadedDocs: {
              ...(r.uploadedDocs || {}),
              [slotId]: {
                slotId,
                label: spec?.label || slotId,
                name: "Deferred for follow-up collection",
                size: "—",
                state: "Completed Later",
                tier: spec?.tier || "optional",
                localDemoOnly: true,
                statutoryLocked: spec?.statutoryLocked,
                updatedAt: new Date().toISOString(),
              },
            },
          };
        })
      );
    },
    [setRows]
  );

  const waiveRowDoc = React.useCallback(
    (rowId: string, slotId: string, reason: string) => {
      setRows((prev) =>
        prev.map((r) => {
          if (r.rowId !== rowId) return r;
          const specs = getDocumentPolicyForType(r.employmentType, r.officeLocation);
          const spec = specs.find((s) => s.id === slotId);
          if (spec?.statutoryLocked || !reason.trim()) return r;
          return {
            ...r,
            uploadedDocs: {
              ...(r.uploadedDocs || {}),
              [slotId]: {
                slotId,
                label: spec?.label || slotId,
                name: r.uploadedDocs?.[slotId]?.name || "Waived by HR policy review",
                size: "—",
                state: "Waived",
                tier: spec?.tier || "optional",
                localDemoOnly: true,
                waiverReason: reason.trim(),
                waivedBy: options.actorName,
                updatedAt: new Date().toISOString(),
              },
            },
          };
        })
      );
    },
    [options.actorName, setRows]
  );

  const removeRowDoc = React.useCallback(
    (rowId: string, slotId: string) => {
      setRows((prev) =>
        prev.map((r) => {
          if (r.rowId !== rowId) return r;
          const nextDocs = { ...(r.uploadedDocs || {}) };
          delete nextDocs[slotId];
          return { ...r, uploadedDocs: nextDocs };
        })
      );
    },
    [setRows]
  );

  const markAllPolicyBriefingShared = React.useCallback(
    (acknowledged: boolean) => {
      setRows((prev) =>
        prev.map((r) => ({ ...r, policyHandbookAcknowledged: acknowledged }))
      );
    },
    [setRows]
  );

  const previewSharedConfigDiff = React.useCallback(
    (config: BatchSharedConfigInput): SharedConfigPreviewDiff => {
      const useSelected =
        config.scope === "selected" ||
        (!config.scope && selectedRowIds.length > 0);
      const targetIds = new Set(
        useSelected && selectedRowIds.length > 0
          ? selectedRowIds
          : rows.map((r) => r.rowId)
      );
      const force = Boolean(config.overwriteManualFields);
      const affectedRowIds: string[] = [];
      let changedFieldsCount = 0;
      let protectedOverrideCount = 0;
      let candidateOfferProtectedCount = 0;

      const plannedChanges: { label: string; value: string }[] = [];
      if (config.department) plannedChanges.push({ label: "Department", value: config.department });
      if (config.officeLocation) plannedChanges.push({ label: "Office Location", value: config.officeLocation });
      if (config.employmentType) plannedChanges.push({ label: "Employment Type", value: config.employmentType });
      if (config.workModel) plannedChanges.push({ label: "Work Model", value: config.workModel });
      if (config.joinDateISO) plannedChanges.push({ label: "Join Date", value: formatISOToTeamHubDisplay(config.joinDateISO) });
      if (config.reportingManagerId && config.reportingManagerId !== "__KEEP__") {
        const mgr = employees.find((e) => e.id === config.reportingManagerId);
        plannedChanges.push({
          label: "Reporting Manager",
          value: mgr ? mgr.name : config.reportingManagerId || "None assigned",
        });
      }
      if (config.payStructureId) plannedChanges.push({ label: "Pay Structure", value: config.payStructureId });
      if (config.currency) plannedChanges.push({ label: "Currency", value: config.currency });
      if (config.payFrequency) plannedChanges.push({ label: "Pay Frequency", value: config.payFrequency });
      if (config.salaryAmount && config.salaryAmount.trim()) {
        plannedChanges.push({
          label: "Base Salary",
          value: `${config.currency || "Row currency"} ${config.salaryAmount.trim()}`,
        });
      }

      let beforeReadyCount = 0;
      const simulatedRows = rows.map((row) => {
        const evalExisting = evaluatedRows.find((e) => e.row.rowId === row.rowId);
        if (evalExisting?.isReady) beforeReadyCount++;

        if (!targetIds.has(row.rowId)) return row;
        let rowChanges = 0;
        if (config.department && config.department !== row.department) rowChanges++;
        if (config.officeLocation && config.officeLocation !== row.officeLocation) rowChanges++;

        const checkProtected = (
          val: string | undefined,
          current: string,
          overridden?: boolean
        ) => {
          if (!val || val === "__KEEP__" || val === current) return;
          if (overridden && !force) protectedOverrideCount++;
          else rowChanges++;
        };

        checkProtected(config.currency, row.currency, row.manualOverrides.currency);
        checkProtected(config.employmentType, row.employmentType, row.manualOverrides.type);
        checkProtected(config.workModel, row.workModel, row.manualOverrides.model);
        checkProtected(config.joinDateISO, row.joinDateISO, row.manualOverrides.joinDateISO);
        checkProtected(config.payStructureId, row.payStructureId, row.manualOverrides.payStructureId);
        if (config.reportingManagerId && config.reportingManagerId !== "__KEEP__") {
          checkProtected(
            config.reportingManagerId,
            row.reportingManagerId,
            row.manualOverrides.reportingManagerId
          );
        }
        if (config.payFrequency) {
          checkProtected(config.payFrequency, row.payFrequency, row.manualOverrides.payFrequency);
        }
        if (config.salaryAmount && config.salaryAmount.trim()) {
          if (row.candidateId && row.manualOverrides.salary && !config.overwriteManualSalary) {
            candidateOfferProtectedCount++;
          } else if (row.manualOverrides.salary && !config.overwriteManualSalary) {
            protectedOverrideCount++;
          } else if (config.salaryAmount.trim() !== row.salaryAmount.trim()) {
            rowChanges++;
          }
        }
        if (rowChanges > 0) {
          affectedRowIds.push(row.rowId);
          changedFieldsCount += rowChanges;
        }

        return {
          ...row,
          department: config.department || row.department,
          officeLocation: config.officeLocation || row.officeLocation,
          currency:
            config.currency && (force || !row.manualOverrides.currency)
              ? config.currency
              : row.currency,
          payFrequency: (config.payFrequency && (force || !row.manualOverrides.payFrequency)
            ? config.payFrequency
            : row.payFrequency) as BatchRowItem["payFrequency"],
          employmentType:
            config.employmentType && (force || !row.manualOverrides.type)
              ? config.employmentType
              : row.employmentType,
          workModel:
            config.workModel && (force || !row.manualOverrides.model)
              ? config.workModel
              : row.workModel,
          joinDateISO:
            config.joinDateISO && (force || !row.manualOverrides.joinDateISO)
              ? config.joinDateISO
              : row.joinDateISO,
          payStructureId:
            config.payStructureId && (force || !row.manualOverrides.payStructureId)
              ? config.payStructureId
              : row.payStructureId,
          reportingManagerId:
            config.reportingManagerId !== undefined &&
            config.reportingManagerId !== "__KEEP__" &&
            (force || !row.manualOverrides.reportingManagerId)
              ? config.reportingManagerId
              : row.reportingManagerId,
          salaryAmount:
            config.salaryAmount &&
            config.salaryAmount.trim() &&
            (config.overwriteManualSalary || !row.manualOverrides.salary)
              ? config.salaryAmount.trim()
              : row.salaryAmount,
        };
      });

      const projectedReadyCount = simulatedRows.filter((simRow) => {
        const sensitive = sessionSensitiveMap[simRow.rowId];
        const res = validateOnboardingSubmission({
          mode: "quick_add",
          fullName: simRow.fullName,
          workEmail: simRow.workEmail,
          contractorNoCompanyEmail: simRow.contractorNoCompanyEmail,
          personalEmail: simRow.personalEmail || simRow.workEmail,
          phone: simRow.phone,
          department: simRow.department,
          jobTitle: simRow.jobTitle,
          employmentType: simRow.employmentType,
          workModel: simRow.workModel,
          joinDateISO: simRow.joinDateISO,
          contractEndDateISO: simRow.contractEndDateISO,
          currency: simRow.currency,
          payFrequency: simRow.payFrequency,
          salaryAmount: simRow.salaryAmount,
          salaryOverrideJustification: simRow.salaryOverrideJustification,
          bankAccount: sensitive?.bankAccount,
          employees,
        });
        return res.errors.length === 0;
      }).length;

      return {
        targetCount: targetIds.size,
        affectedRowIds,
        changedFieldsCount,
        protectedOverrideCount,
        candidateOfferProtectedCount,
        beforeReadyCount,
        projectedReadyCount,
        plannedChanges,
      };
    },
    [employees, evaluatedRows, rows, selectedRowIds, sessionSensitiveMap]
  );

  const applySharedConfig = React.useCallback(
    (config: BatchSharedConfigInput) => {
      const useSelected =
        config.scope === "selected" ||
        (!config.scope && selectedRowIds.length > 0);
      const targetIds = new Set(
        useSelected && selectedRowIds.length > 0
          ? selectedRowIds
          : rows.map((r) => r.rowId)
      );

      setSharedConfigUndoSnapshot({
        label: `Shared configuration applied to ${targetIds.size} row${
          targetIds.size === 1 ? "" : "s"
        }`,
        rows: rows.map((r) => ({ ...r, manualOverrides: { ...r.manualOverrides } })),
      });

      setRows((prev) =>
        prev.map((row) => {
          if (!targetIds.has(row.rowId)) return row;
          const force = Boolean(config.overwriteManualFields);
          const nextDept = config.department || row.department;
          const nextOffice = config.officeLocation || row.officeLocation;
          const nextCurrency =
            config.currency && (force || !row.manualOverrides.currency)
              ? config.currency
              : row.currency;
          const nextFreq =
            config.payFrequency && (force || !row.manualOverrides.payFrequency)
              ? config.payFrequency
              : row.payFrequency;
          const nextType =
            config.employmentType && (force || !row.manualOverrides.type)
              ? config.employmentType
              : row.employmentType;
          const nextModel =
            config.workModel && (force || !row.manualOverrides.model)
              ? config.workModel
              : row.workModel;
          const nextJoin =
            config.joinDateISO && (force || !row.manualOverrides.joinDateISO)
              ? config.joinDateISO
              : row.joinDateISO;
          const nextStruct =
            config.payStructureId && (force || !row.manualOverrides.payStructureId)
              ? config.payStructureId
              : row.payStructureId;
          const nextMgr =
            config.reportingManagerId !== undefined &&
            config.reportingManagerId !== "__KEEP__" &&
            (force || !row.manualOverrides.reportingManagerId)
              ? config.reportingManagerId
              : row.reportingManagerId;
          const nextSalary =
            config.salaryAmount &&
            config.salaryAmount.trim() &&
            (config.overwriteManualSalary || !row.manualOverrides.salary)
              ? config.salaryAmount.trim()
              : row.salaryAmount;

          return {
            ...row,
            department: nextDept,
            officeLocation: nextOffice,
            currency: nextCurrency,
            payFrequency: nextFreq as BatchRowItem["payFrequency"],
            employmentType: nextType,
            workModel: nextModel,
            joinDateISO: nextJoin,
            payStructureId: nextStruct,
            reportingManagerId: nextMgr,
            salaryAmount: nextSalary,
          };
        })
      );
    },
    [rows, selectedRowIds, setRows]
  );

  const undoLastSharedConfig = React.useCallback(() => {
    if (!sharedConfigUndoSnapshot) return;
    setRows(sharedConfigUndoSnapshot.rows);
    setSharedConfigUndoSnapshot(null);
  }, [setRows, sharedConfigUndoSnapshot]);

  const importHiredCandidates = React.useCallback(
    (selectedCandIds?: string[]) => {
      const existingCandIds = new Set(rows.map((r) => r.candidateId).filter(Boolean));
      const eligible = candidates.filter(
        (c) =>
          c.stage === 5 &&
          !c.onboardedEmployeeId &&
          !existingCandIds.has(c.id) &&
          (!selectedCandIds || selectedCandIds.includes(c.id))
      );
      if (eligible.length === 0) return 0;

      const importedRows = eligible.map((c) => {
        const isContractor = c.type === "Contract" || c.type === "Freelance";
        const resolved = resolveOnboardingPresets({
          dept: c.dept || "Operations",
          role: c.subJob || c.job,
          candidate: c,
        });
        return createBlankBatchRow({
          candidateId: c.id,
          avatar: c.avatar || "",
          fullName: c.name,
          workEmail: isContractor
            ? suggestCompanyWorkEmail(c.name, orgConfig.emailDomain) || c.email
            : c.email,
          personalEmail: c.email,
          phone: c.phone || "",
          department: c.dept || "Operations",
          jobTitle: c.subJob || c.job,
          employmentType: c.type || resolved.employmentType,
          workModel: c.model || resolved.workModel,
          officeLocation: c.location || "Remote",
          currency: c.currency || orgConfig.currency || "USD",
          payFrequency: c.payFrequency || resolved.payFrequency,
          salaryAmount: c.acceptedSalary
            ? String(c.acceptedSalary)
            : resolved.suggestedSalary
              ? String(resolved.suggestedSalary)
              : "",
          payStructureId: resolved.payStructure?.id || "STRUC-001",
          reportingManagerId: resolved.reportingManager?.id || "",
          allowanceTrans: resolved.allowanceTrans,
          allowanceMeal: resolved.allowanceMeal,
          allowanceInternet: resolved.allowanceInternet,
          benefitHealth: resolved.benefitHealth,
          benefitLife: resolved.benefitLife,
          benefitDevice: resolved.benefitDevice,
          benefitTraining: resolved.benefitTraining,
          benefitTuition: resolved.benefitTuition,
          benefitFitness: resolved.benefitFitness,
          benefitMental: resolved.benefitMental,
          manualOverrides: {
            salary: Boolean(c.acceptedSalary),
            type: Boolean(c.type),
            model: Boolean(c.model),
          },
        });
      });

      setRows((prev) => {
        const nonEmpty = prev.filter(
          (r) => r.fullName.trim() || r.workEmail.trim() || r.jobTitle.trim()
        );
        return [...nonEmpty, ...importedRows];
      });
      return importedRows.length;
    },
    [candidates, orgConfig.currency, orgConfig.emailDomain, rows, setRows]
  );

  const appendImportedCsvRows = React.useCallback(
    (newRows: BatchRowItem[]) => {
      setRows((prev) => {
        const nonEmpty = prev.filter(
          (r) => r.fullName.trim() || r.workEmail.trim() || r.jobTitle.trim()
        );
        return [...nonEmpty, ...newRows];
      });
    },
    [setRows]
  );

  const commitBatch = React.useCallback(
    async (
      mode: "ready_only" | "selected_ready" | "all" | "single",
      singleRowId?: string
    ): Promise<BatchCommitSummary | null> => {
      if (commitLockRef.current || isCommitting) return null;
      commitLockRef.current = true;
      setIsCommitting(true);

      try {
        return await runWithCrossTabLock("teamhub_batch_onboarding_commit", () => {
          const targets =
            mode === "single" && singleRowId
              ? evaluatedRows.filter((e) => e.row.rowId === singleRowId)
              : mode === "selected_ready"
                ? evaluatedRows.filter(
                    (e) => e.isReady && selectedRowIds.includes(e.row.rowId)
                  )
                : mode === "ready_only"
                  ? evaluatedRows.filter((e) => e.isReady)
                  : evaluatedRows;

          let currentEmployees = getCollection<Employee[]>(
            "db_employees",
            initialEmployees
          );
          let currentOverrides = getCollection<EmployeeCompensationOverride[]>(
            "db_comp_overrides",
            initialOverrides
          );
          let currentCandidates = getCollection<Candidate[]>(
            "db_candidates",
            initialCandidates
          );
          const structures = getCollection<PayStructure[]>(
            "db_pay_structures",
            initialPayStructures
          );

          const succeeded: { rowId: string; employee: Employee }[] = [];
          const failed: { rowId: string; name: string; reasons: string[] }[] = [];
          const seenEmailsThisCommit = new Set<string>();

          for (const item of targets) {
            const r = item.row;
            const sensitive = sessionSensitiveMap[r.rowId];
            const isContractor =
              r.employmentType === "Contract" || r.employmentType === "Freelance";
            const effectiveEmail =
              isContractor && r.contractorNoCompanyEmail
                ? (r.personalEmail || r.workEmail).trim()
                : r.workEmail.trim();

            const liveCheck = validateOnboardingSubmission({
              mode: "quick_add",
              fullName: r.fullName,
              workEmail: r.workEmail,
              contractorNoCompanyEmail: r.contractorNoCompanyEmail,
              personalEmail: r.personalEmail || r.workEmail,
              phone: r.phone,
              department: r.department,
              jobTitle: r.jobTitle,
              employmentType: r.employmentType,
              workModel: r.workModel,
              joinDateISO: r.joinDateISO,
              contractEndDateISO: r.contractEndDateISO,
              currency: r.currency,
              payFrequency: r.payFrequency,
              salaryAmount: r.salaryAmount,
              bankAccount: sensitive?.bankAccount,
              employees: currentEmployees,
            });

            const emailKey = effectiveEmail.toLowerCase();
            if (
              liveCheck.errors.length > 0 ||
              (emailKey && seenEmailsThisCommit.has(emailKey))
            ) {
              const reasons = liveCheck.errors.map((e) => `${e.label}: ${e.message}`);
              if (emailKey && seenEmailsThisCommit.has(emailKey)) {
                reasons.push("Duplicate work email within batch commit.");
              }
              failed.push({
                rowId: r.rowId,
                name: r.fullName.trim() || "Untitled row",
                reasons,
              });
              continue;
            }

            if (emailKey) seenEmailsThisCommit.add(emailKey);

            const empId = allocateNextEmployeeId(currentEmployees);
            const salaryNum = parseNumericMoney(r.salaryAmount);
            const bankName = sensitive?.bankName.trim() || "";
            const bankAcc = sensitive?.bankAccount.trim() || "";
            const bankDigits = bankAcc.replace(/\D/g, "");
            const maskedBankAccount =
              bankDigits.length >= 4
                ? `•••• ${bankDigits.slice(-4)}`
                : bankAcc
                  ? "••••"
                  : r.bankAccountLast4
                    ? `•••• ${r.bankAccountLast4}`
                    : undefined;
            const bankConfigured = Boolean(bankName && bankAcc);

            const docs = r.uploadedDocs || {};
            const checklist = buildDefaultChecklist({
              employmentType: r.employmentType,
              officeLocation: r.officeLocation,
              joinDateISO: r.joinDateISO,
              bankConfigured,
              workEmailProvided: Boolean(effectiveEmail),
            }).map((chk) => {
              if (chk.id === "chk-ack-handbook") {
                return { ...chk, completed: Boolean(r.policyHandbookAcknowledged) };
              }
              if (chk.docSlotId) {
                const d = docs[chk.docSlotId];
                return {
                  ...chk,
                  completed: Boolean(d && (d.state === "Verified" || d.state === "Waived")),
                };
              }
              return chk;
            });

            const lifecycle = computeLifecycleFromOnboarding({
              joinDateISO: r.joinDateISO,
              operationalDateISO: opDates.operationalTodayISO,
              empActive: true,
              baseSalary: salaryNum,
              salaryPendingFinanceApproval: Boolean(r.salaryPendingFinanceApproval),
              bankMissingHold: !isContractor && !bankAcc,
              inviteRequested: false,
              checklist,
              uploadedDocs: docs,
              hasWorkEmail: Boolean(effectiveEmail),
            });

            const policyAcks: PolicyAckRecord[] = [
              {
                id: "ack-handbook",
                title: "Employee Handbook & Privacy Policy",
                acknowledged: Boolean(r.policyHandbookAcknowledged),
                acknowledgedAt: r.policyHandbookAcknowledged
                  ? new Date().toISOString()
                  : undefined,
                acknowledgedBy: r.policyHandbookAcknowledged ? options.actorName : undefined,
              },
            ];

            const effectiveCurrency = r.currency || "USD";
            const newEmp: Employee = {
              id: empId,
              name: r.fullName.trim(),
              role: r.jobTitle.trim(),
              dept: r.department.trim(),
              type: r.employmentType,
              model: r.workModel,
              status: lifecycle.recordStatus,
              avatar:
                r.avatar || generateInitialsAvatarDataUri(r.fullName.trim()),
              joinDate: formatISOToTeamHubDisplay(r.joinDateISO),
              joinDateISO: r.joinDateISO,
              email: effectiveEmail,
              phone: r.phone?.trim() || undefined,
              location: r.officeLocation || "Austin, TX",
              officeLocation: r.officeLocation || "Austin, TX",
              currency: effectiveCurrency,
              payFrequency: r.payFrequency,
              salary:
                effectiveCurrency === "USD"
                  ? `$${salaryNum.toLocaleString()}`
                  : `${effectiveCurrency} ${salaryNum.toLocaleString()}`,
              salaryBandStatus: r.salaryPendingFinanceApproval
                ? "Pending Finance Approval"
                : liveCheck.salaryBandStatus,
              salaryOverrideJustification:
                r.salaryOverrideJustification?.trim() || undefined,
              bankName: bankName || undefined,
              bankAccount: maskedBankAccount,
              payrollBankVerifiedAt: bankConfigured ? new Date().toISOString() : undefined,
              taxId: sensitive?.taxId.trim() ? "•••••••" : undefined,
              allowanceTrans: Boolean(r.allowanceTrans),
              allowanceMeal: Boolean(r.allowanceMeal),
              allowanceInternet: Boolean(r.allowanceInternet),
              benefitHealth: Boolean(r.benefitHealth),
              benefitLife: Boolean(r.benefitLife),
              benefitDevice: Boolean(r.benefitDevice),
              benefitTraining: Boolean(r.benefitTraining),
              benefitTuition: Boolean(r.benefitTuition),
              benefitFitness: Boolean(r.benefitFitness),
              benefitMental: Boolean(r.benefitMental),
              contractEndDate: r.contractEndDateISO || undefined,
              candidateId: r.candidateId,
              onboardingSource: r.candidateId ? "candidate_import" : "batch_preview",
              empActive: true,
              empSendEmail: false,
              lifecycle,
              onboardingChecklist: checklist,
              uploadedDocs: docs,
              policyAcknowledgements: policyAcks,
              version: 1,
            };

            currentEmployees = [newEmp, ...currentEmployees];
            const rowStruct = structures.find((s) => s.id === r.payStructureId) || structures[0];
            const rowBreakdown = calculateOnboardingCompensationBreakdown({
              employee: { id: empId, role: r.jobTitle, dept: r.department },
              structure: rowStruct,
              currency: effectiveCurrency,
              payFrequency: r.payFrequency,
              enteredBaseSalary: salaryNum,
              allowanceTrans: Boolean(r.allowanceTrans),
              allowanceMeal: Boolean(r.allowanceMeal),
              allowanceInternet: Boolean(r.allowanceInternet),
              benefitHealth: Boolean(r.benefitHealth),
              benefitLife: Boolean(r.benefitLife),
              benefitDevice: Boolean(r.benefitDevice),
              benefitTraining: Boolean(r.benefitTraining),
              benefitTuition: Boolean(r.benefitTuition),
              benefitFitness: Boolean(r.benefitFitness),
              benefitMental: Boolean(r.benefitMental),
            });
            saveCollection(`db_employee_payroll_${empId}`, {
              salary: rowBreakdown.monthlyEquivalentBase.toLocaleString(),
              allowances: rowBreakdown.allowanceLines.map((a) => ({
                label: a.label,
                amount: a.amount,
              })),
              benefits: rowBreakdown.nonCashBenefits.map((b) => ({
                label: b.label,
                amount: b.employerMonthlyValue,
              })),
            });

            const docList = Object.values(docs).map((d) => ({
              name: d.name,
              size: d.size,
              status:
                d.state === "Selected Locally"
                  ? "Selected Locally (Demo Metadata Only)"
                  : d.state,
            }));
            if (docList.length > 0) {
              saveCollection(`db_employee_docs_${empId}`, docList);
            }

            currentOverrides = [
              {
                employeeId: empId,
                structureId: r.payStructureId || structures[0]?.id || "STRUC-001",
                baseSalaryOverride: rowBreakdown.monthlyEquivalentBase,
                componentOverrides: [],
                customNotes:
                  r.salaryOverrideJustification?.trim() ||
                  "Batch onboarding initial starting compensation.",
              },
              ...currentOverrides.filter((o) => o.employeeId !== empId),
            ];

            if (r.candidateId) {
              currentCandidates = currentCandidates.map((c) =>
                c.id === r.candidateId
                  ? { ...c, onboardedEmployeeId: empId, onboardedAt: new Date().toISOString() }
                  : c
              );
            }

            if (r.reportingManagerId) {
              saveCollection("db_employees", currentEmployees);
              setEmployeeManager(
                newEmp,
                r.reportingManagerId,
                options.actorName,
                options.actorRole
              );
            }

            logAudit({
              module: "Compensation",
              action: "Set starting salary (new hire)",
              target: `${empId} · ${newEmp.name}`,
              amount: salaryNum,
            });
            logAuditEvent({
              actor: options.actorName,
              actorRole: options.actorRole,
              category: "employees",
              action: "Batch Onboarded Employee",
              target: `${empId} · ${newEmp.name}`,
              details: `Added ${newEmp.role} (${newEmp.dept}) with status "${lifecycle.recordStatus}".`,
              severity: "info",
            });

            succeeded.push({ rowId: r.rowId, employee: newEmp });
          }

          if (succeeded.length > 0) {
            saveCollection("db_employees", currentEmployees);
            saveCollection("db_comp_overrides", currentOverrides);
            saveCollection("db_candidates", currentCandidates);
            setEmployees(currentEmployees);
            setCandidates(currentCandidates);
          }

          const succeededIds = new Set(succeeded.map((s) => s.rowId));
          setRows((prev) => {
            const remaining = prev.filter((r) => !succeededIds.has(r.rowId));
            return remaining.length > 0 ? remaining : [createBlankBatchRow()];
          });
          setSelectedRowIds((prev) => prev.filter((id) => !succeededIds.has(id)));

          const summary: BatchCommitSummary = {
            totalAttempted: targets.length,
            succeeded,
            failed,
            committedAt: new Date().toISOString(),
          };
          setCommitSummary(summary);
          return summary;
        });
      } finally {
        commitLockRef.current = false;
        setIsCommitting(false);
      }
    },
    [
      evaluatedRows,
      isCommitting,
      opDates.operationalTodayISO,
      options.actorName,
      options.actorRole,
      selectedRowIds,
      sessionSensitiveMap,
      setRows,
    ]
  );

  const exportErrorCsv = React.useCallback((summary: BatchCommitSummary) => {
    const header = ["Row Reference", "Employee Name", "Validation Errors"].map(
      escapeCsvExportCell
    );
    const lines = summary.failed.map((f) =>
      [f.rowId, f.name, f.reasons.join("; ")].map(escapeCsvExportCell).join(",")
    );
    const csv = [header.join(","), ...lines].join("\n");
    const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = "batch-onboarding-errors.csv";
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
  }, []);

  return {
    drafts,
    activeDraftId,
    batchName,
    renameBatch,
    createNewDraft,
    switchDraft,
    deleteDraft,
    stage,
    setStage,
    rows,
    evaluatedRows,
    employees,
    candidates,
    selectedRowIds,
    setSelectedRowIds,
    needsAttentionOnly,
    setNeedsAttentionOnly,
    readyCount,
    attentionCount,
    compensationSummary,
    compensationSummaryReady,
    compensationSummarySelected,
    sessionSensitiveMap,
    updateRowSensitive,
    addRow,
    addMultipleRows,
    removeRow,
    removeSelectedRows,
    updateRowField,
    selectRowDoc,
    verifyRowDocDemo,
    deferRowDoc,
    waiveRowDoc,
    removeRowDoc,
    markAllPolicyBriefingShared,
    previewSharedConfigDiff,
    applySharedConfig,
    canUndoSharedConfig: Boolean(sharedConfigUndoSnapshot),
    lastSharedConfigLabel: sharedConfigUndoSnapshot?.label || null,
    undoLastSharedConfig,
    importHiredCandidates,
    appendImportedCsvRows,
    commitBatch,
    isCommitting,
    commitSummary,
    setCommitSummary,
    exportErrorCsv,
    resetBatchWorkspace: () => {
      setRows([createBlankBatchRow()]);
      setSelectedRowIds([]);
      setCommitSummary(null);
      setSharedConfigUndoSnapshot(null);
      setStage(1);
    },
  };
}
