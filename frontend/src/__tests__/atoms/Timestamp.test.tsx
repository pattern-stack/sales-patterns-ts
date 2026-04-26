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

  it("formats as 'just now' when under 5s", () => {
    render(<Timestamp value="2026-04-23T11:59:58Z" />);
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
    // format="both" → display absolute, title relative.
    const time = document.querySelector("time");
    expect(time).not.toBeNull();
    expect(time?.getAttribute("title")).toMatch(/ago|now/);
  });

  it("formats seconds when between 5s and 60s ago (relative)", () => {
    render(<Timestamp value="2026-04-23T11:59:55Z" format="relative" />);
    expect(screen.getByText("5s ago")).toBeInTheDocument();
  });

  it("format=relative includes absolute string in title (DESIGN-3 default)", () => {
    render(<Timestamp value="2026-04-23T11:55:00Z" format="relative" />);
    const time = document.querySelector("time");
    expect(time).not.toBeNull();
    const title = time?.getAttribute("title") ?? "";
    expect(title.length).toBeGreaterThan(0);
    expect(title).not.toMatch(/ago|now/);
  });
});
