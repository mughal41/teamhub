import type { Employee } from "./db";
import type { DocumentRecordMeta, OnboardingChecklistItem } from "./onboardingLifecycle";
import { getSalaryBandForRole } from "./onboardingPresets";

export interface ValidationIssue {
  field: string;
  label: string;
  message: string;
  severity: "error" | "warning";
}

export interface ReadinessSummary {
  requiredFields: { key: string; label: string; filled: boolean }[];
  completedRequiredCount: number;
  totalRequiredCount: number;
  remainingRequiredCount: number;
  blockingComplianceCount: number;
  isReadyToSubmit: boolean;
}

export interface OnboardingValidationInput {
  mode: "quick_add" | "full_setup" | "invite";
  employeeId?: string;
  existingDraftRecordId?: string | null;
  fullName: string;
  workEmail: string;
  contractorNoCompanyEmail?: boolean;
  personalEmail?: string;
  phone?: string;
  birthDateISO?: string;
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
  bankAccount?: string;
  rehireOfEmployeeId?: string | null;
  linkedRehireConfirmed?: boolean;
  checklist?: OnboardingChecklistItem[];
  uploadedDocs?: Record<string, DocumentRecordMeta>;
  employees: Employee[];
}

export const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

const MONTH_MAP: Record<string, number> = {
  jan: 0,
  january: 0,
  feb: 1,
  february: 1,
  mar: 2,
  march: 2,
  apr: 3,
  april: 3,
  may: 4,
  jun: 5,
  june: 5,
  jul: 6,
  july: 6,
  aug: 7,
  august: 7,
  sep: 8,
  sept: 8,
  september: 8,
  oct: 9,
  october: 9,
  nov: 10,
  november: 10,
  dec: 11,
  december: 11,
};

const SHORT_MONTHS = [
  "Jan",
  "Feb",
  "Mar",
  "Apr",
  "May",
  "Jun",
  "Jul",
  "Aug",
  "Sep",
  "Oct",
  "Nov",
  "Dec",
];

/**
 * Converts various legacy or ISO strings into canonical yyyy-mm-dd.
 */
export function parseAnyDateToISO(input?: string): string {
  if (!input) return "";
  const trimmed = String(input).trim();
  if (/^\d{4}-\d{2}-\d{2}$/.test(trimmed)) return trimmed;

  const dmyMatch = trimmed.match(/^(\d{1,2})\s+([A-Za-z]+)\s+(\d{4})$/);
  if (dmyMatch) {
    const day = Number(dmyMatch[1]);
    const mon = MONTH_MAP[dmyMatch[2].toLowerCase()];
    const year = Number(dmyMatch[3]);
    if (mon !== undefined && day >= 1 && day <= 31 && year >= 1900) {
      return `${year}-${String(mon + 1).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
    }
  }

  const parsed = new Date(trimmed);
  if (!Number.isNaN(parsed.getTime())) {
    return `${parsed.getFullYear()}-${String(parsed.getMonth() + 1).padStart(2, "0")}-${String(
      parsed.getDate()
    ).padStart(2, "0")}`;
  }
  return "";
}

/**
 * Formats canonical ISO yyyy-mm-dd to TeamHub display string ("01 Jul 2035").
 */
export function formatISOToTeamHubDisplay(iso?: string): string {
  if (!iso) return "";
  const match = String(iso).trim().match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (!match) return iso;
  const [, y, m, d] = match;
  const monIdx = Number(m) - 1;
  return `${d} ${SHORT_MONTHS[monIdx] || m} ${y}`;
}

export function formatISOToLocaleDate(iso?: string, locale = "en-US"): string {
  if (!iso) return "";
  const match = String(iso).trim().match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (!match) return iso;
  const date = new Date(Number(match[1]), Number(match[2]) - 1, Number(match[3]));
  try {
    return new Intl.DateTimeFormat(locale, {
      day: "2-digit",
      month: "short",
      year: "numeric",
    }).format(date);
  } catch {
    return formatISOToTeamHubDisplay(iso);
  }
}

export function parseNumericMoney(raw: string | number | undefined): number {
  if (typeof raw === "number") return Number.isFinite(raw) ? raw : 0;
  if (!raw) return 0;
  const cleaned = String(raw).replace(/[^0-9.]/g, "");
  const num = parseFloat(cleaned);
  return Number.isFinite(num) ? num : 0;
}

export function allocateNextEmployeeId(employees: Employee[]): string {
  let maxNum = 360;
  for (const emp of employees) {
    const m = String(emp.id || "").match(/^EMP-(\d+)$/i);
    if (m) {
      const n = parseInt(m[1], 10);
      if (Number.isFinite(n) && n > maxNum) {
        maxNum = n;
      }
    }
  }
  return `EMP-${String(maxNum + 1).padStart(4, "0")}`;
}

export function findDuplicateWorkEmail(
  email: string,
  employees: Employee[],
  excludeEmployeeId?: string | null
): Employee | null {
  const normalized = email.trim().toLowerCase();
  if (!normalized) return null;
  return (
    employees.find(
      (e) =>
        e.id !== excludeEmployeeId &&
        e.status !== "Draft" &&
        e.status !== "Cancelled" &&
        String(e.email || "").trim().toLowerCase() === normalized
    ) || null
  );
}

export function findDuplicateEmployeeId(
  employeeId: string,
  employees: Employee[],
  excludeRecordId?: string | null
): Employee | null {
  const normalized = employeeId.trim().toUpperCase();
  if (!normalized) return null;
  return (
    employees.find(
      (e) =>
        e.id !== excludeRecordId &&
        e.status !== "Draft" &&
        String(e.id || "").trim().toUpperCase() === normalized
    ) || null
  );
}

export function findNamesakeMatches(
  fullName: string,
  employees: Employee[],
  excludeEmployeeId?: string | null
): { activeMatches: Employee[]; formerMatches: Employee[] } {
  const normalized = fullName.trim().toLowerCase().replace(/\s+/g, " ");
  if (normalized.length < 3) return { activeMatches: [], formerMatches: [] };
  const matches = employees.filter(
    (e) =>
      e.id !== excludeEmployeeId &&
      e.status !== "Draft" &&
      String(e.name || "").trim().toLowerCase().replace(/\s+/g, " ") === normalized
  );
  const formerMatches = matches.filter(
    (e) => e.status === "Archived" || e.status === "Terminated" || e.status === "Cancelled"
  );
  const activeMatches = matches.filter(
    (e) => e.status !== "Archived" && e.status !== "Terminated" && e.status !== "Cancelled"
  );
  return { activeMatches, formerMatches };
}

/**
 * Computes live required field completion & readiness.
 * Stakeholder Correction #4:
 * Dynamically accounts for contractor email rules, temporary/intern contract end dates, etc.
 */
export function computeOnboardingReadiness(
  input: OnboardingValidationInput
): ReadinessSummary {
  const isContractor =
    input.employmentType === "Contract" || input.employmentType === "Freelance";
  const isTempOrIntern =
    input.employmentType === "Temporary" || input.employmentType === "Internship";
  const salaryNum = parseNumericMoney(input.salaryAmount);

  const requiredFields: { key: string; label: string; filled: boolean }[] = [
    { key: "fullName", label: "Full Name", filled: input.fullName.trim().length >= 2 },
  ];

  if (input.mode === "invite") {
    requiredFields.push({
      key: "personalEmail",
      label: "Invite Email",
      filled: EMAIL_REGEX.test((input.personalEmail || input.workEmail).trim()),
    });
  } else if (isContractor && input.contractorNoCompanyEmail) {
    requiredFields.push({
      key: "personalEmail",
      label: "Contractor Contact Email",
      filled: EMAIL_REGEX.test((input.personalEmail || input.workEmail).trim()),
    });
  } else {
    requiredFields.push({
      key: "workEmail",
      label: "Work Email",
      filled: EMAIL_REGEX.test(input.workEmail.trim()),
    });
  }

  requiredFields.push(
    { key: "department", label: "Department", filled: Boolean(input.department.trim()) },
    { key: "jobTitle", label: "Job Title", filled: Boolean(input.jobTitle.trim()) },
    { key: "joinDateISO", label: "Joining Date", filled: Boolean(input.joinDateISO.trim()) },
    {
      key: "salaryAmount",
      label: "Starting Compensation",
      filled: salaryNum > 0 && Boolean(input.currency?.trim()),
    }
  );

  if (isTempOrIntern && input.mode === "full_setup") {
    requiredFields.push({
      key: "contractEndDateISO",
      label: "Term End Date",
      filled: Boolean(input.contractEndDateISO?.trim()),
    });
  }

  if (input.mode === "full_setup" && input.employeeId !== undefined) {
    requiredFields.push({
      key: "employeeId",
      label: "Employee ID",
      filled: Boolean(input.employeeId.trim()),
    });
  }

  const completedRequiredCount = requiredFields.filter((f) => f.filled).length;
  const totalRequiredCount = requiredFields.length;
  const remainingRequiredCount = totalRequiredCount - completedRequiredCount;

  const blockingComplianceCount = (input.checklist || []).filter((item) => {
    if (item.tier !== "required_before_activation" && item.tier !== "required_before_creation") {
      return false;
    }
    if (item.waived) return false;
    if (item.docSlotId) {
      const doc = input.uploadedDocs?.[item.docSlotId];
      return !doc || (doc.state !== "Verified" && doc.state !== "Waived");
    }
    return !item.completed;
  }).length;

  return {
    requiredFields,
    completedRequiredCount,
    totalRequiredCount,
    remainingRequiredCount,
    blockingComplianceCount,
    isReadyToSubmit: remainingRequiredCount === 0,
  };
}

export function validateOnboardingSubmission(input: OnboardingValidationInput): {
  errors: ValidationIssue[];
  warnings: ValidationIssue[];
  duplicateEmailMatch: Employee | null;
  duplicateIdMatch: Employee | null;
  namesakeMatches: { activeMatches: Employee[]; formerMatches: Employee[] };
  salaryBandStatus: "Within Band" | "Above Band (Authorized)" | "Below Band (Authorized)";
} {
  const errors: ValidationIssue[] = [];
  const warnings: ValidationIssue[] = [];

  const isContractor =
    input.employmentType === "Contract" || input.employmentType === "Freelance";

  if (input.fullName.trim().length < 2) {
    errors.push({
      field: "fullName",
      label: "Full Name",
      message: "Enter the employee's legal full name (at least 2 characters).",
      severity: "error",
    });
  }

  const effectiveEmail =
    input.mode === "invite"
      ? (input.personalEmail || input.workEmail).trim()
      : isContractor && input.contractorNoCompanyEmail
        ? (input.personalEmail || input.workEmail).trim()
        : input.workEmail.trim();

  if (!effectiveEmail) {
    errors.push({
      field:
        input.mode === "invite" || (isContractor && input.contractorNoCompanyEmail)
          ? "personalEmail"
          : "workEmail",
      label:
        input.mode === "invite"
          ? "Invite Email"
          : isContractor && input.contractorNoCompanyEmail
            ? "Contractor Contact Email"
            : "Work Email",
      message: "An email address is required.",
      severity: "error",
    });
  } else if (!EMAIL_REGEX.test(effectiveEmail)) {
    errors.push({
      field:
        input.mode === "invite" || (isContractor && input.contractorNoCompanyEmail)
          ? "personalEmail"
          : "workEmail",
      label: "Email Address",
      message: "Enter a valid email format (for example, name@company.com).",
      severity: "error",
    });
  }

  if (!input.department.trim()) {
    errors.push({
      field: "department",
      label: "Department",
      message: "Select a department to apply organizational defaults.",
      severity: "error",
    });
  }

  if (!input.jobTitle.trim()) {
    errors.push({
      field: "jobTitle",
      label: "Job Title",
      message: "Enter or select a job title.",
      severity: "error",
    });
  }

  if (!input.joinDateISO.trim()) {
    errors.push({
      field: "joinDateISO",
      label: "Joining Date",
      message: "Select a joining date.",
      severity: "error",
    });
  }

  if (
    input.contractEndDateISO &&
    input.joinDateISO &&
    input.contractEndDateISO < input.joinDateISO
  ) {
    errors.push({
      field: "contractEndDateISO",
      label: "Term End Date",
      message: "Term end date cannot be earlier than the joining date.",
      severity: "error",
    });
  }

  const salaryNum = parseNumericMoney(input.salaryAmount);
  if (salaryNum <= 0) {
    errors.push({
      field: "salaryAmount",
      label: "Starting Compensation",
      message: "Enter a positive starting compensation amount.",
      severity: "error",
    });
  }

  if (input.phone && input.phone.replace(/\D/g, "").length > 0 && input.phone.replace(/\D/g, "").length < 6) {
    errors.push({
      field: "phone",
      label: "Phone Number",
      message: "Phone number must contain at least 6 digits.",
      severity: "error",
    });
  }

  if (input.bankAccount && input.bankAccount.trim() && !/^[0-9\s-]+$/.test(input.bankAccount.trim())) {
    errors.push({
      field: "bankAccount",
      label: "Bank Account Number",
      message: "Bank account number should contain digits only.",
      severity: "error",
    });
  }

  // Uniqueness checks
  const duplicateEmailMatch = findDuplicateWorkEmail(
    effectiveEmail,
    input.employees,
    input.existingDraftRecordId
  );
  if (duplicateEmailMatch) {
    errors.push({
      field: "workEmail",
      label: "Work Email",
      message: `Email already belongs to ${duplicateEmailMatch.name} (${duplicateEmailMatch.id}).`,
      severity: "error",
    });
  }

  const duplicateIdMatch = input.employeeId
    ? findDuplicateEmployeeId(input.employeeId, input.employees, input.existingDraftRecordId)
    : null;
  if (duplicateIdMatch) {
    errors.push({
      field: "employeeId",
      label: "Employee ID",
      message: `Employee ID ${input.employeeId} is already assigned to ${duplicateIdMatch.name}.`,
      severity: "error",
    });
  }

  // Namesake & Rehire checks (non-blocking warning)
  const namesakeMatches = findNamesakeMatches(
    input.fullName,
    input.employees,
    input.existingDraftRecordId
  );
  if (!input.linkedRehireConfirmed) {
    if (namesakeMatches.formerMatches.length > 0) {
      const f = namesakeMatches.formerMatches[0];
      warnings.push({
        field: "fullName",
        label: "Potential Rehire Match",
        message: `Former employee ${f.name} (${f.id}, ${f.status}) matches this name. Link as rehire or confirm new hire.`,
        severity: "warning",
      });
    } else if (namesakeMatches.activeMatches.length > 0) {
      const a = namesakeMatches.activeMatches[0];
      warnings.push({
        field: "fullName",
        label: "Namesake Notice",
        message: `Another employee named ${a.name} (${a.id}) works in ${a.dept}. Verify distinct email before adding.`,
        severity: "warning",
      });
    }
  }

  // Salary band check (non-blocking authorized notice in Phase 1)
  const band = getSalaryBandForRole(
    input.jobTitle,
    input.employmentType,
    input.currency || "USD"
  );
  let salaryBandStatus:
    | "Within Band"
    | "Above Band (Authorized)"
    | "Below Band (Authorized)" = "Within Band";
  if (salaryNum > 0 && input.payFrequency === "Monthly") {
    if (salaryNum > band.max) {
      salaryBandStatus = "Above Band (Authorized)";
      warnings.push({
        field: "salaryAmount",
        label: "Compensation Band",
        message: `Above typical band (${band.currency} ${band.min.toLocaleString()}–${band.max.toLocaleString()}). Note a justification if needed.`,
        severity: "warning",
      });
    } else if (salaryNum < band.min) {
      salaryBandStatus = "Below Band (Authorized)";
      warnings.push({
        field: "salaryAmount",
        label: "Compensation Band",
        message: `Below typical band (${band.currency} ${band.min.toLocaleString()}–${band.max.toLocaleString()}). Verify part-time or stipend rate.`,
        severity: "warning",
      });
    }
  }

  return {
    errors,
    warnings,
    duplicateEmailMatch,
    duplicateIdMatch,
    namesakeMatches,
    salaryBandStatus,
  };
}

/**
 * Neutralizes spreadsheet formula injection prefixes (=, +, -, @, \t, \r)
 * in untrusted CSV cells and error-export CSV generation.
 */
export function sanitizeCsvCell(value: unknown): string {
  const str = String(value ?? "").trim();
  if (!str) return "";
  if (/^[=+\-@\t\r]/.test(str)) {
    return `'${str}`;
  }
  return str;
}

export function escapeCsvExportCell(value: unknown): string {
  const neutralized = sanitizeCsvCell(value);
  if (/[",\n\r]/.test(neutralized)) {
    return `"${neutralized.replace(/"/g, '""')}"`;
  }
  return neutralized;
}

export function parseCsvText(csvText: string): {
  headers: string[];
  rows: string[][];
} {
  const lines: string[][] = [];
  let row: string[] = [];
  let cell = "";
  let inQuotes = false;

  for (let i = 0; i < csvText.length; i++) {
    const ch = csvText[i];
    const next = csvText[i + 1];
    if (inQuotes) {
      if (ch === '"' && next === '"') {
        cell += '"';
        i++;
      } else if (ch === '"') {
        inQuotes = false;
      } else {
        cell += ch;
      }
    } else if (ch === '"') {
      inQuotes = true;
    } else if (ch === ",") {
      row.push(cell.trim());
      cell = "";
    } else if (ch === "\n" || ch === "\r") {
      if (ch === "\r" && next === "\n") i++;
      row.push(cell.trim());
      if (row.some((c) => c !== "")) {
        lines.push(row);
      }
      row = [];
      cell = "";
    } else {
      cell += ch;
    }
  }
  if (cell.length > 0 || row.length > 0) {
    row.push(cell.trim());
    if (row.some((c) => c !== "")) lines.push(row);
  }

  if (lines.length === 0) return { headers: [], rows: [] };
  const headers = lines[0].map((h) => sanitizeCsvCell(h));
  const rows = lines.slice(1).map((r) => r.map((c) => sanitizeCsvCell(c)));
  return { headers, rows };
}

export function redactSensitiveForLog<T extends Record<string, any>>(
  payload: T
): Record<string, any> {
  const sensitiveKeys = new Set([
    "email",
    "workEmail",
    "personalEmail",
    "phone",
    "emergencyPhone",
    "bankName",
    "bankAccount",
    "taxId",
    "salary",
    "salaryAmount",
    "uploadedDocs",
    "address",
  ]);
  const out: Record<string, any> = {};
  for (const [key, val] of Object.entries(payload)) {
    if (sensitiveKeys.has(key)) {
      out[key] = "[REDACTED]";
    } else {
      out[key] = val;
    }
  }
  return out;
}
