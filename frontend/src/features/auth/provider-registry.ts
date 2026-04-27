/**
 * Provider registry — single dispatch point for provider-specific knowledge.
 *
 * Mirrors the backend `AuthStrategyRegistry` shape (per
 * `specs/auth/feature-components.md` §B.1). Adding a new provider is a one-file
 * change here + an SVG asset; shared components NEVER branch on `provider` keys.
 */

import { Calendar, Database, Eye, Pencil, RefreshCw } from "lucide-react";
import hubspotLogo from "./icons/hubspot.svg";
import salesforceLogo from "./icons/salesforce.svg";
import type { ProviderRegistryEntry } from "./types";

export const PROVIDER_REGISTRY: Record<string, ProviderRegistryEntry> = {
  "salesforce-crm": {
    key: "salesforce-crm",
    name: "Salesforce",
    description: "Sync accounts, opportunities, and contacts from Salesforce.",
    iconUrl: salesforceLogo,
    category: "crm",
    authMethod: "connected_app",
    docsUrl: "https://help.salesforce.com/s/articleView?id=sf.connected_app_overview.htm",
    scopes: [
      { key: "api", label: "Read & write CRM data", icon: Pencil },
      { key: "refresh_token", label: "Stay connected (refresh token)", icon: RefreshCw },
      { key: "read_objects", label: "Read accounts, opportunities, contacts", icon: Eye },
      { key: "bulk_query", label: "Bulk query for backfills", icon: Database },
    ],
  },
  "hubspot-crm": {
    key: "hubspot-crm",
    name: "HubSpot",
    description: "Sync deals, companies, and contacts from your HubSpot portal.",
    iconUrl: hubspotLogo,
    category: "crm",
    authMethod: "oauth2",
    docsUrl: "https://developers.hubspot.com/docs/api/oauth-quickstart-guide",
    scopes: [
      { key: "crm.objects.deals.read", label: "Read deals", icon: Eye },
      { key: "crm.objects.companies.read", label: "Read companies", icon: Eye },
      { key: "crm.objects.contacts.read", label: "Read contacts", icon: Eye },
      { key: "crm.schemas.deals.read", label: "Read deal schemas", icon: Database },
      { key: "oauth", label: "Stay connected (refresh token)", icon: RefreshCw },
      { key: "crm.objects.owners.read", label: "Read owner assignments", icon: Calendar },
    ],
  },
};
