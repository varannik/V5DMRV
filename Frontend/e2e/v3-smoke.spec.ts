import { test, expect } from "@playwright/test";

test.describe("Certify workspace smoke", () => {
  test("redirects unauthenticated users to login from /projects", async ({ page }) => {
    await page.goto("/projects");
    await expect(page).toHaveURL(/\/login/, { timeout: 15_000 });
  });

  test("redirects legacy /v3 to login when unauthenticated", async ({ page }) => {
    await page.goto("/v3?tab=project-emissions&registry=isometric");
    await expect(page).toHaveURL(/\/login/, { timeout: 15_000 });
  });

  test("login page renders", async ({ page }) => {
    await page.goto("/login");
    await expect(page.locator("body")).toBeVisible();
  });
});

test.describe("Certify authenticated smoke", () => {
  test.beforeEach(async ({ page }) => {
    const email = process.env.E2E_EMAIL;
    const password = process.env.E2E_PASSWORD;
    test.skip(!email || !password, "Set E2E_EMAIL and E2E_PASSWORD for authenticated tests");

    await page.goto("/login");
    await page.getByLabel(/email/i).fill(email!);
    await page.getByLabel(/password/i).fill(password!);
    await page.getByRole("button", { name: /sign in|log in|login/i }).click();
    await page.waitForURL((url) => !url.pathname.startsWith("/login"), { timeout: 20_000 });
  });

  test("lands on portfolio after login", async ({ page }) => {
    await expect(page).toHaveURL(/\/projects/, { timeout: 15_000 });
    await expect(page.getByRole("heading", { name: /portfolio/i })).toBeVisible({
      timeout: 15_000,
    });
  });

  test("/process permanently redirects to portfolio", async ({ page }) => {
    await page.goto("/process");
    await expect(page).toHaveURL(/\/projects/, { timeout: 15_000 });
  });

  test("/process?legacy=1 also redirects to portfolio (P4 retired)", async ({ page }) => {
    await page.goto("/process?legacy=1");
    await expect(page).toHaveURL(/\/projects/, { timeout: 15_000 });
  });

  test("settings registries page loads", async ({ page }) => {
    await page.goto("/settings/registries");
    await expect(page.getByRole("heading", { name: /registry connections/i })).toBeVisible({
      timeout: 15_000,
    });
  });

  test("project submissions closed-loop surface loads", async ({ page }) => {
    const projectId = process.env.E2E_LOCAL_PROJECT_ID || process.env.E2E_PROJECT_ID;
    test.skip(!projectId, "Set E2E_LOCAL_PROJECT_ID for submissions test");

    await page.goto(`/p/${projectId}/submissions`);
    await expect(
      page.getByRole("heading", { name: /submissions/i }),
    ).toBeVisible({ timeout: 15_000 });
  });

  test("monitoring entry detail tabs expose tablist semantics", async ({ page }) => {
    const removalId = process.env.E2E_REMOVAL_ID;
    const projectId = process.env.E2E_LOCAL_PROJECT_ID || process.env.E2E_PROJECT_ID;
    test.skip(!removalId || !projectId, "Set E2E_REMOVAL_ID and E2E_LOCAL_PROJECT_ID");

    await page.goto(`/p/${projectId}/monitoring/${removalId}?view=components`);
    const tablist = page.getByRole("tablist", { name: "GHG entry detail tabs" });
    await expect(tablist).toBeVisible({ timeout: 15_000 });
    await expect(page.getByRole("tab", { name: "Components", selected: true })).toBeVisible();
    await expect(page.getByRole("tabpanel")).toBeVisible();
  });
});
