import { test, expect } from "@playwright/test";
import { SEEDED_ROOT_RUN_ID } from "../src/__fixtures__/seeded";

/**
 * A3 e2e — stubs `/api/observability/jobs` and `/api/observability/correlations/:id`
 * via `page.route` so tests don't depend on a running backend. Real-backend
 * coverage is the human `/verify` pass documented in the PR.
 */

const NOW = new Date().toISOString();
const FOCUS_RUN_ID = "7f8e9d2a-1111-2222-3333-444455556666";
const EVENT_ID = "cccccccc-0001-0000-0000-000000000001";

function jobRun(i: number, overrides: Record<string, unknown> = {}) {
  return {
    id:
      i === 0
        ? FOCUS_RUN_ID
        : `99999999-${i.toString().padStart(4, "0")}-aaaa-bbbb-cccccccccccc`,
    jobType: `test.handler.${i}`,
    pool: i % 2 === 0 ? "interactive" : "batch",
    status: i === 0 ? "completed" : "running",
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
    runAt: NOW,
    startedAt: NOW,
    finishedAt: i === 0 ? NOW : null,
    durationMs: i === 0 ? 5000 : null,
    createdAt: NOW,
    ...overrides,
  };
}

test.beforeEach(async ({ page }) => {
  await page.route(/\/api\/observability\/jobs/, async (route) => {
    await route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({
        items: Array.from({ length: 5 }, (_, i) => jobRun(i)),
        nextCursor: null,
        generatedAt: new Date().toISOString(),
      }),
    });
  });

  await page.route(
    /\/api\/observability\/correlations\//,
    async (route) => {
      const events = [
        {
          id: EVENT_ID,
          type: "observability.demo.started",
          aggregateId: "demo-root",
          aggregateType: "observability",
          pool: "interactive",
          direction: "change",
          tenantId: null,
          rootRunId: SEEDED_ROOT_RUN_ID,
          source: "emitted",
          status: "processed",
          error: null,
          payload: {},
          metadata: null,
          occurredAt: NOW,
          processedAt: NOW,
        },
      ];
      const jobs = [jobRun(0), jobRun(1)];
      await route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify({
          rootRunId: SEEDED_ROOT_RUN_ID,
          events,
          jobs,
          timeline: [
            { kind: "event", at: events[0].occurredAt, event: events[0] },
            { kind: "job", at: jobs[0].createdAt, job: jobs[0] },
            { kind: "job", at: jobs[1].createdAt, job: jobs[1] },
          ],
          summary: {
            events: 1,
            jobs: 2,
            completed: 1,
            running: 1,
            failed: 0,
          },
          generatedAt: new Date().toISOString(),
        }),
      });
    },
  );
});

test("/jobs renders rows from the stubbed API", async ({ page }) => {
  await page.goto("/jobs");
  const rows = page.getByTestId("jobs-row");
  await expect(rows.first()).toBeAttached({ timeout: 5000 });
});

test(`/jobs?corr=\${SEEDED_ROOT_RUN_ID} opens the drawer`, async ({ page }) => {
  await page.goto(`/jobs?corr=${SEEDED_ROOT_RUN_ID}`);
  const title = page.getByTestId("drawer-title");
  await expect(title).toBeVisible({ timeout: 5000 });
  await expect(title).toHaveAttribute("id", "drawer-title");
  await expect(page.locator(`text=${SEEDED_ROOT_RUN_ID}`)).toBeVisible();
});

test("Esc closes the drawer and clears ?corr", async ({ page }) => {
  await page.goto(`/jobs?corr=${SEEDED_ROOT_RUN_ID}`);
  await expect(page.getByTestId("drawer-title")).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(page).not.toHaveURL(/corr=/);
  await expect(page.getByTestId("drawer-title")).toHaveCount(0);
});

test("pasting a UUID in the events topbar opens the drawer overlay", async ({
  page,
}) => {
  // Start on /events; page.route stubs events too (re-uses the jobs mock
  // pattern via broader matcher). Actually we need an events stub here to
  // avoid a blank page — just stub empty.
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
  await page.goto("/events");
  await page
    .getByRole("searchbox", { name: /Search events/ })
    .fill(SEEDED_ROOT_RUN_ID);
  await expect(page).toHaveURL(new RegExp(`corr=${SEEDED_ROOT_RUN_ID}`));
  await expect(page.getByTestId("drawer-title")).toBeVisible();
});

test("clicking an event trace row navigates to /events?focus=<id>", async ({
  page,
}) => {
  await page.goto(`/jobs?corr=${SEEDED_ROOT_RUN_ID}`);
  const eventRow = page.locator(
    `[data-testid="trace-row"][data-kind="event"]`,
  );
  await expect(eventRow).toBeVisible();
  await eventRow.click();
  await expect(page).toHaveURL(new RegExp(`/events\\?focus=${EVENT_ID}`));
  await expect(page.getByTestId("drawer-title")).toHaveCount(0);
});
