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
  bgHsl: string;   // raw HSL triplet, no hsl() wrapper
  inkHsl: string;  // raw HSL triplet, no hsl() wrapper
  reserved: boolean;
}

export const POOL_TOKENS: Record<PoolId, PoolToken> = {
  events_inbound:  { id: "events_inbound",  label: "Events Inbound",  icon: ArrowDownToLine, bgHsl: "227 77% 86%", inkHsl: "227 77% 30%", reserved: true },
  events_change:   { id: "events_change",   label: "Events Change",   icon: RotateCw,        bgHsl: "261 62% 86%", inkHsl: "261 62% 30%", reserved: true },
  events_outbound: { id: "events_outbound", label: "Events Outbound", icon: ArrowUpFromLine, bgHsl: "331 70% 86%", inkHsl: "331 70% 30%", reserved: true },
  interactive:     { id: "interactive",     label: "Interactive",     icon: MousePointer2,   bgHsl: "214 77% 86%", inkHsl: "214 77% 30%", reserved: false },
  batch:           { id: "batch",           label: "Batch",           icon: Layers,          bgHsl: "261 56% 86%", inkHsl: "261 56% 28%", reserved: false },
  onboarding:      { id: "onboarding",      label: "Onboarding",      icon: Sparkles,        bgHsl: "327 61% 86%", inkHsl: "327 61% 30%", reserved: false },
  billing:         { id: "billing",         label: "Billing",         icon: DollarSign,      bgHsl: "232 61% 86%", inkHsl: "232 61% 28%", reserved: false },
  crm_sync:        { id: "crm_sync",        label: "CRM Sync",        icon: RefreshCcw,      bgHsl: "217 60% 86%", inkHsl: "217 60% 28%", reserved: false },
};

export const POOL_IDS: PoolId[] = Object.keys(POOL_TOKENS) as PoolId[];
