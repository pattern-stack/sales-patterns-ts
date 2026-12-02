import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { Chip } from "../../atoms/Chip";
import { PoolChip } from "../../atoms/PoolChip";
import { POOL_IDS } from "../../atoms/pool-tokens";

describe("PoolChip", () => {
  it("renders with role=img and aria-label containing pool name", () => {
    render(<PoolChip pool="events_inbound" />);
    const chip = screen.getByRole("img");
    expect(chip).toHaveAttribute("aria-label", "Pool: Events Inbound");
  });

  it.each(POOL_IDS)("renders without throwing for %s", (pool) => {
    const { container } = render(<PoolChip pool={pool} />);
    expect(container.firstElementChild).not.toBeNull();
  });

  it("hides icon when showIcon=false", () => {
    const { container } = render(
      <PoolChip pool="billing" showIcon={false} />,
    );
    // No SVG icon should be rendered when showIcon=false
    expect(container.querySelector("svg")).toBeNull();
  });

  it("hides label when showLabel=false", () => {
    render(<PoolChip pool="batch" showLabel={false} />);
    expect(screen.queryByText("Batch")).not.toBeInTheDocument();
  });

  it("PoolChip defaults to the filled Chip variant (solid background)", () => {
    const { container } = render(<PoolChip pool="billing" />);
    const chip = container.firstElementChild as HTMLElement;
    // Filled variant uses the resolved bgColor, never transparent.
    expect(chip.style.backgroundColor).not.toBe("transparent");
    expect(chip.style.backgroundColor).not.toBe("");
  });
});

describe("Chip variant prop (DESIGN-8)", () => {
  it("defaults to variant='filled' — uses bgColor as backgroundColor", () => {
    const { container } = render(
      <Chip bgColor="rgb(10, 20, 30)" inkColor="rgb(200, 200, 200)">
        hello
      </Chip>,
    );
    const chip = container.firstElementChild as HTMLElement;
    expect(chip.style.backgroundColor).toBe("rgb(10, 20, 30)");
    expect(chip.style.color).toBe("rgb(200, 200, 200)");
  });

  it("variant='ghost' renders transparent background and muted-foreground ink", () => {
    const { container } = render(
      <Chip
        bgColor="rgb(10, 20, 30)"
        inkColor="rgb(200, 200, 200)"
        variant="ghost"
      >
        ghost
      </Chip>,
    );
    const chip = container.firstElementChild as HTMLElement;
    expect(chip.style.backgroundColor).toBe("transparent");
    // Ghost ink derives from the muted-foreground theme token, not inkColor.
    expect(chip.style.color).toContain("var(--muted-foreground)");
    expect(chip.className).toContain("bg-transparent");
    expect(chip.className).toContain("text-muted-foreground");
  });

  it("variant='ghost' suppresses the hatched background overlay", () => {
    const { container } = render(
      <Chip
        bgColor="rgb(10, 20, 30)"
        inkColor="rgb(200, 200, 200)"
        variant="ghost"
        hatched
      >
        ghost-hatched
      </Chip>,
    );
    const chip = container.firstElementChild as HTMLElement;
    expect(chip.style.backgroundImage).toBe("");
  });
});
