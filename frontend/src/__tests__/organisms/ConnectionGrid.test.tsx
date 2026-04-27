import { fireEvent, render, screen, within } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { CATEGORY_ORDER, ConnectionGrid } from "../../organisms/ConnectionGrid";
import type {
  IntegrationStatus,
  IntegrationSummary,
  ProviderRegistryEntry,
} from "../../features/auth/types";

function makeProvider(
  key: string,
  category: ProviderRegistryEntry["category"],
  name?: string,
): ProviderRegistryEntry {
  return {
    key,
    name: name ?? key,
    description: `${key} description`,
    iconUrl: `/${key}.svg`,
    category,
    authMethod: "oauth2",
    scopes: [],
  };
}

function makeIntegration(
  provider: string,
  status: IntegrationStatus,
  id?: string,
): IntegrationSummary {
  return {
    id: id ?? `int-${provider}`,
    provider,
    status,
  };
}

function buildMap(items: IntegrationSummary[]): Map<string, IntegrationSummary> {
  const m = new Map<string, IntegrationSummary>();
  for (const i of items) m.set(i.provider, i);
  return m;
}

describe("ConnectionGrid", () => {
  it("CATEGORY_ORDER lists canonical categories in the locked order", () => {
    expect(CATEGORY_ORDER).toEqual([
      "crm",
      "email",
      "calendar",
      "transcripts",
      "comms",
      "docs",
    ]);
  });

  it("renders empty state card when providers is empty", () => {
    render(
      <ConnectionGrid
        providers={[]}
        integrationsByProvider={new Map()}
        onConnect={vi.fn()}
        onManage={vi.fn()}
        onReconnect={vi.fn()}
      />,
    );
    expect(screen.getByTestId("connection-grid-empty")).toBeInTheDocument();
    expect(screen.getByTestId("connection-grid-empty")).toHaveTextContent(
      "No integrations yet",
    );
  });

  describe("groupBy='category' (default)", () => {
    const providers: ProviderRegistryEntry[] = [
      makeProvider("salesforce-crm", "crm", "Salesforce"),
      makeProvider("hubspot-crm", "crm", "HubSpot"),
      makeProvider("fathom", "transcripts", "Fathom"),
      makeProvider("slack", "comms", "Slack"),
    ];

    it("renders one section per category in CATEGORY_ORDER", () => {
      render(
        <ConnectionGrid
          providers={providers}
          integrationsByProvider={new Map()}
          onConnect={vi.fn()}
          onManage={vi.fn()}
          onReconnect={vi.fn()}
        />,
      );
      const sections = screen.getAllByTestId("connection-grid-section");
      expect(sections.map((s) => s.dataset.sectionKey)).toEqual([
        "crm",
        "transcripts",
        "comms",
      ]);
    });

    it("section header shows label + count", () => {
      render(
        <ConnectionGrid
          providers={providers}
          integrationsByProvider={new Map()}
          onConnect={vi.fn()}
          onManage={vi.fn()}
          onReconnect={vi.fn()}
        />,
      );
      const headers = screen.getAllByTestId("connection-grid-section-header");
      const text = headers.map((h) => h.textContent);
      expect(text).toContain("CRM · 2");
      expect(text).toContain("Transcripts · 1");
      expect(text).toContain("Comms · 1");
    });

    it("floats requires_reauth card to top within its category", () => {
      const integrations = buildMap([
        makeIntegration("salesforce-crm", "connected"),
        makeIntegration("hubspot-crm", "requires_reauth"),
      ]);
      render(
        <ConnectionGrid
          providers={providers}
          integrationsByProvider={integrations}
          onConnect={vi.fn()}
          onManage={vi.fn()}
          onReconnect={vi.fn()}
        />,
      );
      const crmSection = screen.getAllByTestId("connection-grid-section").find(
        (s) => s.dataset.sectionKey === "crm",
      );
      expect(crmSection).toBeDefined();
      const cards = within(crmSection!).getAllByTestId("connection-card");
      expect(cards[0].dataset.status).toBe("requires_reauth");
      expect(cards[1].dataset.status).toBe("connected");
    });

    it("default groupBy is 'category'", () => {
      render(
        <ConnectionGrid
          providers={providers}
          integrationsByProvider={new Map()}
          onConnect={vi.fn()}
          onManage={vi.fn()}
          onReconnect={vi.fn()}
        />,
      );
      expect(screen.getByTestId("connection-grid")).toHaveAttribute(
        "data-group-by",
        "category",
      );
    });
  });

  describe("groupBy='status'", () => {
    it("groups providers by status with action-required first", () => {
      const providers: ProviderRegistryEntry[] = [
        makeProvider("salesforce-crm", "crm"),
        makeProvider("hubspot-crm", "crm"),
        makeProvider("fathom", "transcripts"),
      ];
      const integrations = buildMap([
        makeIntegration("salesforce-crm", "connected"),
        makeIntegration("hubspot-crm", "requires_reauth"),
      ]);
      render(
        <ConnectionGrid
          providers={providers}
          integrationsByProvider={integrations}
          onConnect={vi.fn()}
          onManage={vi.fn()}
          onReconnect={vi.fn()}
          groupBy="status"
        />,
      );
      const sections = screen.getAllByTestId("connection-grid-section");
      expect(sections.map((s) => s.dataset.sectionKey)).toEqual([
        "requires_reauth",
        "connected",
        "disconnected",
      ]);
    });

    it("omits status sections that have no providers", () => {
      const providers: ProviderRegistryEntry[] = [
        makeProvider("salesforce-crm", "crm"),
      ];
      const integrations = buildMap([
        makeIntegration("salesforce-crm", "connected"),
      ]);
      render(
        <ConnectionGrid
          providers={providers}
          integrationsByProvider={integrations}
          onConnect={vi.fn()}
          onManage={vi.fn()}
          onReconnect={vi.fn()}
          groupBy="status"
        />,
      );
      const sections = screen.getAllByTestId("connection-grid-section");
      expect(sections).toHaveLength(1);
      expect(sections[0].dataset.sectionKey).toBe("connected");
    });
  });

  describe("groupBy='none'", () => {
    it("renders a single 'all' section preserving providers order", () => {
      const providers: ProviderRegistryEntry[] = [
        makeProvider("fathom", "transcripts", "Fathom"),
        makeProvider("salesforce-crm", "crm", "Salesforce"),
      ];
      render(
        <ConnectionGrid
          providers={providers}
          integrationsByProvider={new Map()}
          onConnect={vi.fn()}
          onManage={vi.fn()}
          onReconnect={vi.fn()}
          groupBy="none"
        />,
      );
      const sections = screen.getAllByTestId("connection-grid-section");
      expect(sections).toHaveLength(1);
      expect(sections[0].dataset.sectionKey).toBe("all");
      const cards = within(sections[0]).getAllByTestId("connection-card");
      expect(cards).toHaveLength(2);
    });
  });

  describe("CTA wiring", () => {
    const providers: ProviderRegistryEntry[] = [
      makeProvider("salesforce-crm", "crm"),
      makeProvider("hubspot-crm", "crm"),
      makeProvider("slack", "comms"),
    ];

    it("onConnect is called with the provider key when no integration exists", () => {
      const onConnect = vi.fn();
      render(
        <ConnectionGrid
          providers={[providers[0]]}
          integrationsByProvider={new Map()}
          onConnect={onConnect}
          onManage={vi.fn()}
          onReconnect={vi.fn()}
        />,
      );
      fireEvent.click(screen.getByTestId("connection-cta"));
      expect(onConnect).toHaveBeenCalledWith("salesforce-crm");
    });

    it("onManage is called with the integration id for connected providers", () => {
      const onManage = vi.fn();
      const integrations = buildMap([
        makeIntegration("salesforce-crm", "connected", "int-sfdc"),
      ]);
      render(
        <ConnectionGrid
          providers={[providers[0]]}
          integrationsByProvider={integrations}
          onConnect={vi.fn()}
          onManage={onManage}
          onReconnect={vi.fn()}
        />,
      );
      fireEvent.click(screen.getByTestId("connection-cta"));
      expect(onManage).toHaveBeenCalledWith("int-sfdc");
    });

    it("onReconnect is called with the integration id for requires_reauth providers", () => {
      const onReconnect = vi.fn();
      const integrations = buildMap([
        makeIntegration("hubspot-crm", "requires_reauth", "int-hub"),
      ]);
      render(
        <ConnectionGrid
          providers={[providers[1]]}
          integrationsByProvider={integrations}
          onConnect={vi.fn()}
          onManage={vi.fn()}
          onReconnect={onReconnect}
        />,
      );
      fireEvent.click(screen.getByTestId("connection-cta"));
      expect(onReconnect).toHaveBeenCalledWith("int-hub");
    });
  });

  it("uses responsive Tailwind grid columns", () => {
    const providers: ProviderRegistryEntry[] = [makeProvider("salesforce-crm", "crm")];
    const { container } = render(
      <ConnectionGrid
        providers={providers}
        integrationsByProvider={new Map()}
        onConnect={vi.fn()}
        onManage={vi.fn()}
        onReconnect={vi.fn()}
      />,
    );
    const grid = container.querySelector(".grid-cols-1");
    expect(grid).not.toBeNull();
    expect(grid!.className).toContain("sm:grid-cols-2");
    expect(grid!.className).toContain("lg:grid-cols-3");
  });
});
