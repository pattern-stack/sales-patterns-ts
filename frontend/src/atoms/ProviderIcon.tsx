import { HelpCircle } from "lucide-react";
import { PROVIDER_REGISTRY } from "../features/auth/provider-registry";

export type ProviderIconSize = 16 | 20 | 24 | 32 | 40 | 48 | 56 | 64;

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
 * Falls back to a Lucide `<HelpCircle>` placeholder when the provider key
 * is not present in PROVIDER_REGISTRY. Callers (e.g. ConnectionCard,
 * OAuthCallbackPage) get a visible icon slot even on unknown providers
 * instead of an empty rectangle (validation report TOP-3 polish).
 */
export function ProviderIcon({
  provider,
  size = 20,
  monochrome = false,
  className,
}: ProviderIconProps) {
  const entry = PROVIDER_REGISTRY[provider];
  if (!entry) {
    return (
      <HelpCircle
        size={size}
        aria-label={`Unknown provider: ${provider}`}
        className={className}
        style={{ color: "hsl(var(--muted-foreground))", flexShrink: 0 }}
      />
    );
  }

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
  // `object-fit: contain` letterboxes the SVG inside the requested box so
  // non-square brand marks (e.g. Salesforce's 1.43:1 logo) don't distort.
  return (
    <img
      src={entry.iconUrl}
      alt=""
      role="img"
      aria-label={ariaLabel}
      width={size}
      height={size}
      className={className}
      style={{
        width: dim,
        height: dim,
        flexShrink: 0,
        objectFit: "contain",
      }}
    />
  );
}
