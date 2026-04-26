import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { Direction } from "../../atoms/Direction";

describe("Direction", () => {
  it("renders ↑ emitted N jobs for change direction", () => {
    render(<Direction direction="change" jobsCount={3} />);
    const el = screen.getByTestId("direction");
    expect(el.getAttribute("data-direction")).toBe("change");
    expect(el.textContent).toMatch(/↑\s+emitted\s+3\s+jobs/);
  });

  it("renders ↑ emitted N jobs for outbound direction", () => {
    render(<Direction direction="outbound" jobsCount={1} />);
    const el = screen.getByTestId("direction");
    expect(el.getAttribute("data-direction")).toBe("outbound");
    expect(el.textContent).toMatch(/↑\s+emitted\s+1\s+jobs/);
  });

  it("renders ↓ inbound N jobs for inbound direction", () => {
    render(<Direction direction="inbound" jobsCount={2} />);
    const el = screen.getByTestId("direction");
    expect(el.getAttribute("data-direction")).toBe("inbound");
    expect(el.textContent).toMatch(/↓\s+inbound\s+2\s+jobs/);
  });

  it("renders count as ? when jobsCount is null", () => {
    render(<Direction direction="change" jobsCount={null} />);
    expect(screen.getByTestId("direction").textContent).toMatch(/↑\s+emitted\s+\?\s+jobs/);
  });

  it("renders count as ? when jobsCount is undefined", () => {
    render(<Direction direction="change" />);
    expect(screen.getByTestId("direction").textContent).toMatch(/↑\s+emitted\s+\?\s+jobs/);
  });

  it("renders 0 jobs as literal 0 (not ?)", () => {
    render(<Direction direction="change" jobsCount={0} />);
    expect(screen.getByTestId("direction").textContent).toMatch(/↑\s+emitted\s+0\s+jobs/);
  });
});
