import { render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { Timestamp } from "../../atoms/Timestamp";

describe("Timestamp", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-04-23T12:00:00Z"));
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it("renders a <time> element with ISO dateTime", () => {
    render(<Timestamp value="2026-04-23T11:55:00Z" />);
    const el = screen.getByText(/ago|now/);
    expect(el.tagName).toBe("TIME");
    expect(el).toHaveAttribute("dateTime", "2026-04-23T11:55:00.000Z");
  });

  it("formats relative for recent time", () => {
    render(<Timestamp value="2026-04-23T11:58:00Z" />);
    expect(screen.getByText("2m ago")).toBeInTheDocument();
  });

  it("formats as 'just now' when under 60s", () => {
    render(<Timestamp value="2026-04-23T11:59:30Z" />);
    expect(screen.getByText("just now")).toBeInTheDocument();
  });

  it("renders absolute format with locale string", () => {
    const { container } = render(
      <Timestamp value="2026-04-23T11:55:00Z" format="absolute" />,
    );
    // locale-agnostic: just assert a non-empty content that isn't "ago"
    const text = container.textContent ?? "";
    expect(text.length).toBeGreaterThan(0);
    expect(text).not.toMatch(/ago|now/);
  });

  it("includes title attribute when format=both", () => {
    render(<Timestamp value="2026-04-23T11:55:00Z" format="both" />);
    const el = screen.getByText("5m ago");
    expect(el).toHaveAttribute("title");
    expect(el.getAttribute("title")?.length ?? 0).toBeGreaterThan(0);
  });
});
