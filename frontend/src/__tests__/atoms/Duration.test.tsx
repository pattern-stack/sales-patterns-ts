import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { Duration } from "../../atoms/Duration";

describe("Duration", () => {
  it.each([
    [0, "0ms", "0 milliseconds"],
    [500, "500ms", "500 milliseconds"],
    [1500, "1.5s", "1.5 seconds"],
    [65_000, "1m 5s", "1 minutes 5 seconds"],
    [3_725_000, "1h 2m", "1 hours 2 minutes"],
    [86_400_000, "1d 0h", "1 days 0 hours"],
  ])("formats %i ms as %s (spoken: %s)", (ms, visible, spoken) => {
    const { container } = render(<Duration ms={ms} />);
    const el = container.firstElementChild;
    expect(el?.textContent).toBe(visible);
    expect(el).toHaveAttribute("aria-label", spoken);
  });

  it("honors precision=s override", () => {
    const { container } = render(<Duration ms={1234} precision="s" />);
    expect(container.textContent).toBe("1.2s");
  });

  it("honors precision=ms override", () => {
    const { container } = render(<Duration ms={1234} precision="ms" />);
    expect(container.textContent).toBe("1234ms");
  });

  it("renders the span element", () => {
    render(<Duration ms={100} />);
    expect(screen.getByLabelText("100 milliseconds").tagName).toBe("SPAN");
  });
});
