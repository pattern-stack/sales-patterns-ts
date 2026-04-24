import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import { CorrelationId } from "../../atoms/CorrelationId";

const UUID = "7f8e9d2a-1111-2222-3333-444455556666";

describe("CorrelationId", () => {
  it("renders as non-interactive code when onOpen is absent", () => {
    const { container } = render(<CorrelationId rootRunId={UUID} />);
    expect(container.querySelector("code")).toBeInTheDocument();
    expect(container.querySelector("button")).toBeNull();
  });

  it("renders as button with 'Open correlation trace' aria-label when onOpen present", () => {
    render(<CorrelationId rootRunId={UUID} onOpen={() => {}} />);
    const btn = screen.getByRole("button");
    expect(btn).toHaveAttribute(
      "aria-label",
      `Open correlation trace for run ${UUID}`,
    );
  });

  it("invokes onOpen with the raw UUID on click", async () => {
    const onOpen = vi.fn();
    render(<CorrelationId rootRunId={UUID} onOpen={onOpen} />);
    await userEvent.click(screen.getByRole("button"));
    expect(onOpen).toHaveBeenCalledWith(UUID);
  });

  it("invokes onOpen on Enter keypress", async () => {
    const onOpen = vi.fn();
    render(<CorrelationId rootRunId={UUID} onOpen={onOpen} />);
    const btn = screen.getByRole("button");
    btn.focus();
    await userEvent.keyboard("{Enter}");
    expect(onOpen).toHaveBeenCalledWith(UUID);
  });

  it("shows visual 'corr' label prefix with truncated UUID", () => {
    render(<CorrelationId rootRunId={UUID} truncate={6} />);
    expect(screen.getByText("corr 7f8e9d…")).toBeInTheDocument();
  });
});
