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
import { EventsTable } from "../organisms/EventsTable";
import { useEvents } from "../features/jobs-events/hooks/useEvents";
import type { EventView } from "../features/jobs-events/types";

const POOL_IDS_SET: ReadonlySet<string> = new Set([
  "events_inbound",
  "events_change",
  "events_outbound",
  "interactive",
  "batch",
  "onboarding",
  "billing",
]);

function isPoolId(v: string | null): v is PoolId {
  return v !== null && POOL_IDS_SET.has(v);
}

function isRangePreset(v: string | null): v is TimeRangePreset {
  return v === "last_1h" || v === "last_24h" || v === "custom";
}

function matchesText(e: EventView, q: string): boolean {
  const hay = `${e.id} ${e.type} ${e.aggregateId} ${e.rootRunId ?? ""}`.toLowerCase();
  return hay.includes(q.toLowerCase());
}

export function EventsPage() {
  const [params, setParams] = useSearchParams();

  const poolParam = params.get("pool");
  const poolId = isPoolId(poolParam) ? poolParam : null;
  const rangeParam = params.get("range");
  const rangePreset: TimeRangePreset = isRangePreset(rangeParam)
    ? rangeParam
    : "last_1h";
  const range = resolveRange(rangePreset);
  const q = params.get("q") ?? "";
  const focus = params.get("focus") ?? undefined;
  // narrow=true when the correlation drawer is open — EventsTable drops Source column
  const drawerOpen = params.get("corr") !== null;

  const query = useEvents({
    poolId: poolId ?? undefined,
    since: range.sinceISO,
  });

  const displayed = useMemo(() => {
    const items = query.data?.items ?? [];
    if (!q) return items;
    return items.filter((e) => matchesText(e, q));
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
      title="Events"
      description="Domain event outbox — last hour by default"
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
                  // UUID branch routes to correlation drawer (A3 handles).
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
        <EventsTable
          items={displayed}
          focusId={focus}
          loading={query.isLoading}
          error={query.error as Error | null}
          onSelectCorrelation={handleSelectCorrelation}
          onRetry={() => query.refetch()}
          narrow={drawerOpen}
        />
      </div>
    </DashboardTemplate>
  );
}
