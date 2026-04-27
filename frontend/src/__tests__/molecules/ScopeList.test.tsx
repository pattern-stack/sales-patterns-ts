import { render, screen, within } from "@testing-library/react";
import { Calendar, Eye, Pencil } from "lucide-react";
import { describe, expect, it } from "vitest";
import { ScopeList } from "../../molecules/ScopeList";

describe("ScopeList", () => {
  it("renders one ScopeChip per scope, in array order", () => {
    render(
      <ScopeList
        scopes={[
          { key: "a", label: "Read calendar", icon: Calendar },
          { key: "b", label: "openid" },
          { key: "c", label: "Write contacts", icon: Pencil },
        ]}
      />,
    );

    const list = screen.getByRole("list", { name: "OAuth scopes" });
    const items = within(list).getAllByRole("listitem");
    expect(items).toHaveLength(3);

    // Order is preserved (no sorting by granted/etc.)
    expect(items[0]).toHaveTextContent("Read calendar");
    expect(items[1]).toHaveTextContent("openid");
    expect(items[2]).toHaveTextContent("Write contacts");
  });

  it("renders EmptyCell with default hint when scopes is empty and no emptyHint provided", () => {
    render(<ScopeList scopes={[]} />);
    const list = screen.getByRole("list", { name: "OAuth scopes" });
    expect(list).toHaveTextContent("No scopes recorded");
    // No listitems
    expect(within(list).queryAllByRole("listitem")).toHaveLength(0);
  });

  it("renders the supplied emptyHint when scopes is empty", () => {
    render(
      <ScopeList
        scopes={[]}
        emptyHint="No scopes recorded — reconnect to refresh"
      />,
    );
    expect(
      screen.getByText("No scopes recorded — reconnect to refresh"),
    ).toBeInTheDocument();
  });

  it("renders a mix of granted and pending scopes with correct aria labels", () => {
    render(
      <ScopeList
        scopes={[
          { key: "g", label: "Read calendar", icon: Eye, granted: true },
          { key: "p", label: "Write contacts", icon: Pencil, granted: false },
        ]}
      />,
    );

    expect(
      screen.getByLabelText("Scope: Read calendar"),
    ).toBeInTheDocument();
    expect(
      screen.getByLabelText("Scope (pending): Write contacts"),
    ).toBeInTheDocument();
  });

  it("uses gap-1 for compact density (default)", () => {
    render(
      <ScopeList scopes={[{ key: "a", label: "openid" }]} />,
    );
    const list = screen.getByRole("list", { name: "OAuth scopes" });
    expect(list.className).toContain("gap-1");
    expect(list.className).not.toContain("gap-2");
  });

  it("uses gap-2 for comfortable density", () => {
    render(
      <ScopeList
        density="comfortable"
        scopes={[{ key: "a", label: "openid" }]}
      />,
    );
    const list = screen.getByRole("list", { name: "OAuth scopes" });
    expect(list.className).toContain("gap-2");
  });
});
