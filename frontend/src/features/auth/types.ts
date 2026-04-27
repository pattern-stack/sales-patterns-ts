/**
 * Shared types for the auth feature.
 *
 * Mirrors the backend `IntegrationsModule` contract declared in
 * `specs/auth/integration-flow-map.md`. UI components bind to these shapes;
 * stub hooks return realistic instances so molecules/organisms can be built
 * before backend cutover.
 */

export type IntegrationStatus =
  | "connected"
  | "requires_reauth"
  | "disconnected"
  | "refreshing"
  | "error";

export interface IntegrationSummary {
  id: string;
  /** PROVIDER_REGISTRY key, e.g. "salesforce-crm" / "hubspot-crm". */
  provider: string;
  status: IntegrationStatus;
  externalAccountLabel?: string;
  /** ISO timestamp; null when never refreshed. */
  lastRefreshedAt?: string | null;
  scopeCount?: number;
  connectedAt?: string;
  connectedByEmail?: string;
}

export interface IntegrationDetailScope {
  key: string;
  label: string;
  /**
   * Serialized lucide-react icon name. The component re-resolves to the
   * actual `LucideIcon` so the wire shape stays JSON-friendly.
   */
  icon?: string;
  granted: boolean;
}

export interface IntegrationDetail extends IntegrationSummary {
  scopes: IntegrationDetailScope[];
  authMethod: "oauth2" | "api_key" | "connected_app";
  revision: number;
}

export interface ReauthEvent {
  integrationId: string;
  /** PROVIDER_REGISTRY key. */
  provider: string;
  reason?: "invalid_grant" | "revoked" | "scope_changed";
  /** ISO timestamp emitted by the backend. */
  detectedAt: string;
}

import type { LucideIcon } from "lucide-react";

export interface ProviderRegistryScope {
  key: string;
  label: string;
  icon?: LucideIcon;
}

export interface ProviderRegistryEntry {
  /** Matches backend `integration.provider`. */
  key: string;
  name: string;
  /** One-line value prop surfaced on connect cards. */
  description: string;
  /** Resolved at build time via Vite asset import. */
  iconUrl: string;
  /** Optional alt asset for chalkboard / monochrome contexts. */
  iconMonochromeUrl?: string;
  category: "crm" | "transcripts" | "comms" | "docs";
  scopes: ProviderRegistryScope[];
  docsUrl?: string;
  authMethod: "oauth2" | "api_key" | "connected_app";
}
