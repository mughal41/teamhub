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
} from "../lib/db";
import { logAudit } from "../lib/audit";
import { logAuditEvent, setEmployeeManager } from "../lib/auditLog";
import {
  computeLifecycleFromOnboarding,
  type DocumentRecordMeta,
  type OnboardingChecklistItem,
  type PolicyAckRecord,
} from "../lib/onboardingLifecycle";
import {
  buildDefaultChecklist,
  getDocumentPolicyForType,
  getOperationalDateConfig,
  getOrganizationRuntimeConfig,
  resolveOnboardingPresets,
  suggestCompanyWorkEmail,
  type FieldProvenance,
  type PresetResolutionOutput,
} from "../lib/onboardingPresets";
import {
  allocateNextEmployeeId,
  computeOnboardingReadiness,
  formatISOToTeamHubDisplay,
  parseAnyDateToISO,
  parseNumericMoney,
  validateOnboardingSubmission,
  type ReadinessSummary,
  type ValidationIssue,
} from "../lib/onboardingValidation";
import { calculateOnboardingCompensationBreakdown } from "../lib/payrollResolver";

export type OnboardingMode = "quick_add" | "full_setup" | "invite";

export const DRAFTS_STORAGE_KEY = "onboarding_drafts_v2";
export const PENDING_TX_STORAGE_KEY = "onboarding_pending_tx";
export const DRAFT_TTL_MS = 30 * 24 * 60 * 60 * 1000;

export interface OnboardingFormFields {
  employeeId: string;
  avatar: string;
  fullName: string;
  workEmail: string;
  contractorNoCompanyEmail: boolean;
  workEmailOptionalReason: string;
  personalEmail: string;
  phoneCountry: string;
  phone: string;
  birthDateISO: string;
  gender: string;
  address: string;
  emergencyName: string;
  emergencyPhoneCountry: string;
  emergencyPhone: string;
  department: string;
  jobTitle: string;
  employmentType: string;
  workModel: string;
  officeLocation: string;
  reportingManagerId: string;
  joinDateISO: string;
  contractEndDateISO: string;
  currency: string;
  payFrequency: "Monthly" | "Bi-Weekly" | "Hourly";
  payStructureId: string;
  salaryAmount: string;
  salaryOverrideJustification: string;
  salaryPendingFinanceApproval: boolean;
  bankName: string;
  bankAccount: string;
  taxId: string;
  allowanceTrans: boolean;
  allowanceMeal: boolean;
  allowanceInternet: boolean;
  benefitHealth: boolean;
  benefitLife: boolean;
  benefitDevice: boolean;
  benefitTraining: boolean;
  benefitTuition: boolean;
  benefitFitness: boolean;
  benefitMental: boolean;
  empActive: boolean;
  empSendEmail: boolean;
  inviteMessage: string;
  inviteExpiryDays: number;
  policyHandbookAcknowledged: boolean;
  policyDeferredToEmployee?: boolean;
  rehireOfEmployeeId: string | null;
  linkedRehireConfirmed: boolean;
  uploadedDocs: Record<string, DocumentRecordMeta>;
  checklist: OnboardingChecklistItem[];
}

export interface PersistedDraftData
  extends Omit<OnboardingFormFields, "bankName" | "bankAccount" | "taxId"> {
  bankAccountLast4?: string;
}

export type FullSetupStage = 1 | 2 | 3 | 4;

export interface OnboardingDraftRecord {
  draftId: string;
  ownerUserId: string;
  updatedAt: string;
  expiresAt: string;
  label: string;
  mode: OnboardingMode;
  fullSetupPart: FullSetupStage;
  candidateId?: string | null;
  templateId?: string | null;
  linkedFromEmployeeId?: string | null;
  strippedSensitiveNotice?: boolean;
  data: PersistedDraftData;
}

export interface PendingTxJournal {
  txId: string;
  employeeId: string;
  candidateId?: string | null;
  startedAt: string;
  phase: "employees_saved" | "comp_saved" | "candidate_saved" | "committed";
}

export interface CandidateConflictAnalysis {
  candidate: Candidate;
  hasMissingRequired: boolean;
  hasDuplicateEmail: boolean;
  hasNamesake: boolean;
  hasSalaryMismatch: boolean;
  existingSalaryDiffNotice?: string;
  duplicateMatchName?: string;
}

export interface HiddenRetainedGroupSummary {
  key: "profile" | "compensation" | "sensitive" | "documents";
  label: string;
  summary: string;
}

function makeDraftId(): string {
  return `DRF-${Date.now().toString(36).toUpperCase()}-${Math.random()
    .toString(36)
    .slice(2, 6)
    .toUpperCase()}`;
}

export function listOnboardingDrafts(ownerUserId?: string): OnboardingDraftRecord[] {
  if (typeof window === "undefined") return [];
  try {
    const raw = localStorage.getItem(DRAFTS_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    const now = Date.now();
    const valid = parsed.filter((d: OnboardingDraftRecord) => {
      if (!d || !d.draftId) return false;
      const exp = d.expiresAt ? new Date(d.expiresAt).getTime() : now + DRAFT_TTL_MS;
      if (Number.isFinite(exp) && exp < now) return false;
      if (ownerUserId && d.ownerUserId && d.ownerUserId !== ownerUserId) return false;
      return true;
    });
    if (valid.length !== parsed.length) {
      localStorage.setItem(DRAFTS_STORAGE_KEY, JSON.stringify(valid));
    }
    return valid.sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
  } catch {
    return [];
  }
}

export function deleteOnboardingDraft(draftId: string): OnboardingDraftRecord[] {
  if (typeof window === "undefined") return [];
  const next = listOnboardingDrafts().filter((d) => d.draftId !== draftId);
  localStorage.setItem(DRAFTS_STORAGE_KEY, JSON.stringify(next));
  window.dispatchEvent(new Event("onboarding_drafts_updated"));
  return next;
}

export function saveOnboardingDraftRecord(
  record: OnboardingDraftRecord
): OnboardingDraftRecord[] {
  if (typeof window === "undefined") return [];
  const existing = listOnboardingDrafts().filter((d) => d.draftId !== record.draftId);
  const next = [record, ...existing].slice(0, 20);
  localStorage.setItem(DRAFTS_STORAGE_KEY, JSON.stringify(next));
  window.dispatchEvent(new Event("onboarding_drafts_updated"));
  return next;
}

export function getPendingTxJournal(): PendingTxJournal | null {
  if (typeof window === "undefined") return null;
  try {
    const raw = localStorage.getItem(PENDING_TX_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as PendingTxJournal;
    return parsed && parsed.phase !== "committed" ? parsed : null;
  } catch {
    return null;
  }
}

export function repairPendingTxJournal(): boolean {
  const journal = getPendingTxJournal();
  if (!journal) return false;
  if (journal.candidateId) {
    const candidates = getCollection<Candidate[]>("db_candidates", initialCandidates);
    const updated = candidates.map((c) =>
      c.id === journal.candidateId && !c.onboardedEmployeeId
        ? { ...c, onboardedEmployeeId: journal.employeeId, onboardedAt: journal.startedAt }
        : c
    );
    saveCollection("db_candidates", updated);
  }
  localStorage.removeItem(PENDING_TX_STORAGE_KEY);
  return true;
}

export async function runWithCrossTabLock<T>(
  lockName: string,
  fn: () => Promise<T> | T
): Promise<T> {
  if (typeof navigator !== "undefined" && navigator.locks && typeof navigator.locks.request === "function") {
    return navigator.locks.request(lockName, async () => fn());
  }
  return fn();
}

function buildInitialFields(employees: Employee[]): OnboardingFormFields {
  const opDates = getOperationalDateConfig();
  const orgCfg = getOrganizationRuntimeConfig();
  const dept = "Operations";
  const presets = resolveOnboardingPresets({ dept, role: "" });

  return {
    employeeId: allocateNextEmployeeId(employees),
    avatar: "",
    fullName: "",
    workEmail: "",
    contractorNoCompanyEmail: false,
    workEmailOptionalReason: "",
    personalEmail: "",
    phoneCountry: "+1",
    phone: "",
    birthDateISO: "",
    gender: "Prefer not to say",
    address: "",
    emergencyName: "",
    emergencyPhoneCountry: "+1",
    emergencyPhone: "",
    department: dept,
    jobTitle: "",
    employmentType: presets.employmentType,
    workModel: presets.workModel,
    officeLocation: orgCfg.officeLocations[0] || "Austin, TX",
    reportingManagerId: presets.reportingManager?.id || "",
    joinDateISO: opDates.defaultJoinDateISO,
    contractEndDateISO: "",
    currency: orgCfg.currency || "USD",
    payFrequency: presets.payFrequency,
    payStructureId: presets.payStructure?.id || "",
    salaryAmount: presets.suggestedSalary ? String(presets.suggestedSalary) : "",
    salaryOverrideJustification: "",
    salaryPendingFinanceApproval: false,
    bankName: "",
    bankAccount: "",
    taxId: "",
    allowanceTrans: presets.allowanceTrans,
    allowanceMeal: presets.allowanceMeal,
    allowanceInternet: presets.allowanceInternet,
    benefitHealth: presets.benefitHealth,
    benefitLife: presets.benefitLife,
    benefitDevice: presets.benefitDevice,
    benefitTraining: presets.benefitTraining,
    benefitTuition: presets.benefitTuition,
    benefitFitness: presets.benefitFitness,
    benefitMental: presets.benefitMental,
    empActive: true,
    empSendEmail: false,
    inviteMessage:
      "Welcome to TeamHub! Please review your profile details and required onboarding documents.",
    inviteExpiryDays: 7,
    policyHandbookAcknowledged: false,
    policyDeferredToEmployee: false,
    rehireOfEmployeeId: null,
    linkedRehireConfirmed: false,
    uploadedDocs: {},
    checklist: buildDefaultChecklist({
      employmentType: presets.employmentType,
      officeLocation: orgCfg.officeLocations[0] || "Austin, TX",
      joinDateISO: opDates.defaultJoinDateISO,
      bankConfigured: false,
      workEmailProvided: false,
    }),
  };
}

export interface ReusableOrgOnboardingConfig {
  department: string;
  employmentType: string;
  workModel: string;
  officeLocation: string;
  payStructureId: string;
  payStructureName: string;
  currency: string;
  payFrequency: OnboardingFormFields["payFrequency"];
  reportingManagerId: string;
  joinDateISO: string;
  sourceMode: OnboardingMode;
}

export interface OnboardingCommitResult {
  employee: Employee;
  nextStepHint: string;
  continuationDraftId?: string;
  operationalTodayISO: string;
  isFutureJoin: boolean;
  isInviteMode: boolean;
  bankConfigured: boolean;
  isContractor: boolean;
  policyAcknowledged: boolean;
  financeApprovalPending: boolean;
  pendingPreActivationCount: number;
  pendingWindowDocsCount: number;
  payStructureName: string;
  reusableOrgConfig: ReusableOrgOnboardingConfig;
}

export function useOnboardingForm(options: {
  ownerUserId: string;
  actorName: string;
  actorRole: string;
  initialMode?: OnboardingMode | null;
  initialDraftId?: string | null;
  initialLegacyEmpDraftId?: string | null;
  initialCandidateId?: string | null;
}) {
  const [employees, setEmployees] = React.useState<Employee[]>(() =>
    getCollection<Employee[]>("db_employees", initialEmployees)
  );
  const [candidates, setCandidates] = React.useState<Candidate[]>(() =>
    getCollection<Candidate[]>("db_candidates", initialCandidates)
  );
  const [drafts, setDrafts] = React.useState<OnboardingDraftRecord[]>(() =>
    listOnboardingDrafts(options.ownerUserId)
  );
  const [pendingTx, setPendingTx] = React.useState<PendingTxJournal | null>(() =>
    getPendingTxJournal()
  );

  const [mode, setModeState] = React.useState<OnboardingMode>(
    options.initialMode === "invite" || options.initialMode === "full_setup"
      ? options.initialMode
      : "quick_add"
  );
  const [fullSetupPart, setFullSetupPartState] = React.useState<FullSetupStage>(1);
  const [visitedStages, setVisitedStages] = React.useState<FullSetupStage[]>([1]);
  const [focusedDocSlotId, setFocusedDocSlotId] = React.useState<string | null>(null);
  const setFullSetupPart = React.useCallback((next: FullSetupStage) => {
    setFullSetupPartState(next);
    setVisitedStages((prev) => (prev.includes(next) ? prev : [...prev, next]));
  }, []);
  const jumpToDocSlot = React.useCallback(
    (slotId: string) => {
      setFullSetupPart(3);
      setFocusedDocSlotId(slotId);
    },
    [setFullSetupPart]
  );
  const [activeDraftId, setActiveDraftId] = React.useState<string | null>(
    options.initialDraftId || null
  );
  const [legacyRecordId, setLegacyRecordId] = React.useState<string | null>(
    options.initialLegacyEmpDraftId || null
  );
  const [templateId, setTemplateIdState] = React.useState<string | null>(null);
  const [selectedCandidate, setSelectedCandidate] = React.useState<Candidate | null>(null);
  const [manualOverrides, setManualOverrides] = React.useState<Record<string, boolean>>({});
  const [workEmailEditedManually, setWorkEmailEditedManually] = React.useState(false);

  const [fields, setFields] = React.useState<OnboardingFormFields>(() =>
    buildInitialFields(employees)
  );
  const [isDirty, setIsDirty] = React.useState(false);
  const [saveStatus, setSaveStatus] = React.useState<"idle" | "saving" | "saved" | "error">("idle");
  const [lastSavedAt, setLastSavedAt] = React.useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = React.useState(false);
  const submitLockRef = React.useRef(false);

  const [undoSnapshot, setUndoSnapshot] = React.useState<{
    fields: OnboardingFormFields;
    candidate: Candidate | null;
    manualOverrides: Record<string, boolean>;
    templateId: string | null;
  } | null>(null);

  const [resetUndoSnapshot, setResetUndoSnapshot] = React.useState<{
    fields: OnboardingFormFields;
    manualOverrides: Record<string, boolean>;
    templateId: string | null;
  } | null>(null);

  const [includeHiddenExtended, setIncludeHiddenExtended] = React.useState(true);
  const [committedResult, setCommittedResult] = React.useState<OnboardingCommitResult | null>(
    null
  );
  const [submitAttempted, setSubmitAttempted] = React.useState(false);

  // Refresh stores when db_updated / storage fires
  React.useEffect(() => {
    const sync = () => {
      setEmployees(getCollection<Employee[]>("db_employees", initialEmployees));
      setCandidates(getCollection<Candidate[]>("db_candidates", initialCandidates));
      setDrafts(listOnboardingDrafts(options.ownerUserId));
      setPendingTx(getPendingTxJournal());
    };
    window.addEventListener("db_updated", sync);
    window.addEventListener("storage", sync);
    window.addEventListener("onboarding_drafts_updated", sync);
    return () => {
      window.removeEventListener("db_updated", sync);
      window.removeEventListener("storage", sync);
      window.removeEventListener("onboarding_drafts_updated", sync);
    };
  }, [options.ownerUserId]);

  const orgConfig = React.useMemo(() => getOrganizationRuntimeConfig(), [employees]);
  const operationalDates = React.useMemo(() => getOperationalDateConfig(), []);

  // Derived preset resolution following exact precedence
  const presets: PresetResolutionOutput = React.useMemo(() => {
    return resolveOnboardingPresets({
      dept: fields.department,
      role: fields.jobTitle,
      employmentType: fields.employmentType,
      workModel: fields.workModel,
      payStructureId: fields.payStructureId,
      payFrequency: fields.payFrequency,
      reportingManagerId: fields.reportingManagerId,
      baseSalary: parseNumericMoney(fields.salaryAmount),
      candidate: selectedCandidate,
      templateId,
      manualOverrides,
    });
  }, [
    fields.department,
    fields.jobTitle,
    fields.employmentType,
    fields.workModel,
    fields.payStructureId,
    fields.payFrequency,
    fields.reportingManagerId,
    fields.salaryAmount,
    selectedCandidate,
    templateId,
    manualOverrides,
  ]);

  const fieldProvenance: Record<string, FieldProvenance> = presets.provenance;

  // Compute hidden retained groups when user enters fields in Full Setup then switches to Quick Add
  const hiddenRetainedGroups: HiddenRetainedGroupSummary[] = React.useMemo(() => {
    if (mode !== "quick_add") return [];
    const groups: HiddenRetainedGroupSummary[] = [];
    const profileCount = [
      fields.birthDateISO,
      fields.phone,
      fields.address,
      fields.emergencyName,
      fields.emergencyPhone,
      fields.contractEndDateISO,
    ].filter((v) => String(v || "").trim().length > 0).length;
    if (profileCount > 0) {
      groups.push({
        key: "profile",
        label: "Profile & Emergency Contact",
        summary: `${profileCount} extended personal/contact detail${profileCount > 1 ? "s" : ""}`,
      });
    }
    if (fields.salaryOverrideJustification.trim() || manualOverrides.payStructureId) {
      groups.push({
        key: "compensation",
        label: "Pay Structure & Justification",
        summary: fields.salaryOverrideJustification.trim()
          ? "Custom compensation note"
          : "Customized pay structure",
      });
    }
    if (fields.bankName.trim() || fields.bankAccount.trim() || fields.taxId.trim()) {
      groups.push({
        key: "sensitive",
        label: "Session-only Bank / Tax",
        summary: "Entered payout or tax identifier",
      });
    }
    const docCount = Object.keys(fields.uploadedDocs).length;
    if (docCount > 0) {
      groups.push({
        key: "documents",
        label: "Onboarding Documents",
        summary: `${docCount} selected document record${docCount > 1 ? "s" : ""}`,
      });
    }
    return groups;
  }, [mode, fields, manualOverrides.payStructureId]);

  const effectiveChecklist = React.useMemo(() => {
    const bankDone = Boolean(fields.bankName.trim() && fields.bankAccount.trim());
    const defaults = buildDefaultChecklist({
      employmentType: fields.employmentType,
      officeLocation: fields.officeLocation,
      joinDateISO: fields.joinDateISO,
      bankConfigured: bankDone,
      workEmailProvided: Boolean(fields.workEmail.trim()),
    });
    const byId = new Map(fields.checklist.map((item) => [item.id, item]));
    return defaults.map((def) => {
      const existing = byId.get(def.id);
      if (def.id === "chk-ack-handbook") {
        return { ...def, ...existing, completed: fields.policyHandbookAcknowledged || Boolean(existing?.completed) };
      }
      if (def.id === "chk-payroll-bank") {
        return { ...def, ...existing, completed: bankDone || Boolean(existing?.completed) };
      }
      return existing ? { ...def, ...existing } : def;
    });
  }, [
    fields.employmentType,
    fields.officeLocation,
    fields.joinDateISO,
    fields.bankName,
    fields.bankAccount,
    fields.workEmail,
    fields.checklist,
    fields.policyHandbookAcknowledged,
  ]);

  const validationInput = React.useMemo(
    () => ({
      mode,
      employeeId: fields.employeeId,
      existingDraftRecordId: legacyRecordId,
      fullName: fields.fullName,
      workEmail: fields.workEmail,
      contractorNoCompanyEmail: fields.contractorNoCompanyEmail,
      personalEmail: fields.personalEmail,
      phone: fields.phone,
      birthDateISO: fields.birthDateISO,
      department: fields.department,
      jobTitle: fields.jobTitle,
      employmentType: fields.employmentType,
      workModel: fields.workModel,
      joinDateISO: fields.joinDateISO,
      contractEndDateISO: fields.contractEndDateISO,
      currency: fields.currency,
      payFrequency: fields.payFrequency,
      salaryAmount: fields.salaryAmount,
      salaryOverrideJustification: fields.salaryOverrideJustification,
      bankAccount: fields.bankAccount,
      rehireOfEmployeeId: fields.rehireOfEmployeeId,
      linkedRehireConfirmed: fields.linkedRehireConfirmed,
      checklist: effectiveChecklist,
      uploadedDocs: fields.uploadedDocs,
      employees,
    }),
    [mode, fields, legacyRecordId, effectiveChecklist, employees]
  );

  const readiness: ReadinessSummary = React.useMemo(
    () => computeOnboardingReadiness(validationInput),
    [validationInput]
  );

  const validation = React.useMemo(
    () => validateOnboardingSubmission(validationInput),
    [validationInput]
  );

  const hasSensitiveSessionOnlyData = Boolean(
    fields.bankName.trim() || fields.bankAccount.trim() || fields.taxId.trim()
  );

  // Sync preset-derived defaults for non-manually-overridden fields
  const syncNonOverriddenPresets = React.useCallback(
    (
      nextFields: OnboardingFormFields,
      nextManual: Record<string, boolean>,
      nextCand: Candidate | null,
      nextTplId: string | null
    ): OnboardingFormFields => {
      const resolved = resolveOnboardingPresets({
        dept: nextFields.department,
        role: nextFields.jobTitle,
        employmentType: nextFields.employmentType,
        workModel: nextFields.workModel,
        payStructureId: nextFields.payStructureId,
        payFrequency: nextFields.payFrequency,
        reportingManagerId: nextFields.reportingManagerId,
        baseSalary: parseNumericMoney(nextFields.salaryAmount),
        candidate: nextCand,
        templateId: nextTplId,
        manualOverrides: nextManual,
      });

      const isContractor = resolved.employmentType === "Contract" || resolved.employmentType === "Freelance";
      const isInternOrTemp = resolved.employmentType === "Internship" || resolved.employmentType === "Temporary";
      return {
        ...nextFields,
        employmentType: nextManual.type ? nextFields.employmentType : resolved.employmentType,
        workModel: nextManual.model ? nextFields.workModel : resolved.workModel,
        payStructureId: nextManual.payStructureId
          ? nextFields.payStructureId
          : resolved.payStructure?.id || nextFields.payStructureId,
        reportingManagerId: nextManual.reportingManagerId
          ? nextFields.reportingManagerId
          : resolved.reportingManager?.id || "",
        currency: resolved.currency || nextFields.currency || "USD",
        payFrequency: nextManual.payFrequency ? nextFields.payFrequency : resolved.payFrequency,
        salaryAmount: nextManual.salary
          ? nextFields.salaryAmount
          : resolved.suggestedSalary
            ? String(resolved.suggestedSalary)
            : nextFields.salaryAmount,
        allowanceTrans: isContractor || resolved.workModel === "Remote"
          ? false
          : nextManual.perks
            ? nextFields.allowanceTrans
            : resolved.allowanceTrans,
        allowanceMeal: isContractor
          ? false
          : nextManual.perks
            ? nextFields.allowanceMeal
            : resolved.allowanceMeal,
        allowanceInternet: isContractor || resolved.workModel === "On-Site"
          ? false
          : nextManual.perks
            ? nextFields.allowanceInternet
            : resolved.allowanceInternet,
        benefitHealth: isContractor || isInternOrTemp
          ? false
          : nextManual.perks
            ? nextFields.benefitHealth
            : resolved.benefitHealth,
        benefitLife: isContractor || isInternOrTemp
          ? false
          : nextManual.perks
            ? nextFields.benefitLife
            : resolved.benefitLife,
        benefitDevice: isContractor
          ? false
          : nextManual.perks
            ? nextFields.benefitDevice
            : resolved.benefitDevice,
        benefitTraining: isContractor
          ? false
          : nextManual.perks
            ? nextFields.benefitTraining
            : resolved.benefitTraining,
        benefitTuition: isContractor || isInternOrTemp
          ? false
          : nextManual.perks
            ? nextFields.benefitTuition
            : resolved.benefitTuition,
        benefitFitness: isContractor || isInternOrTemp
          ? false
          : nextManual.perks
            ? nextFields.benefitFitness
            : resolved.benefitFitness,
        benefitMental: isContractor || isInternOrTemp
          ? false
          : nextManual.perks
            ? nextFields.benefitMental
            : resolved.benefitMental,
      };
    },
    []
  );

  // Field update helper with provenance tracking
  const updateField = React.useCallback(
    <K extends keyof OnboardingFormFields>(
      key: K,
      value: OnboardingFormFields[K],
      overrideKey?: string
    ) => {
      setIsDirty(true);
      setSaveStatus("saving");
      setResetUndoSnapshot(null);
      setFields((prev) => {
        const next = { ...prev, [key]: value };
        if (key === "fullName" && !workEmailEditedManually && !prev.contractorNoCompanyEmail) {
          const suggested = suggestCompanyWorkEmail(String(value), orgConfig.emailDomain);
          if (suggested) next.workEmail = suggested;
        }
        if (key === "workEmail") {
          setWorkEmailEditedManually(String(value).trim().length > 0);
        }

        const nextManual = { ...manualOverrides };
        if (overrideKey) {
          nextManual[overrideKey] = true;
          setManualOverrides(nextManual);
        }

        if (key === "department" || key === "jobTitle" || key === "employmentType" || key === "workModel") {
          return syncNonOverriddenPresets(next, nextManual, selectedCandidate, templateId);
        }
        return next;
      });
    },
    [
      manualOverrides,
      orgConfig.emailDomain,
      selectedCandidate,
      syncNonOverriddenPresets,
      templateId,
      workEmailEditedManually,
    ]
  );

  const applyTemplate = React.useCallback(
    (nextTplId: string | null) => {
      setTemplateIdState(nextTplId);
      setIsDirty(true);
      setSaveStatus("saving");
      setResetUndoSnapshot(null);
      // Clear non-salary/non-candidate manual overrides for template-driven defaults unless HR explicitly locked salary
      setFields((prev) =>
        syncNonOverriddenPresets(prev, manualOverrides, selectedCandidate, nextTplId)
      );
    },
    [manualOverrides, selectedCandidate, syncNonOverriddenPresets]
  );

  const resetSuggestedDefaults = React.useCallback(() => {
    setResetUndoSnapshot({
      fields,
      manualOverrides: { ...manualOverrides },
      templateId,
    });
    const nextManual: Record<string, boolean> = {};
    setManualOverrides(nextManual);
    setTemplateIdState(null);
    setIsDirty(true);
    setSaveStatus("saving");
    setFields((prev) => {
      const updated = syncNonOverriddenPresets(prev, nextManual, selectedCandidate, null);
      if (!workEmailEditedManually && prev.fullName.trim()) {
        updated.workEmail = suggestCompanyWorkEmail(prev.fullName, orgConfig.emailDomain);
      }
      return updated;
    });
  }, [
    fields,
    manualOverrides,
    orgConfig.emailDomain,
    selectedCandidate,
    syncNonOverriddenPresets,
    templateId,
    workEmailEditedManually,
  ]);

  const undoResetDefaults = React.useCallback(() => {
    if (!resetUndoSnapshot) return;
    setFields(resetUndoSnapshot.fields);
    setManualOverrides(resetUndoSnapshot.manualOverrides);
    setTemplateIdState(resetUndoSnapshot.templateId);
    setResetUndoSnapshot(null);
    setIsDirty(true);
    setSaveStatus("saving");
  }, [resetUndoSnapshot]);

  // Adaptive candidate conflict check
  const analyzeCandidate = React.useCallback(
    (cand: Candidate): CandidateConflictAnalysis => {
      const currentSalary = parseNumericMoney(fields.salaryAmount);
      const hasSalaryMismatch =
        Boolean(cand.acceptedSalary) &&
        manualOverrides.salary === true &&
        currentSalary > 0 &&
        currentSalary !== cand.acceptedSalary;
      const dupEmail = employees.find(
        (e) =>
          e.status !== "Draft" &&
          e.status !== "Cancelled" &&
          String(e.email || "").toLowerCase() === String(cand.email || "").toLowerCase()
      );
      const namesake = employees.find(
        (e) =>
          e.status !== "Draft" &&
          String(e.name || "").trim().toLowerCase() === String(cand.name || "").trim().toLowerCase()
      );
      const hasMissingRequired = !cand.name?.trim() || !cand.email?.trim() || !cand.subJob?.trim();

      return {
        candidate: cand,
        hasMissingRequired,
        hasDuplicateEmail: Boolean(dupEmail),
        hasNamesake: Boolean(namesake),
        hasSalaryMismatch,
        existingSalaryDiffNotice: hasSalaryMismatch
          ? `Current salary entry (${fields.currency} ${currentSalary.toLocaleString()}) differs from accepted offer (${cand.currency || "USD"} ${cand.acceptedSalary?.toLocaleString()}).`
          : undefined,
        duplicateMatchName: dupEmail?.name || namesake?.name,
      };
    },
    [employees, fields.currency, fields.salaryAmount, manualOverrides.salary]
  );

  const applyCandidateImport = React.useCallback(
    (
      cand: Candidate,
      resolution?: { salaryChoice?: "offer" | "keep_manual" }
    ) => {
      setUndoSnapshot({
        fields,
        candidate: selectedCandidate,
        manualOverrides: { ...manualOverrides },
        templateId,
      });

      const nextManual = { ...manualOverrides };
      if (resolution?.salaryChoice !== "keep_manual") {
        delete nextManual.salary;
      }
      delete nextManual.type;
      delete nextManual.model;
      delete nextManual.payFrequency;
      setManualOverrides(nextManual);
      setSelectedCandidate(cand);
      setWorkEmailEditedManually(true);
      setIsDirty(true);

      const isContractor = cand.type === "Contract" || cand.type === "Freelance";
      const nextBase: OnboardingFormFields = {
        ...fields,
        avatar: fields.avatar || cand.avatar || "",
        fullName: cand.name,
        workEmail: isContractor ? suggestCompanyWorkEmail(cand.name, orgConfig.emailDomain) || cand.email : cand.email,
        personalEmail: cand.email,
        phone: cand.phone ? cand.phone.replace(/^\+\d+\s*/, "") : fields.phone,
        department: cand.dept || fields.department,
        jobTitle: cand.subJob || cand.job || fields.jobTitle,
        employmentType: cand.type || fields.employmentType,
        workModel: cand.model || fields.workModel,
        officeLocation: cand.location || fields.officeLocation,
        currency: cand.currency || fields.currency,
        payFrequency: cand.payFrequency || fields.payFrequency,
        salaryAmount:
          resolution?.salaryChoice === "keep_manual"
            ? fields.salaryAmount
            : cand.acceptedSalary
              ? String(cand.acceptedSalary)
              : fields.salaryAmount,
      };

      setFields(syncNonOverriddenPresets(nextBase, nextManual, cand, templateId));
    },
    [
      fields,
      manualOverrides,
      orgConfig.emailDomain,
      selectedCandidate,
      syncNonOverriddenPresets,
      templateId,
    ]
  );

  const undoCandidateImport = React.useCallback(() => {
    if (!undoSnapshot) return;
    setFields(undoSnapshot.fields);
    setSelectedCandidate(undoSnapshot.candidate);
    setManualOverrides(undoSnapshot.manualOverrides);
    setTemplateIdState(undoSnapshot.templateId);
    setUndoSnapshot(null);
  }, [undoSnapshot]);

  // Load initial candidate or draft on mount
  const initializedRef = React.useRef(false);
  React.useEffect(() => {
    if (initializedRef.current) return;
    initializedRef.current = true;

    if (options.initialDraftId) {
      const targetDraft = listOnboardingDrafts(options.ownerUserId).find(
        (d) => d.draftId === options.initialDraftId
      );
      if (targetDraft) {
        setActiveDraftId(targetDraft.draftId);
        setModeState(targetDraft.mode);
        const restoredStage = Math.min(
          4,
          Math.max(1, Number(targetDraft.fullSetupPart) || 1)
        ) as FullSetupStage;
        setFullSetupPart(restoredStage);
        setTemplateIdState(targetDraft.templateId || null);
        if (targetDraft.candidateId) {
          const c = candidates.find((item) => item.id === targetDraft.candidateId) || null;
          setSelectedCandidate(c);
        }
        setFields({
          ...targetDraft.data,
          avatar: targetDraft.data.avatar || "",
          bankName: "",
          bankAccount: "",
          taxId: "",
        });
        setIsDirty(true);
        return;
      }
    }

    if (options.initialLegacyEmpDraftId) {
      const legacy = employees.find((e) => e.id === options.initialLegacyEmpDraftId);
      if (legacy) {
        setLegacyRecordId(legacy.id);
        setModeState("full_setup");
        setFields((prev) => ({
          ...prev,
          employeeId: legacy.id,
          avatar: legacy.avatar || "",
          fullName: legacy.name === "New Draft Employee" ? "" : legacy.name || "",
          workEmail: legacy.email || "",
          phone: legacy.phone || "",
          department: legacy.dept || prev.department,
          jobTitle: legacy.role || prev.jobTitle,
          employmentType: legacy.type || prev.employmentType,
          workModel: legacy.model || prev.workModel,
          officeLocation: legacy.officeLocation || legacy.location || prev.officeLocation,
          joinDateISO: parseAnyDateToISO(legacy.joinDate) || prev.joinDateISO,
          birthDateISO: parseAnyDateToISO(legacy.birthDate) || "",
          gender: legacy.gender || prev.gender,
          address: legacy.address || "",
          emergencyName: legacy.emergencyName || "",
          emergencyPhone: legacy.emergencyPhone || "",
          salaryAmount: legacy.salary ? String(parseNumericMoney(legacy.salary)) : prev.salaryAmount,
          uploadedDocs: legacy.uploadedDocs || {},
          checklist: legacy.onboardingChecklist || prev.checklist,
        }));
        setIsDirty(true);
        return;
      }
    }

    if (options.initialCandidateId) {
      const cand = candidates.find((c) => c.id === options.initialCandidateId);
      if (cand) {
        applyCandidateImport(cand);
      }
    }
  }, [
    applyCandidateImport,
    candidates,
    employees,
    options.initialCandidateId,
    options.initialDraftId,
    options.initialLegacyEmpDraftId,
    options.ownerUserId,
  ]);

  const persistDraftNow = React.useCallback(() => {
    if (committedResult) return false;
    try {
      const id = activeDraftId || makeDraftId();
      if (!activeDraftId) setActiveDraftId(id);
      const { bankName, bankAccount, taxId, ...safeData } = fields;
      const digitsOnly = bankAccount.replace(/\D/g, "");
      const bankAccountLast4 = digitsOnly.length >= 4 ? digitsOnly.slice(-4) : undefined;
      const strippedSensitiveNotice = Boolean(
        bankName.trim() || bankAccount.trim() || taxId.trim()
      );
      const nowISO = new Date().toISOString();
      const record: OnboardingDraftRecord = {
        draftId: id,
        ownerUserId: options.ownerUserId,
        updatedAt: nowISO,
        expiresAt: new Date(Date.now() + DRAFT_TTL_MS).toISOString(),
        label: fields.fullName.trim() || fields.jobTitle.trim() || "Untitled Onboarding",
        mode,
        fullSetupPart,
        candidateId: selectedCandidate?.id || null,
        templateId,
        strippedSensitiveNotice,
        data: {
          ...safeData,
          bankAccountLast4,
        },
      };
      const updated = saveOnboardingDraftRecord(record);
      setDrafts(updated.filter((d) => d.ownerUserId === options.ownerUserId));
      setLastSavedAt(nowISO);
      setSaveStatus("saved");
      return true;
    } catch {
      setSaveStatus("error");
      return false;
    }
  }, [
    activeDraftId,
    committedResult,
    fields,
    fullSetupPart,
    mode,
    options.ownerUserId,
    selectedCandidate?.id,
    templateId,
  ]);

  // Debounced PII-safe auto-save (strips bankName, bankAccount, taxId)
  React.useEffect(() => {
    if (!isDirty || committedResult) return;
    setSaveStatus("saving");
    const timer = window.setTimeout(() => {
      persistDraftNow();
    }, 550);
    return () => window.clearTimeout(timer);
  }, [committedResult, isDirty, persistDraftNow]);

  const resumeDraft = React.useCallback(
    (draft: OnboardingDraftRecord) => {
      setActiveDraftId(draft.draftId);
      setModeState(draft.mode);
      const restoredStage = Math.min(
        4,
        Math.max(1, Number(draft.fullSetupPart) || 1)
      ) as FullSetupStage;
      setFullSetupPart(restoredStage);
      setTemplateIdState(draft.templateId || null);
      if (draft.candidateId) {
        setSelectedCandidate(candidates.find((c) => c.id === draft.candidateId) || null);
      } else {
        setSelectedCandidate(null);
      }
      setFields({
        ...draft.data,
        avatar: draft.data.avatar || "",
        bankName: "",
        bankAccount: "",
        taxId: "",
      });
      setIsDirty(true);
      setSaveStatus("saved");
      setLastSavedAt(draft.updatedAt);
      setCommittedResult(null);
      setSubmitAttempted(false);
    },
    [candidates]
  );

  const startFresh = React.useCallback(() => {
    const freshEmployees = getCollection<Employee[]>("db_employees", initialEmployees);
    setActiveDraftId(null);
    setLegacyRecordId(null);
    setSelectedCandidate(null);
    setTemplateIdState(null);
    setManualOverrides({});
    setResetUndoSnapshot(null);
    setWorkEmailEditedManually(false);
    setUndoSnapshot(null);
    setFields(buildInitialFields(freshEmployees));
    setIsDirty(false);
    setSaveStatus("idle");
    setLastSavedAt(null);
    setSubmitAttempted(false);
    setCommittedResult(null);
    setModeState("quick_add");
    setFullSetupPartState(1);
    setVisitedStages([1]);
    setFocusedDocSlotId(null);
  }, []);

  const reuseConfiguration = React.useCallback(
    (cfg: ReusableOrgOnboardingConfig) => {
      const freshEmployees = getCollection<Employee[]>("db_employees", initialEmployees);
      const baseFields = buildInitialFields(freshEmployees);
      const nextManual: Record<string, boolean> = {
        type: true,
        model: true,
        payFrequency: true,
        ...(cfg.payStructureId ? { payStructureId: true } : {}),
        ...(cfg.reportingManagerId ? { reportingManagerId: true } : {}),
      };

      const reusedFields: OnboardingFormFields = {
        ...baseFields,
        department: cfg.department || baseFields.department,
        employmentType: cfg.employmentType || baseFields.employmentType,
        workModel: cfg.workModel || baseFields.workModel,
        officeLocation: cfg.officeLocation || baseFields.officeLocation,
        payStructureId: cfg.payStructureId || baseFields.payStructureId,
        currency: cfg.currency || baseFields.currency,
        payFrequency: cfg.payFrequency || baseFields.payFrequency,
        reportingManagerId: cfg.reportingManagerId || "",
        joinDateISO: cfg.joinDateISO || baseFields.joinDateISO,
        checklist: buildDefaultChecklist({
          employmentType: cfg.employmentType || baseFields.employmentType,
          officeLocation: cfg.officeLocation || baseFields.officeLocation,
          joinDateISO: cfg.joinDateISO || baseFields.joinDateISO,
          bankConfigured: false,
          workEmailProvided: false,
        }),
      };

      const synced = syncNonOverriddenPresets(reusedFields, nextManual, null, null);

      setActiveDraftId(null);
      setLegacyRecordId(null);
      setSelectedCandidate(null);
      setTemplateIdState(null);
      setManualOverrides(nextManual);
      setResetUndoSnapshot(null);
      setWorkEmailEditedManually(false);
      setUndoSnapshot(null);
      setFields({
        ...synced,
        // Strictly keep all personal identity, contact, financial, and employee-specific overrides blank
        fullName: "",
        workEmail: "",
        personalEmail: "",
        phone: "",
        birthDateISO: "",
        gender: "Prefer not to say",
        address: "",
        emergencyName: "",
        emergencyPhone: "",
        avatar: "",
        bankName: "",
        bankAccount: "",
        taxId: "",
        salaryAmount: "",
        salaryOverrideJustification: "",
        salaryPendingFinanceApproval: false,
        uploadedDocs: {},
        rehireOfEmployeeId: null,
        linkedRehireConfirmed: false,
        policyHandbookAcknowledged: false,
        policyDeferredToEmployee: false,
      });
      setIsDirty(false);
      setSaveStatus("idle");
      setLastSavedAt(null);
      setSubmitAttempted(false);
      setCommittedResult(null);
      setModeState(cfg.sourceMode || "quick_add");
      setFullSetupPartState(1);
      setVisitedStages([1]);
      setFocusedDocSlotId(null);
    },
    [syncNonOverriddenPresets]
  );

  const removeDraft = React.useCallback(
    (draftId: string) => {
      const next = deleteOnboardingDraft(draftId);
      setDrafts(next.filter((d) => d.ownerUserId === options.ownerUserId));
      if (activeDraftId === draftId) {
        setActiveDraftId(null);
      }
    },
    [activeDraftId, options.ownerUserId]
  );

  const setMode = React.useCallback((nextMode: OnboardingMode) => {
    setModeState(nextMode);
    if (nextMode === "full_setup") {
      setIncludeHiddenExtended(true);
    }
  }, []);

  const linkRehireEmployee = React.useCallback((formerEmp: Employee) => {
    setFields((prev) => ({
      ...prev,
      rehireOfEmployeeId: formerEmp.id,
      linkedRehireConfirmed: true,
    }));
  }, []);

  const confirmDistinctNewHire = React.useCallback(() => {
    setFields((prev) => ({
      ...prev,
      rehireOfEmployeeId: null,
      linkedRehireConfirmed: true,
    }));
  }, []);

  const toggleAllPerks = React.useCallback(
    (selected: boolean) => {
      setIsDirty(true);
      setManualOverrides((m) => ({ ...m, perks: true }));
      setFields((prev) => {
        if (!selected) {
          return {
            ...prev,
            allowanceTrans: false,
            allowanceMeal: false,
            allowanceInternet: false,
            benefitHealth: false,
            benefitLife: false,
            benefitDevice: false,
            benefitTraining: false,
            benefitTuition: false,
            benefitFitness: false,
            benefitMental: false,
          };
        }
        const isContractor =
          prev.employmentType === "Contract" || prev.employmentType === "Freelance";
        const isInternOrTemp =
          prev.employmentType === "Internship" || prev.employmentType === "Temporary";
        return {
          ...prev,
          allowanceTrans: !isContractor && prev.workModel !== "Remote",
          allowanceMeal: !isContractor,
          allowanceInternet: !isContractor && prev.workModel !== "On-Site",
          benefitHealth: !isContractor && !isInternOrTemp,
          benefitLife: !isContractor && !isInternOrTemp,
          benefitDevice: !isContractor,
          benefitTraining: !isContractor,
          benefitTuition: !isContractor && !isInternOrTemp,
          benefitFitness: !isContractor && !isInternOrTemp,
          benefitMental: !isContractor && !isInternOrTemp,
        };
      });
    },
    []
  );

  const selectLocalDocument = React.useCallback(
    (slotId: string, file: File) => {
      const policySlots = getDocumentPolicyForType(fields.employmentType, fields.officeLocation);
      const spec = policySlots.find((s) => s.id === slotId);
      const sizeText =
        file.size >= 1024 * 1024
          ? `${(file.size / (1024 * 1024)).toFixed(2)} MB`
          : `${Math.max(1, Math.round(file.size / 1024))} KB`;
      const meta: DocumentRecordMeta = {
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
      };
      setIsDirty(true);
      setFields((prev) => ({
        ...prev,
        uploadedDocs: { ...prev.uploadedDocs, [slotId]: meta },
      }));
    },
    [fields.employmentType, fields.officeLocation]
  );

  const verifyLocalDocumentDemo = React.useCallback(
    (slotId: string) => {
      setIsDirty(true);
      setFields((prev) => {
        const existing = prev.uploadedDocs[slotId];
        if (!existing) return prev;
        return {
          ...prev,
          uploadedDocs: {
            ...prev.uploadedDocs,
            [slotId]: {
              ...existing,
              state: "Verified",
              verifiedBy: options.actorName,
              updatedAt: new Date().toISOString(),
            },
          },
          checklist: prev.checklist.map((c) =>
            c.docSlotId === slotId ? { ...c, completed: true } : c
          ),
        };
      });
    },
    [options.actorName]
  );

  const removeLocalDocument = React.useCallback((slotId: string) => {
    setIsDirty(true);
    setFields((prev) => {
      const nextDocs = { ...prev.uploadedDocs };
      delete nextDocs[slotId];
      return {
        ...prev,
        uploadedDocs: nextDocs,
        checklist: prev.checklist.map((c) =>
          c.docSlotId === slotId ? { ...c, completed: false, waived: false, waiverReason: undefined } : c
        ),
      };
    });
  }, []);

  const deferLocalDocument = React.useCallback(
    (slotId: string) => {
      const policySlots = getDocumentPolicyForType(fields.employmentType, fields.officeLocation);
      const spec = policySlots.find((s) => s.id === slotId);
      setIsDirty(true);
      setFields((prev) => ({
        ...prev,
        uploadedDocs: {
          ...prev.uploadedDocs,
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
        checklist: prev.checklist.map((c) =>
          c.docSlotId === slotId ? { ...c, completed: false, waived: false } : c
        ),
      }));
    },
    [fields.employmentType, fields.officeLocation]
  );

  const waiveLocalDocument = React.useCallback(
    (slotId: string, reason: string) => {
      const policySlots = getDocumentPolicyForType(fields.employmentType, fields.officeLocation);
      const spec = policySlots.find((s) => s.id === slotId);
      if (spec?.statutoryLocked || !reason.trim()) return;
      setIsDirty(true);
      setFields((prev) => ({
        ...prev,
        uploadedDocs: {
          ...prev.uploadedDocs,
          [slotId]: {
            slotId,
            label: spec?.label || slotId,
            name: prev.uploadedDocs[slotId]?.name || "Waived by HR policy review",
            size: prev.uploadedDocs[slotId]?.size || "—",
            state: "Waived",
            tier: spec?.tier || "optional",
            localDemoOnly: true,
            waiverReason: reason.trim(),
            waivedBy: options.actorName,
            updatedAt: new Date().toISOString(),
          },
        },
        checklist: prev.checklist.map((c) =>
          c.docSlotId === slotId
            ? { ...c, completed: true, waived: true, waiverReason: reason.trim() }
            : c
        ),
      }));
    },
    [fields.employmentType, fields.officeLocation, options.actorName]
  );

  const submitOnboarding = React.useCallback(async (): Promise<{
    ok: boolean;
    errors?: ValidationIssue[];
    result?: OnboardingCommitResult;
  }> => {
    setSubmitAttempted(true);
    if (submitLockRef.current || isSubmitting) {
      return { ok: false };
    }
    if (validation.errors.length > 0) {
      return { ok: false, errors: validation.errors };
    }

    submitLockRef.current = true;
    setIsSubmitting(true);

    try {
      return await runWithCrossTabLock("teamhub_onboarding_commit", () => {
        const currentEmployees = getCollection<Employee[]>("db_employees", initialEmployees);
        const recheck = validateOnboardingSubmission({
          ...validationInput,
          employees: currentEmployees,
        });
        if (recheck.errors.length > 0) {
          return { ok: false, errors: recheck.errors };
        }

        const empId =
          fields.employeeId.trim() || allocateNextEmployeeId(currentEmployees);
        const salaryNum = parseNumericMoney(fields.salaryAmount);
        const isContractor =
          fields.employmentType === "Contract" || fields.employmentType === "Freelance";
        const effectiveEmail =
          mode === "invite"
            ? (fields.personalEmail || fields.workEmail).trim()
            : isContractor && fields.contractorNoCompanyEmail
              ? (fields.personalEmail || fields.workEmail).trim()
              : fields.workEmail.trim();

        const useExtended = mode !== "quick_add" || includeHiddenExtended;
        const effectiveDocs = useExtended ? fields.uploadedDocs : {};
        const effectiveBankName = useExtended ? fields.bankName.trim() : "";
        const effectiveBankAcc = useExtended ? fields.bankAccount.trim() : "";
        const bankDigits = effectiveBankAcc.replace(/\D/g, "");
        const maskedBankAccount =
          bankDigits.length >= 4
            ? `•••• ${bankDigits.slice(-4)}`
            : effectiveBankAcc
              ? "••••"
              : undefined;
        const maskedTaxId =
          useExtended && fields.taxId.trim() ? "•••••••" : undefined;

        const bankConfigured = Boolean(effectiveBankName && effectiveBankAcc);
        const checklist = effectiveChecklist.map((item) => {
          if (item.id === "chk-payroll-bank") {
            return { ...item, completed: bankConfigured };
          }
          if (item.docSlotId) {
            const doc = effectiveDocs[item.docSlotId];
            return { ...item, completed: Boolean(doc && (doc.state === "Verified" || doc.state === "Waived")) };
          }
          return item;
        });

        const lifecycle = computeLifecycleFromOnboarding({
          joinDateISO: fields.joinDateISO,
          operationalDateISO: operationalDates.operationalTodayISO,
          empActive: fields.empActive,
          baseSalary: salaryNum,
          salaryPendingFinanceApproval: fields.salaryPendingFinanceApproval,
          bankMissingHold: !isContractor && !effectiveBankAcc,
          inviteRequested: mode === "invite" || fields.empSendEmail,
          checklist,
          uploadedDocs: effectiveDocs,
          hasWorkEmail: Boolean(effectiveEmail),
        });

        // Write recovery journal before mutating collections
        const txId = `TX-${Date.now().toString(36).toUpperCase()}`;
        localStorage.setItem(
          PENDING_TX_STORAGE_KEY,
          JSON.stringify({
            txId,
            employeeId: empId,
            candidateId: selectedCandidate?.id || null,
            startedAt: new Date().toISOString(),
            phase: "employees_saved",
          } satisfies PendingTxJournal)
        );

        const policyAcks: PolicyAckRecord[] = [
          {
            id: "ack-handbook",
            title: "Employee Handbook & Privacy Policy",
            acknowledged: fields.policyHandbookAcknowledged,
            acknowledgedAt: fields.policyHandbookAcknowledged
              ? new Date().toISOString()
              : undefined,
            acknowledgedBy: fields.policyHandbookAcknowledged ? options.actorName : undefined,
          },
        ];

        // Park excluded hidden fields into a linked continuation draft instead of discarding
        let continuationDraftId: string | undefined;
        if (mode === "quick_add" && !includeHiddenExtended && hiddenRetainedGroups.length > 0) {
          continuationDraftId = makeDraftId();
          const { bankName: _b, bankAccount: _a, taxId: _t, ...safeData } = fields;
          saveOnboardingDraftRecord({
            draftId: continuationDraftId,
            ownerUserId: options.ownerUserId,
            updatedAt: new Date().toISOString(),
            expiresAt: new Date(Date.now() + DRAFT_TTL_MS).toISOString(),
            label: `${fields.fullName.trim()} — Deferred Full Setup Details`,
            mode: "full_setup",
            fullSetupPart: 1,
            candidateId: selectedCandidate?.id || null,
            templateId,
            linkedFromEmployeeId: empId,
            strippedSensitiveNotice: Boolean(_b.trim() || _a.trim() || _t.trim()),
            data: safeData,
          });
        }

        const effectiveCurrency = fields.currency || "USD";
        const newEmployee: Employee = {
          id: empId,
          name: fields.fullName.trim(),
          role: fields.jobTitle.trim(),
          dept: fields.department.trim(),
          type: fields.employmentType,
          model: fields.workModel,
          status: lifecycle.recordStatus,
          avatar:
            fields.avatar ||
            selectedCandidate?.avatar ||
            generateInitialsAvatarDataUri(fields.fullName.trim()),
          joinDate: formatISOToTeamHubDisplay(fields.joinDateISO),
          joinDateISO: fields.joinDateISO,
          email: effectiveEmail,
          phone:
            useExtended && fields.phone.trim()
              ? `${fields.phoneCountry} ${fields.phone.trim()}`
              : undefined,
          location: fields.officeLocation || "Remote",
          officeLocation: fields.officeLocation || "Remote",
          birthDate:
            useExtended && fields.birthDateISO
              ? formatISOToTeamHubDisplay(fields.birthDateISO)
              : undefined,
          gender: useExtended ? fields.gender : undefined,
          address: useExtended ? fields.address.trim() || undefined : undefined,
          emergencyName: useExtended ? fields.emergencyName.trim() || undefined : undefined,
          emergencyPhone:
            useExtended && fields.emergencyPhone.trim()
              ? `${fields.emergencyPhoneCountry} ${fields.emergencyPhone.trim()}`
              : undefined,
          phoneCountry: fields.phoneCountry,
          emergencyPhoneCountry: fields.emergencyPhoneCountry,
          currency: effectiveCurrency,
          payFrequency: fields.payFrequency,
          salary:
            effectiveCurrency === "USD"
              ? `$${salaryNum.toLocaleString()}`
              : `${effectiveCurrency} ${salaryNum.toLocaleString()}`,
          salaryBandStatus: fields.salaryPendingFinanceApproval
            ? "Pending Finance Approval"
            : recheck.salaryBandStatus,
          salaryOverrideJustification: fields.salaryOverrideJustification.trim() || undefined,
          bankName: effectiveBankName || undefined,
          bankAccount: maskedBankAccount,
          payrollBankVerifiedAt: bankConfigured ? new Date().toISOString() : undefined,
          taxId: maskedTaxId,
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
          contractEndDate: fields.contractEndDateISO || undefined,
          workEmailOptionalReason: fields.contractorNoCompanyEmail
            ? fields.workEmailOptionalReason.trim() || "Contractor external workspace"
            : undefined,
          rehireOfEmployeeId: fields.rehireOfEmployeeId || undefined,
          candidateId: selectedCandidate?.id || undefined,
          onboardingSource: selectedCandidate
            ? "candidate_import"
            : mode === "invite"
              ? "invite_preview"
              : mode,
          empActive: fields.empActive,
          empSendEmail: mode === "invite" || fields.empSendEmail,
          lifecycle,
          onboardingChecklist: checklist,
          uploadedDocs: effectiveDocs,
          policyAcknowledgements: policyAcks,
          parkedContinuationDraftId: continuationDraftId,
          version: 1,
        };

        // 1. Save employee (replace legacy draft row if migrating, else prepend)
        const nextEmployees = legacyRecordId
          ? currentEmployees.map((e) => (e.id === legacyRecordId ? newEmployee : e))
          : [newEmployee, ...currentEmployees];
        saveCollection("db_employees", nextEmployees);

        // 2. Persist Compensation Override & Pay Structure Assignment (NO fake salaryRevisions)
        const structures = getCollection<PayStructure[]>(
          "db_pay_structures",
          initialPayStructures
        );
        const chosenStructureId =
          fields.payStructureId ||
          presets.payStructure?.id ||
          structures[0]?.id ||
          "STRUC-001";
        const chosenStruct = structures.find((s) => s.id === chosenStructureId);
        const compBreakdown = calculateOnboardingCompensationBreakdown({
          employee: { id: empId, role: fields.jobTitle, dept: fields.department },
          structure: chosenStruct,
          currency: fields.currency,
          payFrequency: fields.payFrequency,
          enteredBaseSalary: salaryNum,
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

        const overrides = getCollection<EmployeeCompensationOverride[]>(
          "db_comp_overrides",
          initialOverrides
        );
        const filteredOverrides = overrides.filter((o) => o.employeeId !== empId);
        const newOverride: EmployeeCompensationOverride = {
          employeeId: empId,
          structureId: chosenStructureId,
          baseSalaryOverride: compBreakdown.monthlyEquivalentBase,
          componentOverrides: [],
          customNotes:
            fields.salaryOverrideJustification.trim() ||
            "Initial starting compensation configured during onboarding.",
        };
        saveCollection("db_comp_overrides", [newOverride, ...filteredOverrides]);

        const allowanceList = compBreakdown.allowanceLines.map((a) => ({
          label: a.label,
          amount: a.amount,
        }));
        const benefitList = compBreakdown.nonCashBenefits.map((b) => ({
          label: b.label,
          amount: b.employerMonthlyValue,
        }));
        saveCollection(`db_employee_payroll_${empId}`, {
          salary: compBreakdown.monthlyEquivalentBase.toLocaleString(),
          allowances: allowanceList,
          benefits: benefitList,
        });

        const docList = Object.values(effectiveDocs).map((d) => ({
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

        localStorage.setItem(
          PENDING_TX_STORAGE_KEY,
          JSON.stringify({
            txId,
            employeeId: empId,
            candidateId: selectedCandidate?.id || null,
            startedAt: new Date().toISOString(),
            phase: "comp_saved",
          } satisfies PendingTxJournal)
        );

        // 3. Persist Reporting Line in Governance Map
        if (fields.reportingManagerId) {
          setEmployeeManager(
            newEmployee,
            fields.reportingManagerId,
            options.actorName,
            options.actorRole
          );
        }

        // 4. Write sanitized audit records (ZERO raw bank/tax/PII leaks)
        logAudit({
          module: "Compensation",
          action: "Set starting salary (new hire)",
          target: `${empId} · ${newEmployee.name}`,
          amount: salaryNum,
          note: fields.salaryOverrideJustification.trim() || undefined,
        });
        logAuditEvent({
          actor: options.actorName,
          actorRole: options.actorRole,
          category: "employees",
          action: "Onboarded New Employee",
          target: `${empId} · ${newEmployee.name}`,
          details: `Added ${newEmployee.role} (${newEmployee.dept}) with record status "${lifecycle.recordStatus}".`,
          severity: "info",
        });

        // 5. Mark Recruitment Candidate Onboarded ONLY AFTER employee + comp succeeded
        if (selectedCandidate) {
          const allCandidates = getCollection<Candidate[]>(
            "db_candidates",
            initialCandidates
          );
          const nextCandidates = allCandidates.map((c) =>
            c.id === selectedCandidate.id
              ? {
                  ...c,
                  onboardedEmployeeId: empId,
                  onboardedAt: new Date().toISOString(),
                }
              : c
          );
          saveCollection("db_candidates", nextCandidates);
        }

        // 6. Clean up used draft and clear pending tx journal
        localStorage.removeItem(PENDING_TX_STORAGE_KEY);
        if (activeDraftId) {
          deleteOnboardingDraft(activeDraftId);
          setActiveDraftId(null);
        }
        setIsDirty(false);
        setPendingTx(null);

        const isFutureJoin = fields.joinDateISO > operationalDates.operationalTodayISO;
        const isInviteMode = mode === "invite" || fields.empSendEmail;
        const pendingPreActivationCount = checklist.filter(
          (c) =>
            (c.tier === "required_before_activation" || c.tier === "required_before_creation") &&
            !c.completed &&
            !c.waived
        ).length;
        const pendingWindowDocsCount = checklist.filter(
          (c) =>
            c.tier === "due_within_window" &&
            Boolean(c.docSlotId) &&
            !c.completed &&
            !c.waived
        ).length;

        const nextStepHint = isInviteMode
          ? `Invitation preview queued locally (no external email sent). ${
              pendingPreActivationCount > 0
                ? `${pendingPreActivationCount} pre-activation verification item(s) still require HR confirmation before activation.`
                : isFutureJoin
                  ? `Record is scheduled to begin on ${newEmployee.joinDate}.`
                  : "Review self-service details and verify compliance documents when ready."
            }`
          : lifecycle.complianceReadiness === "Restricted (Blocked)"
            ? isFutureJoin
              ? `Scheduled for ${newEmployee.joinDate} — verify ${pendingPreActivationCount} required pre-activation document${pendingPreActivationCount === 1 ? "" : "s"} before the start date.`
              : `Verify ${pendingPreActivationCount} required pre-activation document${pendingPreActivationCount === 1 ? "" : "s"} on the employee profile to enable activation.`
            : isFutureJoin
              ? `Scheduled for ${newEmployee.joinDate}. Profile will remain Scheduled until their start date${!isContractor && !bankConfigured ? ", and payroll bank details should be added before their first pay run" : ""}.`
              : !isContractor && !bankConfigured
                ? "Pre-activation gates are clear. Add disbursement bank details before the upcoming payroll run."
                : "Employee profile is active, compliant, and ready for open payroll runs.";

        const result: OnboardingCommitResult = {
          employee: newEmployee,
          nextStepHint,
          continuationDraftId,
          operationalTodayISO: operationalDates.operationalTodayISO,
          isFutureJoin,
          isInviteMode,
          bankConfigured,
          isContractor,
          policyAcknowledged: Boolean(fields.policyHandbookAcknowledged),
          financeApprovalPending: Boolean(fields.salaryPendingFinanceApproval),
          pendingPreActivationCount,
          pendingWindowDocsCount,
          payStructureName: chosenStruct?.name || presets.payStructure?.name || "Standard Pay Structure",
          reusableOrgConfig: {
            department: fields.department,
            employmentType: fields.employmentType,
            workModel: fields.workModel,
            officeLocation: fields.officeLocation,
            payStructureId: chosenStructureId,
            payStructureName: chosenStruct?.name || presets.payStructure?.name || "Standard Pay Structure",
            currency: effectiveCurrency,
            payFrequency: fields.payFrequency,
            reportingManagerId: fields.reportingManagerId,
            joinDateISO: fields.joinDateISO,
            sourceMode: mode,
          },
        };
        setCommittedResult(result);
        setEmployees(nextEmployees);
        return { ok: true, result };
      });
    } finally {
      submitLockRef.current = false;
      setIsSubmitting(false);
    }
  }, [
    activeDraftId,
    effectiveChecklist,
    fields,
    hiddenRetainedGroups.length,
    includeHiddenExtended,
    isSubmitting,
    legacyRecordId,
    mode,
    operationalDates.operationalTodayISO,
    options.actorName,
    options.actorRole,
    options.ownerUserId,
    presets.payStructure?.id,
    selectedCandidate,
    templateId,
    validation.errors.length,
    validationInput,
  ]);

  const hasCustomDefaults =
    Object.values(manualOverrides).some(Boolean) || Boolean(templateId);

  const stageStatus = React.useMemo<
    Record<
      FullSetupStage,
      "current" | "completed" | "reviewed_with_outstanding" | "incomplete" | "attention"
    >
  >(() => {
    const s1Fields = new Set([
      "fullName",
      "workEmail",
      "personalEmail",
      "department",
      "jobTitle",
      "joinDateISO",
      "contractEndDateISO",
      "employeeId",
      "phone",
    ]);
    const s2Fields = new Set(["salaryAmount", "bankAccount"]);
    const s1Errors = validation.errors.filter((e) => s1Fields.has(e.field));
    const s2Errors = validation.errors.filter((e) => s2Fields.has(e.field));

    const stage1ReadyKeys = ["fullName", "workEmail", "personalEmail", "department", "jobTitle", "joinDateISO", "contractEndDateISO", "employeeId"];
    const stage1Complete =
      readiness.requiredFields
        .filter((f) => stage1ReadyKeys.includes(f.key))
        .every((f) => f.filled) && s1Errors.length === 0;

    const salaryNum = parseNumericMoney(fields.salaryAmount);
    const stage2Engaged =
      visitedStages.includes(2) ||
      Boolean(manualOverrides.salary) ||
      Boolean(manualOverrides.payStructureId) ||
      Boolean(manualOverrides.payFrequency) ||
      Boolean(selectedCandidate);
    const stage2Complete =
      stage2Engaged && salaryNum > 0 && Boolean(fields.currency?.trim()) && s2Errors.length === 0;

    const docList = Object.values(fields.uploadedDocs);
    const hasExpiredDoc = docList.some((d) => d.state === "Expired");
    const hasRejectedDoc = docList.some((d) => d.state === "Rejected");
    const hasDeferredDoc = docList.some((d) => d.state === "Completed Later");
    const mandatoryChecklistItems = effectiveChecklist;
    const mandatoryAllResolved =
      mandatoryChecklistItems.length > 0 &&
      mandatoryChecklistItems.every((c) => {
        if (c.waived) return true;
        if (c.docSlotId) {
          const doc = fields.uploadedDocs[c.docSlotId];
          return Boolean(doc && (doc.state === "Verified" || doc.state === "Waived"));
        }
        return Boolean(c.completed);
      });
    const stage3Complete =
      !hasExpiredDoc &&
      !hasRejectedDoc &&
      mandatoryAllResolved &&
      readiness.blockingComplianceCount === 0 &&
      fields.policyHandbookAcknowledged;
    const stage3ReviewedWithOpen =
      !stage3Complete &&
      (visitedStages.includes(3) ||
        hasDeferredDoc ||
        Boolean(fields.policyDeferredToEmployee) ||
        docList.length > 0);

    const stageStatusMap: Record<
      FullSetupStage,
      "current" | "completed" | "reviewed_with_outstanding" | "incomplete" | "attention"
    > = {
      1:
        fullSetupPart === 1
          ? "current"
          : (submitAttempted || visitedStages.includes(1)) && s1Errors.length > 0 && visitedStages.length > 1
            ? "attention"
            : stage1Complete
              ? "completed"
              : "incomplete",
      2:
        fullSetupPart === 2
          ? "current"
          : (submitAttempted && s2Errors.length > 0) || fields.salaryPendingFinanceApproval
            ? "attention"
            : stage2Complete
              ? "completed"
              : "incomplete",
      3:
        fullSetupPart === 3
          ? "current"
          : hasExpiredDoc ||
              hasRejectedDoc ||
              (submitAttempted && readiness.blockingComplianceCount > 0)
            ? "attention"
            : stage3Complete
              ? "completed"
              : stage3ReviewedWithOpen
                ? "reviewed_with_outstanding"
                : "incomplete",
      4:
        fullSetupPart === 4
          ? "current"
          : committedResult
            ? "completed"
            : submitAttempted && validation.errors.length > 0
              ? "attention"
              : "incomplete",
    };
    return stageStatusMap;
  }, [
    committedResult,
    effectiveChecklist,
    fields.currency,
    fields.policyDeferredToEmployee,
    fields.policyHandbookAcknowledged,
    fields.salaryAmount,
    fields.salaryPendingFinanceApproval,
    fields.uploadedDocs,
    fullSetupPart,
    readiness.blockingComplianceCount,
    readiness.requiredFields,
    submitAttempted,
    validation.errors,
    visitedStages,
  ]);

  return {
    employees,
    candidates,
    drafts,
    activeDraftId,
    saveStatus,
    saveDraftNow: persistDraftNow,
    pendingTx,
    mode,
    setMode,
    fullSetupPart,
    setFullSetupPart,
    visitedStages,
    focusedDocSlotId,
    setFocusedDocSlotId,
    jumpToDocSlot,
    stageStatus,
    fields,
    setFields,
    updateField,
    templateId,
    applyTemplate,
    hasCustomDefaults,
    resetSuggestedDefaults,
    canUndoReset: Boolean(resetUndoSnapshot),
    undoResetDefaults,
    selectedCandidate,
    setSelectedCandidate,
    analyzeCandidate,
    applyCandidateImport,
    undoCandidateImport,
    canUndoImport: Boolean(undoSnapshot),
    presets,
    fieldProvenance,
    orgConfig,
    operationalDates,
    effectiveChecklist,
    readiness,
    validation,
    submitAttempted,
    setSubmitAttempted,
    isDirty,
    lastSavedAt,
    hasSensitiveSessionOnlyData,
    hiddenRetainedGroups,
    includeHiddenExtended,
    setIncludeHiddenExtended,
    resumeDraft,
    startFresh,
    reuseConfiguration,
    removeDraft,
    linkRehireEmployee,
    confirmDistinctNewHire,
    toggleAllPerks,
    selectLocalDocument,
    verifyLocalDocumentDemo,
    removeLocalDocument,
    deferLocalDocument,
    waiveLocalDocument,
    submitOnboarding,
    isSubmitting,
    committedResult,
    setCommittedResult,
    repairPendingTx: () => {
      repairPendingTxJournal();
      setPendingTx(null);
    },
  };
}
