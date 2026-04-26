import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { TriggerRef } from "../../atoms/TriggerRef";

describe("TriggerRef", () => {
  it("renders 'event' label + truncated id when source=event", () => {
    render(<TriggerRef source="event" ref="evt_01HZ7K9QABCDEF" />);
    const cell = screen.getByTestId("trigger-ref");
    expect(cell.textContent).toContain("event");
    // default truncate=6, ID respects underscore prefix split
    expect(cell.textContent).toMatch(/evt_/);
  });

  it("renders 'parent' label + truncated id when source=parent", () => {
    const id = "8a8a8a8a-2222-3333-4444-555566667777";
    render(<TriggerRef source="parent" ref={id} />);
    const cell = screen.getByTestId("trigger-ref");
    expect(cell.textContent).toContain("parent");
    expect(cell.textContent).toContain(id.slice(0, 6));
  });

  it("renders EmptyCell (em dash) when source=manual", () => {
    render(<TriggerRef source="manual" ref={null} />);
    expect(screen.queryByTestId("trigger-ref")).toBeNull();
    expect(screen.getByText("—")).toBeInTheDocument();
  });

  it("renders EmptyCell when source=cron", () => {
    render(<TriggerRef source="cron" ref="0 * * * *" />);
    expect(screen.queryByTestId("trigger-ref")).toBeNull();
    expect(screen.getByText("—")).toBeInTheDocument();
  });

  it("renders EmptyCell when source=schedule", () => {
    render(<TriggerRef source="schedule" ref={null} />);
    expect(screen.queryByTestId("trigger-ref")).toBeNull();
    expect(screen.getByText("—")).toBeInTheDocument();
  });

  it("renders EmptyCell when source=null", () => {
    render(<TriggerRef source={null} ref={null} />);
    expect(screen.queryByTestId("trigger-ref")).toBeNull();
    expect(screen.getByText("—")).toBeInTheDocument();
  });

  it("renders EmptyCell when source=event but ref is missing", () => {
    render(<TriggerRef source="event" ref={null} />);
    expect(screen.queryByTestId("trigger-ref")).toBeNull();
    expect(screen.getByText("—")).toBeInTheDocument();
  });

  it("respects custom truncate length", () => {
    render(<TriggerRef source="parent" ref="abcdefghijklmnop" truncate={4} />);
    const cell = screen.getByTestId("trigger-ref");
    expect(cell.textContent).toContain("abcd");
    expect(cell.textContent).not.toContain("abcde");
  });
});
