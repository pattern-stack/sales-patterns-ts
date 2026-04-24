import { test, expect } from "@playwright/test";
import { SEEDED_ROOT_RUN_ID } from "../src/__fixtures__/seeded";

/**
 * A2 e2e — runs against the dev server but mocks `/api/observability/events`
 * so tests don't require a running backend. Real-backend coverage is the
 * browser-gate /verify pass documented in the PR.
 */

const SEED_OCCURRED = new Date(Date.now() - 10_000).toISOString();
const FOCUS_EVENT_ID = "aaaaaaaa-1111-2222-3333-444455556666";

function makeResponse(count: number) {
  const items = Array.from({ length: count }, (_, i) => ({
    id:
      i === 0
        ? FOCUS_EVENT_ID
        : `bbbbbbbb-${i.toString().padStart(4, "0")}-2222-3333-444455556666`,
    type: i % 2 === 0 ? "invoice.paid" : "crm.opportunity.updated",
    aggregateId: `agg-${i}`,
    aggregateType: "invoice",
    pool: i % 3 === 0 ? "interactive" : "batch",
    direction: "change",
    tenantId: null,
    rootRunId: i < 3 ? SEEDED_ROOT_RUN_ID : null,
    source: "emitted",
    status: i % 5 === 0 ? "failed" : "processed",
    error: null,
    payload: {},
    metadata: null,
    occurredAt: SEED_OCCURRED,
    processedAt: SEED_OCCURRED,
  }));
  return {
    items,
    nextCursor: null,
    generatedAt: new Date().toISOString(),
  };
}

test.beforeEach(async ({ page }) => {
  // Match both exact path and path-with-query.
  await page.route(/\/api\/observability\/events/, async (route) => {
    await route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify(makeResponse(60)),
    });
  });
});

test("/events renders ≥ 50 rows from the stubbed API", async ({ page }) => {
  await page.goto("/events");
  const rows = page.getByTestId("events-row");
  await expect(rows.first()).toBeAttached({ timeout: 5000 });
  const count = await rows.count();
  expect(count).toBeGreaterThanOrEqual(50);
});

test("pool filter click updates URL and back/forward restores state", async ({
  page,
}) => {
  await page.goto("/events");
  await page.getByRole("button", { name: "Batch" }).click();
  await expect(page).toHaveURL(/pool=batch/);
  await page.goBack();
  await expect(page).not.toHaveURL(/pool=batch/);
  await page.goForward();
  await expect(page).toHaveURL(/pool=batch/);
});

test("?focus=<uuid> highlights the matching row", async ({ page }) => {
  await page.goto(`/events?focus=${FOCUS_EVENT_ID}`);
  const focused = page.locator(
    `[data-testid="events-row"][data-event-id="${FOCUS_EVENT_ID}"]`,
  );
  await expect(focused).toBeAttached({ timeout: 5000 });
  const className = await focused.getAttribute("class");
  expect(className).toContain("border-l-primary");
});

test("typing a UUID in the search routes to ?corr=<uuid>", async ({ page }) => {
  await page.goto("/events");
  await page
    .getByRole("searchbox", { name: /Search events/ })
    .fill(SEEDED_ROOT_RUN_ID);
  await expect(page).toHaveURL(new RegExp(`corr=${SEEDED_ROOT_RUN_ID}`));
});
