import type { LucideIcon } from "lucide-react";
import { Chip } from "./Chip";

export interface ScopeChipProps {
  /** Human-readable scope label, e.g. "Read calendar", "openid". */
  label: string;
  /** Optional Lucide icon paired with the label (e.g. Eye, Pencil, Calendar). */
  icon?: LucideIcon;
  /**
   * Whether this scope has been granted by the user.
   * When `false`, the chip is rendered with a hatched overlay to mirror
   * the `timed_out` visual vocabulary (consent pending).
   * Defaults to `true`.
   */
  granted?: boolean;
  size?: "sm" | "md";
}

/**
 * Presents a single OAuth scope as a labeled chip with optional icon.
 *
 * Composes the existing `<Chip>` atom with a muted palette and adds the
 * granted/pending semantics. Pending state uses `hatched` (45deg stripes)
 * to match the established "reserved/degraded" vocabulary.
 *
 * No provider-specific logic — purely presentational. The mapping from
 * scope-string → icon lives in `PROVIDER_REGISTRY` (AUTH-3).
 */
export function ScopeChip({
  label,
  icon: Icon,
  granted = true,
  size = "sm",
}: ScopeChipProps) {
  // Muted palette: reuse the `pending` status tokens — soft neutral
  // background + low-contrast ink — same palette family as other
  // "informational, not alarming" chips.
  const bgColor = "hsl(var(--status-pending-bg))";
  const inkColor = "hsl(var(--status-pending-ink))";

  // Match Chip text-height: sm row is 19px, md is 21px. Keep icon
  // glyph slightly smaller so it sits on the cap-height baseline.
  const iconSize = size === "md" ? 12 : 11;

  const ariaLabel = granted ? `Scope: ${label}` : `Scope (pending): ${label}`;

  return (
    <Chip
      bgColor={bgColor}
      inkColor={inkColor}
      size={size}
      hatched={!granted}
      aria-label={ariaLabel}
      role="img"
    >
      {Icon && (
        <Icon size={iconSize} aria-hidden style={{ flexShrink: 0 }} />
      )}
      <span>{label}</span>
    </Chip>
  );
}
