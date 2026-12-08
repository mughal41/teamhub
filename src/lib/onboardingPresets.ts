import {
  getCollection,
  initialEmployees,
  initialPayStructures,
  type Candidate,
  type Employee,
  type PayStructure,
} from "./db";
import { getUserGovernanceMap } from "./auditLog";
import {
  currentCycleLabel,
  currentPeriodEnd,
  currentPeriodKey,
  currentPeriodStartISO,
  firstOpenPeriodStartISO,
} from "./cycle";
import type {
  DocumentPolicyTier,
  OnboardingChecklistItem,
} from "./onboardingLifecycle";

export type FieldProvenance =
  | "Suggested"
  | "Imported"
  | "Confirmed"
  | "Customized"
  | "Missing Config";

export interface CountryOption {
  code: string;
  iso: string;
  name: string;
  flagEmoji: string;
}

export const SUPPORTED_COUNTRIES: CountryOption[] = [
  { code: "+1", iso: "US", name: "United States", flagEmoji: "🇺🇸" },
  { code: "+44", iso: "GB", name: "United Kingdom", flagEmoji: "🇬🇧" },
  { code: "+62", iso: "ID", name: "Indonesia", flagEmoji: "🇮🇩" },
  { code: "+65", iso: "SG", name: "Singapore", flagEmoji: "🇸🇬" },
  { code: "+61", iso: "AU", name: "Australia", flagEmoji: "🇦🇺" },
  { code: "+91", iso: "IN", name: "India", flagEmoji: "🇮🇳" },
  { code: "+92", iso: "PK", name: "Pakistan", flagEmoji: "🇵🇰" },
  { code: "+41", iso: "CH", name: "Switzerland", flagEmoji: "🇨🇭" },
  { code: "+49", iso: "DE", name: "Germany", flagEmoji: "🇩🇪" },
  { code: "+33", iso: "FR", name: "France", flagEmoji: "🇫🇷" },
  { code: "+31", iso: "NL", name: "Netherlands", flagEmoji: "🇳🇱" },
  { code: "+34", iso: "ES", name: "Spain", flagEmoji: "🇪🇸" },
  { code: "+39", iso: "IT", name: "Italy", flagEmoji: "🇮🇹" },
  { code: "+46", iso: "SE", name: "Sweden", flagEmoji: "🇸🇪" },
  { code: "+47", iso: "NO", name: "Norway", flagEmoji: "🇳🇴" },
  { code: "+45", iso: "DK", name: "Denmark", flagEmoji: "🇩🇰" },
  { code: "+353", iso: "IE", name: "Ireland", flagEmoji: "🇮🇪" },
  { code: "+81", iso: "JP", name: "Japan", flagEmoji: "🇯🇵" },
  { code: "+82", iso: "KR", name: "South Korea", flagEmoji: "🇰🇷" },
  { code: "+86", iso: "CN", name: "China", flagEmoji: "🇨🇳" },
  { code: "+60", iso: "MY", name: "Malaysia", flagEmoji: "🇲🇾" },
  { code: "+63", iso: "PH", name: "Philippines", flagEmoji: "🇵🇭" },
  { code: "+66", iso: "TH", name: "Thailand", flagEmoji: "🇹🇭" },
  { code: "+84", iso: "VN", name: "Vietnam", flagEmoji: "🇻🇳" },
  { code: "+971", iso: "AE", name: "United Arab Emirates", flagEmoji: "🇦🇪" },
  { code: "+966", iso: "SA", name: "Saudi Arabia", flagEmoji: "🇸🇦" },
  { code: "+55", iso: "BR", name: "Brazil", flagEmoji: "🇧🇷" },
  { code: "+52", iso: "MX", name: "Mexico", flagEmoji: "🇲🇽" },
  { code: "+27", iso: "ZA", name: "South Africa", flagEmoji: "🇿🇦" },
  { code: "+64", iso: "NZ", name: "New Zealand", flagEmoji: "🇳🇿" },
];

export interface CurrencyOption {
  code: string;
  symbol: string;
  name: string;
}

export const SUPPORTED_CURRENCIES: CurrencyOption[] = [
  { code: "USD", symbol: "$", name: "US Dollar" },
  { code: "EUR", symbol: "€", name: "Euro" },
  { code: "GBP", symbol: "£", name: "British Pound" },
  { code: "SGD", symbol: "S$", name: "Singapore Dollar" },
  { code: "IDR", symbol: "Rp", name: "Indonesian Rupiah" },
  { code: "AUD", symbol: "A$", name: "Australian Dollar" },
  { code: "CAD", symbol: "C$", name: "Canadian Dollar" },
  { code: "INR", symbol: "₹", name: "Indian Rupee" },
];

export const ORG_DEPARTMENTS = [
  "Operations",
  "Product Design",
  "Human Resources",
  "Marketing",
  "Customer Service",
  "R&D",
  "Executive Marketing",
  "HR",
];

export const ORG_JOB_TITLES: Record<string, string[]> = {
  Operations: ["Site Supervisor", "Compliance Specialist", "Field Operations Specialist", "IT Support Specialist", "Security Audit Contractor"],
  "Product Design": ["UI Designer", "Product Designer", "Lead UI/UX Architect", "UX Researcher"],
  "Human Resources": ["HR Officer", "HR People Partner", "HR Generalist", "Training Coordinator"],
  HR: ["Training Coordinator", "HR Generalist"],
  Marketing: ["Graphic Designer", "Marketing Specialist", "Growth Strategist"],
  "Executive Marketing": ["Marketing", "Executive Marketing Lead"],
  "Customer Service": ["Customer Support", "Customer Experience Lead", "Customer Support Intern"],
  "R&D": ["Lab Analyst", "R&D Coordinator", "Software Engineer"],
};

export interface OnboardingTemplate {
  id: string;
  name: string;
  description: string;
  employmentType: "Full-Time" | "Part-Time" | "Contract" | "Internship" | "Temporary";
  workModel: "On-Site" | "Hybrid" | "Remote";
  payStructureId?: string;
  payFrequency: "Monthly" | "Bi-Weekly" | "Hourly";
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
}

/**
 * Reusable Onboarding Templates — strictly org defaults & policies, ZERO PII.
 */
export const ONBOARDING_TEMPLATES: OnboardingTemplate[] = [
  {
    id: "TPL-CORP",
    name: "Standard Corporate Hire",
    description: "Full-time hybrid corporate defaults with transit, meal, and core insurance.",
    employmentType: "Full-Time",
    workModel: "Hybrid",
    payStructureId: "STRUC-001",
    payFrequency: "Monthly",
    allowanceTrans: true,
    allowanceMeal: true,
    allowanceInternet: true,
    benefitHealth: true,
    benefitLife: true,
    benefitDevice: true,
    benefitTraining: true,
    benefitTuition: false,
    benefitFitness: true,
    benefitMental: false,
  },
  {
    id: "TPL-ENG",
    name: "Product & Engineering Remote",
    description: "Remote connectivity stipend, company device, and Design & Product structure.",
    employmentType: "Full-Time",
    workModel: "Remote",
    payStructureId: "STRUC-002",
    payFrequency: "Monthly",
    allowanceTrans: false,
    allowanceMeal: false,
    allowanceInternet: true,
    benefitHealth: true,
    benefitLife: true,
    benefitDevice: true,
    benefitTraining: true,
    benefitTuition: true,
    benefitFitness: false,
    benefitMental: true,
  },
  {
    id: "TPL-INTERN",
    name: "Internship & Support Track",
    description: "Streamlined internship stipend, training access, and term end date tracking.",
    employmentType: "Internship",
    workModel: "On-Site",
    payStructureId: "STRUC-004",
    payFrequency: "Monthly",
    allowanceTrans: true,
    allowanceMeal: true,
    allowanceInternet: false,
    benefitHealth: false,
    benefitLife: false,
    benefitDevice: true,
    benefitTraining: true,
    benefitTuition: false,
    benefitFitness: false,
    benefitMental: false,
  },
  {
    id: "TPL-CONTRACT",
    name: "External Contractor Engagement",
    description: "Contract terms with optional company email and contractor agreement tracking.",
    employmentType: "Contract",
    workModel: "Remote",
    payStructureId: "STRUC-003",
    payFrequency: "Bi-Weekly",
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
  },
];

export interface OperationalDateConfig {
  mode: "simulated_cycle" | "production_clock";
  periodKey: string;
  cycleLabel: string;
  defaultJoinDateISO: string;
  operationalTodayISO: string;
  periodEndISO: string;
  locale: string;
}

/**
 * Separates centralized simulated operational calendar (`cycle.ts`) from production date logic.
 */
export function getOperationalDateConfig(): OperationalDateConfig {
  const periodKey = currentPeriodKey();
  const end = currentPeriodEnd();
  const periodEndISO = `${end.getFullYear()}-${String(end.getMonth() + 1).padStart(2, "0")}-${String(
    end.getDate()
  ).padStart(2, "0")}`;
  const defaultJoinDateISO = firstOpenPeriodStartISO(periodKey);
  return {
    mode: "simulated_cycle",
    periodKey,
    cycleLabel: currentCycleLabel(),
    defaultJoinDateISO,
    operationalTodayISO: currentPeriodStartISO(),
    periodEndISO,
    locale:
      typeof navigator !== "undefined" && navigator.language ? navigator.language : "en-US",
  };
}

export interface OrganizationRuntimeConfig {
  companyName: string;
  emailDomain: string | null;
  currency: string | null;
  officeLocations: string[];
  hasOrgProfileSaved: boolean;
  missingFields: string[];
}

export function getOrganizationRuntimeConfig(): OrganizationRuntimeConfig {
  let parsed: Record<string, any> | null = null;
  try {
    const raw = localStorage.getItem("db_organization_profile");
    if (raw) parsed = JSON.parse(raw);
  } catch {
    parsed = null;
  }

  const employees = getCollection<Employee[]>("db_employees", initialEmployees);
  const derivedLocations = Array.from(
    new Set(
      employees
        .map((e) => e.location || e.officeLocation)
        .filter((v): v is string => Boolean(v && v.trim()))
    )
  );

  let emailDomain: string | null = null;
  if (parsed?.email && String(parsed.email).includes("@")) {
    emailDomain = String(parsed.email).split("@")[1].trim().toLowerCase();
  } else if (parsed?.website) {
    emailDomain = String(parsed.website)
      .replace(/^https?:\/\//i, "")
      .replace(/\/.*$/, "")
      .trim()
      .toLowerCase();
  } else {
    const firstOrgEmail = employees.find((e) => e.email && e.email.includes("@"))?.email;
    if (firstOrgEmail) {
      emailDomain = firstOrgEmail.split("@")[1].toLowerCase();
    }
  }

  const currencyPref =
    parsed?.currencyPref ||
    localStorage.getItem("currency_preference") ||
    null;

  const missingFields: string[] = [];
  if (!parsed?.companyName) missingFields.push("companyName");
  if (!currencyPref) missingFields.push("currency");
  if (!emailDomain) missingFields.push("emailDomain");

  const hqLocation = [parsed?.city, parsed?.state].filter(Boolean).join(", ");
  const officeLocations = Array.from(
    new Set([
      ...(hqLocation ? [hqLocation] : []),
      ...derivedLocations,
      "Remote",
    ])
  );

  return {
    companyName: parsed?.companyName || "TeamHub Organization",
    emailDomain,
    currency: currencyPref,
    officeLocations,
    hasOrgProfileSaved: Boolean(parsed && parsed.companyName),
    missingFields,
  };
}

export interface DocPolicySlotSpec {
  id: string;
  label: string;
  tier: DocumentPolicyTier;
  statutoryLocked?: boolean;
  description: string;
  whyNeeded: string;
}

export const POLICY_BRIEFING_SECTIONS = [
  {
    id: "conduct",
    title: "1. Code of Conduct & Workplace Standards",
    summary:
      "Outlines respectful collaboration, conflict-of-interest disclosure, equal opportunity commitments, and manager escalation paths.",
  },
  {
    id: "privacy",
    title: "2. Data Privacy & Employee Records Notice",
    summary:
      "Explains how TeamHub stores employment, compensation, and compliance verification records, access controls by HR/Finance roles, and retention rules.",
  },
  {
    id: "security",
    title: "3. Security, Devices & Acceptable Use",
    summary:
      "Covers credential hygiene, company hardware care, confidential IP protection, and incident reporting within 24 hours.",
  },
] as const;

/**
 * Policy-aware document requirements per employment type & jurisdiction policy (D4).
 * Never silently invents statutory tax rules beyond configured organizational rules.
 */
export function getDocumentPolicyForType(
  employmentType: string,
  officeLocation?: string
): DocPolicySlotSpec[] {
  const isContractor = employmentType === "Contract" || employmentType === "Freelance";
  const isIntern = employmentType === "Internship" || employmentType === "Temporary";

  const slots: DocPolicySlotSpec[] = [
    {
      id: "id",
      label: "Government ID / Work Eligibility",
      tier: "required_before_activation",
      statutoryLocked: true,
      description: officeLocation
        ? `Identity check required before activation (${officeLocation} policy).`
        : "Required before employee activation per company onboarding policy.",
      whyNeeded:
        "Confirms legal identity and work authorization before activating system access or Day-1 attendance.",
    },
    {
      id: "contract",
      label: isContractor
        ? "Contractor Service Agreement"
        : isIntern
          ? "Internship Agreement"
          : "Employment Contract",
      tier: isContractor ? "required_before_activation" : "due_within_window",
      description: isContractor
        ? "Signed service agreement required prior to contractor activation."
        : "Collect during pre-boarding or within 7 days of joining.",
      whyNeeded: isContractor
        ? "Establishes statement-of-work terms, payment schedule, and IP assignment prior to contractor start."
        : "Records signed role scope, start date, compensation agreement, and notice terms.",
    },
    {
      id: "offer",
      label: "Accepted Offer Letter",
      tier: "optional",
      description: "Optional reference record from recruitment offer.",
      whyNeeded: "Keeps a reference copy of the initial offer package alongside the personnel file.",
    },
    {
      id: "cv",
      label: "CV & Credentials",
      tier: "optional",
      description: "Optional background resume or portfolio.",
      whyNeeded: "Supports skills inventory and certification reference after onboarding.",
    },
  ];

  return slots;
}

export function buildDefaultChecklist(params: {
  employmentType: string;
  officeLocation?: string;
  joinDateISO: string;
  bankConfigured: boolean;
  workEmailProvided: boolean;
}): OnboardingChecklistItem[] {
  const docSpecs = getDocumentPolicyForType(params.employmentType, params.officeLocation);
  const items: OnboardingChecklistItem[] = docSpecs
    .filter((d) => d.tier !== "optional")
    .map((d) => ({
      id: `chk-doc-${d.id}`,
      label: d.label,
      category: "compliance" as const,
      tier: d.tier,
      completed: false,
      dueDateISO: params.joinDateISO,
      statutoryLocked: d.statutoryLocked,
      docSlotId: d.id,
    }));

  items.push({
    id: "chk-ack-handbook",
    label: "Company Policy & Privacy Acknowledgement",
    category: "acknowledgement",
    tier: "due_within_window",
    completed: false,
    dueDateISO: params.joinDateISO,
  });

  if (params.employmentType !== "Contract" && params.employmentType !== "Freelance") {
    items.push({
      id: "chk-payroll-bank",
      label: "Payroll Disbursement Details",
      category: "payroll",
      tier: "due_within_window",
      completed: params.bankConfigured,
      dueDateISO: params.joinDateISO,
    });
  }

  return items;
}

export interface ResolvedSalaryBand {
  min: number;
  mid: number;
  max: number;
  currency: string;
  bandConfigured: boolean;
  note?: string;
}

export function getSalaryBandForRole(
  role: string,
  employmentType: string,
  currency: string
): ResolvedSalaryBand {
  const r = String(role || "").toLowerCase().trim();
  const isUsd = !currency || currency === "USD";
  if (!r && employmentType !== "Internship") {
    return {
      min: 2000,
      mid: 2800,
      max: 3800,
      currency,
      bandConfigured: false,
      note: "Select or enter a job title to view the role salary band.",
    };
  }
  if (!isUsd) {
    return {
      min: 2000,
      mid: 2800,
      max: 3800,
      currency,
      bandConfigured: false,
      note: `Salary bands are configured in USD. Review ${currency} amount against company guidelines.`,
    };
  }
  if (employmentType === "Internship" || r.includes("intern")) {
    return { min: 700, mid: 950, max: 1400, currency, bandConfigured: true };
  }
  if (r.includes("lead") || r.includes("architect") || r.includes("manager")) {
    return { min: 3000, mid: 3900, max: 5200, currency, bandConfigured: true };
  }
  if (r.includes("senior") || r.includes("engineer") || r.includes("contractor")) {
    return { min: 2700, mid: 3500, max: 4600, currency, bandConfigured: true };
  }
  return { min: 2000, mid: 2800, max: 3800, currency, bandConfigured: true };
}

export interface PolicyEligibilityResult {
  eligible: boolean;
  reason?: string;
  coveredByStructureComponent?: string;
}

export function getAllowanceEligibility(
  key: "allowanceTrans" | "allowanceMeal" | "allowanceInternet",
  ctx: {
    workModel: string;
    employmentType: string;
    structure?: PayStructure | null;
  }
): PolicyEligibilityResult {
  const isContractor =
    ctx.employmentType === "Contract" || ctx.employmentType === "Freelance";
  const earnings = ctx.structure?.earnings || [];

  const matchedComp =
    key === "allowanceTrans"
      ? earnings.find((e) => e.id === "comp-trans" || e.id === "comp-site")
      : key === "allowanceMeal"
        ? earnings.find((e) => e.id === "comp-meal")
        : earnings.find((e) => e.id === "comp-internet");

  if (isContractor) {
    return {
      eligible: false,
      reason: "Contractors invoice directly — employee cash stipends do not apply.",
      coveredByStructureComponent: matchedComp?.name,
    };
  }

  if (key === "allowanceInternet" && ctx.workModel === "On-Site") {
    return {
      eligible: false,
      reason: "Unavailable for On-Site work model — eligible for Remote or Hybrid arrangements.",
      coveredByStructureComponent: matchedComp?.name,
    };
  }

  if (key === "allowanceTrans" && ctx.workModel === "Remote") {
    return {
      eligible: false,
      reason: "Unavailable for Remote work model — switch to Hybrid or On-Site to enable.",
      coveredByStructureComponent: matchedComp?.name,
    };
  }

  if (matchedComp) {
    return {
      eligible: true,
      coveredByStructureComponent: matchedComp.name,
      reason: `Covered by ${matchedComp.name} in ${ctx.structure?.name || "Pay Structure"} (not double-counted).`,
    };
  }

  return { eligible: true };
}

export function getBenefitEligibility(
  key:
    | "benefitHealth"
    | "benefitLife"
    | "benefitDevice"
    | "benefitTraining"
    | "benefitTuition"
    | "benefitFitness"
    | "benefitMental",
  ctx: { employmentType: string }
): PolicyEligibilityResult {
  const isContractor =
    ctx.employmentType === "Contract" || ctx.employmentType === "Freelance";
  if (isContractor) {
    return {
      eligible: false,
      reason: "Contractors are ineligible for company employee benefit plans.",
    };
  }
  const isInternOrTemp =
    ctx.employmentType === "Internship" || ctx.employmentType === "Temporary";
  if (
    isInternOrTemp &&
    key !== "benefitDevice" &&
    key !== "benefitTraining"
  ) {
    return {
      eligible: false,
      reason: `Reserved for permanent staff — ${ctx.employmentType} hires typically receive Device & Training access.`,
    };
  }
  return { eligible: true };
}

export interface PresetResolutionInput {
  dept: string;
  role: string;
  employmentType?: string;
  workModel?: string;
  payStructureId?: string;
  payFrequency?: "Monthly" | "Bi-Weekly" | "Hourly";
  reportingManagerId?: string;
  baseSalary?: number;
  candidate?: Candidate | null;
  templateId?: string | null;
  manualOverrides?: Partial<Record<string, boolean>>;
}

export interface PresetResolutionOutput {
  employmentType: string;
  workModel: string;
  payStructure: PayStructure | null;
  reportingManager: { id: string; name: string; role: string; dept?: string; avatar?: string } | null;
  payFrequency: "Monthly" | "Bi-Weekly" | "Hourly";
  currency: string | null;
  suggestedSalary: number | null;
  salaryBand: ResolvedSalaryBand;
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
  missingConfigs: string[];
  provenance: Record<string, FieldProvenance>;
}

/**
 * Deterministic Preset Precedence (Stakeholder Correction #1):
 * Manual HR Override > Accepted Recruitment Offer > Applied Template > Role Preset > Department Preset > Company Default
 */
export function resolveOnboardingPresets(
  input: PresetResolutionInput
): PresetResolutionOutput {
  const structures = getCollection<PayStructure[]>("db_pay_structures", initialPayStructures);
  const employees = getCollection<Employee[]>("db_employees", initialEmployees);
  const govMap = getUserGovernanceMap(employees);
  const orgConfig = getOrganizationRuntimeConfig();

  const template = input.templateId
    ? ONBOARDING_TEMPLATES.find((t) => t.id === input.templateId) || null
    : null;
  const candidate = input.candidate || null;
  const manual = input.manualOverrides || {};
  const provenance: Record<string, FieldProvenance> = {};
  const missingConfigs: string[] = [];

  // 1. Employment Type
  let employmentType = "Full-Time";
  provenance.type = "Suggested";
  if (input.role.toLowerCase().includes("intern")) {
    employmentType = "Internship";
  } else if (input.dept === "Customer Service") {
    employmentType = "Full-Time";
  }
  if (template) {
    employmentType = template.employmentType;
    provenance.type = "Suggested";
  }
  if (candidate?.type) {
    employmentType = candidate.type;
    provenance.type = "Imported";
  }
  if (manual.type && input.employmentType) {
    employmentType = input.employmentType;
    provenance.type = "Customized";
  }

  // 2. Work Model
  let workModel = "Hybrid";
  provenance.model = "Suggested";
  if (input.dept === "Operations" || input.dept === "R&D") workModel = "On-Site";
  if (input.dept === "Product Design") workModel = "Remote";
  if (template) {
    workModel = template.workModel;
  }
  if (candidate?.model) {
    workModel = candidate.model;
    provenance.model = "Imported";
  }
  if (manual.model && input.workModel) {
    workModel = input.workModel;
    provenance.model = "Customized";
  }

  // 3. Pay Structure lookup from live db_pay_structures
  let payStructure: PayStructure | null = null;
  if (manual.payStructureId && input.payStructureId) {
    payStructure = structures.find((s) => s.id === input.payStructureId) || null;
    provenance.payStructureId = "Customized";
  } else if (template?.payStructureId) {
    payStructure = structures.find((s) => s.id === template.payStructureId) || null;
    provenance.payStructureId = "Suggested";
  }
  if (!payStructure && input.dept) {
    payStructure =
      structures.find(
        (s) =>
          s.status === "Active" &&
          s.assignedDepartments?.some((d) => d.toLowerCase() === input.dept.toLowerCase())
      ) || null;
    if (payStructure) {
      provenance.payStructureId = "Suggested";
    }
  }
  if (!payStructure && employmentType === "Internship") {
    payStructure = structures.find((s) => s.id === "STRUC-004") || null;
    if (payStructure) provenance.payStructureId = "Suggested";
  }
  if (!payStructure) {
    provenance.payStructureId = "Missing Config";
    if (input.dept) {
      missingConfigs.push("payStructure");
    }
  }

  // 4. Reporting Manager from active directory & governance rank
  let reportingManager: { id: string; name: string; role: string; dept?: string; avatar?: string } | null = null;
  if (manual.reportingManagerId && input.reportingManagerId) {
    const found = employees.find((e) => e.id === input.reportingManagerId);
    if (found) {
      reportingManager = {
        id: found.id,
        name: found.name,
        role: found.role,
        dept: found.dept,
        avatar: found.avatar,
      };
      provenance.reportingManagerId = "Customized";
    }
  } else if (input.dept) {
    const deptManagers = employees.filter((e) => {
      if (e.status === "Archived" || e.status === "Cancelled" || e.status === "Draft") {
        return false;
      }
      const roleId = govMap[e.id]?.assignedRoleId || "employee";
      const isLead =
        roleId === "team_lead" ||
        roleId === "hr_manager" ||
        roleId === "finance_manager" ||
        roleId === "senior" ||
        roleId === "ceo" ||
        roleId === "cto";
      return isLead && e.dept.toLowerCase() === input.dept.toLowerCase();
    });
    const pick =
      deptManagers[0] ||
      employees.find((e) => govMap[e.id]?.assignedRoleId === "hr_manager") ||
      null;
    if (pick) {
      reportingManager = {
        id: pick.id,
        name: pick.name,
        role: pick.role,
        dept: pick.dept,
        avatar: pick.avatar,
      };
      provenance.reportingManagerId = "Suggested";
    }
  }

  // 5. Currency & Pay Frequency (never silently invent currency if missing)
  let currency = orgConfig.currency;
  if (candidate?.currency) {
    currency = candidate.currency;
    provenance.currency = "Imported";
  } else if (currency) {
    provenance.currency = "Suggested";
  } else {
    provenance.currency = "Missing Config";
    missingConfigs.push("currency");
  }

  const effectiveCurrency = currency || "USD";
  let payFrequency: "Monthly" | "Bi-Weekly" | "Hourly" =
    template?.payFrequency ||
    (employmentType === "Contract" ? "Bi-Weekly" : "Monthly");
  if (candidate?.payFrequency) {
    payFrequency = candidate.payFrequency;
    provenance.payFrequency = "Imported";
  } else if (manual.payFrequency && input.payFrequency) {
    payFrequency = input.payFrequency;
    provenance.payFrequency = "Customized";
  } else {
    provenance.payFrequency = "Suggested";
  }

  // 6. Salary resolution following strict precedence:
  // Manual Override > Accepted Recruitment Offer > Template/Role/Dept Band Mid
  const band = getSalaryBandForRole(input.role, employmentType, effectiveCurrency);
  let suggestedSalary: number | null = null;
  if (manual.salary && input.baseSalary !== undefined && input.baseSalary > 0) {
    suggestedSalary = input.baseSalary;
    provenance.salary = "Customized";
  } else if (candidate?.acceptedSalary && candidate.acceptedSalary > 0) {
    suggestedSalary = candidate.acceptedSalary;
    provenance.salary = "Imported";
  } else if (input.dept || input.role) {
    const structBase = payStructure?.earnings.find((e) => e.id === "comp-base")?.defaultAmount;
    suggestedSalary = structBase || band.mid;
    provenance.salary = "Suggested";
  }

  // 7. Allowances & Benefits derived from model, employment type, and template
  const isRemoteOrHybrid = workModel === "Remote" || workModel === "Hybrid";
  const isContractor = employmentType === "Contract" || employmentType === "Freelance";
  const allowanceTrans = template
    ? template.allowanceTrans
    : workModel !== "Remote" && !isContractor;
  const allowanceMeal = template ? template.allowanceMeal : !isContractor;
  const allowanceInternet = template
    ? template.allowanceInternet
    : isRemoteOrHybrid && !isContractor;

  const benefitHealth = template ? template.benefitHealth : !isContractor && employmentType !== "Internship";
  const benefitLife = template ? template.benefitLife : employmentType === "Full-Time";
  const benefitDevice = template ? template.benefitDevice : !isContractor;
  const benefitTraining = template ? template.benefitTraining : !isContractor;
  const benefitTuition = template ? template.benefitTuition : false;
  const benefitFitness = template ? template.benefitFitness : employmentType === "Full-Time";
  const benefitMental = template ? template.benefitMental : false;

  if (!orgConfig.emailDomain) {
    missingConfigs.push("emailDomain");
  }

  return {
    employmentType,
    workModel,
    payStructure,
    reportingManager,
    payFrequency,
    currency,
    suggestedSalary,
    salaryBand: band,
    allowanceTrans,
    allowanceMeal,
    allowanceInternet,
    benefitHealth,
    benefitLife,
    benefitDevice,
    benefitTraining,
    benefitTuition,
    benefitFitness,
    benefitMental,
    missingConfigs,
    provenance,
  };
}

export function suggestCompanyWorkEmail(
  fullName: string,
  emailDomain: string | null
): string {
  if (!fullName.trim() || !emailDomain) return "";
  const slug = fullName
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, "")
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .join(".");
  if (!slug) return "";
  return `${slug}@${emailDomain}`;
}
