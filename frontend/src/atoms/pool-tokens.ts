import type { LucideIcon } from "lucide-react";
import {
  ArrowDownToLine,
  ArrowUpFromLine,
  DollarSign,
  Layers,
  MousePointer2,
  RefreshCcw,
  RotateCw,
  Sparkles,
} from "lucide-react";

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
  id: PoolId;
  label: string;
  icon: LucideIcon;
  /** CSS var name (without `var()`) — resolves per active theme */
  bgVar: `--pool-${string}-bg`;
  inkVar: `--pool-${string}-ink`;
  reserved: boolean;
}

export const POOL_TOKENS: Record<PoolId, PoolToken> = {
  events_inbound:  { id: "events_inbound",  label: "Events Inbound",  icon: ArrowDownToLine, bgVar: "--pool-events_inbound-bg",  inkVar: "--pool-events_inbound-ink",  reserved: true },
  events_change:   { id: "events_change",   label: "Events Change",   icon: RotateCw,        bgVar: "--pool-events_change-bg",   inkVar: "--pool-events_change-ink",   reserved: true },
  events_outbound: { id: "events_outbound", label: "Events Outbound", icon: ArrowUpFromLine, bgVar: "--pool-events_outbound-bg", inkVar: "--pool-events_outbound-ink", reserved: true },
  interactive:     { id: "interactive",     label: "Interactive",     icon: MousePointer2,   bgVar: "--pool-interactive-bg",     inkVar: "--pool-interactive-ink",     reserved: false },
  batch:           { id: "batch",           label: "Batch",           icon: Layers,          bgVar: "--pool-batch-bg",           inkVar: "--pool-batch-ink",           reserved: false },
  onboarding:      { id: "onboarding",      label: "Onboarding",      icon: Sparkles,        bgVar: "--pool-onboarding-bg",      inkVar: "--pool-onboarding-ink",      reserved: false },
  billing:         { id: "billing",         label: "Billing",         icon: DollarSign,      bgVar: "--pool-billing-bg",         inkVar: "--pool-billing-ink",         reserved: false },
  crm_sync:        { id: "crm_sync",        label: "CRM Sync",        icon: RefreshCcw,      bgVar: "--pool-crm_sync-bg",        inkVar: "--pool-crm_sync-ink",        reserved: false },
};

export const POOL_IDS: PoolId[] = Object.keys(POOL_TOKENS) as PoolId[];
