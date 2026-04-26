import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import { JobsTable } from "../../organisms/JobsTable";
import type { JobRunView } from "../../features/jobs-events/types-jobs";

const UUID = "7f8e9d2a-1111-2222-3333-444455556666";
const PARENT_UUID = "8a8a8a8a-2222-3333-4444-555566667777";
const EVENT_REF = "evt_01HZ7K9QABCDEF";

const sample = (overrides: Partial<JobRunView> = {}): JobRunView => ({
  id: "11111111-1111-1111-1111-111111111111",
  jobType: "test.handler",
  pool: "interactive",
  status: "completed",
  priority: 0,
  scopeEntityType: "opportunity",
  scopeEntityId: "opp-1",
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
  durationMs: 1234,
  createdAt: new Date().toISOString(),
  ...overrides,
});

describe("JobsTable", () => {
  it("renders one jobs-row per item", () => {
    render(
      <JobsTable
        items={[
          sample({ id: "aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa" }),
          sample({ id: "bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb" }),
        ]}
      />,
    );
    expect(screen.getAllByTestId("jobs-row")).toHaveLength(2);
  });

  it("sets data-run-id on each row", () => {
    const id = "cccccccc-cccc-cccc-cccc-cccccccccccc";
    render(<JobsTable items={[sample({ id })]} />);
    expect(screen.getByTestId("jobs-row")).toHaveAttribute("data-run-id", id);
  });

  it("renders empty state when items empty", () => {
    render(<JobsTable items={[]} />);
    expect(screen.getByTestId("jobs-table-empty")).toBeInTheDocument();
  });

  it("renders loading state", () => {
    render(<JobsTable items={[]} loading />);
    expect(screen.getByTestId("jobs-table-loading")).toBeInTheDocument();
  });

  it("renders error with Retry", async () => {
    const onRetry = vi.fn();
    render(
      <JobsTable items={[]} error={new Error("oops")} onRetry={onRetry} />,
    );
    expect(screen.getByRole("alert")).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "Retry" }));
    expect(onRetry).toHaveBeenCalled();
  });

  it("clicking a row invokes onSelectCorrelation with rootRunId", async () => {
    const onSelect = vi.fn();
    render(<JobsTable items={[sample()]} onSelectCorrelation={onSelect} />);
    const dataRows = screen
      .getAllByRole("row")
      .filter((r) => r.closest("[data-testid='jobs-row']") !== null);
    await userEvent.click(dataRows[0]);
    expect(onSelect).toHaveBeenCalledWith(UUID);
  });

  it("running status + null durationMs renders ellipsis", () => {
    render(
      <JobsTable
        items={[sample({ status: "running", durationMs: null })]}
      />,
    );
    expect(screen.getByText("···")).toBeInTheDocument();
  });

  it("pending status + null durationMs renders em dash", () => {
    render(
      <JobsTable
        items={[sample({ status: "pending", durationMs: null })]}
      />,
    );
    expect(screen.getAllByText("—").length).toBeGreaterThan(0);
  });

  describe("column model", () => {
    it("renders headers in Status · When · Handler · Pool · Trigger · Duration · Attempts order", () => {
      render(<JobsTable items={[sample()]} />);
      const headerRow = screen.getAllByRole("row")[0];
      const headers = within(headerRow)
        .getAllByText(/^(Status|When|Handler|Pool|Trigger|Duration|Attempts)$/i)
        .map((el) => el.textContent);
      expect(headers).toEqual([
        "Status",
        "When",
        "Handler",
        "Pool",
        "Trigger",
        "Duration",
        "Attempts",
      ]);
    });

    it("does not render Scope or Correlation header columns", () => {
      render(<JobsTable items={[sample()]} />);
      const headerRow = screen.getAllByRole("row")[0];
      expect(within(headerRow).queryByText(/^Scope$/i)).toBeNull();
      expect(within(headerRow).queryByText(/^Correlation$/i)).toBeNull();
    });

    it("header row uses uppercase mono micro classes", () => {
      render(<JobsTable items={[sample()]} />);
      const headerRow = screen.getAllByRole("row")[0];
      expect(headerRow.className).toMatch(/uppercase/);
      expect(headerRow.className).toMatch(/font-mono/);
      expect(headerRow.className).toMatch(/tracking-wider/);
      expect(headerRow.className).toMatch(/text-xs/);
    });

    it("drops Attempts header in narrow mode", () => {
      render(<JobsTable items={[sample()]} narrow />);
      const headerRow = screen.getAllByRole("row")[0];
      expect(within(headerRow).queryByText(/^Attempts$/i)).toBeNull();
      expect(within(headerRow).getByText(/^Trigger$/i)).toBeInTheDocument();
    });
  });

  describe("Trigger column", () => {
    it("renders TriggerRef with source=event", () => {
      render(
        <JobsTable
          items={[sample({ triggerSource: "event", triggerRef: EVENT_REF })]}
        />,
      );
      const row = screen.getByTestId("jobs-row");
      const cell = within(row).getByTestId("trigger-ref");
      expect(cell.textContent).toContain("event");
      expect(cell.textContent).toMatch(/evt_/);
    });

    it("renders TriggerRef with source=parent", () => {
      render(
        <JobsTable
          items={[sample({ triggerSource: "parent", triggerRef: PARENT_UUID })]}
        />,
      );
      const row = screen.getByTestId("jobs-row");
      const cell = within(row).getByTestId("trigger-ref");
      expect(cell.textContent).toContain("parent");
    });

    it("renders EmptyCell (no trigger-ref) when source=manual", () => {
      render(
        <JobsTable items={[sample({ triggerSource: "manual", triggerRef: null })]} />,
      );
      const row = screen.getByTestId("jobs-row");
      expect(within(row).queryByTestId("trigger-ref")).toBeNull();
      expect(within(row).getAllByText("—").length).toBeGreaterThan(0);
    });

    it("renders EmptyCell when source=event but ref is missing", () => {
      render(
        <JobsTable
          items={[sample({ triggerSource: "event", triggerRef: null })]}
        />,
      );
      const row = screen.getByTestId("jobs-row");
      expect(within(row).queryByTestId("trigger-ref")).toBeNull();
    });
  });
});
