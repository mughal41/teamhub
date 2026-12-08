import { describe, it, expect, beforeEach } from "vitest";
import { renderHook, act } from "@testing-library/react";
import {
  useOnboardingForm,
  DRAFTS_STORAGE_KEY,
  listOnboardingDrafts,
} from "../useOnboardingForm";
import { useBatchOnboarding } from "../../components/onboarding/batch/useBatchOnboarding";
import {
  getCollection,
  saveCollection,
  initialEmployees,
  initialCandidates,
  type Candidate,
  type Employee,
  type EmployeeCompensationOverride,
} from "../../lib/db";

describe("useOnboardingForm & useBatchOnboarding Integration", () => {
  beforeEach(() => {
    localStorage.clear();
    saveCollection("db_employees", initialEmployees);
    saveCollection("db_candidates", initialCandidates);
  });

  it("strips sensitive bank and tax fields from auto-saved drafts and recovers cleanly", async () => {
    const { result } = renderHook(() =>
      useOnboardingForm({
        ownerUserId: "hr_manager",
        actorName: "Olivia Mason",
        actorRole: "HR Manager",
      })
    );

    act(() => {
      result.current.setMode("full_setup");
      result.current.updateField("fullName", "Avery Quinn");
      result.current.updateField("workEmail", "avery.quinn@teamhub.io");
      result.current.updateField("bankName", "Chase Bank");
      result.current.updateField("bankAccount", "123456789012");
      result.current.updateField("taxId", "99-8877665");
    });

    await act(async () => {
      await new Promise((r) => setTimeout(r, 700));
    });

    const rawSaved = localStorage.getItem(DRAFTS_STORAGE_KEY) || "";
    expect(rawSaved).toContain("Avery Quinn");
    expect(rawSaved).not.toContain("123456789012");
    expect(rawSaved).not.toContain("Chase Bank");
    expect(rawSaved).not.toContain("99-8877665");

    const drafts = listOnboardingDrafts("hr_manager");
    expect(drafts.length).toBe(1);
    expect(drafts[0].strippedSensitiveNotice).toBe(true);
    expect(drafts[0].data.bankAccountLast4).toBe("9012");
  });

  it("preserves hidden Full Setup details when switching Full -> Quick and parks continuation draft on exclude", async () => {
    const { result } = renderHook(() =>
      useOnboardingForm({
        ownerUserId: "hr_manager",
        actorName: "Olivia Mason",
        actorRole: "HR Manager",
      })
    );

    act(() => {
      result.current.setMode("full_setup");
      result.current.updateField("fullName", "Jordan Vega");
      result.current.updateField("workEmail", "jordan.vega@teamhub.io");
      result.current.updateField("department", "Product Design");
      result.current.updateField("jobTitle", "Product Designer");
      result.current.updateField("salaryAmount", "3400", "salary");
      result.current.updateField("emergencyName", "Clara Vega");
      result.current.updateField("emergencyPhone", "555-391-4400");
    });

    act(() => {
      result.current.setMode("quick_add");
    });

    expect(result.current.hiddenRetainedGroups.some((g) => g.key === "profile")).toBe(true);

    act(() => {
      result.current.setIncludeHiddenExtended(false);
    });

    let submitRes: any;
    await act(async () => {
      submitRes = await result.current.submitOnboarding();
    });

    expect(submitRes.ok).toBe(true);
    expect(submitRes.result.employee.emergencyName).toBeUndefined();
    expect(submitRes.result.employee.parkedContinuationDraftId).toBeTruthy();

    // Continuation draft still retains the parked extended field for resuming later
    const draftsAfter = listOnboardingDrafts("hr_manager");
    const parked = draftsAfter.find(
      (d) => d.draftId === submitRes.result.employee.parkedContinuationDraftId
    );
    expect(parked).toBeTruthy();
    expect(parked?.data.emergencyName).toBe("Clara Vega");
  });

  it("imports a hired candidate with undo support and atomically links onboardedEmployeeId on submit", async () => {
    const hired = initialCandidates.find((c) => c.stage === 5)!;
    const { result } = renderHook(() =>
      useOnboardingForm({
        ownerUserId: "hr_manager",
        actorName: "Olivia Mason",
        actorRole: "HR Manager",
      })
    );

    act(() => {
      result.current.applyCandidateImport(hired);
    });

    expect(result.current.fields.fullName).toBe(hired.name);
    expect(result.current.canUndoImport).toBe(true);

    act(() => {
      result.current.undoCandidateImport();
    });
    expect(result.current.fields.fullName).toBe("");
    expect(result.current.selectedCandidate).toBeNull();

    // Re-import and submit with Full Setup bank details to verify masking
    act(() => {
      result.current.applyCandidateImport(hired);
    });
    act(() => {
      result.current.setMode("full_setup");
      result.current.updateField("bankAccount", "4455667788");
      result.current.updateField("taxId", "TX-991122");
    });

    let commitRes: any;
    await act(async () => {
      commitRes = await result.current.submitOnboarding();
    });

    expect(commitRes.ok).toBe(true);
    expect(commitRes.result.employee.bankAccount).toBe("•••• 7788");
    expect(commitRes.result.employee.taxId).toBe("•••••••");

    const updatedEmployees = getCollection<Employee[]>("db_employees", []);
    expect(updatedEmployees.some((e) => e.id === commitRes.result.employee.id)).toBe(true);

    const updatedOverrides = getCollection<EmployeeCompensationOverride[]>("db_comp_overrides", []);
    expect(updatedOverrides.some((o) => o.employeeId === commitRes.result.employee.id)).toBe(true);

    const updatedCandidates = getCollection<Candidate[]>("db_candidates", []);
    const linked = updatedCandidates.find((c) => c.id === hired.id);
    expect(linked?.onboardedEmployeeId).toBe(commitRes.result.employee.id);
  });

  it("commits ready batch rows partially while keeping invalid rows for retry without duplicating", async () => {
    const { result } = renderHook(() =>
      useBatchOnboarding({
        actorName: "Olivia Mason",
        actorRole: "HR Manager",
      })
    );

    const row1Id = result.current.rows[0].rowId;

    act(() => {
      result.current.updateRowField(row1Id, "fullName", "Nadia Sterling");
      result.current.updateRowField(row1Id, "workEmail", "nadia.sterling@teamhub.io");
      result.current.updateRowField(row1Id, "jobTitle", "Operations Specialist");
      result.current.updateRowField(row1Id, "salaryAmount", "3100", "salary");
      result.current.addRow({
        fullName: "Broken Row",
        workEmail: "not-an-email",
        jobTitle: "HR Generalist",
        salaryAmount: "2800",
      });
    });

    expect(result.current.readyCount).toBe(1);
    expect(result.current.attentionCount).toBe(1);

    let summary: any;
    await act(async () => {
      summary = await result.current.commitBatch("ready_only");
    });

    expect(summary.succeeded.length).toBe(1);
    expect(summary.failed.length).toBe(0);
    // Remaining workspace still holds only the invalid row
    expect(result.current.rows.length).toBe(1);
    expect(result.current.rows[0].fullName).toBe("Broken Row");

    // Re-running ready_only does not duplicate Nadia
    const employeesAfter = getCollection<Employee[]>("db_employees", []);
    expect(employeesAfter.filter((e) => e.email === "nadia.sterling@teamhub.io").length).toBe(1);
  });

  it("supports 4-stage document defer/waive, bank verification timestamp, and batch shared config undo", async () => {
    const { result } = renderHook(() =>
      useOnboardingForm({
        ownerUserId: "hr_manager",
        actorName: "Olivia Mason",
        actorRole: "HR Manager",
      })
    );

    act(() => {
      result.current.setMode("full_setup");
      result.current.updateField("fullName", "Samira Vance");
      result.current.updateField("workEmail", "samira.vance@teamhub.io");
      result.current.updateField("jobTitle", "Product Designer");
      result.current.updateField("salaryAmount", "3800", "salary");
      result.current.updateField("bankName", "Mercury Bank");
      result.current.updateField("bankAccount", "5544332211");
      result.current.deferLocalDocument("tax");
      result.current.waiveLocalDocument("signed_offer", "Signed offer attached in ATS");
      // Statutory locked slot ("id") must refuse waiver
      result.current.waiveLocalDocument("id", "Attempted waiver on ID");
    });

    expect(result.current.fields.uploadedDocs.tax?.state).toBe("Completed Later");
    expect(result.current.fields.uploadedDocs.signed_offer?.state).toBe("Waived");
    expect(result.current.fields.uploadedDocs.id?.state).not.toBe("Waived");

    let submitRes: any;
    await act(async () => {
      submitRes = await result.current.submitOnboarding();
    });
    expect(submitRes.ok).toBe(true);
    expect(submitRes.result.employee.payrollBankVerifiedAt).toBeTruthy();

    // Batch named drafts + shared config apply & undo
    const { result: batchHook } = renderHook(() =>
      useBatchOnboarding({
        actorName: "Olivia Mason",
        actorRole: "HR Manager",
      })
    );

    act(() => {
      batchHook.current.renameBatch("Q3 Design Cohort");
      batchHook.current.updateRowField(
        batchHook.current.rows[0].rowId,
        "fullName",
        "Elena Vance"
      );
      batchHook.current.applySharedConfig({
        scope: "all",
        workModel: "Remote",
      });
    });

    expect(batchHook.current.batchName).toBe("Q3 Design Cohort");
    expect(batchHook.current.rows[0].workModel).toBe("Remote");
    expect(batchHook.current.canUndoSharedConfig).toBe(true);

    act(() => {
      batchHook.current.undoLastSharedConfig();
    });
    expect(batchHook.current.canUndoSharedConfig).toBe(false);
  });

  it("tracks Stage 3 reviewed_with_outstanding accurately, jumps to doc slots, and stores non-cash benefits separately", async () => {
    const { result } = renderHook(() =>
      useOnboardingForm({
        ownerUserId: "hr_manager",
        actorName: "Olivia Mason",
        actorRole: "HR Manager",
      })
    );

    act(() => {
      result.current.setMode("full_setup");
      result.current.updateField("fullName", "Liam Mercer");
      result.current.updateField("workEmail", "liam.mercer@teamhub.io");
      result.current.updateField("jobTitle", "Operations Lead");
      result.current.updateField("salaryAmount", "3000", "salary");
      result.current.updateField("allowanceTrans", true);
      result.current.updateField("benefitHealth", true);
      result.current.setFullSetupPart(3);
    });

    // Leaving Stage 3 without completing mandatory items must mark it reviewed_with_outstanding, NOT completed
    act(() => {
      result.current.setFullSetupPart(4);
    });
    expect(result.current.stageStatus[3]).toBe("reviewed_with_outstanding");

    act(() => {
      result.current.jumpToDocSlot("id");
    });
    expect(result.current.fullSetupPart).toBe(3);
    expect(result.current.focusedDocSlotId).toBe("id");

    let res: any;
    await act(async () => {
      res = await result.current.submitOnboarding();
    });
    expect(res.ok).toBe(true);

    const payrollRecord = getCollection<{
      salary: string;
      allowances: { label: string; amount: number }[];
      benefits: { label: string; amount: number }[];
    }>(`db_employee_payroll_${res.result.employee.id}`, {
      salary: "0",
      allowances: [],
      benefits: [],
    });
    expect(payrollRecord.benefits.some((b) => b.label.includes("Health Insurance"))).toBe(true);
    // Benefits must not appear inside cash allowances
    expect(payrollRecord.allowances.some((a) => a.label.includes("Health Insurance"))).toBe(false);
  });

  it("enforces On-Site/Contract perk eligibility and normalizes hourly compensation to monthly payroll base", async () => {
    const { result } = renderHook(() =>
      useOnboardingForm({
        ownerUserId: "hr_manager",
        actorName: "Olivia Mason",
        actorRole: "HR Manager",
      })
    );

    act(() => {
      result.current.setMode("full_setup");
      result.current.updateField("fullName", "Carlos Rivera");
      result.current.updateField("workEmail", "carlos.rivera@teamhub.io");
      result.current.updateField("department", "Operations");
      result.current.updateField("jobTitle", "Site Supervisor");
      result.current.updateField("workModel", "On-Site", "model");
      result.current.toggleAllPerks(true);
    });

    // On-Site hires must never get Internet stipend enabled even after Select All Eligible
    expect(result.current.fields.allowanceInternet).toBe(false);
    expect(result.current.fields.allowanceTrans).toBe(true);
    expect(result.current.fields.allowanceMeal).toBe(true);

    act(() => {
      result.current.updateField("payFrequency", "Hourly", "payFrequency");
      result.current.updateField("salaryAmount", "25", "salary");
    });

    let commitRes: any;
    await act(async () => {
      commitRes = await result.current.submitOnboarding();
    });
    expect(commitRes.ok).toBe(true);

    const empId = commitRes.result.employee.id;
    const overrides = getCollection<EmployeeCompensationOverride[]>("db_comp_overrides", []);
    const empOverride = overrides.find((o) => o.employeeId === empId);
    expect(empOverride?.baseSalaryOverride).toBe(4000);

    const payrollRecord = getCollection<{ salary: string }>(
      `db_employee_payroll_${empId}`,
      { salary: "0" }
    );
    expect(payrollRecord.salary).toBe("4,000");
  });
});

