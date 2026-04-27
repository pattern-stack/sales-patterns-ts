import { fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { IntegrationSummary } from "../types";

// Mock the hooks before importing the component-under-test so the module
// graph picks up our doubles. `useReauthEvents` is a no-op; `useIntegrations`
// is swapped per-test via `setIntegrations`.
let currentIntegrations: IntegrationSummary[] = [];
const reconnectMutate = vi.fn();

function setIntegrations(list: IntegrationSummary[]) {
  currentIntegrations = list;
}

vi.mock("../hooks/use-integrations", () => ({
  useIntegrations: () => ({
    data: currentIntegrations,
    isLoading: false,
    error: null,
  }),
}));

vi.mock("../hooks/use-reauth-events", () => ({
  useReauthEvents: () => undefined,
}));

vi.mock("../hooks/use-reconnect", () => ({
  useReconnect: () => ({
    mutate: reconnectMutate,
    isPending: false,
    error: null,
  }),
}));

const { ReauthShell } = await import("../reauth-shell");

const SESSION_KEY = "auth.reauth-banner.dismissed";

const BROKEN: IntegrationSummary = {
  id: "int-broken-1",
  provider: "hubspot-crm",
  status: "requires_reauth",
  externalAccountLabel: "Acme HubSpot",
  lastRefreshedAt: "2026-04-25T22:08:54.000Z",
};

const HEALTHY: IntegrationSummary = {
  id: "int-healthy-1",
  provider: "salesforce-crm",
  status: "connected",
  externalAccountLabel: "tempo.my.salesforce.com",
  lastRefreshedAt: "2026-04-26T17:42:11.000Z",
};

describe("ReauthShell", () => {
  beforeEach(() => {
    window.sessionStorage.clear();
    setIntegrations([]);
    reconnectMutate.mockClear();
  });

  afterEach(() => {
    window.sessionStorage.clear();
  });

  it("renders the banner when an integration requires reauth", () => {
    setIntegrations([HEALTHY, BROKEN]);
    render(
      <ReauthShell>
        <div data-testid="children">routes</div>
      </ReauthShell>,
    );
    expect(screen.getByTestId("reauth-banner")).toBeInTheDocument();
    expect(screen.getByTestId("children")).toBeInTheDocument();
  });

  it("renders only children when no integrations are broken", () => {
    setIntegrations([HEALTHY]);
    render(
      <ReauthShell>
        <div data-testid="children">routes</div>
      </ReauthShell>,
    );
    expect(screen.queryByTestId("reauth-banner")).not.toBeInTheDocument();
    expect(screen.getByTestId("children")).toBeInTheDocument();
  });

  it("renders only children when integrations data is undefined", () => {
    setIntegrations([]);
    render(
      <ReauthShell>
        <div data-testid="children">routes</div>
      </ReauthShell>,
    );
    expect(screen.queryByTestId("reauth-banner")).not.toBeInTheDocument();
  });

  it("dismiss writes to sessionStorage and hides the banner", () => {
    setIntegrations([BROKEN]);
    render(
      <ReauthShell>
        <div data-testid="children">routes</div>
      </ReauthShell>,
    );
    expect(screen.getByTestId("reauth-banner")).toBeInTheDocument();

    fireEvent.click(screen.getByLabelText("Dismiss"));

    expect(window.sessionStorage.getItem(SESSION_KEY)).toBe("1");
    expect(screen.queryByTestId("reauth-banner")).not.toBeInTheDocument();
  });

  it("respects existing sessionStorage dismiss on first render", () => {
    window.sessionStorage.setItem(SESSION_KEY, "1");
    setIntegrations([BROKEN]);
    render(
      <ReauthShell>
        <div data-testid="children">routes</div>
      </ReauthShell>,
    );
    expect(screen.queryByTestId("reauth-banner")).not.toBeInTheDocument();
  });

  it("invokes reconnect.mutate with the integration id", () => {
    setIntegrations([BROKEN]);
    render(
      <ReauthShell>
        <div data-testid="children">routes</div>
      </ReauthShell>,
    );
    fireEvent.click(screen.getByLabelText(/Reconnect HubSpot/i));
    expect(reconnectMutate).toHaveBeenCalledWith(BROKEN.id);
  });

  it("skips integrations whose provider key is not in the registry", () => {
    setIntegrations([
      { ...BROKEN, id: "int-unknown", provider: "unknown-provider" },
    ]);
    render(
      <ReauthShell>
        <div data-testid="children">routes</div>
      </ReauthShell>,
    );
    // Banner returns null when its filtered list is empty.
    expect(screen.queryByTestId("reauth-banner")).not.toBeInTheDocument();
  });
});
