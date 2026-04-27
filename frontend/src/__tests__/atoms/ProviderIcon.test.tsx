import { render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

// Mock the registry module BEFORE importing ProviderIcon so the atom resolves
// against our seeded data instead of the real registry.
vi.mock("../../features/auth/provider-registry", () => ({
  PROVIDER_REGISTRY: {
    salesforce: {
      key: "salesforce",
      name: "Salesforce",
      iconUrl: "/icons/salesforce.svg",
      iconMonochromeUrl: "/icons/salesforce-mono.svg#icon",
    },
    hubspot: {
      key: "hubspot",
      // Color-only — no monochrome variant.
      name: "HubSpot",
      iconUrl: "/icons/hubspot.svg",
    },
  },
}));

import { ProviderIcon, type ProviderIconSize } from "../../atoms/ProviderIcon";

const SEEDED = {
  salesforce: {
    iconUrl: "/icons/salesforce.svg",
    iconMonochromeUrl: "/icons/salesforce-mono.svg#icon",
  },
  hubspot: {
    iconUrl: "/icons/hubspot.svg",
  },
} as const;

describe("ProviderIcon", () => {
  it("returns null for an unknown provider key", () => {
    const { container } = render(<ProviderIcon provider="not-a-real-provider" />);
    expect(container.firstChild).toBeNull();
  });

  it("exposes aria-label sourced from the registry entry name", () => {
    render(<ProviderIcon provider="salesforce" />);
    expect(screen.getByRole("img")).toHaveAttribute("aria-label", "Salesforce");
  });

  it("defaults to 20px when size is omitted", () => {
    render(<ProviderIcon provider="hubspot" />);
    const el = screen.getByRole("img");
    expect(el).toHaveAttribute("width", "20");
    expect(el).toHaveAttribute("height", "20");
  });

  it.each<ProviderIconSize>([16, 20, 24, 32])(
    "renders at the supported size %ipx",
    (size) => {
      render(<ProviderIcon provider="hubspot" size={size} />);
      const el = screen.getByRole("img");
      expect(el).toHaveAttribute("width", String(size));
      expect(el).toHaveAttribute("height", String(size));
    },
  );

  it("renders the color <img> when monochrome=false", () => {
    const { container } = render(
      <ProviderIcon provider="salesforce" monochrome={false} />,
    );
    const img = container.querySelector("img");
    expect(img).not.toBeNull();
    expect(img).toHaveAttribute("src", SEEDED.salesforce.iconUrl);
    expect(container.querySelector("svg")).toBeNull();
  });

  it("renders inline SVG when monochrome=true and the entry has iconMonochromeUrl", () => {
    const { container } = render(
      <ProviderIcon provider="salesforce" monochrome />,
    );
    const svg = container.querySelector("svg");
    expect(svg).not.toBeNull();
    expect(svg?.getAttribute("fill")).toBe("currentColor");
    const use = svg?.querySelector("use");
    expect(use?.getAttribute("href")).toBe(SEEDED.salesforce.iconMonochromeUrl);
    expect(container.querySelector("img")).toBeNull();
  });

  it("falls back to the color icon when monochrome=true but no iconMonochromeUrl exists", () => {
    const { container } = render(<ProviderIcon provider="hubspot" monochrome />);
    expect(container.querySelector("svg")).toBeNull();
    expect(container.querySelector("img")).toHaveAttribute(
      "src",
      SEEDED.hubspot.iconUrl,
    );
  });
});
