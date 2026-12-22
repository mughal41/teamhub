import { execSync } from "node:child_process";
import { expect, test } from "@playwright/test";

interface SeedInfo {
  adminEmail: string;
  employeeEmail: string;
  financeEmail: string;
  hrEmail: string;
  leadEmail: string;
  seniorEmail: string;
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

test.describe("Phase 4 Hiring & Performance Reviews E2E (Original UI)", () => {
  test("recruitment to onboarding conversion, candidate importer, and scoped performance reviews work end-to-end", async ({
    page,
  }) => {
    test.setTimeout(120_000);
    const seed = getSeedInfo();
    const consoleErrors: string[] = [];
    const pageErrors: string[] = [];
    page.on("console", (msg) => {
      if (msg.type() === "error") consoleErrors.push(msg.text());
    });
    page.on("pageerror", (err) => pageErrors.push(err.message));

    const uniqueSchedTitle = `E2E Interview Panel ${Date.now()}`;
    const uniqueEmpNum = `EMP-H${String(Date.now()).slice(-5)}`;

    // 1. HR Manager: /recruitment pipeline, stage transition, interview schedule & candidate conversion
    await loginAs(page, seed.hrEmail, seed.password);
    await page.goto("/recruitment");
    await expect(page.getByText("Platform Backend Engineer").first()).toBeVisible();
    await expect(page.locator("table").getByText("Amina Patel")).toBeVisible();
    await expect(page.locator("table").getByText("Lukas Weber")).toBeVisible();
    await expect(page.getByText("Technical Architecture Panel").first()).toBeVisible();

    // Open Candidate Importer inside /employees/batch first while Lukas Weber is hired & unconverted
    await page.goto("/employees/batch");
    await page.getByRole("button", { name: /Import Candidates/i }).click();
    await expect(page.getByRole("dialog")).toBeVisible();
    await expect(page.getByRole("dialog").getByText("Lukas Weber")).toBeVisible();
    await page.getByRole("button", { name: "Close candidate importer" }).click();

    // Back to /recruitment -> inspect Amina Patel, advance stage, schedule interview
    await page.goto("/recruitment");
    await page.locator("table").getByText("Amina Patel").click();
    await expect(page.getByText("Recruitment Stage")).toBeVisible();
    await page.getByRole("dialog").getByRole("button", { name: "4", exact: true }).click();
    await page.getByRole("dialog").getByRole("button", { name: "Schedule Interview", exact: true }).click();

    await page.getByPlaceholder("e.g. Technical Assessment").fill(uniqueSchedTitle);
    await page.getByRole("button", { name: "Save Schedule", exact: true }).click();
    await expect(page.getByText(uniqueSchedTitle).first()).toBeVisible();

    // Convert Lukas Weber (stage 5 Hired) -> /employees/new?candidateId=...
    const weberRow = page.locator("table tr", { hasText: "Lukas Weber" });
    await weberRow.getByRole("button", { name: /Onboard/i }).click();
    await expect(page).toHaveURL(/\/employees\/new\?candidateId=/);
    await expect(page.getByPlaceholder("Jordan Lee")).toHaveValue("Lukas Weber");
    await page.getByPlaceholder("EMP-2001").fill(uniqueEmpNum);
    await page.getByRole("button", { name: "3. Review & Submit" }).click();
    await page.getByRole("button", { name: "Submit & Create Employee" }).click();
    await expect(page.getByRole("heading", { name: "Employee Created" })).toBeVisible();

    // Confirm /recruitment reflects onboarded employee link for Lukas Weber and opens live profile
    await page.goto("/recruitment");
    const weberAfter = page.locator("table tr", { hasText: "Lukas Weber" });
    await expect(weberAfter).toBeVisible();
    await expect(weberAfter.getByRole("button", { name: /^Onboard$/i })).toHaveCount(0);
    await weberAfter.getByRole("button").click();
    await expect(page).toHaveURL(/\/employees\/[0-9a-f-]{36}$/);
    await expect(page.getByText(uniqueEmpNum).first()).toBeVisible();

    // 2. Team Lead: /performance scoped to Core Platform team only (sees Employee Synth, NOT Treasury Coworker)
    await logout(page);
    await loginAs(page, seed.leadEmail, seed.password);
    await page.goto("/performance");
    await expect(page.locator("table").getByText("Employee Synth")).toBeVisible();
    await expect(page.getByText("Treasury Coworker")).toHaveCount(0);

    // Team Lead opens Employee Synth review workflow and saves draft
    await page.locator("table tr", { hasText: "Employee Synth" }).click();
    await page.getByRole("button", { name: /Start New Review/i }).click();
    await page.getByRole("button", { name: "Confirm & Start Review" }).click();
    await expect(page.locator("#review-workflow-workspace")).toBeVisible();
    await page.getByRole("button", { name: "Save Draft", exact: true }).click();
    await expect(page.getByText(/Draft saved to performance review workspace/i)).toBeVisible();

    // 3. HR Manager: /performance -> sees org-wide employees and publishes Q3 active appraisal for Employee Synth
    await logout(page);
    await loginAs(page, seed.hrEmail, seed.password);
    await page.goto("/performance");
    await expect(page.locator("table").getByText("Employee Synth")).toBeVisible();
    await expect(page.locator("table").getByText("Treasury Coworker")).toBeVisible();

    await page.locator("table tr", { hasText: "Employee Synth" }).click();
    await expect(page.getByText("Start New Review")).toBeVisible();
    await page.getByRole("button", { name: /Start New Review/i }).click();
    await page.getByRole("button", { name: "Confirm & Start Review" }).click();
    await expect(page.locator("#review-workflow-workspace")).toBeVisible();
    await page.getByRole("button", { name: /Next Milestone Step/i }).click();
    await page.getByRole("button", { name: /Next Milestone Step/i }).click();
    await page.getByRole("button", { name: /Publish & Close/i }).click();
    await expect(page.getByText(/Successfully published/i)).toBeVisible();

    // 4. Employee: /performance self-only published view, no private note leak, /recruitment denied
    await logout(page);
    await loginAs(page, seed.employeeEmail, seed.password);
    await page.goto("/performance");
    await expect(page.locator("table").getByText("Employee Synth")).toBeVisible();
    await expect(page.getByText("Treasury Coworker")).toHaveCount(0);
    await page.locator("table tr", { hasText: "Employee Synth" }).click();
    await expect(page.getByRole("button", { name: /Start New Review/i })).toHaveCount(0);
    await page.getByRole("button", { name: /View Previous Reports/i }).click();
    await expect(page.locator("#previous-reports-screen")).toBeVisible();
    await expect(page.getByText("HR private calibration note")).toHaveCount(0);

    await page.goto("/recruitment");
    await expect(page.getByRole("heading", { name: "Access Denied" })).toBeVisible();

    // 5. Finance Manager: denied /recruitment & /performance
    await logout(page);
    await loginAs(page, seed.financeEmail, seed.password);
    await page.goto("/performance");
    await expect(page.getByRole("heading", { name: "Access Denied" })).toBeVisible();
    await page.goto("/recruitment");
    await expect(page.getByRole("heading", { name: "Access Denied" })).toBeVisible();

    expect(pageErrors).toEqual([]);
    expect(consoleErrors).toEqual([]);
  });
});
