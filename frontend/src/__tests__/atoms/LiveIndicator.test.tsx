import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { LiveIndicator } from "../../atoms/LiveIndicator";

describe("LiveIndicator", () => {
  it("has role=status and aria-live=polite", () => {
    render(<LiveIndicator active />);
    const el = screen.getByRole("status");
    expect(el).toHaveAttribute("aria-live", "polite");
  });

  it("aria-label indicates connected when active", () => {
    render(<LiveIndicator active />);
    expect(screen.getByRole("status")).toHaveAttribute(
      "aria-label",
      "Live — connected",
    );
  });

  it("aria-label indicates paused when inactive", () => {
    render(<LiveIndicator active={false} />);
    expect(screen.getByRole("status")).toHaveAttribute(
      "aria-label",
      "Live — paused",
    );
  });

  it("uses custom label when provided", () => {
    render(<LiveIndicator active label="Streaming" />);
    expect(screen.getByRole("status")).toHaveAttribute(
      "aria-label",
      "Streaming — connected",
    );
    expect(screen.getByText("Streaming")).toBeInTheDocument();
  });
});
