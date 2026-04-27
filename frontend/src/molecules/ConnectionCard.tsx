import type { CSSProperties, ReactNode } from "react";
import { Card } from "../atoms/Card";
import { ProviderIcon } from "../atoms/ProviderIcon";
import { T } from "../atoms/tokens";
import { ConnectionStatusBadge } from "./ConnectionStatusBadge";
import type {
  IntegrationStatus,
  IntegrationSummary,
  ProviderRegistryEntry,
} from "../features/auth/types";

export interface ConnectionCardProps {
  provider: ProviderRegistryEntry;
  /** `null` when no integration exists yet — renders the Connect CTA. */
  integration: IntegrationSummary | null;
  /** `"lg"` is the detail-page hero variant. */
  size?: "md" | "lg";
  onConnect?: () => void;
  onManage?: () => void;
  onReconnect?: () => void;
  className?: string;
}

type CtaKind = "connect" | "manage" | "reconnect" | "none";

interface CtaSpec {
  kind: CtaKind;
  label: string;
  onClick?: () => void;
  variant: "primary" | "ghost" | "destructive";
  disabled: boolean;
}

function resolveCta(
  integration: IntegrationSummary | null,
  onConnect?: () => void,
  onManage?: () => void,
  onReconnect?: () => void,
): CtaSpec {
  if (integration === null) {
    return {
      kind: "connect",
      label: "Connect",
      onClick: onConnect,
      variant: "primary",
      disabled: false,
    };
  }
  switch (integration.status) {
    case "requires_reauth":
      return {
        kind: "reconnect",
        label: "Reconnect",
        onClick: onReconnect,
        variant: "destructive",
        disabled: false,
      };
    case "connected":
      return {
        kind: "manage",
        label: "Manage",
        onClick: onManage,
        variant: "ghost",
        disabled: false,
      };
    case "refreshing":
    case "error":
    case "disconnected":
      return {
        kind: "manage",
        label: "Manage",
        onClick: onManage,
        variant: "ghost",
        disabled: true,
      };
  }
}

function buttonStyle(variant: CtaSpec["variant"], disabled: boolean): CSSProperties {
  // Slim button — matches the chip-derived register the rest of the app uses
  // (no Button atom yet; mirrors Row.onClick + Chip vocabulary).
  const base: CSSProperties = {
    fontFamily: T.font.sans,
    fontSize: T.fz.small,
    fontWeight: 500,
    padding: "5px 12px",
    borderRadius: T.radius.md,
    cursor: disabled ? "not-allowed" : "pointer",
    opacity: disabled ? 0.5 : 1,
    border: "1px solid hsl(var(--border))",
    transition: `background ${T.motion.fast} ${T.motion.ease}`,
    background: "hsl(var(--card))",
    color: "hsl(var(--foreground))",
  };
  if (variant === "primary") {
    return {
      ...base,
      background: "hsl(var(--foreground))",
      color: "hsl(var(--background))",
      border: "1px solid hsl(var(--foreground))",
    };
  }
  if (variant === "destructive") {
    return {
      ...base,
      background: "hsl(var(--status-failed))",
      color: "hsl(var(--background))",
      border: "1px solid hsl(var(--status-failed))",
    };
  }
  // ghost
  return base;
}

function MetaRow({ children }: { children: ReactNode }) {
  return (
    <div
      style={{
        display: "flex",
        gap: "var(--space-3)",
        flexWrap: "wrap",
        fontFamily: T.font.mono,
        fontSize: T.fz.micro,
        color: "hsl(var(--muted-foreground))",
      }}
    >
      {children}
    </div>
  );
}

function formatTimestamp(iso?: string | null): string | null {
  if (!iso) return null;
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toISOString().replace("T", " ").slice(0, 16) + "Z";
}

export function ConnectionCard({
  provider,
  integration,
  size = "md",
  onConnect,
  onManage,
  onReconnect,
  className,
}: ConnectionCardProps) {
  const cta = resolveCta(integration, onConnect, onManage, onReconnect);
  const isLg = size === "lg";
  const iconSize = isLg ? 40 : 28;
  const requiresReauth = integration?.status === "requires_reauth";

  // Elevated treatment for requires_reauth: subtle red-tinted surface +
  // 3px left rule using the failed status tokens. Subtle — not saturated.
  const requiresReauthStyle: CSSProperties | undefined = requiresReauth
    ? {
        background: `hsl(var(--status-failed-bg))`,
        borderLeft: `3px solid hsl(var(--status-failed))`,
      }
    : undefined;

  return (
    <Card
      className={className}
      pad={isLg ? "var(--space-5)" : "var(--space-4)"}
      bodyClassName="connection-card-body"
      style={requiresReauthStyle}
    >
      <div
        data-testid="connection-card"
        data-size={size}
        data-status={integration?.status ?? "not_connected"}
        data-cta={cta.kind}
        style={{
          display: "flex",
          flexDirection: isLg ? "column" : "row",
          alignItems: isLg ? "stretch" : "center",
          gap: isLg ? "var(--space-3)" : "var(--space-3)",
        }}
      >
        <div
          style={{
            display: "flex",
            alignItems: "center",
            gap: "var(--space-3)",
            flex: 1,
            minWidth: 0,
          }}
        >
          <ProviderIcon provider={provider.key} size={iconSize} />
          <div
            style={{
              display: "flex",
              flexDirection: "column",
              gap: 2,
              minWidth: 0,
              flex: 1,
            }}
          >
            <div
              style={{
                display: "flex",
                alignItems: "baseline",
                gap: "var(--space-2)",
                flexWrap: "wrap",
              }}
            >
              <span
                style={{
                  fontFamily: T.font.sans,
                  fontSize: isLg ? T.fz.lg : T.fz.base,
                  fontWeight: 600,
                  color: "hsl(var(--foreground))",
                }}
              >
                {provider.name}
              </span>
              {integration && <ConnectionStatusBadge status={integration.status} />}
            </div>
            <span
              style={{
                fontFamily: T.font.sans,
                fontSize: T.fz.small,
                color: "hsl(var(--muted-foreground))",
                lineHeight: T.lh.snug,
              }}
            >
              {provider.description}
            </span>
            {isLg && integration && (
              <MetaRow>
                {integration.externalAccountLabel && (
                  <span
                    data-testid="external-account"
                    style={{ fontFamily: T.font.mono }}
                  >
                    {integration.externalAccountLabel}
                  </span>
                )}
                {integration.lastRefreshedAt && (
                  <span data-testid="last-refreshed">
                    refreshed {formatTimestamp(integration.lastRefreshedAt)}
                  </span>
                )}
              </MetaRow>
            )}
          </div>
        </div>

        <div
          style={{
            display: "flex",
            flexDirection: isLg ? "column" : "row",
            alignItems: isLg ? "flex-start" : "center",
            gap: "var(--space-2)",
            marginTop: isLg ? "var(--space-2)" : 0,
          }}
        >
          {cta.kind !== "none" && (
            <button
              type="button"
              data-testid="connection-cta"
              data-cta-kind={cta.kind}
              disabled={cta.disabled}
              onClick={cta.disabled ? undefined : cta.onClick}
              style={buttonStyle(cta.variant, cta.disabled)}
            >
              {cta.label}
            </button>
          )}
        </div>
      </div>
    </Card>
  );
}
