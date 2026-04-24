import { useSearchParams } from "react-router-dom";
import { DashboardTemplate } from "@pattern-stack/frontend-patterns";
import { LiveIndicator } from "../atoms";
import { TimeRangePicker, resolveRange, type TimeRangePreset } from "../molecules";
import { OverviewStats } from "../organisms/OverviewStats";
import { OverviewGantt } from "../organisms/OverviewGantt";

function isRangePreset(v: string | null): v is TimeRangePreset {
  return v === "last_1h" || v === "last_24h" || v === "custom";
}

/**
 * Overview landing page — composes stats + per-pool gantt.
 *
 * Decision re: DashboardTemplate vs custom OverviewTemplate (spec §10 Q1):
 *   DashboardTemplate fits. The stats grid + horizontal gantt lanes lay
 *   out cleanly inside the template's standard content container. No
 *   template extraction needed for MVP — revisit if a future layout
 *   (e.g. real-time histogram + sidebar) fights the template's padding.
 */
export function OverviewPage() {
  const [params, setParams] = useSearchParams();
  const rangeParam = params.get("range");
  const rangePreset: TimeRangePreset = isRangePreset(rangeParam)
    ? rangeParam
    : "last_1h";
  const range = resolveRange(rangePreset);

  const onRangeChange = (next: TimeRangePreset) => {
    setParams((prev) => {
      const nextParams = new URLSearchParams(prev);
      nextParams.set("range", next);
      return nextParams;
    });
  };

  return (
    <DashboardTemplate
      title="Overview"
      description="Jobs & events at a glance"
      actions={
        <div className="flex items-center gap-3">
          <TimeRangePicker value={rangePreset} onChange={onRangeChange} />
          <LiveIndicator active />
        </div>
      }
    >
      <div
        data-testid="overview-placeholder"
        className="flex flex-col gap-6"
      >
        <OverviewStats sinceISO={range.sinceISO} />
        <OverviewGantt sinceISO={range.sinceISO} />
      </div>
    </DashboardTemplate>
  );
}
