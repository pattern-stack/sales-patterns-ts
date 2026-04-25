import { useMemo } from "react";
import { useNavigate, useSearchParams } from "react-router-dom";
import {
  Sheet,
  SheetContent,
  SheetHeader,
  SheetTitle,
  Skeleton,
} from "@pattern-stack/frontend-patterns";
import { Card, ID, KV } from "../atoms";
import { TraceRow } from "../molecules";
import { useCorrelation } from "../features/jobs-events/hooks/useCorrelation";

const UUID_RE =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * Global correlation trace drawer.
 *
 * Driven entirely by the `?corr=<uuid>` search param. Any route renders
 * this component; when the param is a valid UUID, the drawer opens.
 * Close paths (Esc, backdrop click, explicit close button) all clear
 * the param — URL is the source of truth.
 *
 * Replaces the A1 stub; A1 left the file path + export name stable so
 * routing didn't need to change.
 */
export function CorrelationTraceDrawerMount() {
  const [params, setParams] = useSearchParams();
  const navigate = useNavigate();

  const corrParam = params.get("corr");
  const rootRunId = useMemo(
    () => (corrParam && UUID_RE.test(corrParam) ? corrParam : null),
    [corrParam],
  );

  const query = useCorrelation(rootRunId);

  const close = () => {
    setParams(
      (prev) => {
        const next = new URLSearchParams(prev);
        next.delete("corr");
        return next;
      },
      { replace: true },
    );
  };

  const handleOpenChange = (open: boolean) => {
    if (!open) close();
  };

  const goToEvent = (eventId: string) => {
    close();
    navigate(`/events?focus=${eventId}`);
  };

  const goToJob = (runId: string) => {
    close();
    navigate(`/jobs?focus=${runId}`);
  };

  if (!rootRunId) return null;

  return (
    <Sheet open={true} onOpenChange={handleOpenChange}>
      <SheetContent
        side="right"
        className="w-full overflow-y-auto"
        style={{
          backgroundColor: "hsl(var(--card))",
          maxWidth: "min(640px, 90vw)",
        }}
        data-testid="correlation-drawer"
      >
        <SheetHeader>
          <SheetTitle id="drawer-title" data-testid="drawer-title">
            Correlation trace
          </SheetTitle>
          <div className="mt-1">
            <ID value={rootRunId} copyable={true} />
          </div>
          {query.data && (
            <div className="mt-3">
              <Card pad="var(--space-3)">
                <KV
                  rows={[
                    ["Events", query.data.summary.events],
                    ["Jobs", query.data.summary.jobs],
                    ["Completed", query.data.summary.completed],
                    ["Running", query.data.summary.running],
                    ["Failed", query.data.summary.failed > 0
                      ? <span style={{ color: "hsl(var(--destructive))", fontWeight: 600 }}>{query.data.summary.failed}</span>
                      : query.data.summary.failed],
                  ]}
                />
              </Card>
            </div>
          )}
        </SheetHeader>

        <div className="mt-6">
          <Card pad="var(--space-4)">
            {query.isLoading && (
              <div data-testid="drawer-loading" className="space-y-2">
                {Array.from({ length: 6 }).map((_, i) => (
                  <Skeleton key={i} className="h-12 w-full" />
                ))}
              </div>
            )}

            {query.error && (
              <div
                role="alert"
                className="p-3 border border-destructive rounded-md text-sm"
              >
                <div className="text-destructive font-medium">
                  Failed to load correlation.
                </div>
                <div className="text-muted-foreground">
                  {(query.error as Error).message}
                </div>
                <button
                  type="button"
                  onClick={() => query.refetch()}
                  className="mt-2 text-primary hover:underline text-xs"
                >
                  Retry
                </button>
              </div>
            )}

            {query.data != null &&
              query.data.summary.events === 0 &&
              query.data.summary.jobs === 0 && (
                <div
                  data-testid="drawer-empty"
                  style={{
                    display: "flex",
                    flexDirection: "column",
                    alignItems: "center",
                    justifyContent: "center",
                    gap: "var(--space-2)",
                    padding: "var(--space-8) var(--space-4)",
                    textAlign: "center",
                  }}
                >
                  <span
                    style={{
                      fontSize: "var(--fz-body)",
                      fontWeight: 600,
                      color: "hsl(var(--foreground))",
                    }}
                  >
                    No data for this correlation
                  </span>
                  <span
                    style={{
                      fontSize: "var(--fz-small)",
                      color: "hsl(var(--muted-foreground))",
                      maxWidth: "300px",
                    }}
                  >
                    Either the correlation hasn't been recorded or this
                    rootRunId doesn't match any tracked event.
                  </span>
                  <button
                    type="button"
                    onClick={close}
                    style={{
                      marginTop: "var(--space-2)",
                      fontSize: "var(--fz-small)",
                      color: "hsl(var(--muted-foreground))",
                      background: "hsl(var(--muted))",
                      border: "none",
                      borderRadius: "var(--radius-pill)",
                      padding: "4px 12px",
                      cursor: "pointer",
                    }}
                  >
                    Close
                  </button>
                </div>
              )}

            {query.data != null && query.data.timeline.length > 0 && (
              <div className="flex flex-col gap-2">
                {query.data.timeline.map((item) => (
                  <TraceRow
                    key={
                      item.kind === "event"
                        ? `event-${item.event.id}`
                        : `job-${item.job.id}`
                    }
                    item={item}
                    onOpen={() =>
                      item.kind === "event"
                        ? goToEvent(item.event.id)
                        : goToJob(item.job.id)
                    }
                  />
                ))}
              </div>
            )}
          </Card>
        </div>
      </SheetContent>
    </Sheet>
  );
}
