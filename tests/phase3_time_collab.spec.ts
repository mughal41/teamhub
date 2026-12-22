import { execSync } from "node:child_process";
import { expect, test } from "@playwright/test";

interface SeedInfo {
  adminEmail: string;
  employeeEmail: string;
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

test.describe("Phase 3 Timekeeping & Collaboration E2E (Original UI)", () => {
  test("employee punch/correction/leave, senior redaction, lead approval, and collaboration pages work end-to-end", async ({
    page,
  }) => {
    test.setTimeout(90_000);
    const seed = getSeedInfo();
    const consoleErrors: string[] = [];
    const pageErrors: string[] = [];
    page.on("console", (msg) => {
      if (msg.type() === "error") consoleErrors.push(msg.text());
    });
    page.on("pageerror", (err) => pageErrors.push(err.message));

    const uniqueTaskTitle = `E2E Followup ${Date.now()}`;
    const uniqueReason = `E2E Transit Adjustment ${Date.now()}`;
    const uniqueLeaveReason = `E2E Leave Note ${Date.now()}`;

    // 1. Employee self-service: original role home, original AddTaskModal, Attendance, Leave, Inbox, Calendar, Notifications
    await loginAs(page, seed.employeeEmail, seed.password);
    await expect(page.getByText("Complete E2E Safety Signoff")).toBeVisible();

    // Quick Action / My Tasks -> Original AddTaskModal
    await page.getByRole("button", { name: "Add Task", exact: true }).first().click();
    await expect(page.getByRole("heading", { name: /Add (Personal )?Task/ })).toBeVisible();
    await page
      .getByPlaceholder("e.g., Submit Q2 handoff checklist or review pending requests...")
      .fill(uniqueTaskTitle);
    await page.getByRole("button", { name: "Create Task", exact: true }).click();
    await expect(page.getByText(uniqueTaskTitle)).toBeVisible();

    // Original Attendance Page + Original EmployeeAttendanceRequestModal
    await page.goto("/attendance");
    await page.getByRole("button", { name: "Mark Attendance" }).click();
    await expect(
      page.getByRole("heading", { name: /Request Attendance Correction|Apply \/ Request Attendance/ })
    ).toBeVisible();
    const attDialog = page.locator('[role="dialog"]');
    await attDialog.getByRole("button", { name: /Select a reason category/i }).click();
    await page.getByRole("button", { name: "Machine Error" }).click();
    await attDialog.locator("textarea").fill(uniqueReason);
    await attDialog
      .getByRole("button", { name: /Submit Correction|Update Request|Request Attendance/ })
      .click();
    await expect(
      page.getByRole("heading", { name: /Correction Request Sent|Attendance Request Sent/ })
    ).toBeVisible();
    await page.getByRole("button", { name: "Close modal" }).click();

    // Original Leave Page + Original AddLeaveModal + Withdraw flow
    await page.goto("/leave");
    await expect(page.getByText("Leave Overview")).toBeVisible();
    await expect(page.getByText("Confidential family medical appointment")).toBeVisible();

    await page.getByRole("button", { name: "Apply Leave", exact: true }).click();
    await expect(page.getByRole("heading", { name: "Apply for Leave" })).toBeVisible();
    await page
      .getByPlaceholder("Describe the reason and coverage plan for your leave request...")
      .fill(uniqueLeaveReason);
    await page.getByRole("button", { name: "Submit Leave", exact: true }).click();
    await expect(page.getByRole("heading", { name: "Leave Request Sent" })).toBeVisible();
    await page.getByRole("button", { name: "Close modal" }).click();

    const leaveRow = page.locator("tr", { hasText: uniqueLeaveReason });
    await expect(leaveRow).toBeVisible();
    await leaveRow.getByRole("button", { name: "Withdraw" }).click();
    await expect(leaveRow.getByText(/Withdrawn/i)).toBeVisible();

    // Collaboration: Inbox, Calendar, Notifications, Notification Settings (original UI)
    await page.goto("/inbox");
    await expect(page.getByText("E2E Shift Coordination").first()).toBeVisible();
    await page
      .getByRole("button", { name: /Open message.*E2E Shift Coordination/i })
      .first()
      .click();
    await expect(page.getByText("Please check the updated Core schedule.").first()).toBeVisible();

    await page.goto("/calendar");
    await expect(page.getByText("E2E Core Sprint Planning").first()).toBeVisible();

    await page.goto("/notifications");
    await expect(page.getByRole("heading", { name: "Schedule Update" }).first()).toBeVisible();

    await page.goto("/settings/notifications");
    await expect(page.getByText("Daily Digest")).toBeVisible();
    await page.getByText("Daily Digest").click();
    await page.locator("#saveBtn").click();
    await expect(page.getByText("Settings updated successfully")).toBeVisible();
    await page.reload();
    await expect(page.locator('input[name="notif_frequency"]').nth(1)).toBeChecked();

    await logout(page);

    // 2. Senior view: supervised junior visible with redacted reason and NO approve buttons; non-junior excluded
    await loginAs(page, seed.seniorEmail, seed.password);
    await page.goto("/leave");
    const seniorTable = page.locator("table");
    await expect(seniorTable.getByText("Employee Synth").first()).toBeVisible();
    await expect(seniorTable.getByText("[Reason omitted for scope]").first()).toBeVisible();
    await expect(page.getByText("Treasury Coworker")).toHaveCount(0);
    await expect(page.getByRole("button", { name: "Review", exact: true })).toHaveCount(0);

    await logout(page);

    // 3. Team Lead view: sees Core Team approval queue, can approve correction via original AttendanceCorrectionModal
    await loginAs(page, seed.leadEmail, seed.password);
    await expect(page.locator("main").getByText("Employee Synth").locator("visible=true").first()).toBeVisible();
    await expect(page.getByText("Treasury Coworker")).toHaveCount(0);

    await page.goto("/attendance");
    const empAttRow = page
      .locator("table tr", { hasText: "Employee Synth" })
      .filter({ hasText: "Fix Pending" })
      .first();
    await expect(empAttRow).toBeVisible();
    await empAttRow.click();
    await expect(page.getByRole("heading", { name: "Attendance Request Review" })).toBeVisible();
    await page.getByPlaceholder("Enter remarks (required)...").fill("Verified by Team Lead E2E");
    await page.getByRole("button", { name: "Approve", exact: true }).click();
    await expect(page.getByText(/Supervisor approval recorded/i)).toBeVisible();

    expect(consoleErrors).toEqual([]);
    expect(pageErrors).toEqual([]);
  });
});
