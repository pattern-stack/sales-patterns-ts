import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { StatCard } from "../../molecules/StatCard";

describe("StatCard", () => {
  it("renders label + value + sublabel", () => {
    render(
      <StatCard label="Jobs / hr" value="42" sublabel="stable" />,
    );
    expect(screen.getByText("Jobs / hr")).toBeInTheDocument();
    expect(screen.getByText("42")).toBeInTheDocument();
    expect(screen.getByText("stable")).toBeInTheDocument();
  });

  it("renders ellipsis when loading", () => {
    render(<StatCard label="x" value="ignored" loading />);
    expect(screen.getByText("…")).toBeInTheDocument();
    expect(screen.queryByText("ignored")).toBeNull();
  });

  it("carries data-testid='stat-card'", () => {
    render(<StatCard label="x" value="y" />);
    expect(screen.getByTestId("stat-card")).toBeInTheDocument();
  });
});
