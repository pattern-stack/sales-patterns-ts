import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import { EventsTable } from "../../organisms/EventsTable";
import type { EventView } from "../../features/jobs-events/types";

const sample = (overrides: Partial<EventView> = {}): EventView => ({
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
  it("renders one row per item with data-testid=events-row", () => {
    render(
      <EventsTable
        items={[sample({ id: "aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa" }), sample({ id: "bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb" })]}
      />,
    );
    expect(screen.getAllByTestId("events-row")).toHaveLength(2);
  });

  it("sets data-event-id on each row", () => {
    const id = "cccccccc-cccc-cccc-cccc-cccccccccccc";
    render(<EventsTable items={[sample({ id })]} />);
    expect(screen.getByTestId("events-row")).toHaveAttribute(
      "data-event-id",
      id,
    );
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
    render(
      <EventsTable
        items={[]}
        error={new Error("boom")}
        onRetry={onRetry}
      />,
    );
    expect(screen.getByRole("alert")).toBeInTheDocument();
    expect(screen.getByText("boom")).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "Retry" }));
    expect(onRetry).toHaveBeenCalled();
  });

  it("invokes onSelectCorrelation with the rootRunId when correlation chip clicked", async () => {
    const onSelect = vi.fn();
    const rootRunId = "7f8e9d2a-1111-2222-3333-444455556666";
    render(
      <EventsTable
        items={[sample({ rootRunId })]}
        onSelectCorrelation={onSelect}
      />,
    );
    await userEvent.click(
      screen.getByRole("button", {
        name: `Open correlation trace for run ${rootRunId}`,
      }),
    );
    expect(onSelect).toHaveBeenCalledWith(rootRunId);
  });

  it("highlights the focused row", () => {
    const focusId = "dddddddd-dddd-dddd-dddd-dddddddddddd";
    render(
      <EventsTable
        items={[sample({ id: focusId }), sample({ id: "eeeeeeee-eeee-eeee-eeee-eeeeeeeeeeee" })]}
        focusId={focusId}
      />,
    );
    const rows = screen.getAllByTestId("events-row");
    expect(rows[0]?.className).toContain("border-l-primary");
    expect(rows[1]?.className).not.toContain("border-l-primary");
  });
});
