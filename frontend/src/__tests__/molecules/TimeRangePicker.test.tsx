import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import { TimeRangePicker, resolveRange } from "../../molecules/TimeRangePicker";

describe("resolveRange", () => {
  // resolveRange truncates `since` to the minute for query-key stability;
  // tolerances below account for up to 60s of truncation drift.
  it("produces a sinceISO ~1h in the past for last_1h", () => {
    const { sinceISO } = resolveRange("last_1h");
    const diff = Date.now() - new Date(sinceISO).getTime();
    expect(diff).toBeGreaterThanOrEqual(60 * 60_000 - 5_000);
    expect(diff).toBeLessThanOrEqual(61 * 60_000 + 5_000);
  });

  it("produces a sinceISO ~24h in the past for last_24h", () => {
    const { sinceISO } = resolveRange("last_24h");
    const diff = Date.now() - new Date(sinceISO).getTime();
    expect(diff).toBeGreaterThanOrEqual(24 * 60 * 60_000 - 5_000);
    expect(diff).toBeLessThanOrEqual(24 * 60 * 60_000 + 60 * 60_000);
  });
});

describe("TimeRangePicker", () => {
  it("marks the active preset with aria-pressed", () => {
    render(<TimeRangePicker value="last_24h" onChange={() => {}} />);
    expect(
      screen.getByRole("button", { name: "Last 24h" }),
    ).toHaveAttribute("aria-pressed", "true");
    expect(
      screen.getByRole("button", { name: "Last hour" }),
    ).toHaveAttribute("aria-pressed", "false");
  });

  it("fires onChange when clicked", async () => {
    const onChange = vi.fn();
    render(<TimeRangePicker value="last_1h" onChange={onChange} />);
    await userEvent.click(screen.getByRole("button", { name: "Last 24h" }));
    expect(onChange).toHaveBeenCalledWith("last_24h");
  });
});
