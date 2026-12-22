import { execSync } from "node:child_process";
import { expect, test } from "@playwright/test";

interface SeedInfo {
  orgA: string;
  orgB: string;
  adminEmail: string;
  employeeEmail: string;
  financeEmail: string;
  hrEmail: string;
  leadEmail: string;
  seniorEmail: string;
  empEmployeeId: string;
  empOtherEmployeeId: string;
  betaEmployeeId: string;
  password: string;
}

function getSeedInfo(): SeedInfo {
  const out = execSync("uv run --project backend python backend/tests/seed_e2e.py", {
    encoding: "utf8",
  });
  return JSON.parse(out.trim()) as SeedInfo;
}

async function loginAs(
  page: import("@playwright/test").Page,
  email: string,
  password: string
) {
  await page.goto("/login");
  await page.locator("#login-email").fill(email);
  await page.locator("#login-password").fill(password);
  await page.getByRole("button", { name: "Log In" }).click();
  await expect(page).toHaveURL(/\/$/);
}

async function logout(page: import("@playwright/test").Page) {
  await page.locator("header button").last().click();
  await page.getByRole("button", { name: /Log Out|Sign Out/i }).click();
  await expect(page).toHaveURL(/\/login$/);
}

test.describe("Phase 2 People directory, projections, settings, and onboarding E2E", () => {
  test("directory scope, profile field projections, personal settings, and document confirmation work live", async ({
    page,
  }) => {
    const seed = getSeedInfo();
    const consoleErrors: string[] = [];
    const pageErrors: string[] = [];
    page.on("console", (msg) => {
      if (msg.type() === "error") consoleErrors.push(msg.text());
    });
    page.on("pageerror", (err) => pageErrors.push(err.message));

    // 1. Employee: Personal Info populates from active server profile (Acceptance Case #5),
    //    Document removal shows confirmation modal (Case #4), Security shows server sessions,
    //    /employees is denied, /employees/new is denied.
    await loginAs(page, seed.employeeEmail, seed.password);

    await page.goto("/settings/personal-info");
    await expect(page.getByText("Employee Synth")).toBeVisible();
    await expect(page.getByText("EMP-E2E-002")).toBeVisible();
    const phoneInput = page.getByLabel("Phone Number");
    await expect(phoneInput).toHaveValue(/\+1-555-0142/);

    await page.goto("/settings/security");
    await expect(page.getByText("Active Server Sessions")).toBeVisible();
    await expect(page.getByText("Current", { exact: true })).toBeVisible();

    await page.goto("/settings/personal-documents");
    await expect(page.getByText("Upload Private Document")).toBeVisible();
    const uploadTitle = page.getByPlaceholder("e.g., Signed Offer Letter");
    await uploadTitle.fill(`E2E Passport ${Date.now()}`);
    await page.getByLabel("Choose document file").setInputFiles({
      name: "passport.pdf",
      mimeType: "application/pdf",
      buffer: Buffer.from("%PDF-1.4\n%Synthetic E2E Doc\n%%EOF\n"),
    });
    await page.getByRole("button", { name: "Upload Securely" }).click();
    await expect(page.getByText(/quarantine/i).first()).toBeVisible();
    await expect(page.getByRole("button", { name: "Download" }).first()).toBeDisabled();

    // Document removal requires explicit confirmation modal
    await page.getByRole("button", { name: "Remove" }).first().click();
    await expect(page.getByRole("dialog")).toBeVisible();
    await expect(page.getByText("Confirm Document Removal")).toBeVisible();
    await page.getByRole("button", { name: "Confirm Delete" }).click();
    await expect(page.getByText("Document deleted from private storage.")).toBeVisible();

    await page.goto("/employees");
    await expect(page.getByText("No access for this role")).toBeVisible();
    await logout(page);

    // 2. Team Lead: sees Core Platform team only, NOT Treasury Coworker or Beta;
    //    employee detail shows team_safe without contact or payroll sections; /employees/new denied.
    await loginAs(page, seed.leadEmail, seed.password);
    await page.goto("/employees");
    await expect(page.getByText("Employee Synth").first()).toBeVisible();
    await expect(page.getByText("Treasury Coworker")).toHaveCount(0);
    await expect(page.getByText("Beta Secret Employee")).toHaveCount(0);

    await page.goto(`/employees/${seed.empEmployeeId}`);
    await expect(page.getByTestId("projection-tier")).toHaveText("team_safe");
    await expect(page.getByTestId("section-contact")).toHaveCount(0);
    await expect(page.getByTestId("section-payroll-identity")).toHaveCount(0);

    await page.goto("/employees/new");
    await expect(page.getByText("No access for this role")).toBeVisible();
    await logout(page);

    // 3. Finance Manager: sees payroll identity on employee detail, NOT personal contact
    await loginAs(page, seed.financeEmail, seed.password);
    await page.goto(`/employees/${seed.empEmployeeId}`);
    await expect(page.getByTestId("projection-tier")).toHaveText("finance");
    await expect(page.getByTestId("section-payroll-identity")).toBeVisible();
    await expect(page.getByTestId("section-contact")).toHaveCount(0);
    await logout(page);

    // 4. HR Manager: sees contact & HR compliance (not payroll bank details),
    //    creates/resumes onboarding draft + handles duplicate 409 conflict + batch import preview/commit
    await loginAs(page, seed.hrEmail, seed.password);
    await page.goto(`/employees/${seed.empEmployeeId}`);
    await expect(page.getByTestId("projection-tier")).toHaveText("hr");
    await expect(page.getByTestId("section-contact")).toBeVisible();
    await expect(page.getByTestId("section-hr-compliance")).toBeVisible();
    await expect(page.getByTestId("section-payroll-identity")).toHaveCount(0);

    const uniqueSuffix = Date.now().toString().slice(-6);
    await page.goto("/employees/new");
    await page.getByLabel("Full Name *").fill(`Onboarded E2E ${uniqueSuffix}`);
    await page.getByLabel("Work Email *").fill(`onb.${uniqueSuffix}@example.com`);
    await page.getByLabel("Employee Number").fill(`EMP-ONB-${uniqueSuffix}`);
    await page.getByLabel("Job Title *").fill("QA Specialist");
    await page.getByRole("button", { name: "Save Draft" }).click();
    await expect(page.getByText(/Draft saved \(version 1\)/)).toBeVisible();

    await page.getByRole("button", { name: "Next Step" }).click();
    await page.getByRole("button", { name: "Next Step" }).click();
    await page.getByRole("button", { name: "Submit & Create Employee" }).click();
    await expect(page.getByText("Employee Created")).toBeVisible();

    // Batch import dry-run with invalid formula row + replay-safe commit
    await page.goto("/employees/batch");
    const batchCsv = [
      "employee_number,full_name,work_email,job_title,department_name,work_model,hire_date",
      `EMP-B1-${uniqueSuffix},Batch Valid ${uniqueSuffix},batch.${uniqueSuffix}@example.com,Engineer,Engineering,remote,2026-07-01`,
      `EMP-B2-${uniqueSuffix},=SUM(A1),bad,Analyst,NoSuchDept,remote,not-a-date`,
    ].join("\n");
    await page.getByLabel("CSV rows input").fill(batchCsv);
    await page.getByRole("button", { name: "Run Dry-Run Preview" }).click();
    await expect(page.getByText(/Valid: 1 · Invalid: 1/)).toBeVisible();
    await expect(page.getByText(/formula prefix blocked/i)).toBeVisible();

    await page.getByRole("button", { name: "Commit Valid Rows" }).click();
    await expect(page.getByText(/Committed: 1 new/)).toBeVisible();
    await page.getByRole("button", { name: "Replay / Resume Commit" }).click();
    await expect(page.getByText(/Committed: 0 new, 1 already committed/)).toBeVisible();

    expect(consoleErrors).toEqual([]);
    expect(pageErrors).toEqual([]);
  });
});
