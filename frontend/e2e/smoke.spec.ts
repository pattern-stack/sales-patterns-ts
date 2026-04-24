import { test, expect } from "@playwright/test";

/**
 * A1 smoke: `/overview` renders the empty DashboardTemplate shell. A2/A3/A4
 * append their own spec files; they do not modify this one.
 */
test("overview shell loads with no console errors", async ({ page }) => {
  const errors: string[] = [];
  page.on("pageerror", (err) => errors.push(`[pageerror] ${err.message}`));
  page.on("console", (msg) => {
    if (msg.type() === "error") {
      const text = msg.text();
      // Filter pkg-owned CSS deprecations that we cannot fix from the consumer side.
      // Pkg-owned CSS deprecation (consumer can't fix).
      if (text.includes(":--") && text.includes(":state(")) return;
      // Auth/API 4xx when backend isn't running (A1 ships frontend only).
      if (text.startsWith("Failed to load resource")) return;
      errors.push(`[console.error] ${text}`);
    }
  });

  const response = await page.goto("/overview");
  expect(response?.status()).toBe(200);

  await expect(page.locator("html")).toHaveAttribute(
    "data-theme",
    "chalky-primary",
  );

  // Wait for React hydration; log DOM state if the placeholder isn't attached.
  await page.waitForLoadState("networkidle");
  const placeholderCount = await page.getByTestId("overview-placeholder").count();
  if (placeholderCount === 0) {
    const url = page.url();
    const bodyText = (await page.locator("body").textContent())?.slice(0, 500);
    throw new Error(
      `overview-placeholder not found.\n` +
        `URL after load: ${url}\n` +
        `Body text (first 500 chars): ${bodyText}\n` +
        `Console errors: ${errors.join(" | ") || "(none)"}`,
    );
  }

  if (errors.length > 0) {
    throw new Error(`Console errors detected:\n  - ${errors.join("\n  - ")}`);
  }
});

test("theme tokens resolve to non-empty CSS variables", async ({ page }) => {
  await page.goto("/overview");
  const { primary, warning } = await page.evaluate(() => {
    const root = getComputedStyle(document.documentElement);
    return {
      primary: root.getPropertyValue("--primary").trim(),
      warning: root.getPropertyValue("--warning").trim(),
    };
  });
  expect(primary.length).toBeGreaterThan(0);
  expect(warning.length).toBeGreaterThan(0);
});

test("app root renders without errors (pkg DefaultHome is current landing — follow-up to replace with OverviewPage)", async ({
  page,
}) => {
  const errors: string[] = [];
  page.on("pageerror", (err) => errors.push(err.message));
  page.on("console", (msg) => {
    if (msg.type() === "error") {
      const text = msg.text();
      // Pkg-owned CSS deprecation (consumer can't fix).
      if (text.includes(":--") && text.includes(":state(")) return;
      // Auth/API 4xx when backend isn't running (A1 ships frontend only).
      if (text.startsWith("Failed to load resource")) return;
      errors.push(text);
    }
  });
  const response = await page.goto("/");
  expect(response?.status()).toBe(200);
  expect(errors).toEqual([]);
});
