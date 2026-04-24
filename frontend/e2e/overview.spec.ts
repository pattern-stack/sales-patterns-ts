import { test, expect } from "@playwright/test";
import { SEEDED_ROOT_RUN_ID } from "../src/__fixtures__/seeded";

const NOW = Date.now();
const FOCUS_RUN_ID = "99999999-0001-aaaa-bbbb-cccccccccccc";

function jobRun(i: number) {
  // i=0 spans 30min so its gantt block is ~50% width (wide enough for
  // Playwright viewport-click heuristics). Others are staggered 1-min spans.
  const startOffsetMs = i === 0 ? 30 * 60_000 : (i + 1) * 60_000;
  const endOffsetMs = i === 0 ? 10 * 60_000 : i * 60_000;
  const started = new Date(NOW - startOffsetMs).toISOString();
  const finished = new Date(NOW - endOffsetMs).toISOString();
  return {
    id: i === 0 ? FOCUS_RUN_ID : `88888888-${i.toString().padStart(4, "0")}-aaaa-bbbb-cccccccccccc`,
    jobType: `handler.${i}`,
    pool: i % 2 === 0 ? "interactive" : "batch",
    status: i < 2 ? "completed" : i < 4 ? "running" : "failed",
    priority: 0,
    scopeEntityType: null,
    scopeEntityId: null,
    tenantId: null,
    rootRunId: SEEDED_ROOT_RUN_ID,
    parentRunId: null,
    error: null,
    attempts: 1,
    triggerSource: "manual",
    triggerRef: null,
    runAt: started,
    startedAt: started,
    finishedAt: i < 4 ? finished : null,
    durationMs: i < 4 ? 60_000 : null,
    createdAt: started,
  };
}

test.beforeEach(async ({ page }) => {
  await page.route(/\/api\/observability\/jobs/, async (route) => {
    await route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({
        items: Array.from({ length: 6 }, (_, i) => jobRun(i)),
        nextCursor: null,
        generatedAt: new Date().toISOString(),
      }),
    });
  });
  await page.route(/\/api\/observability\/events/, async (route) => {
    await route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({
        items: [],
        nextCursor: null,
        generatedAt: new Date().toISOString(),
      }),
    });
  });
});

test("/overview renders stats grid + gantt", async ({ page }) => {
  await page.goto("/overview");
  await expect(page.getByTestId("overview-stats")).toBeAttached({ timeout: 5000 });
  const cards = page.getByTestId("stat-card");
  await expect(cards).toHaveCount(4);
  await expect(page.getByTestId("overview-gantt")).toBeAttached();
});

test("gantt has a lane per pool and blocks render", async ({ page }) => {
  await page.goto("/overview");
  const lanes = page.getByTestId("gantt-lane");
  await expect(lanes).toHaveCount(7);
  const blocks = page.getByTestId("gantt-block");
  await expect(blocks.first()).toBeAttached({ timeout: 5000 });
});

test("clicking a gantt block navigates to /jobs?focus=<id>", async ({
  page,
}) => {
  await page.goto("/overview");
  const target = page.locator(
    `[data-testid="gantt-block"][data-run-id="${FOCUS_RUN_ID}"]`,
  );
  await expect(target).toBeAttached({ timeout: 5000 });
  // Programmatic click — thin percentage-width blocks can land at sub-pixel
  // viewport edges that fail Playwright's "outside viewport" heuristic even
  // when actually visible. We care that the handler wires the navigation,
  // not that the DOM element is centre-clickable.
  await target.evaluate((el: HTMLElement) => el.click());
  await expect(page).toHaveURL(new RegExp(`/jobs\\?focus=${FOCUS_RUN_ID}`));
});

test("time range picker updates URL", async ({ page }) => {
  await page.goto("/overview");
  await page.getByRole("button", { name: "Last 24h" }).click();
  await expect(page).toHaveURL(/range=last_24h/);
});
