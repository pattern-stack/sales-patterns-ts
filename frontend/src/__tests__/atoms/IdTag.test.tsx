import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import { IdTag } from "../../atoms/IdTag";

describe("IdTag", () => {
  it("renders truncated display with prefix when id has underscore", () => {
    render(<IdTag id="job_abcdefghij" truncate={4} copyable={false} />);
    expect(screen.getByText("job_abcd…")).toBeInTheDocument();
  });

  it("renders full id in aria-label and title", () => {
    render(<IdTag id="run_xyz123" copyable={false} />);
    const el = screen.getByLabelText("run_xyz123");
    expect(el).toHaveAttribute("title", "run_xyz123");
  });

  it("uses a button with Copy aria-label when copyable=true", () => {
    render(<IdTag id="job_abc123" copyable />);
    expect(
      screen.getByRole("button", { name: "Copy job_abc123" }),
    ).toBeInTheDocument();
  });

  it("calls clipboard.writeText with full id on click", async () => {
    const spy = vi.spyOn(navigator.clipboard, "writeText");
    render(<IdTag id="evt_full_id_here" copyable />);
    await userEvent.click(screen.getByRole("button"));
    expect(spy).toHaveBeenCalledWith("evt_full_id_here");
  });

  it("renders non-interactive code tag when copyable=false", () => {
    const { container } = render(<IdTag id="tst_abc" copyable={false} />);
    expect(container.querySelector("code")).toBeInTheDocument();
    expect(container.querySelector("button")).toBeNull();
  });
});
