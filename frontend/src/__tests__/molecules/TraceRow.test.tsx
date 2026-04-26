import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import { TraceRow } from "../../molecules/TraceRow";
import type { TimelineItem } from "../../features/jobs-events/types-jobs";

const EVENT_ID = "11111111-2222-3333-4444-555555555555";
const ROOT_RUN_ID = "aaaaaaaa-bbbb-cccc-dddd-eeeeeeeeeeee";
const JOB_ID = "99999999-8888-7777-6666-555555555555";

function makeEventItem(): TimelineItem {
  return {
    kind: "event",
    at: "2026-04-26T18:33:00.000Z",
    event: {
      id: EVENT_ID,
      type: "crm.opportunity.created",
      pool: "events_inbound",
      direction: "inbound",
      aggregateType: "Opportunity",
      aggregateId: "opp_001",
      tenantId: null,
      occurredAt: "2026-04-26T18:33:00.000Z",
      processedAt: null,
      payload: {},
      metadata: {},
      rootRunId: ROOT_RUN_ID,
      source: "inbound",
      status: "processed",
      error: null,
    },
  };
}

function makeJobItem(overrides: Partial<{ status: string; durationMs: number | null; error: unknown }> = {}): TimelineItem {
  return {
    kind: "job",
    at: "2026-04-26T18:33:01.000Z",
    job: {
      id: JOB_ID,
      jobType: "crm.sync.poll",
      pool: "crm_sync",
      status: overrides.status ?? "running",
      priority: 0,
      scopeEntityType: null,
      scopeEntityId: null,
      tenantId: null,
      rootRunId: ROOT_RUN_ID,
      parentRunId: null,
      error: overrides.error ?? null,
      attempts: 1,
      triggerSource: "manual",
      triggerRef: null,
      runAt: "2026-04-26T18:33:00.000Z",
      startedAt: "2026-04-26T18:33:00.000Z",
      finishedAt: null,
      durationMs: overrides.durationMs ?? 1234,
      createdAt: "2026-04-26T18:33:00.000Z",
    },
  } as TimelineItem;
}

describe("TraceRow", () => {
  describe("glyphs", () => {
    it("renders diamond glyph for event rows", () => {
      render(<TraceRow item={makeEventItem()} />);
      const row = screen.getByTestId("trace-row");
      expect(row).toHaveAttribute("data-kind", "event");
      expect(row.textContent).toContain("◇");
    });

    it("renders square glyph for job rows", () => {
      render(<TraceRow item={makeJobItem()} />);
      const row = screen.getByTestId("trace-row");
      expect(row).toHaveAttribute("data-kind", "job");
      expect(row.textContent).toContain("▧");
    });
  });

  describe("indent levels", () => {
    it.each([
      [0, 0],
      [1, 24],
      [2, 48],
      [3, 72],
    ] as const)("indent=%i applies %ipx left margin", (indent, px) => {
      render(<TraceRow item={makeEventItem()} indent={indent} />);
      const row = screen.getByTestId("trace-row");
      expect(row).toHaveAttribute("data-indent", String(indent));
      expect(row.style.marginLeft).toBe(`${px}px`);
    });

    it("draws a connector line on the left when indent > 0", () => {
      render(<TraceRow item={makeEventItem()} indent={2} />);
      const row = screen.getByTestId("trace-row");
      expect(row.style.borderLeft).not.toBe("");
    });

    it("does NOT draw a connector at indent=0", () => {
      render(<TraceRow item={makeEventItem()} indent={0} />);
      const row = screen.getByTestId("trace-row");
      expect(row.style.borderLeft).toBe("");
    });
  });

  describe("focused", () => {
    it("appends '— this event' when focused=true", () => {
      render(<TraceRow item={makeEventItem()} focused />);
      expect(screen.getByTestId("trace-row-focus-marker")).toHaveTextContent(
        "— this event",
      );
      expect(screen.getByTestId("trace-row")).toHaveAttribute(
        "data-focused",
        "true",
      );
    });

    it("omits the focus marker by default", () => {
      render(<TraceRow item={makeEventItem()} />);
      expect(screen.queryByTestId("trace-row-focus-marker")).toBeNull();
    });

    it("focus marker also works on job rows", () => {
      render(<TraceRow item={makeJobItem()} focused />);
      expect(screen.getByTestId("trace-row-focus-marker")).toBeInTheDocument();
    });
  });

  describe("job status", () => {
    it("renders status chip inline with title for jobs", () => {
      render(<TraceRow item={makeJobItem({ status: "running" })} />);
      // StatusBadge renders the human label
      expect(screen.getByText("Running")).toBeInTheDocument();
    });

    it("renders 'Completed' status for completed jobs", () => {
      render(<TraceRow item={makeJobItem({ status: "completed" })} />);
      expect(screen.getByText("Completed")).toBeInTheDocument();
    });

    it("does not render a status chip for events", () => {
      render(<TraceRow item={makeEventItem()} />);
      expect(screen.queryByText("Running")).toBeNull();
      expect(screen.queryByText("Completed")).toBeNull();
    });

    it("renders error message when job has an error", () => {
      render(
        <TraceRow
          item={makeJobItem({ status: "failed", error: { message: "boom" } })}
        />,
      );
      expect(screen.getByText("boom")).toBeInTheDocument();
    });
  });

  describe("interaction", () => {
    it("invokes onOpen when clicked", async () => {
      const onOpen = vi.fn();
      render(<TraceRow item={makeEventItem()} onOpen={onOpen} />);
      await userEvent.click(screen.getByRole("row"));
      expect(onOpen).toHaveBeenCalledTimes(1);
    });
  });

  describe("matrix smoke", () => {
    const kinds: Array<"event" | "job"> = ["event", "job"];
    const indents = [0, 1, 2, 3] as const;
    const focuses = [false, true];

    for (const kind of kinds) {
      for (const indent of indents) {
        for (const focused of focuses) {
          it(`renders ${kind} indent=${indent} focused=${focused}`, () => {
            const item = kind === "event" ? makeEventItem() : makeJobItem();
            render(
              <TraceRow item={item} indent={indent} focused={focused} />,
            );
            const row = screen.getByTestId("trace-row");
            expect(row).toHaveAttribute("data-kind", kind);
            expect(row).toHaveAttribute("data-indent", String(indent));
            if (focused) {
              expect(
                screen.getByTestId("trace-row-focus-marker"),
              ).toBeInTheDocument();
            }
          });
        }
      }
    }
  });
});
