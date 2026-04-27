// TODO(AUTH-3): replace with real registry import once features/auth/provider-registry exists.
// Exported (vs. const) only so tests can seed entries; AUTH-3 swap will replace
// this with `import { PROVIDER_REGISTRY } from "@/features/auth/provider-registry"`.
export const PROVIDER_REGISTRY: Record<
  string,
  { name: string; iconUrl: string; iconMonochromeUrl?: string }
> = {};

export type ProviderIconSize = 16 | 20 | 24 | 32;

export interface ProviderIconProps {
  /** Provider key looked up in PROVIDER_REGISTRY (e.g. "salesforce", "hubspot") */
  provider: string;
  /** Pixel size — one of 16, 20, 24, 32. Defaults to 20. */
  size?: ProviderIconSize;
  /**
   * When true, render as inline SVG using the registry's monochrome variant
   * so `currentColor` flows from the surrounding text color. Falls back to the
   * color icon if the entry has no `iconMonochromeUrl`.
   */
  monochrome?: boolean;
  className?: string;
}

/**
 * ProviderIcon — renders a brand icon for an integration provider.
 *
 * Returns `null` when the provider key is not present in PROVIDER_REGISTRY,
 * keeping callers free of guarding logic for unknown providers.
 */
export function ProviderIcon({
  provider,
  size = 20,
  monochrome = false,
  className,
}: ProviderIconProps) {
  const entry = PROVIDER_REGISTRY[provider];
  if (!entry) return null;

  const ariaLabel = entry.name;
  const dim = `${size}px`;

  // Monochrome path: inline SVG so `currentColor` propagates.
  // The monochrome asset URL is referenced via <use href="..."> which keeps
  // `currentColor` flowing from the parent text color into the SVG fill/stroke.
  if (monochrome && entry.iconMonochromeUrl) {
    return (
      <svg
        role="img"
        aria-label={ariaLabel}
        width={size}
        height={size}
        className={className}
        style={{ width: dim, height: dim, color: "currentColor", flexShrink: 0 }}
        fill="currentColor"
      >
        <use href={entry.iconMonochromeUrl} />
      </svg>
    );
  }

  // Color fallback (default + monochrome-without-mono-asset).
  return (
    <img
      src={entry.iconUrl}
      alt=""
      role="img"
      aria-label={ariaLabel}
      width={size}
      height={size}
      className={className}
      style={{ width: dim, height: dim, flexShrink: 0 }}
    />
  );
}
