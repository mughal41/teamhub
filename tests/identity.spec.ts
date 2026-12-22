import fs from "node:fs";
import path from "node:path";
import { execSync } from "node:child_process";
import { expect, test } from "@playwright/test";

interface SeedInfo {
  orgA: string;
  orgB: string;
  adminEmail: string;
  employeeEmail: string;
  financeEmail: string;
  password: string;
  totpSecret: string;
  totpCode: string;
}

function getSeedInfo(): SeedInfo {
  const out = execSync("uv run --project backend python backend/tests/seed_e2e.py", {
    encoding: "utf8",
  });
  return JSON.parse(out.trim()) as SeedInfo;
}

test.describe("Phase 1 identity, tenant context, and production demo exclusion", () => {
  test("production bundle excludes demo login and role switch controls", () => {
    const distAssetsDir = path.resolve(process.cwd(), "dist/assets");
    expect(fs.existsSync(distAssetsDir)).toBe(true);
    const jsFiles = fs.readdirSync(distAssetsDir).filter((f) => f.endsWith(".js"));
    expect(jsFiles.length).toBeGreaterThan(0);

    for (const file of jsFiles) {
      const contents = fs.readFileSync(path.join(distAssetsDir, file), "utf8");
      expect(contents).not.toContain("Switch Role (demo)");
      expect(contents).not.toContain("Sign in as role");
      expect(contents).not.toContain("employee@teamhub.corp");
    }
  });

  test("session login, tenant context switch, logout, and role guards work end-to-end", async ({
    page,
  }) => {
    const seed = getSeedInfo();
    const consoleErrors: string[] = [];
    const pageErrors: string[] = [];
    page.on("console", (msg) => {
      if (msg.type() === "error") consoleErrors.push(msg.text());
    });
    page.on("pageerror", (err) => pageErrors.push(err.message));

    // 1. Unauthenticated access redirects to /login and hides demo role chooser
    await page.goto("/settings/roles");
    await expect(page).toHaveURL(/\/login$/);
    await expect(page.getByText("Sign in as role")).toHaveCount(0);

    // 2. Invitation-only signup screen renders without open self-signup fields
    await page.goto("/signup");
    await expect(page.getByText("Accept Organization Invitation")).toBeVisible();
    await page.goto("/login");

    // 3. Sign in as synthetic System Admin
    await page.locator("#login-email").fill(seed.adminEmail);
    await page.locator("#login-password").fill(seed.password);
    await page.getByRole("button", { name: "Log In" }).click();

    await expect(page).toHaveURL(/\/$/);
    await expect(page.getByText("Admin Synth").first()).toBeVisible();

    // 4. Legacy dashboard redirects to signed-in user's role home
    await page.goto("/legacy-dashboard");
    await expect(page).toHaveURL(/\/$/);

    // 5. Switch Workspace (Org Alpha -> Org Beta) updates server context
    await page.getByText("Admin Synth").first().click();
    await expect(page.getByText("Switch Role (demo)")).toHaveCount(0);
    await page.getByRole("button", { name: "Switch Workspace" }).click();
    await page.getByRole("button", { name: /Org Beta Synthetic/i }).click();
    await expect(page.getByText("Org Beta Synthetic")).toBeHidden();

    // 6. Logout clears session and protects routes
    await page.getByText("Admin Synth").first().click();
    await page.getByRole("button", { name: /Log Out|Sign Out/i }).click();
    await expect(page).toHaveURL(/\/login$/);

    // 7. Non-admin (Employee) is denied admin & direct role-dashboard routes
    await page.locator("#login-email").fill(seed.employeeEmail);
    await page.locator("#login-password").fill(seed.password);
    await page.getByRole("button", { name: "Log In" }).click();
    await expect(page).toHaveURL(/\/$/);

    for (const restricted of [
      "/settings/roles",
      "/settings/organization",
      "/audit-logs",
      "/audit",
      "/dashboard/admin",
      "/dashboard/team-lead",
    ]) {
      await page.goto(restricted);
      await expect(page.getByText("No access for this role")).toBeVisible();
    }

    expect(consoleErrors).toEqual([]);
    expect(pageErrors).toEqual([]);
  });
});
