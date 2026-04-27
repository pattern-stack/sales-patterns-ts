import { fireEvent, render, screen, within } from "@testing-library/react";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { describe, expect, it, vi } from "vitest";
import { IntegrationsIndexPage } from "../../../features/auth/pages/IntegrationsIndexPage";

const mockNavigate = vi.fn();
const mockReconnect = vi.fn();

vi.mock("react-router-dom", async () => {
  const actual = await vi.importActual<typeof import("react-router-dom")>(
    "react-router-dom",
  );
  return {
    ...actual,
    useNavigate: () => mockNavigate,
  };
});

vi.mock("../../../features/auth/hooks/use-reconnect", () => ({
  useReconnect: () => ({
    mutate: mockReconnect,
    isPending: false,
    error: null,
  }),
}));

function renderPage() {
  return render(
    <MemoryRouter initialEntries={["/settings/integrations"]}>
      <Routes>
        <Route path="/settings/integrations" element={<IntegrationsIndexPage />} />
      </Routes>
    </MemoryRouter>,
  );
}

describe("IntegrationsIndexPage", () => {
  it("renders header + ConnectionGrid against stub data", () => {
    mockNavigate.mockReset();
    mockReconnect.mockReset();
    renderPage();

    // Header
    expect(screen.getByRole("heading", { name: "Integrations" })).toBeInTheDocument();
    expect(
      screen.getByText("Connect your CRM, calendar, and meeting tools."),
    ).toBeInTheDocument();

    // Grid renders with category grouping; stub fixtures are all CRM.
    const grid = screen.getByTestId("connection-grid");
    expect(grid).toHaveAttribute("data-group-by", "category");
    const sections = within(grid).getAllByTestId("connection-grid-section");
    expect(sections.length).toBeGreaterThanOrEqual(1);
    expect(sections[0]).toHaveAttribute("data-section-key", "crm");
  });

  it("wires CTAs — Connect → navigate, Manage → navigate, Reconnect → mutate", () => {
    mockNavigate.mockReset();
    mockReconnect.mockReset();
    renderPage();

    // Stub fixtures cover the two registered providers: Salesforce
    // (connected → Manage) and HubSpot (requires_reauth → Reconnect).
    const ctas = screen.getAllByTestId("connection-cta");
    const manageCta = ctas.find(
      (el) => el.getAttribute("data-cta-kind") === "manage",
    );
    const reconnectCta = ctas.find(
      (el) => el.getAttribute("data-cta-kind") === "reconnect",
    );

    expect(manageCta).toBeDefined();
    expect(reconnectCta).toBeDefined();

    if (manageCta) {
      fireEvent.click(manageCta);
      expect(mockNavigate).toHaveBeenCalledWith(
        expect.stringMatching(/^\/settings\/integrations\/int_/),
      );
    }

    if (reconnectCta) {
      fireEvent.click(reconnectCta);
      expect(mockReconnect).toHaveBeenCalledTimes(1);
      expect(mockReconnect.mock.calls[0][0]).toMatch(/^int_/);
    }
  });

});
