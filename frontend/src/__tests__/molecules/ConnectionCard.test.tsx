import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { ConnectionCard } from "../../molecules/ConnectionCard";
import type {
  IntegrationStatus,
  IntegrationSummary,
  ProviderRegistryEntry,
} from "../../features/auth/types";

const PROVIDER: ProviderRegistryEntry = {
  key: "hubspot-crm",
  name: "HubSpot",
  description: "Sync deals, companies, and contacts.",
  iconUrl: "/hubspot.svg",
  category: "crm",
  authMethod: "oauth2",
  scopes: [],
};

function makeIntegration(
  status: IntegrationStatus,
  overrides: Partial<IntegrationSummary> = {},
): IntegrationSummary {
  return {
    id: "int-1",
    provider: PROVIDER.key,
    status,
    externalAccountLabel: "acme@hubspot.com",
    lastRefreshedAt: "2026-04-26T12:00:00.000Z",
    ...overrides,
  };
}

const STATUSES: IntegrationStatus[] = [
  "connected",
  "requires_reauth",
  "disconnected",
  "refreshing",
  "error",
];

describe("ConnectionCard", () => {
  it("renders Connect CTA when integration is null", () => {
    const onConnect = vi.fn();
    render(
      <ConnectionCard
        provider={PROVIDER}
        integration={null}
        onConnect={onConnect}
      />,
    );
    const cta = screen.getByTestId("connection-cta");
    expect(cta).toHaveTextContent("Connect");
    expect(cta).toHaveAttribute("data-cta-kind", "connect");
    expect(cta).not.toBeDisabled();
    fireEvent.click(cta);
    expect(onConnect).toHaveBeenCalledTimes(1);
  });

  it("renders Manage CTA on connected and fires onManage", () => {
    const onManage = vi.fn();
    render(
      <ConnectionCard
        provider={PROVIDER}
        integration={makeIntegration("connected")}
        onManage={onManage}
      />,
    );
    const cta = screen.getByTestId("connection-cta");
    expect(cta).toHaveTextContent("Manage");
    expect(cta).toHaveAttribute("data-cta-kind", "manage");
    fireEvent.click(cta);
    expect(onManage).toHaveBeenCalledTimes(1);
  });

  it("renders Reconnect CTA on requires_reauth and fires onReconnect", () => {
    const onReconnect = vi.fn();
    render(
      <ConnectionCard
        provider={PROVIDER}
        integration={makeIntegration("requires_reauth")}
        onReconnect={onReconnect}
      />,
    );
    const cta = screen.getByTestId("connection-cta");
    expect(cta).toHaveTextContent("Reconnect");
    expect(cta).toHaveAttribute("data-cta-kind", "reconnect");
    fireEvent.click(cta);
    expect(onReconnect).toHaveBeenCalledTimes(1);
  });

  it("disables CTA for refreshing / error / disconnected and does not fire", () => {
    for (const status of ["refreshing", "error", "disconnected"] as const) {
      const onManage = vi.fn();
      const { unmount } = render(
        <ConnectionCard
          provider={PROVIDER}
          integration={makeIntegration(status)}
          onManage={onManage}
        />,
      );
      const cta = screen.getByTestId("connection-cta");
      expect(cta).toBeDisabled();
      fireEvent.click(cta);
      expect(onManage).not.toHaveBeenCalled();
      unmount();
    }
  });

  it("status × size matrix renders the badge for every status at md and lg", () => {
    for (const status of STATUSES) {
      for (const size of ["md", "lg"] as const) {
        const { unmount } = render(
          <ConnectionCard
            provider={PROVIDER}
            integration={makeIntegration(status)}
            size={size}
          />,
        );
        const card = screen.getByTestId("connection-card");
        expect(card).toHaveAttribute("data-size", size);
        expect(card).toHaveAttribute("data-status", status);
        // AUTH-4 stub renders the status text; once swapped this assertion
        // moves to the real badge's accessible name.
        expect(screen.getByTestId("status-stub")).toHaveAttribute(
          "data-status",
          status,
        );
        unmount();
      }
    }
  });

  it("size='lg' shows external account + last refreshed metadata inline", () => {
    render(
      <ConnectionCard
        provider={PROVIDER}
        integration={makeIntegration("connected")}
        size="lg"
      />,
    );
    expect(screen.getByTestId("external-account")).toHaveTextContent(
      "acme@hubspot.com",
    );
    expect(screen.getByTestId("last-refreshed")).toBeInTheDocument();
  });

  it("size='md' hides the lg-only metadata row", () => {
    render(
      <ConnectionCard
        provider={PROVIDER}
        integration={makeIntegration("connected")}
        size="md"
      />,
    );
    expect(screen.queryByTestId("external-account")).toBeNull();
    expect(screen.queryByTestId("last-refreshed")).toBeNull();
  });

  it("requires_reauth applies elevated treatment via failed status token", () => {
    render(
      <ConnectionCard
        provider={PROVIDER}
        integration={makeIntegration("requires_reauth")}
      />,
    );
    const card = screen.getByTestId("connection-card");
    // Inline style applies the failed-bg + left border for the elevated treatment.
    expect(card.getAttribute("style") ?? "").toMatch(/--status-failed/);
  });

  it("reads provider display strings only from the provider prop", () => {
    const custom: ProviderRegistryEntry = {
      ...PROVIDER,
      key: "x-custom",
      name: "Acme Custom Provider",
      description: "A made-up provider for the strings test.",
    };
    render(<ConnectionCard provider={custom} integration={null} />);
    expect(screen.getByText("Acme Custom Provider")).toBeInTheDocument();
    expect(
      screen.getByText("A made-up provider for the strings test."),
    ).toBeInTheDocument();
  });
});
