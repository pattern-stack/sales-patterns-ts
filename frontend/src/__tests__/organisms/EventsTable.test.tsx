import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { EventsTable } from "../../organisms/EventsTable";
import type { EventView } from "../../features/jobs-events/types";

// EventView doesn't yet expose `causedBy` or `downstreamJobsCount` on
// the wire — DESIGN-3 renders both defensively. Tests pass them as
// extra fields cast through the same widened shape the component uses.
type EventViewMaybeWired = EventView & {
  causedBy?: { id: string } | null;
  downstreamJobsCount?: number | null;
};

const sample = (overrides: Partial<EventViewMaybeWired> = {}): EventViewMaybeWired => ({
  id: "11111111-1111-1111-1111-111111111111",
  type: "test.event",
  aggregateId: "agg-1",
  aggregateType: "test",
  pool: "interactive",
  direction: "change",
  tenantId: null,
  rootRunId: "7f8e9d2a-1111-2222-3333-444455556666",
  source: "emitted",
  status: "processed",
  error: null,
  payload: {},
  metadata: null,
  occurredAt: new Date().toISOString(),
  processedAt: null,
  ...overrides,
});

describe("EventsTable", () => {
  // Default: rollup flag OFF (no `?rollup=on` in URL).
  beforeEach(() => {
    window.history.replaceState({}, "", "/");
  });
  afterEach(() => {
    window.history.replaceState({}, "", "/");
  });

  it("renders one row per item with data-testid=events-row", () => {
    render(
      <EventsTable
        items={[
          sample({ id: "aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa" }),
          sample({ id: "bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb" }),
        ]}
      />,
    );
    expect(screen.getAllByTestId("events-row")).toHaveLength(2);
  });

  it("sets data-event-id on each row", () => {
    const id = "cccccccc-cccc-cccc-cccc-cccccccccccc";
    render(<EventsTable items={[sample({ id })]} />);
    expect(screen.getByTestId("events-row")).toHaveAttribute("data-event-id", id);
  });

  it("renders empty state when items is empty", () => {
    render(<EventsTable items={[]} />);
    expect(screen.getByTestId("events-table-empty")).toBeInTheDocument();
  });

  it("renders loading skeletons when loading and no items", () => {
    render(<EventsTable items={[]} loading />);
    expect(screen.getByTestId("events-table-loading")).toBeInTheDocument();
  });

  it("renders error block with retry when error + onRetry", async () => {
    const onRetry = vi.fn();
    render(<EventsTable items={[]} error={new Error("boom")} onRetry={onRetry} />);
    expect(screen.getByRole("alert")).toBeInTheDocument();
    expect(screen.getByText("boom")).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "Retry" }));
    expect(onRetry).toHaveBeenCalled();
  });

  it("highlights the focused row", () => {
    const focusId = "dddddddd-dddd-dddd-dddd-dddddddddddd";
    render(
      <EventsTable
        items={[
          sample({ id: focusId }),
          sample({ id: "eeeeeeee-eeee-eeee-eeee-eeeeeeeeeeee" }),
        ]}
        focusId={focusId}
      />,
    );
    // Focused row exists; second row exists separately (Row uses different
    // selected styling — assert via testid ordering).
    const rows = screen.getAllByTestId("events-row");
    expect(rows).toHaveLength(2);
    expect(rows[0]?.getAttribute("data-event-id")).toBe(focusId);
  });

  // --- DESIGN-3 acceptance ---

  it("does NOT render a visible header row (sr-only only)", () => {
    render(<EventsTable items={[sample()]} />);
    const header = screen.getAllByRole("row").find((r) => r.classList.contains("sr-only"));
    expect(header).toBeDefined();
    // No visible Status / Correlation header text either.
    expect(screen.queryByText("Status")).toBeNull();
    expect(screen.queryByText("Correlation")).toBeNull();
  });

  it("does NOT render a Status column / status badge", () => {
    render(<EventsTable items={[sample({ status: "processed" })]} />);
    // The literal status word should not appear as a visible chip in the row.
    expect(screen.queryByText("processed")).toBeNull();
    expect(screen.queryByText("completed")).toBeNull();
  });

  it("does NOT render a Correlation column", () => {
    const rootRunId = "7f8e9d2a-1111-2222-3333-444455556666";
    render(<EventsTable items={[sample({ rootRunId })]} />);
    // First 8 chars of rootRunId would have appeared in the old correlation cell.
    expect(screen.queryByText(rootRunId.slice(0, 8))).toBeNull();
  });

  it("renders ↑ emitted N jobs for change/outbound direction", () => {
    render(
      <EventsTable
        items={[sample({ direction: "change", downstreamJobsCount: 3 })]}
      />,
    );
    const cell = screen.getByTestId("direction");
    expect(cell.getAttribute("data-direction")).toBe("change");
    expect(cell.textContent).toMatch(/↑\s+emitted\s+3\s+jobs/);
  });

  it("renders ↑ emitted N jobs for outbound direction", () => {
    render(
      <EventsTable
        items={[sample({ direction: "outbound", downstreamJobsCount: 1 })]}
      />,
    );
    const cell = screen.getByTestId("direction");
    expect(cell.textContent).toMatch(/↑\s+emitted\s+1\s+jobs/);
  });

  it("renders ↓ inbound N jobs for inbound direction", () => {
    render(
      <EventsTable
        items={[sample({ direction: "inbound", downstreamJobsCount: 2 })]}
      />,
    );
    const cell = screen.getByTestId("direction");
    expect(cell.getAttribute("data-direction")).toBe("inbound");
    expect(cell.textContent).toMatch(/↓\s+inbound\s+2\s+jobs/);
  });

  it("falls back to '?' when downstreamJobsCount is missing on the wire", () => {
    render(<EventsTable items={[sample({ direction: "change" })]} />);
    const cell = screen.getByTestId("direction");
    expect(cell.textContent).toMatch(/↑\s+emitted\s+\?\s+jobs/);
  });

  it("renders the inline causation hint with the upstream short id", () => {
    render(
      <EventsTable
        items={[
          sample({
            causedBy: { id: "abc12345-0000-0000-0000-00000000K9Q1" },
          }),
        ]}
      />,
    );
    const hint = screen.getByTestId("causation-hint");
    // Last 4 chars uppercased.
    expect(hint.textContent).toBe("← from ?K9Q1");
  });

  it("omits causation hint when causedBy is absent", () => {
    render(<EventsTable items={[sample({ causedBy: null })]} />);
    expect(screen.queryByTestId("causation-hint")).toBeNull();
  });

  it("renders relative time on the When cell with absolute on hover", () => {
    const occurredAt = new Date(Date.now() - 5 * 60_000).toISOString();
    render(<EventsTable items={[sample({ occurredAt })]} />);
    const time = screen.getByText(/5m ago|just now/i);
    expect(time.tagName.toLowerCase()).toBe("time");
    // Absolute string is in the title attribute.
    expect(time.getAttribute("title")).not.toBeNull();
  });

  it("does NOT render the rollup chevron by default", () => {
    render(
      <EventsTable
        items={[
          sample({
            id: "aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa",
            type: "deal.updated",
          }),
          sample({
            id: "bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb",
            type: "deal.field_changed",
          }),
        ]}
      />,
    );
    expect(screen.queryByTestId("events-rollup-chevron")).toBeNull();
    // Both rows visible (not collapsed) when rollup is off.
    expect(screen.getAllByTestId("events-row")).toHaveLength(2);
  });

  it("renders the rollup chevron and collapses children when ?rollup=on", () => {
    window.history.replaceState({}, "", "/?rollup=on");
    render(
      <EventsTable
        items={[
          sample({
            id: "aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa",
            type: "deal.updated",
          }),
          sample({
            id: "bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb",
            type: "deal.field_changed",
          }),
        ]}
      />,
    );
    expect(screen.getByTestId("events-rollup-chevron")).toBeInTheDocument();
    // Child row hidden until expanded.
    expect(screen.getAllByTestId("events-row")).toHaveLength(1);
  });
});
