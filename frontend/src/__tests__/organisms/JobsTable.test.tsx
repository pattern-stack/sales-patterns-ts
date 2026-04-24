import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import { JobsTable } from "../../organisms/JobsTable";
import type { JobRunView } from "../../features/jobs-events/types-jobs";

const UUID = "7f8e9d2a-1111-2222-3333-444455556666";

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

  it("correlation chip invokes onSelectCorrelation with rootRunId", async () => {
    const onSelect = vi.fn();
    render(
      <JobsTable items={[sample()]} onSelectCorrelation={onSelect} />,
    );
    await userEvent.click(
      screen.getByRole("button", {
        name: `Open correlation trace for run ${UUID}`,
      }),
    );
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
});
