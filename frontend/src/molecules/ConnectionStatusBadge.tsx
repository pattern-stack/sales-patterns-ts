import type { IntegrationStatus } from "@/features/auth/types";
import { StatusBadge } from "../atoms/StatusBadge";
import type { StatusVariant } from "../atoms/tokens";

export interface ConnectionStatusBadgeProps {
  status: IntegrationStatus;
  /** ISO timestamp; surfaces as native tooltip when present. */
  lastRefreshedAt?: string | null;
  size?: "sm" | "md" | "lg";
}

/**
 * Maps `IntegrationStatus` → existing `StatusVariant` palette. Single source of
 * truth for "what color is `requires_reauth`" — see spec/auth §A.3 + §E.1.
 *
 * Mapping is LOCKED:
 *   connected       → completed (green)
 *   requires_reauth → failed    (red — broken integrations unmissable)
 *   disconnected    → canceled  (muted)
 *   refreshing      → running   (pulse via withDot)
 *   error           → timed_out (hatched)
 */
const STATUS_TO_VARIANT: Record<IntegrationStatus, StatusVariant> = {
  connected: "completed",
  requires_reauth: "failed",
  disconnected: "canceled",
  refreshing: "running",
  error: "timed_out",
};

const STATUS_LABELS: Record<IntegrationStatus, string> = {
  connected: "Connected",
  requires_reauth: "Reauth required",
  disconnected: "Disconnected",
  refreshing: "Refreshing",
  error: "Error",
};

function formatRelative(iso: string, now: Date = new Date()): string {
  const date = new Date(iso);
  const diffMs = now.getTime() - date.getTime();
  const abs = Math.abs(diffMs);
  const suffix = diffMs >= 0 ? "ago" : "from now";

  if (abs < 60_000) return "just now";
  if (abs < 3_600_000) return `${Math.floor(abs / 60_000)}m ${suffix}`;
  if (abs < 86_400_000) return `${Math.floor(abs / 3_600_000)}h ${suffix}`;
  if (abs < 604_800_000) {
    const d = Math.floor(abs / 86_400_000);
    return d === 1 ? "yesterday" : `${d}d ${suffix}`;
  }
  return date.toLocaleDateString(undefined);
}

export function ConnectionStatusBadge({
  status,
  lastRefreshedAt,
  size = "sm",
}: ConnectionStatusBadgeProps) {
  const variant = STATUS_TO_VARIANT[status];
  const label = STATUS_LABELS[status];
  const title = lastRefreshedAt
    ? `Last refreshed ${formatRelative(lastRefreshedAt)}`
    : undefined;

  return (
    <span
      title={title}
      data-testid="connection-status-badge"
      data-status={status}
    >
      <StatusBadge
        status={variant}
        size={size}
        withDot={status === "refreshing"}
        label={label}
      />
    </span>
  );
}
