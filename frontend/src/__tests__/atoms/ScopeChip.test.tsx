import { render, screen } from "@testing-library/react";
import { Calendar, Eye, Pencil } from "lucide-react";
import { describe, expect, it } from "vitest";
import { ScopeChip } from "../../atoms/ScopeChip";

describe("ScopeChip", () => {
  it("renders label text", () => {
    render(<ScopeChip label="Read calendar" />);
    expect(screen.getByText("Read calendar")).toBeInTheDocument();
  });

  it("defaults to granted (no hatched/pending aria)", () => {
    render(<ScopeChip label="openid" />);
    const chip = screen.getByRole("img");
    expect(chip).toHaveAttribute("aria-label", "Scope: openid");
    // Granted = no hatched stripe overlay
    const style = chip.getAttribute("style") ?? "";
    expect(style).not.toContain("repeating-linear-gradient");
  });

  it("granted=true behaves the same as default", () => {
    render(<ScopeChip label="email" granted={true} />);
    const chip = screen.getByRole("img");
    expect(chip).toHaveAttribute("aria-label", "Scope: email");
  });

  it("pending state (granted=false) uses hatched + pending aria-label", () => {
    render(<ScopeChip label="Write deals" granted={false} />);
    const chip = screen.getByRole("img");
    expect(chip).toHaveAttribute("aria-label", "Scope (pending): Write deals");
    // Chip emits a repeating-linear-gradient backgroundImage when hatched
    const style = chip.getAttribute("style") ?? "";
    expect(style).toContain("repeating-linear-gradient");
  });

  it("renders an icon when provided (with aria-hidden)", () => {
    const { container } = render(<ScopeChip label="View" icon={Eye} />);
    const svg = container.querySelector("svg");
    expect(svg).not.toBeNull();
    expect(svg).toHaveAttribute("aria-hidden", "true");
  });

  it("renders without an icon when none is provided", () => {
    const { container } = render(<ScopeChip label="email" />);
    expect(container.querySelector("svg")).toBeNull();
  });

  it("keeps icon visible in pending state", () => {
    const { container } = render(
      <ScopeChip label="Edit" icon={Pencil} granted={false} />,
    );
    expect(container.querySelector("svg")).not.toBeNull();
  });

  it("renders at sm size by default", () => {
    render(<ScopeChip label="Read" icon={Calendar} />);
    const chip = screen.getByRole("img");
    // Chip's sm size = height 19px
    expect(chip).toHaveStyle({ height: "19px" });
  });

  it("renders at md size when requested", () => {
    render(<ScopeChip label="Read" icon={Calendar} size="md" />);
    const chip = screen.getByRole("img");
    // Chip's md size = height 21px
    expect(chip).toHaveStyle({ height: "21px" });
  });
});
