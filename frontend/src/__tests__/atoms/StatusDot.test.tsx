import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { StatusDot, type StatusDotVariant } from "../../atoms/StatusDot";

describe("StatusDot", () => {
  it("renders with role=status and default aria-label", () => {
    render(<StatusDot status="running" />);
    const el = screen.getByRole("status");
    expect(el).toHaveAttribute("aria-label", "Status: running");
  });

  it("accepts custom label override", () => {
    render(<StatusDot status="failed" label="Build failed" />);
    expect(screen.getByRole("status")).toHaveAttribute(
      "aria-label",
      "Build failed",
    );
  });

  it("sets aria-live=polite when running (auto-pulse)", () => {
    render(<StatusDot status="running" />);
    expect(screen.getByRole("status")).toHaveAttribute("aria-live", "polite");
  });

  it("does not set aria-live when not pulsing", () => {
    render(<StatusDot status="completed" />);
    expect(screen.getByRole("status")).not.toHaveAttribute("aria-live");
  });

  it.each<StatusDotVariant>([
    "pending",
    "running",
    "waiting",
    "completed",
    "failed",
    "timed_out",
    "canceled",
  ])("renders variant %s without throwing", (variant) => {
    render(<StatusDot status={variant} />);
    expect(screen.getByRole("status")).toBeInTheDocument();
  });
});
