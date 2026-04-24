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

/**
 * Category assignment notes (chalky-primary palette):
 *   1 terracotta · 2 forest-green · 4 sage-purple · 6 olive  → darkest, best on white
 *   8 clay-red  → medium, OK
 *   3 amber · 5 dusty-rose · 7 warm-gold → light, low-contrast on white
 *
 * High-volume pools (events_*) get the high-contrast slots so the legend
 * stays readable when filtered/inactive. Lower-frequency pools tolerate
 * the lighter categories.
 */
export const POOL_TOKENS: Record<PoolId, PoolToken> = {
  events_inbound: {
    categoryClass: "badge-category-2",
    icon: "→",
    label: "Events Inbound",
  },
  events_change: {
    categoryClass: "badge-category-6",
    icon: "↻",
    label: "Events Change",
  },
  events_outbound: {
    categoryClass: "badge-category-4",
    icon: "←",
    label: "Events Outbound",
  },
  interactive: {
    categoryClass: "badge-category-8",
    icon: "◎",
    label: "Interactive",
  },
  batch: {
    categoryClass: "badge-category-3",
    icon: "▤",
    label: "Batch",
  },
  onboarding: {
    categoryClass: "badge-category-5",
    icon: "✦",
    label: "Onboarding",
  },
  billing: {
    categoryClass: "badge-category-7",
    icon: "$",
    label: "Billing",
  },
  crm_sync: {
    categoryClass: "badge-category-1",
    icon: "⟳",
    label: "CRM Sync",
  },
};

export const POOL_IDS: PoolId[] = Object.keys(POOL_TOKENS) as PoolId[];
