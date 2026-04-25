import { useMemo } from "react";
import { useSearchParams } from "react-router-dom";
import { DashboardTemplate } from "@pattern-stack/frontend-patterns";
import { LiveIndicator } from "../atoms";
import type { PoolId } from "../atoms";
import {
  PoolLegend,
  SearchInput,
  TimeRangePicker,
  resolveRange,
  type TimeRangePreset,
} from "../molecules";
import { JobsTable } from "../organisms/JobsTable";
import { useJobs } from "../features/jobs-events/hooks/useJobs";
import type {
  JobRunStatus,
  JobRunView,
} from "../features/jobs-events/types-jobs";

const POOL_IDS_SET: ReadonlySet<string> = new Set([
  "events_inbound",
  "events_change",
  "events_outbound",
  "interactive",
  "batch",
  "onboarding",
  "billing",
]);

const STATUSES: readonly JobRunStatus[] = [
  "pending",
  "running",
  "waiting",
  "completed",
  "failed",
  "timed_out",
  "canceled",
];

function isPoolId(v: string | null): v is PoolId {
  return v !== null && POOL_IDS_SET.has(v);
}

function isStatus(v: string | null): v is JobRunStatus {
  return v !== null && STATUSES.includes(v as JobRunStatus);
}

function isRangePreset(v: string | null): v is TimeRangePreset {
  return v === "last_1h" || v === "last_24h" || v === "custom";
}

function matchesText(j: JobRunView, q: string): boolean {
  const hay = `${j.id} ${j.jobType} ${j.scopeEntityId ?? ""} ${j.rootRunId}`.toLowerCase();
  return hay.includes(q.toLowerCase());
}

export function JobsPage() {
  const [params, setParams] = useSearchParams();

  const poolParam = params.get("pool");
  const poolId = isPoolId(poolParam) ? poolParam : null;
  const statusParam = params.get("status");
  const status = isStatus(statusParam) ? statusParam : undefined;
  const rangeParam = params.get("range");
  const rangePreset: TimeRangePreset = isRangePreset(rangeParam)
    ? rangeParam
    : "last_1h";
  const range = resolveRange(rangePreset);
  const q = params.get("q") ?? "";
  const focus = params.get("focus") ?? undefined;

  const query = useJobs({
    poolId: poolId ?? undefined,
    status,
    since: range.sinceISO,
  });

  const displayed = useMemo(() => {
    const items = query.data?.items ?? [];
    if (!q) return items;
    return items.filter((j) => matchesText(j, q));
  }, [query.data, q]);

  const updateParam = (
    key: string,
    value: string | null,
    clearFocus = true,
  ) => {
    setParams((prev) => {
      const next = new URLSearchParams(prev);
      if (value === null || value === "") next.delete(key);
      else next.set(key, value);
      if (clearFocus) next.delete("focus");
      return next;
    });
  };

  const handleSelectCorrelation = (rootRunId: string) => {
    setParams((prev) => {
      const next = new URLSearchParams(prev);
      next.set("corr", rootRunId);
      return next;
    });
  };

  return (
    <DashboardTemplate
      title="Jobs"
      description="Job runs — last hour by default"
      actions={<LiveIndicator active={query.isFetching} />}
    >
      <div className="flex flex-col gap-4">
        <div className="flex flex-wrap items-center gap-3">
          <TimeRangePicker
            value={rangePreset}
            onChange={(next) => updateParam("range", next)}
          />
          <div className="flex-1 min-w-[240px]">
            <SearchInput
              value={q}
              onChange={(v) => {
                if (v.parsed.kind === "uuid") {
                  handleSelectCorrelation(v.parsed.value);
                  return;
                }
                updateParam("q", v.parsed.value || null, false);
              }}
            />
          </div>
        </div>
        <PoolLegend
          selected={poolId}
          onSelect={(next) => updateParam("pool", next)}
        />
        <JobsTable
          items={displayed}
          focusId={focus}
          loading={query.isLoading}
          error={query.error as Error | null}
          onSelectCorrelation={handleSelectCorrelation}
          onRetry={() => query.refetch()}
          narrow={!!params.get("corr")}
        />
      </div>
    </DashboardTemplate>
  );
}
