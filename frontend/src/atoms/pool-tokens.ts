/**
 * Pool → design-system category mapping.
 *
 * Authoritative per a1 spec §5.2. `PoolChip` is the primary consumer.
 * No raw hex lives here — colors resolve via the pkg's `--category-N`
 * CSS variables defined in theme-chalky-primary.css.
 */

export type PoolId =
  | "events_inbound"
  | "events_change"
  | "events_outbound"
  | "interactive"
  | "batch"
  | "onboarding"
  | "billing"
  | "crm_sync";

export interface PoolToken {
  categoryClass: string;
  icon: string;
  label: string;
}

export const POOL_TOKENS: Record<PoolId, PoolToken> = {
  events_inbound: {
    categoryClass: "badge-category-5",
    icon: "→",
    label: "Events Inbound",
  },
  events_change: {
    categoryClass: "badge-category-6",
    icon: "↻",
    label: "Events Change",
  },
  events_outbound: {
    categoryClass: "badge-category-7",
    icon: "←",
    label: "Events Outbound",
  },
  interactive: {
    categoryClass: "badge-category-8",
    icon: "◎",
    label: "Interactive",
  },
  batch: {
    categoryClass: "badge-category-2",
    icon: "▤",
    label: "Batch",
  },
  onboarding: {
    categoryClass: "badge-category-3",
    icon: "✦",
    label: "Onboarding",
  },
  billing: {
    categoryClass: "badge-category-1",
    icon: "$",
    label: "Billing",
  },
  crm_sync: {
    categoryClass: "badge-category-4",
    icon: "⟳",
    label: "CRM Sync",
  },
};

export const POOL_IDS: PoolId[] = Object.keys(POOL_TOKENS) as PoolId[];
