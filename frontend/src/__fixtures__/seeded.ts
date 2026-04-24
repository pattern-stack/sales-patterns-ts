/**
 * KEEP IN SYNC with scripts/seed-observability.ts:SEEDED_ROOT_RUN_ID.
 *
 * Hardcoded literal rather than a cross-boundary import from `scripts/` —
 * `frontend/tsconfig.app.json` includes only `src`, and a Vite import
 * outside that tree would fail resolution. Drift is detected at CI time:
 * A3's controller e2e asserts the backend literal + the frontend Playwright
 * e2e visits `/?corr=${SEEDED_ROOT_RUN_ID}` — if the two diverge, at least
 * one test fails loudly.
 */
export const SEEDED_ROOT_RUN_ID = "7f8e9d2a-1111-2222-3333-444455556666";

export const SEEDED_JOB_RUN_IDS = [
  "7f8e9d2a-1111-2222-3333-444455556666",
  "11112222-3333-4444-5555-666677778888",
] as const;
