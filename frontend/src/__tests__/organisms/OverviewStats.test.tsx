import { describe, expect, it } from "vitest";
import {
  computeStats,
  formatDuration,
} from "../../organisms/OverviewStats";
import type { JobRunView } from "../../features/jobs-events/types-jobs";

const UUID = "7f8e9d2a-1111-2222-3333-444455556666";

const job = (overrides: Partial<JobRunView>): JobRunView => ({
  id: "11111111-1111-1111-1111-111111111111",
  jobType: "handler",
  pool: "interactive",
  status: "completed",
  priority: 0,
  scopeEntityType: null,
  scopeEntityId: null,
  tenantId: null,
  rootRunId: UUID,
  parentRunId: null,
  error: null,
  attempts: 1,
  triggerSource: "manual",
  triggerRef: null,
  runAt: new Date().toISOString(),
  startedAt: new Date().toISOString(),
  finishedAt: new Date().toISOString(),
  durationMs: 1000,
  createdAt: new Date().toISOString(),
  ...overrides,
});

describe("computeStats", () => {
  it("returns zeroes on empty input", () => {
    const s = computeStats([], 60 * 60_000);
    expect(s.jobsPerHour).toBe(0);
    expect(s.errorRatePct).toBe(0);
    expect(s.p95DurationMs).toBeNull();
    expect(s.activeCorrelations).toBe(0);
  });

  it("jobsPerHour is count / windowHours", () => {
    const s = computeStats([job({ id: "1" }), job({ id: "2" })], 2 * 3_600_000);
    expect(s.jobsPerHour).toBe(1);
  });

  it("errorRate excludes non-terminal jobs", () => {
    const s = computeStats(
      [
        job({ id: "1", status: "completed" }),
        job({ id: "2", status: "failed" }),
        job({ id: "3", status: "running" }),
      ],
      3_600_000,
    );
    // terminal = 2 (completed + failed), failed = 1 → 50%
    expect(s.errorRatePct).toBe(50);
  });

  it("timed_out counts as failed", () => {
    const s = computeStats(
      [
        job({ id: "1", status: "completed" }),
        job({ id: "2", status: "timed_out" }),
      ],
      3_600_000,
    );
    expect(s.errorRatePct).toBe(50);
  });

  it("p95 picks the 95th percentile", () => {
    const jobs = Array.from({ length: 100 }, (_, i) =>
      job({ id: `${i}`, durationMs: i * 10 }),
    );
    const s = computeStats(jobs, 3_600_000);
    // 95th index (ceil(100 * 0.95) - 1) = 94 → durationMs = 940
    expect(s.p95DurationMs).toBe(940);
  });

  it("activeCorrelations counts unique running/pending rootRunIds", () => {
    const s = computeStats(
      [
        job({ id: "1", status: "running", rootRunId: "00000000-0000-0000-0000-000000000001" }),
        job({ id: "2", status: "pending", rootRunId: "00000000-0000-0000-0000-000000000001" }),
        job({ id: "3", status: "running", rootRunId: "00000000-0000-0000-0000-000000000002" }),
        job({ id: "4", status: "completed", rootRunId: "00000000-0000-0000-0000-000000000003" }),
      ],
      3_600_000,
    );
    expect(s.activeCorrelations).toBe(2);
  });
});

describe("formatDuration", () => {
  it.each([
    [null, "—"],
    [500, "500ms"],
    [1500, "1.5s"],
    [65_000, "1m"],
    [3_600_000, "60m"],
  ] as const)("formats %s ms as %s", (ms, expected) => {
    expect(formatDuration(ms)).toBe(expected);
  });
});
