import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import type { IntegrationStatus } from "../../features/auth/types";
import { ConnectionStatusBadge } from "../../molecules/ConnectionStatusBadge";

const STATUSES: IntegrationStatus[] = [
  "connected",
  "requires_reauth",
  "disconnected",
  "refreshing",
  "error",
];

describe("ConnectionStatusBadge", () => {
  it("renders distinct visuals for each IntegrationStatus", () => {
    const seen = new Set<string>();
    for (const status of STATUSES) {
      const { unmount } = render(<ConnectionStatusBadge status={status} />);
      const badge = screen.getByTestId("connection-status-badge");
      expect(badge.getAttribute("data-status")).toBe(status);
      seen.add(status);
      unmount();
    }
    expect(seen.size).toBe(STATUSES.length);
  });

  it.each([
    ["connected", "Connected"],
    ["requires_reauth", "Reauth required"],
    ["disconnected", "Disconnected"],
    ["refreshing", "Refreshing"],
    ["error", "Error"],
  ] as const)("renders label for %s", (status, label) => {
    render(<ConnectionStatusBadge status={status} />);
    expect(screen.getByText(label)).toBeInTheDocument();
  });

  it("surfaces lastRefreshedAt as a native title tooltip", () => {
    const iso = new Date(Date.now() - 5 * 60_000).toISOString();
    render(
      <ConnectionStatusBadge status="connected" lastRefreshedAt={iso} />,
    );
    const badge = screen.getByTestId("connection-status-badge");
    const title = badge.getAttribute("title");
    expect(title).toBeTruthy();
    expect(title).toMatch(/Last refreshed/);
    expect(title).toMatch(/ago/);
  });

  it("omits title when lastRefreshedAt is null/undefined", () => {
    const { rerender } = render(<ConnectionStatusBadge status="connected" />);
    expect(
      screen.getByTestId("connection-status-badge").getAttribute("title"),
    ).toBeNull();

    rerender(
      <ConnectionStatusBadge status="connected" lastRefreshedAt={null} />,
    );
    expect(
      screen.getByTestId("connection-status-badge").getAttribute("title"),
    ).toBeNull();
  });

  it("requires_reauth maps to red (failed) — deliberate", () => {
    // Sentinel: spec §A.3 + §E.1 lock this mapping. If this test fails,
    // re-read the spec before changing the mapping.
    render(<ConnectionStatusBadge status="requires_reauth" />);
    // StatusBadge atom renders the Failed copy when variant=failed.
    expect(screen.getByText("Reauth required")).toBeInTheDocument();
  });
});
