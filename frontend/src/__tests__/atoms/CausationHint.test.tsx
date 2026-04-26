import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { CausationHint } from "../../atoms/CausationHint";

describe("CausationHint", () => {
  it("renders ← from ?<short-id> with last 4 chars", () => {
    render(<CausationHint upstreamEventId="abc12345-0000-0000-0000-00000000K9Q1" />);
    expect(screen.getByTestId("causation-hint").textContent).toBe("← from ?K9Q1");
  });

  it("uppercases the short id", () => {
    render(<CausationHint upstreamEventId="abc12345-0000-0000-0000-000000000abc" />);
    expect(screen.getByTestId("causation-hint").textContent).toBe("← from ?0ABC");
  });

  it("handles short ids gracefully", () => {
    render(<CausationHint upstreamEventId="ab" />);
    expect(screen.getByTestId("causation-hint").textContent).toBe("← from ?AB");
  });
});
