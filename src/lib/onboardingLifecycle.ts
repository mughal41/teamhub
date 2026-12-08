import type { Employee } from "./db";

export type EmployeeRecordStatus =
  | "Draft"
  | "Scheduled"
  | "Active"
  | "On Leave"
  | "Suspended"
  | "Cancelled"
  | "Archived"
  | "Terminated";

export type OnboardingLifecycleStatus =
  | "Not Started"
  | "Invitation Sent"
  | "In Progress"
  | "Pending Review"
  | "Completed"
  | "Cancelled";

export type ComplianceReadinessStatus =
  | "Ready"
  | "Pending Requirements"
  | "Restricted (Blocked)"
  | "Waived (Authorized)";

export type InviteDeliveryStatus =
  | "Not Requested"
  | "Queued"
  | "Sent"
  | "Opened"
  | "Expired"
  | "Revoked"
  | "Delivery Failed";

export type PayrollReadinessStatus =
  | "Not Configured"
  | "Pending Finance Approval"
  | "Payroll setup pending — add bank details"
  | "Blocked by pre-start verification"
  | "Eligible for open pay run";

export type AccessProvisioningStatus =
  | "Demo Not Provisioned"
  | "Scheduled (Demo)"
  | "Simulated Ready (Demo)"
  | "Paused — Verification Required";

export interface EmployeeLifecycleState {
  recordStatus: EmployeeRecordStatus;
  onboardingStatus: OnboardingLifecycleStatus;
  complianceReadiness: ComplianceReadinessStatus;
  inviteDeliveryStatus: InviteDeliveryStatus;
  payrollReadiness: PayrollReadinessStatus;
  accessReadiness: AccessProvisioningStatus;
  updatedAt: string;
}

export type DocumentVerificationState =
  | "Not Provided"
  | "Selected Locally"
  | "Completed Later"
  | "Uploading"
  | "Uploaded"
  | "Security Scan Pending"
  | "Awaiting Verification"
  | "Verified"
  | "Rejected"
  | "Expired"
  | "Waived";

export type DocumentPolicyTier =
  | "required_before_creation"
  | "required_before_activation"
  | "due_within_window"
  | "optional";

export interface DocumentRecordMeta {
  slotId: string;
  label: string;
  name: string;
  size: string;
  mimeType?: string;
  state: DocumentVerificationState;
  tier: DocumentPolicyTier;
  localDemoOnly: boolean;
  rejectionReason?: string;
  waiverReason?: string;
  waivedBy?: string;
  verifiedBy?: string;
  updatedAt: string;
  expiresAt?: string;
  statutoryLocked?: boolean;
}

export interface OnboardingChecklistItem {
  id: string;
  label: string;
  category: "compliance" | "payroll" | "profile" | "acknowledgement";
  tier: DocumentPolicyTier;
  completed: boolean;
  waived?: boolean;
  waiverReason?: string;
  waivedBy?: string;
  waivedAt?: string;
  dueDateISO?: string;
  statutoryLocked?: boolean;
  docSlotId?: string;
  ownerLabel?: string;
  completedAt?: string;
  completedBy?: string;
}

export interface PolicyAckRecord {
  id: string;
  title: string;
  acknowledged: boolean;
  acknowledgedAt?: string;
  acknowledgedBy?: string;
  acknowledgementScope?: "hr_recorded" | "employee_self_service";
}

export interface LifecycleEvaluationInput {
  joinDateISO: string;
  operationalDateISO: string;
  empActive: boolean;
  baseSalary: number;
  salaryPendingFinanceApproval?: boolean;
  bankMissingHold?: boolean;
  inviteRequested?: boolean;
  checklist: OnboardingChecklistItem[];
  uploadedDocs: Record<string, DocumentRecordMeta>;
  isCancelled?: boolean;
  hasWorkEmail?: boolean;
}

export function isChecklistItemComplete(
  item: OnboardingChecklistItem,
  uploadedDocs: Record<string, DocumentRecordMeta>,
  bankMissingHold?: boolean
): boolean {
  if (item.waived) return true;
  if (item.id === "chk-payroll-bank" && bankMissingHold) {
    return false;
  }
  if (item.docSlotId) {
    const doc = uploadedDocs[item.docSlotId];
    return Boolean(doc && (doc.state === "Verified" || doc.state === "Waived"));
  }
  return Boolean(item.completed);
}

/**
 * Determines whether a checklist or pre-activation requirement blocks activation.
 * Any unmet `required_before_activation` or `required_before_creation` requirement prevents employee activation.
 */
export function getBlockingRequirements(
  checklist: OnboardingChecklistItem[],
  uploadedDocs: Record<string, DocumentRecordMeta>,
  bankMissingHold?: boolean
): OnboardingChecklistItem[] {
  return checklist.filter((item) => {
    if (item.tier !== "required_before_activation" && item.tier !== "required_before_creation") {
      return false;
    }
    return !isChecklistItemComplete(item, uploadedDocs, bankMissingHold);
  });
}

export function getPendingWindowRequirements(
  checklist: OnboardingChecklistItem[],
  uploadedDocs: Record<string, DocumentRecordMeta>,
  bankMissingHold?: boolean
): OnboardingChecklistItem[] {
  return checklist.filter((item) => {
    if (item.tier !== "due_within_window") return false;
    return !isChecklistItemComplete(item, uploadedDocs, bankMissingHold);
  });
}

export function getExpiredDocuments(
  uploadedDocs: Record<string, DocumentRecordMeta>,
  operationalDateISO: string
): DocumentRecordMeta[] {
  if (!operationalDateISO) return [];
  return Object.values(uploadedDocs).filter((doc) => {
    if (doc.state === "Waived") return false;
    if (doc.state === "Expired") return true;
    return Boolean(doc.expiresAt && doc.expiresAt < operationalDateISO);
  });
}

export function computeComplianceReadiness(
  checklist: OnboardingChecklistItem[],
  uploadedDocs: Record<string, DocumentRecordMeta>,
  bankMissingHold?: boolean
): ComplianceReadinessStatus {
  const blockers = getBlockingRequirements(checklist, uploadedDocs, bankMissingHold);
  if (blockers.length > 0) {
    return "Restricted (Blocked)";
  }
  const hasWaived =
    checklist.some((c) => c.waived) ||
    Object.values(uploadedDocs).some((d) => d.state === "Waived");
  const pendingWindow = getPendingWindowRequirements(checklist, uploadedDocs, bankMissingHold);
  if (pendingWindow.length > 0) {
    return "Pending Requirements";
  }
  if (hasWaived && checklist.some((c) => c.tier === "required_before_activation" && c.waived)) {
    return "Waived (Authorized)";
  }
  return "Ready";
}

export function computeLifecycleFromOnboarding(
  input: LifecycleEvaluationInput
): EmployeeLifecycleState {
  const now = new Date().toISOString();

  if (input.isCancelled) {
    return {
      recordStatus: "Cancelled",
      onboardingStatus: "Cancelled",
      complianceReadiness: "Restricted (Blocked)",
      inviteDeliveryStatus: input.inviteRequested ? "Revoked" : "Not Requested",
      payrollReadiness: "Blocked by pre-start verification",
      accessReadiness: "Demo Not Provisioned",
      updatedAt: now,
    };
  }

  const normalizedChecklist = input.checklist.map((item) =>
    item.id === "chk-payroll-bank" && input.bankMissingHold && !item.waived
      ? { ...item, completed: false }
      : item
  );

  const complianceReadiness = computeComplianceReadiness(
    normalizedChecklist,
    input.uploadedDocs,
    input.bankMissingHold
  );
  const isBlockedForActivation = complianceReadiness === "Restricted (Blocked)";
  const isFutureJoin = Boolean(
    input.joinDateISO && input.operationalDateISO && input.joinDateISO > input.operationalDateISO
  );

  // Strict enforcement: Cannot become "Active" while pre-activation requirements remain unmet.
  let recordStatus: EmployeeRecordStatus;
  if (!input.empActive) {
    recordStatus = "Suspended";
  } else if (isFutureJoin || isBlockedForActivation) {
    recordStatus = "Scheduled";
  } else {
    recordStatus = "Active";
  }

  const mandatoryChecklist = normalizedChecklist.filter((item) => item.tier !== "optional");
  const allCompletedOrWaived =
    mandatoryChecklist.length > 0 &&
    mandatoryChecklist.every((item) =>
      isChecklistItemComplete(item, input.uploadedDocs, input.bankMissingHold)
    );

  const onboardingStatus: OnboardingLifecycleStatus = input.inviteRequested
    ? "Invitation Sent"
    : allCompletedOrWaived
      ? "Completed"
      : normalizedChecklist.some((i) => i.completed || i.waived) ||
          Object.keys(input.uploadedDocs).length > 0
        ? "In Progress"
        : "Not Started";

  let payrollReadiness: PayrollReadinessStatus;
  if (input.baseSalary <= 0) {
    payrollReadiness = "Not Configured";
  } else if (input.salaryPendingFinanceApproval) {
    payrollReadiness = "Pending Finance Approval";
  } else if (isBlockedForActivation) {
    payrollReadiness = "Blocked by pre-start verification";
  } else if (input.bankMissingHold) {
    payrollReadiness = "Payroll setup pending — add bank details";
  } else {
    payrollReadiness = "Eligible for open pay run";
  }

  let accessReadiness: AccessProvisioningStatus;
  if (!input.empActive) {
    accessReadiness = "Demo Not Provisioned";
  } else if (isBlockedForActivation) {
    accessReadiness = "Paused — Verification Required";
  } else if (isFutureJoin) {
    accessReadiness = "Scheduled (Demo)";
  } else {
    accessReadiness = "Simulated Ready (Demo)";
  }

  return {
    recordStatus,
    onboardingStatus,
    complianceReadiness,
    inviteDeliveryStatus: input.inviteRequested ? "Queued" : "Not Requested",
    payrollReadiness,
    accessReadiness,
    updatedAt: now,
  };
}

export type ProfileOnboardingPhase =
  | "none"
  | "in_progress"
  | "completed"
  | "compliance_alert";

/**
 * Distinguishes legacy pre-onboarding employees from active onboarding, completed onboarding,
 * and post-completion document expiry or outstanding compliance alerts.
 */
export function getProfileOnboardingPhase(
  employee: Employee,
  operationalDateISO: string
): ProfileOnboardingPhase {
  const hasChecklist = Boolean(employee.onboardingChecklist && employee.onboardingChecklist.length > 0);
  const hasLifecycle = Boolean(employee.lifecycle);
  const hasOnboardingSource = Boolean(
    employee.onboardingSource && employee.onboardingSource !== "legacy"
  );

  if (
    !hasChecklist &&
    !hasLifecycle &&
    !hasOnboardingSource &&
    !employee.complianceReviewStartedAt
  ) {
    return "none";
  }

  const expiredDocs = getExpiredDocuments(employee.uploadedDocs || {}, operationalDateISO);
  if (expiredDocs.length > 0) {
    return "compliance_alert";
  }

  const isContractor = employee.type === "Contract" || employee.type === "Freelance";
  const bankMissing = !employee.bankAccount && !isContractor;
  const items = employee.onboardingChecklist || [];
  const mandatoryItems = items.filter((item) => item.tier !== "optional");
  const uploadedDocs = employee.uploadedDocs || {};
  const allResolved =
    (mandatoryItems.length > 0 &&
      mandatoryItems.every((item) => isChecklistItemComplete(item, uploadedDocs, bankMissing))) ||
    (mandatoryItems.length === 0 && items.length > 0 && !bankMissing);

  if (
    allResolved &&
    employee.lifecycle?.complianceReadiness !== "Restricted (Blocked)" &&
    employee.lifecycle?.recordStatus !== "Cancelled"
  ) {
    return "completed";
  }

  if (employee.lifecycle?.onboardingStatus === "Completed" && !hasChecklist && !bankMissing) {
    return "completed";
  }

  return "in_progress";
}

export function createComplianceReviewChecklist(
  employee: Employee,
  operationalDateISO: string
): OnboardingChecklistItem[] {
  const dueDate = employee.joinDateISO || operationalDateISO;
  const isContractor = employee.type === "Contract" || employee.type === "Freelance";
  const bankConfigured = Boolean(employee.bankAccount);

  const items: OnboardingChecklistItem[] = [
    {
      id: "chk-doc-id",
      label: "Government ID / Work Eligibility Verification",
      category: "compliance",
      tier: "required_before_activation",
      completed: false,
      dueDateISO: operationalDateISO,
      statutoryLocked: true,
      docSlotId: "id",
      ownerLabel: "HR Compliance",
    },
    {
      id: "chk-ack-handbook",
      label: "Annual Policy & Privacy Acknowledgement",
      category: "acknowledgement",
      tier: "due_within_window",
      completed: false,
      dueDateISO: dueDate,
      ownerLabel: "Employee & HR",
    },
  ];

  if (!isContractor) {
    items.push({
      id: "chk-payroll-bank",
      label: "Payroll Disbursement Details",
      category: "payroll",
      tier: "due_within_window",
      completed: bankConfigured,
      dueDateISO: dueDate,
      ownerLabel: "Payroll / Finance",
    });
  }

  return items;
}

export function canAutoActivateEmployee(
  employee: Employee,
  operationalDateISO: string
): boolean {
  const lifecycle = employee.lifecycle;
  if (!lifecycle) return employee.status === "Active";
  if (lifecycle.recordStatus === "Cancelled" || lifecycle.recordStatus === "Archived") {
    return false;
  }
  if (lifecycle.complianceReadiness === "Restricted (Blocked)") {
    return false;
  }
  const joinISO = employee.joinDateISO || "";
  if (joinISO && joinISO > operationalDateISO) {
    return false;
  }
  return true;
}

export function recalculateLifecycleOnJoinDateChange(
  employee: Employee,
  nextJoinDateISO: string,
  operationalDateISO: string
): EmployeeLifecycleState {
  const checklist = (employee.onboardingChecklist || []).map((item) => ({
    ...item,
    dueDateISO:
      item.tier === "required_before_activation" ? nextJoinDateISO : item.dueDateISO,
  }));

  const isContractor = employee.type === "Contract" || employee.type === "Freelance";

  return computeLifecycleFromOnboarding({
    joinDateISO: nextJoinDateISO,
    operationalDateISO,
    empActive: employee.empActive !== false && employee.status !== "Suspended",
    baseSalary: parseFloat(String(employee.salary || "0").replace(/[^0-9.]/g, "")) || 0,
    salaryPendingFinanceApproval: employee.salaryBandStatus === "Pending Finance Approval",
    bankMissingHold: !employee.bankAccount && !isContractor,
    checklist,
    uploadedDocs: employee.uploadedDocs || {},
    isCancelled: employee.lifecycle?.recordStatus === "Cancelled" || employee.status === "Cancelled",
  });
}

export function waiveChecklistItem(
  checklist: OnboardingChecklistItem[],
  uploadedDocs: Record<string, DocumentRecordMeta>,
  itemId: string,
  reason: string,
  actorName: string
): {
  ok: boolean;
  error?: string;
  checklist: OnboardingChecklistItem[];
  uploadedDocs: Record<string, DocumentRecordMeta>;
} {
  const target = checklist.find((c) => c.id === itemId);
  if (!target) {
    return { ok: false, error: "Checklist requirement not found.", checklist, uploadedDocs };
  }
  if (target.statutoryLocked) {
    return {
      ok: false,
      error: "Statutory requirement is policy-locked and cannot be waived.",
      checklist,
      uploadedDocs,
    };
  }
  if (!reason.trim() || reason.trim().length < 5) {
    return {
      ok: false,
      error: "Please enter a brief HR justification (at least 5 characters) to waive this requirement.",
      checklist,
      uploadedDocs,
    };
  }

  const now = new Date().toISOString();
  const nextChecklist = checklist.map((item) =>
    item.id === itemId
      ? {
          ...item,
          waived: true,
          completed: true,
          waiverReason: reason.trim(),
          waivedBy: actorName,
          waivedAt: now,
        }
      : item
  );

  const nextDocs = { ...uploadedDocs };
  if (target.docSlotId) {
    const prevDoc = nextDocs[target.docSlotId];
    nextDocs[target.docSlotId] = {
      slotId: target.docSlotId,
      label: prevDoc?.label || target.label,
      name: prevDoc?.name || "Waived by HR policy",
      size: prevDoc?.size || "0 KB",
      state: "Waived",
      tier: target.tier,
      localDemoOnly: prevDoc?.localDemoOnly ?? true,
      waiverReason: reason.trim(),
      waivedBy: actorName,
      updatedAt: now,
    };
  }

  return { ok: true, checklist: nextChecklist, uploadedDocs: nextDocs };
}

/**
 * Returns calm, human-friendly summary status (max 1-2 tags shown in UI).
 */
export function getCalmOnboardingBadge(employee: Employee): {
  primaryLabel: string;
  secondaryHint?: string;
  tone: "ready" | "scheduled" | "blocked" | "draft" | "cancelled";
} {
  const lc = employee.lifecycle;
  if (employee.status === "Draft" || lc?.recordStatus === "Draft") {
    return { primaryLabel: "Draft", tone: "draft" };
  }
  if (employee.status === "Cancelled" || lc?.recordStatus === "Cancelled") {
    return { primaryLabel: "Cancelled", tone: "cancelled" };
  }
  if (lc?.complianceReadiness === "Restricted (Blocked)") {
    return {
      primaryLabel: lc.recordStatus === "Scheduled" ? "Scheduled" : employee.status,
      secondaryHint: "Verification required before activation",
      tone: "blocked",
    };
  }
  if (lc?.recordStatus === "Scheduled" || employee.status === "Scheduled") {
    return {
      primaryLabel: "Scheduled",
      secondaryHint:
        lc?.complianceReadiness === "Pending Requirements"
          ? "Pre-start checklist open"
          : undefined,
      tone: "scheduled",
    };
  }
  if (lc?.complianceReadiness === "Pending Requirements") {
    return {
      primaryLabel: employee.status || "Active",
      secondaryHint: "Onboarding items open",
      tone: "scheduled",
    };
  }
  return {
    primaryLabel: employee.status === "Archived" ? "Deactivated" : employee.status || "Active",
    tone: "ready",
  };
}
