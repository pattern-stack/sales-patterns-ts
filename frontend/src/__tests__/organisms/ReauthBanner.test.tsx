import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import { ReauthBanner } from "../../organisms/ReauthBanner";
import type { BrokenIntegration } from "../../organisms/ReauthBanner";
import type { ProviderRegistryEntry } from "../../features/auth/types";

const SFDC: ProviderRegistryEntry = {
  key: "salesforce-crm",
  name: "Salesforce",
  description: "Sync deals, accounts, contacts.",
  iconUrl: "/icons/salesforce.svg",
  category: "crm",
  scopes: [],
  authMethod: "oauth2",
};

const HUBSPOT: ProviderRegistryEntry = {
  key: "hubspot-crm",
  name: "HubSpot",
  description: "Sync HubSpot CRM data.",
  iconUrl: "/icons/hubspot.svg",
  category: "crm",
  scopes: [],
  authMethod: "oauth2",
};

const broken = (overrides: Partial<BrokenIntegration> = {}): BrokenIntegration => ({
  integrationId: "int-1",
  provider: SFDC,
  ...overrides,
});

describe("ReauthBanner", () => {
  it("returns null when brokenIntegrations is empty", () => {
    const { container } = render(
      <ReauthBanner brokenIntegrations={[]} onReconnect={vi.fn()} />,
    );
    expect(container.firstChild).toBeNull();
    expect(screen.queryByTestId("reauth-banner")).toBeNull();
  });

  it("renders single-integration compact layout", () => {
    render(
      <ReauthBanner
        brokenIntegrations={[broken({ reason: "invalid_grant" })]}
        onReconnect={vi.fn()}
      />,
    );
    expect(screen.getByTestId("reauth-banner")).toBeInTheDocument();
    expect(screen.getAllByTestId("reauth-banner-row")).toHaveLength(1);
    // No multi-header in single layout
    expect(screen.queryByText(/integrations need attention/)).toBeNull();
  });

  it("renders multi-integration sectioned layout with count header", () => {
    render(
      <ReauthBanner
        brokenIntegrations={[
          broken({ integrationId: "int-1", provider: SFDC }),
          broken({ integrationId: "int-2", provider: HUBSPOT }),
          broken({ integrationId: "int-3", provider: SFDC }),
        ]}
        onReconnect={vi.fn()}
      />,
    );
    expect(screen.getByText("3 integrations need attention")).toBeInTheDocument();
    expect(screen.getAllByTestId("reauth-banner-row")).toHaveLength(3);
  });

  it("invokes onReconnect with the integrationId when Reconnect clicked", async () => {
    const onReconnect = vi.fn();
    render(
      <ReauthBanner
        brokenIntegrations={[broken({ integrationId: "abc" })]}
        onReconnect={onReconnect}
      />,
    );
    await userEvent.click(screen.getByRole("button", { name: "Reconnect Salesforce" }));
    expect(onReconnect).toHaveBeenCalledWith("abc");
  });

  it("does not render dismiss button when onDismiss is not provided", () => {
    render(
      <ReauthBanner brokenIntegrations={[broken()]} onReconnect={vi.fn()} />,
    );
    expect(screen.queryByRole("button", { name: "Dismiss" })).toBeNull();
  });

  it("renders dismiss button (single layout) and fires onDismiss", async () => {
    const onDismiss = vi.fn();
    render(
      <ReauthBanner
        brokenIntegrations={[broken()]}
        onReconnect={vi.fn()}
        onDismiss={onDismiss}
      />,
    );
    await userEvent.click(screen.getByRole("button", { name: "Dismiss" }));
    expect(onDismiss).toHaveBeenCalledTimes(1);
  });

  it("renders dismiss button in multi layout when onDismiss provided", async () => {
    const onDismiss = vi.fn();
    render(
      <ReauthBanner
        brokenIntegrations={[
          broken({ integrationId: "int-1" }),
          broken({ integrationId: "int-2", provider: HUBSPOT }),
        ]}
        onReconnect={vi.fn()}
        onDismiss={onDismiss}
      />,
    );
    await userEvent.click(screen.getByRole("button", { name: "Dismiss" }));
    expect(onDismiss).toHaveBeenCalled();
  });

  it("uses 'invalid_grant' reason copy", () => {
    render(
      <ReauthBanner
        brokenIntegrations={[broken({ reason: "invalid_grant" })]}
        onReconnect={vi.fn()}
      />,
    );
    expect(
      screen.getByText("Your access token expired or was rejected."),
    ).toBeInTheDocument();
  });

  it("uses 'revoked' reason copy", () => {
    render(
      <ReauthBanner
        brokenIntegrations={[broken({ reason: "revoked" })]}
        onReconnect={vi.fn()}
      />,
    );
    expect(
      screen.getByText("Access was revoked from the provider's side."),
    ).toBeInTheDocument();
  });

  it("uses 'scope_changed' reason copy", () => {
    render(
      <ReauthBanner
        brokenIntegrations={[broken({ reason: "scope_changed" })]}
        onReconnect={vi.fn()}
      />,
    );
    expect(
      screen.getByText(
        "Permissions changed — re-authorize to continue syncing.",
      ),
    ).toBeInTheDocument();
  });

  it("falls back to default copy when reason is undefined", () => {
    render(
      <ReauthBanner
        brokenIntegrations={[broken({ reason: undefined })]}
        onReconnect={vi.fn()}
      />,
    );
    expect(screen.getByText("Reconnect to restore syncing.")).toBeInTheDocument();
  });

  it("reads display name from provider prop (no hardcoded provider strings)", () => {
    render(
      <ReauthBanner
        brokenIntegrations={[
          broken({
            integrationId: "int-x",
            provider: { ...SFDC, name: "CustomName" },
          }),
        ]}
        onReconnect={vi.fn()}
      />,
    );
    expect(screen.getByText("CustomName")).toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: "Reconnect CustomName" }),
    ).toBeInTheDocument();
  });
});
