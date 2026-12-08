import { describe, it, expect, beforeEach } from "vitest";
import {
  resolveOnboardingPresets,
  buildDefaultChecklist,
  getOperationalDateConfig,
  getDocumentPolicyForType,
  POLICY_BRIEFING_SECTIONS,
} from "../onboardingPresets";
import { calculateOnboardingCompensationBreakdown } from "../payrollResolver";
import {
  computeLifecycleFromOnboarding,
  waiveChecklistItem,
  getCalmOnboardingBadge,
  canAutoActivateEmployee,
  getProfileOnboardingPhase,
  type DocumentRecordMeta,
} from "../onboardingLifecycle";
import { evaluatePayStructureApplicability } from "../../components/onboarding/PayStructureSelector";
import {
  computeOnboardingReadiness,
  validateOnboardingSubmission,
  parseCsvText,
  sanitizeCsvCell,
  escapeCsvExportCell,
  redactSensitiveForLog,
} from "../onboardingValidation";
import {
  DEFAULT_FEATURE_FLAGS,
  getFeatureFlags,
  setDevFeatureFlag,
  resetDevFeatureFlags,
} from "../featureFlags";
import { initialEmployees, initialPayStructures, type Candidate } from "../db";

describe("Onboarding Engines & Security Guards", () => {
  beforeEach(() => {
    localStorage.clear();
  });

  it("enforces deterministic preset precedence (Manual Override > Accepted Offer > Template > Role > Dept > Default)", () => {
    const candidateOffer: Candidate = {
      id: "CAN-901",
      name: "Samira Vance",
      email: "samira.v@example.org",
      job: "Lead UI/UX Architect",
      subJob: "Product Design",
      dept: "Product Design",
      date: "10 Jun 2035",
      type: "Full-Time",
      model: "Remote",
      stage: 5,
      avatar: "",
      source: "LinkedIn",
      acceptedSalary: 4450,
      currency: "USD",
      payFrequency: "Monthly",
    };

    // Candidate offer beats Template default even when TPL-INTERN is applied
    const fromOffer = resolveOnboardingPresets({
      dept: "Product Design",
      role: "Lead UI/UX Architect",
      candidate: candidateOffer,
      templateId: "TPL-INTERN",
    });
    expect(fromOffer.suggestedSalary).toBe(4450);
    expect(fromOffer.provenance.salary).toBe("Imported");
    expect(fromOffer.employmentType).toBe("Full-Time");
    expect(fromOffer.workModel).toBe("Remote");

    // Explicit Manual HR Override beats Accepted Offer
    const fromManual = resolveOnboardingPresets({
      dept: "Product Design",
      role: "Lead UI/UX Architect",
      candidate: candidateOffer,
      templateId: "TPL-INTERN",
      employmentType: "Contract",
      workModel: "Hybrid",
      baseSalary: 5100,
      manualOverrides: {
        salary: true,
        type: true,
        model: true,
      },
    });
    expect(fromManual.suggestedSalary).toBe(5100);
    expect(fromManual.provenance.salary).toBe("Customized");
    expect(fromManual.employmentType).toBe("Contract");
    expect(fromManual.workModel).toBe("Hybrid");
  });

  it("prevents Active status whenever any required_before_activation requirement is unmet", () => {
    const opDates = getOperationalDateConfig();
    const checklist = buildDefaultChecklist({
      employmentType: "Full-Time",
      officeLocation: "Austin, TX",
      joinDateISO: opDates.operationalTodayISO,
      bankConfigured: true,
      workEmailProvided: true,
    });

    // Unverified local demo Gov ID must keep employee Scheduled & Restricted (Blocked)
    const selectedOnlyDocs: Record<string, DocumentRecordMeta> = {
      id: {
        slotId: "id",
        label: "Government ID / Work Eligibility",
        name: "passport_demo.pdf",
        size: "210 KB",
        state: "Selected Locally",
        tier: "required_before_activation",
        localDemoOnly: true,
        updatedAt: new Date().toISOString(),
        statutoryLocked: true,
      },
    };

    const blockedLifecycle = computeLifecycleFromOnboarding({
      joinDateISO: opDates.operationalTodayISO,
      operationalDateISO: opDates.operationalTodayISO,
      empActive: true,
      baseSalary: 3200,
      checklist,
      uploadedDocs: selectedOnlyDocs,
    });

    expect(blockedLifecycle.recordStatus).toBe("Scheduled");
    expect(blockedLifecycle.complianceReadiness).toBe("Restricted (Blocked)");
    expect(blockedLifecycle.accessReadiness).toBe("Paused — Verification Required");

    // Once Gov ID is explicitly verified, same join date <= operationalTodayISO can activate
    const verifiedDocs: Record<string, DocumentRecordMeta> = {
      id: {
        ...selectedOnlyDocs.id,
        state: "Verified",
        verifiedBy: "Olivia Mason",
      },
    };

    const readyLifecycle = computeLifecycleFromOnboarding({
      joinDateISO: opDates.operationalTodayISO,
      operationalDateISO: opDates.operationalTodayISO,
      empActive: true,
      baseSalary: 3200,
      checklist,
      uploadedDocs: verifiedDocs,
    });

    expect(readyLifecycle.recordStatus).toBe("Active");
    expect(readyLifecycle.complianceReadiness).toBe("Pending Requirements");
    expect(readyLifecycle.accessReadiness).toBe("Simulated Ready (Demo)");
    expect(
      canAutoActivateEmployee(
        {
          ...initialEmployees[0],
          joinDateISO: opDates.operationalTodayISO,
          lifecycle: readyLifecycle,
        },
        opDates.operationalTodayISO
      )
    ).toBe(true);

    const badge = getCalmOnboardingBadge({
      ...initialEmployees[0],
      status: blockedLifecycle.recordStatus,
      lifecycle: blockedLifecycle,
    });
    expect(badge.tone).toBe("blocked");
    expect(badge.primaryLabel).toBe("Scheduled");
  });

  it("blocks statutory waivers while allowing justified waivers for non-statutory items", () => {
    const checklist = buildDefaultChecklist({
      employmentType: "Full-Time",
      joinDateISO: "2035-06-01",
      bankConfigured: false,
      workEmailProvided: true,
    });

    // Statutory locked Gov ID cannot be waived
    const lockedRes = waiveChecklistItem(
      checklist,
      {},
      "chk-doc-id",
      "Will bring card on week two",
      "Olivia Mason"
    );
    expect(lockedRes.ok).toBe(false);
    expect(lockedRes.error).toMatch(/statutory/i);

    // Non-statutory item requires at least 5 characters reason
    const shortRes = waiveChecklistItem(
      checklist,
      {},
      "chk-ack-handbook",
      "ok",
      "Olivia Mason"
    );
    expect(shortRes.ok).toBe(false);

    // Valid waiver succeeds
    const validRes = waiveChecklistItem(
      checklist,
      {},
      "chk-ack-handbook",
      "Signed physical copy stored in HR cabinet",
      "Olivia Mason"
    );
    expect(validRes.ok).toBe(true);
    expect(validRes.checklist.find((c) => c.id === "chk-ack-handbook")?.waived).toBe(true);
  });

  it("computes dynamic required-field readiness for contractors without company email and interns with term end dates", () => {
    // Contractor without company email uses personal/contact email instead of workEmail
    const contractorReady = computeOnboardingReadiness({
      mode: "quick_add",
      fullName: "Devon Brooks",
      workEmail: "",
      contractorNoCompanyEmail: true,
      personalEmail: "devon@contractor-studio.com",
      department: "Operations",
      jobTitle: "Security Audit Contractor",
      employmentType: "Contract",
      workModel: "Remote",
      joinDateISO: "2035-07-01",
      currency: "USD",
      payFrequency: "Bi-Weekly",
      salaryAmount: "3400",
      employees: initialEmployees,
    });
    expect(contractorReady.totalRequiredCount).toBe(6);
    expect(contractorReady.isReadyToSubmit).toBe(true);
    expect(contractorReady.requiredFields.some((f) => f.key === "personalEmail" && f.filled)).toBe(
      true
    );

    // Intern in Full Setup includes Term End Date + Employee ID dynamically
    const internFull = computeOnboardingReadiness({
      mode: "full_setup",
      employeeId: "EMP-0999",
      fullName: "Maya Lin",
      workEmail: "maya.lin@teamhub.io",
      department: "Customer Service",
      jobTitle: "Customer Support Intern",
      employmentType: "Internship",
      workModel: "On-Site",
      joinDateISO: "2035-07-01",
      contractEndDateISO: "",
      currency: "USD",
      payFrequency: "Monthly",
      salaryAmount: "1000",
      employees: initialEmployees,
    });
    expect(internFull.totalRequiredCount).toBe(8);
    expect(internFull.remainingRequiredCount).toBe(1);
    expect(internFull.isReadyToSubmit).toBe(false);
  });

  it("blocks duplicate work emails and IDs while emitting non-blocking namesake and salary band warnings", () => {
    const existing = initialEmployees[0];
    const validation = validateOnboardingSubmission({
      mode: "full_setup",
      employeeId: existing.id,
      fullName: existing.name,
      workEmail: existing.email || "olivia.mason@company.com",
      department: existing.dept,
      jobTitle: existing.role,
      employmentType: "Full-Time",
      workModel: "Hybrid",
      joinDateISO: "2035-07-01",
      currency: "USD",
      payFrequency: "Monthly",
      salaryAmount: "8500",
      employees: initialEmployees,
    });

    expect(validation.errors.some((e) => e.field === "workEmail")).toBe(true);
    expect(validation.errors.some((e) => e.field === "employeeId")).toBe(true);
    expect(validation.warnings.some((w) => w.field === "fullName")).toBe(true);
    expect(validation.salaryBandStatus).toBe("Above Band (Authorized)");
  });

  it("neutralizes spreadsheet formula injection in CSV imports and error exports and redacts PII logs", () => {
    expect(sanitizeCsvCell("=cmd|'/C calc'!A0")).toBe("'=cmd|'/C calc'!A0");
    expect(sanitizeCsvCell("+SUM(A1:A2)")).toBe("'+SUM(A1:A2)");
    expect(sanitizeCsvCell("-1+1")).toBe("'-1+1");
    expect(sanitizeCsvCell("@HYPERLINK(\"evil\")")).toBe("'@HYPERLINK(\"evil\")");
    expect(escapeCsvExportCell("=2+2")).toBe("'=2+2");

    const parsed = parseCsvText("Name,Email\n=Evil Name,evil@example.com\nJane Doe,jane@teamhub.io");
    expect(parsed.headers).toEqual(["Name", "Email"]);
    expect(parsed.rows[0][0]).toBe("'=Evil Name");
    expect(parsed.rows[1][0]).toBe("Jane Doe");

    const redacted = redactSensitiveForLog({
      fullName: "Jordan Patel",
      workEmail: "jordan@teamhub.io",
      bankAccount: "9988776655",
      taxId: "TX-12345",
      salaryAmount: "4000",
      department: "R&D",
    });
    expect(redacted.workEmail).toBe("[REDACTED]");
    expect(redacted.bankAccount).toBe("[REDACTED]");
    expect(redacted.taxId).toBe("[REDACTED]");
    expect(redacted.department).toBe("R&D");
  });

  it("scopes early-preview flags while enabling standard batch and CSV workflows", () => {
    expect(DEFAULT_FEATURE_FLAGS.batchOnboarding).toBe(true);
    expect(DEFAULT_FEATURE_FLAGS.spreadsheetImport).toBe(true);
    expect(DEFAULT_FEATURE_FLAGS.selfServiceInvites).toBe(false);
    expect(getFeatureFlags().batchOnboarding).toBe(true);

    setDevFeatureFlag("batchOnboarding", false);
    expect(getFeatureFlags().batchOnboarding).toBe(false);
    expect(getFeatureFlags().spreadsheetImport).toBe(false);

    resetDevFeatureFlags();
    expect(getFeatureFlags().batchOnboarding).toBe(true);
  });

  it("distinguishes legacy employees from active, completed, and expired onboarding profiles", () => {
    const opDates = getOperationalDateConfig();
    const legacyEmployee = initialEmployees[0];
    expect(getProfileOnboardingPhase(legacyEmployee, opDates.operationalTodayISO)).toBe("none");

    const checklist = buildDefaultChecklist({
      employmentType: "Full-Time",
      joinDateISO: opDates.operationalTodayISO,
      bankConfigured: true,
      workEmailProvided: true,
    });
    const docs: Record<string, DocumentRecordMeta> = {
      id: {
        slotId: "id",
        label: "Government ID",
        name: "id.pdf",
        size: "120 KB",
        state: "Verified",
        tier: "required_before_activation",
        localDemoOnly: true,
        updatedAt: new Date().toISOString(),
        expiresAt: "2030-01-01",
      },
    };
    const expiredEmp = {
      ...legacyEmployee,
      onboardingSource: "full_setup" as const,
      onboardingChecklist: checklist.map((c) => ({ ...c, completed: true })),
      uploadedDocs: docs,
    };
    expect(getProfileOnboardingPhase(expiredEmp, opDates.operationalTodayISO)).toBe(
      "compliance_alert"
    );
  });

  it("evaluates pay structure applicability across employment types and departments", () => {
    const internStruct = initialPayStructures.find((s) => s.id === "STRUC-004")!;
    const stdStruct = initialPayStructures[0];

    expect(
      evaluatePayStructureApplicability(internStruct, "Engineering", "Internship").level
    ).toBe("recommended");
    expect(
      evaluatePayStructureApplicability(internStruct, "Engineering", "Full-Time").level
    ).toBe("incompatible");
    expect(
      evaluatePayStructureApplicability(stdStruct, "Operations", "Full-Time").level
    ).not.toBe("incompatible");
  });

  it("reconciles structure allowances with onboarding stipends without double-counting and separates non-cash benefits", () => {
    const stdStruct = initialPayStructures[0];
    const structTrans =
      stdStruct.earnings.find((e) => e.id === "comp-trans")?.defaultAmount ?? 0;
    const otherStructAllowances = stdStruct.earnings
      .filter((e) => e.id !== "comp-base")
      .reduce((sum, e) => {
        if (e.type === "percentage") return sum + Math.round((2800 * (e.percentage || 0)) / 100);
        return sum + (e.defaultAmount || 0);
      }, 0);

    const breakdown = calculateOnboardingCompensationBreakdown({
      employee: { id: "EMP-TEST", role: "Operations Specialist", dept: "Operations" },
      structure: stdStruct,
      currency: "USD",
      payFrequency: "Monthly",
      enteredBaseSalary: 2800,
      allowanceTrans: true, // already in structure -> must not duplicate $120 on top of structure transport
      allowanceMeal: true,
      allowanceInternet: true,
      benefitHealth: true,
      benefitLife: true,
    });

    const transLines = breakdown.allowanceLines.filter((a) =>
      a.label.toLowerCase().includes("transport")
    );
    expect(transLines.length).toBe(1);
    expect(transLines[0].amount).toBe(structTrans);
    expect(breakdown.skippedDuplicateNotes.length).toBe(1);
    expect(breakdown.totalStructureAllowances).toBe(otherStructAllowances);
    expect(breakdown.totalCashStipends).toBe(110 + 70);
    expect(breakdown.grossMonthlyCashEarnings).toBe(
      2800 + otherStructAllowances + 110 + 70
    );
    // Benefits must never inflate gross cash or net pay
    expect(breakdown.totalNonCashBenefitsValue).toBe(120 + 40);
    expect(breakdown.estimatedMonthlyNetPay).toBeLessThan(
      breakdown.grossMonthlyCashEarnings
    );
    expect(breakdown.estimatedMonthlyNetPay).toBe(
      breakdown.grossMonthlyCashEarnings - breakdown.totalDeductions
    );

    const hourlyBreakdown = calculateOnboardingCompensationBreakdown({
      employee: { id: "EMP-H", role: "Support", dept: "Operations" },
      structure: undefined,
      currency: "USD",
      payFrequency: "Hourly",
      enteredBaseSalary: 25,
    });
    expect(hourlyBreakdown.monthlyEquivalentBase).toBe(4000);
  });

  it("provides plain-language whyNeeded explanations on document policy slots and briefing sections", () => {
    const docs = getDocumentPolicyForType("Full-Time", "Austin, TX");
    expect(docs.length).toBeGreaterThan(0);
    expect(docs.every((d) => Boolean(d.whyNeeded && d.whyNeeded.trim().length > 10))).toBe(true);
    expect(POLICY_BRIEFING_SECTIONS.length).toBe(3);
  });

  it("resolves Operations STRUC-003 USD 2,800 + Transport + Meal without USD 1,920 inflation or double-counting", () => {
    const opsStruct = initialPayStructures.find((s) => s.id === "STRUC-003")!;
    expect(opsStruct).toBeTruthy();

    const breakdown = calculateOnboardingCompensationBreakdown({
      employee: { id: "EMP-OPS", role: "Field Operations Specialist", dept: "Operations" },
      structure: opsStruct,
      currency: "USD",
      payFrequency: "Monthly",
      enteredBaseSalary: 2800,
      allowanceTrans: true,
      allowanceMeal: true,
      allowanceInternet: false,
      benefitHealth: true,
    });

    // STRUC-003 fixed components: House Rent $220 + Site/Transport Allowance $100
    // + Meal Stipend $110 = $430 total cash allowances (no hidden $1,920 percentage allowance)
    expect(breakdown.totalStructureAllowances).toBe(320);
    expect(breakdown.totalCashStipends).toBe(110);
    expect(breakdown.totalCashAllowances).toBe(430);
    expect(breakdown.grossMonthlyCashEarnings).toBe(3230);
    expect(breakdown.skippedDuplicateNotes.length).toBe(1);
    expect(breakdown.totalNonCashBenefitsValue).toBe(120);
    expect(breakdown.estimatedMonthlyNetPay).toBe(
      breakdown.grossMonthlyCashEarnings - breakdown.totalDeductions
    );
  });

  it("enforces work-model & employment-type eligibility and reports empty deduction rules honestly", async () => {
    const {
      getAllowanceEligibility,
      getBenefitEligibility,
      getSalaryBandForRole,
    } = await import("../onboardingPresets");

    expect(
      getAllowanceEligibility("allowanceInternet", {
        workModel: "On-Site",
        employmentType: "Full-Time",
      }).eligible
    ).toBe(false);
    expect(
      getAllowanceEligibility("allowanceTrans", {
        workModel: "Remote",
        employmentType: "Full-Time",
      }).eligible
    ).toBe(false);
    expect(
      getAllowanceEligibility("allowanceMeal", {
        workModel: "Hybrid",
        employmentType: "Contract",
      }).eligible
    ).toBe(false);

    expect(
      getBenefitEligibility("benefitHealth", { employmentType: "Internship" }).eligible
    ).toBe(false);
    expect(
      getBenefitEligibility("benefitDevice", { employmentType: "Internship" }).eligible
    ).toBe(true);
    expect(
      getBenefitEligibility("benefitDevice", { employmentType: "Contract" }).eligible
    ).toBe(false);

    expect(getSalaryBandForRole("Product Designer", "Full-Time", "EUR").bandConfigured).toBe(
      false
    );
    expect(getSalaryBandForRole("", "Full-Time", "USD").bandConfigured).toBe(false);

    const noDeductionStruct = {
      ...initialPayStructures[0],
      deductions: [],
    };
    const breakdown = calculateOnboardingCompensationBreakdown({
      employee: { id: "EMP-ND", role: "Designer", dept: "Product Design" },
      structure: noDeductionStruct,
      currency: "USD",
      payFrequency: "Monthly",
      enteredBaseSalary: 3000,
    });
    expect(breakdown.hasConfiguredDeductions).toBe(false);
    expect(breakdown.totalDeductions).toBe(0);
    expect(breakdown.deductionEstimateMessage).toMatch(/unavailable|no deductions/i);
  });

  it("ignores unresolved optional supporting items when determining completed onboarding phase", () => {
    const opDates = getOperationalDateConfig();
    const baseChecklist = buildDefaultChecklist({
      employmentType: "Full-Time",
      joinDateISO: opDates.operationalTodayISO,
      bankConfigured: true,
      workEmailProvided: true,
    }).map((c) => ({ ...c, completed: true }));

    const withUnresolvedOptional = [
      ...baseChecklist,
      {
        id: "chk-doc-cv",
        label: "CV & Credentials",
        category: "compliance" as const,
        tier: "optional" as const,
        completed: false,
        docSlotId: "cv",
      },
    ];

    const docs: Record<string, DocumentRecordMeta> = {
      id: {
        slotId: "id",
        label: "Government ID",
        name: "id.pdf",
        size: "120 KB",
        state: "Verified",
        tier: "required_before_activation",
        localDemoOnly: true,
        updatedAt: new Date().toISOString(),
      },
      contract: {
        slotId: "contract",
        label: "Employment Contract",
        name: "contract.pdf",
        size: "180 KB",
        state: "Verified",
        tier: "due_within_window",
        localDemoOnly: true,
        updatedAt: new Date().toISOString(),
      },
    };

    const lc = computeLifecycleFromOnboarding({
      joinDateISO: opDates.operationalTodayISO,
      operationalDateISO: opDates.operationalTodayISO,
      empActive: true,
      baseSalary: 3500,
      bankMissingHold: false,
      checklist: withUnresolvedOptional,
      uploadedDocs: docs,
    });

    expect(lc.onboardingStatus).toBe("Completed");
    expect(
      getProfileOnboardingPhase(
        {
          ...initialEmployees[0],
          onboardingSource: "full_setup",
          bankAccount: "•••• 1234",
          onboardingChecklist: withUnresolvedOptional,
          uploadedDocs: docs,
          lifecycle: lc,
        },
        opDates.operationalTodayISO
      )
    ).toBe("completed");
  });
});

