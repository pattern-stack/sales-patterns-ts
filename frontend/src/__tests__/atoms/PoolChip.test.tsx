import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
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
});
