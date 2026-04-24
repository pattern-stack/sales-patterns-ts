import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { PoolChip } from "../../atoms/PoolChip";
import { POOL_IDS, POOL_TOKENS } from "../../atoms/pool-tokens";

describe("PoolChip", () => {
  it("renders with role=img and aria-label containing pool name", () => {
    render(<PoolChip pool="events_inbound" />);
    const chip = screen.getByRole("img");
    expect(chip).toHaveAttribute("aria-label", "Pool: Events Inbound");
  });

  it.each(POOL_IDS)("applies expected category class for %s", (pool) => {
    const { container } = render(<PoolChip pool={pool} />);
    const chip = container.firstElementChild;
    expect(chip).not.toBeNull();
    expect(chip?.className).toContain(POOL_TOKENS[pool].categoryClass);
  });

  it("hides icon when showIcon=false", () => {
    const { container } = render(
      <PoolChip pool="billing" showIcon={false} />,
    );
    expect(container.textContent).not.toContain(POOL_TOKENS.billing.icon);
  });

  it("hides label when showLabel=false", () => {
    render(<PoolChip pool="batch" showLabel={false} />);
    expect(screen.queryByText("Batch")).not.toBeInTheDocument();
  });
});
