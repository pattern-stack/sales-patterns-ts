import { X } from "lucide-react";
import { ProviderIcon, T } from "../atoms";
import type { ProviderRegistryEntry } from "../features/auth/types";

export type ReauthReason = "invalid_grant" | "revoked" | "scope_changed";

export interface BrokenIntegration {
  integrationId: string;
  provider: ProviderRegistryEntry;
  reason?: ReauthReason;
  /** ISO timestamp; not rendered today, reserved for future "since X" copy. */
  sinceAt?: string;
}

export interface ReauthBannerProps {
  brokenIntegrations: BrokenIntegration[];
  onReconnect: (integrationId: string) => void;
  /** When provided, a session-scoped dismiss control is rendered. */
  onDismiss?: () => void;
}

const REASON_COPY: Record<ReauthReason, string> = {
  invalid_grant: "Your access token expired or was rejected.",
  revoked: "Access was revoked from the provider's side.",
  scope_changed: "Permissions changed — re-authorize to continue syncing.",
};

const FALLBACK_COPY = "Reconnect to restore syncing.";

function reasonCopy(reason?: ReauthReason): string {
  return reason ? REASON_COPY[reason] : FALLBACK_COPY;
}

const FAILED_BG = "hsl(var(--status-failed-bg))";
const FAILED_BORDER = "hsl(var(--status-failed))";
const FAILED_INK = "hsl(var(--status-failed-ink))";

function ReconnectButton({
  integrationId,
  providerName,
  onReconnect,
}: {
  integrationId: string;
  providerName: string;
  onReconnect: (id: string) => void;
}) {
  // Ghost outline (not filled) — the canonical Reconnect CTA lives on the
  // per-card Reconnect button (filled red); the banner Reconnect is a
  // secondary path (validation report TOP-3 #3 — pick one weight).
  return (
    <button
      type="button"
      onClick={() => onReconnect(integrationId)}
      aria-label={`Reconnect ${providerName}`}
      style={{
        fontFamily: T.font.sans,
        fontSize: T.fz.small,
        fontWeight: 600,
        background: "transparent",
        color: FAILED_INK,
        border: `1px solid ${FAILED_BORDER}`,
        borderRadius: T.radius.md,
        padding: "5px 11px",
        cursor: "pointer",
        whiteSpace: "nowrap",
        flexShrink: 0,
      }}
    >
      Reconnect
    </button>
  );
}

function DismissButton({ onDismiss }: { onDismiss: () => void }) {
  return (
    <button
      type="button"
      onClick={onDismiss}
      aria-label="Dismiss"
      style={{
        background: "transparent",
        border: "none",
        padding: 4,
        cursor: "pointer",
        display: "inline-flex",
        alignItems: "center",
        color: FAILED_INK,
        borderRadius: T.radius.sm,
        flexShrink: 0,
      }}
    >
      <X size={16} aria-hidden />
    </button>
  );
}

function IntegrationRow({
  entry,
  onReconnect,
}: {
  entry: BrokenIntegration;
  onReconnect: (id: string) => void;
}) {
  return (
    <div
      data-testid="reauth-banner-row"
      data-integration-id={entry.integrationId}
      style={{
        display: "flex",
        alignItems: "center",
        gap: "var(--space-3)",
        padding: "var(--space-2) 0",
      }}
    >
      <ProviderIcon provider={entry.provider.key} size={20} />
      <div style={{ flex: 1, minWidth: 0 }}>
        <div
          style={{
            fontFamily: T.font.sans,
            fontSize: T.fz.small,
            fontWeight: 600,
            color: "hsl(var(--foreground))",
          }}
        >
          {entry.provider.name}
        </div>
        <div
          style={{
            fontFamily: T.font.sans,
            fontSize: T.fz.small,
            color: FAILED_INK,
          }}
        >
          {reasonCopy(entry.reason)}
        </div>
      </div>
      <ReconnectButton
        integrationId={entry.integrationId}
        providerName={entry.provider.name}
        onReconnect={onReconnect}
      />
    </div>
  );
}

export function ReauthBanner({
  brokenIntegrations,
  onReconnect,
  onDismiss,
}: ReauthBannerProps) {
  if (brokenIntegrations.length === 0) return null;

  const isSingle = brokenIntegrations.length === 1;

  return (
    <div
      role="alert"
      data-testid="reauth-banner"
      style={{
        marginBottom: "var(--space-3)",
        background: FAILED_BG,
        border: `1px solid hsl(var(--border))`,
        borderLeft: `3px solid ${FAILED_BORDER}`,
        borderRadius: T.radius.md,
        padding: "var(--space-2) var(--space-4)",
        boxShadow: T.shadow.s1,
      }}
    >
      {isSingle ? (
        <SingleLayout
          entry={brokenIntegrations[0]!}
          onReconnect={onReconnect}
          onDismiss={onDismiss}
        />
      ) : (
        <MultiLayout
          entries={brokenIntegrations}
          onReconnect={onReconnect}
          onDismiss={onDismiss}
        />
      )}
    </div>
  );
}

function SingleLayout({
  entry,
  onReconnect,
  onDismiss,
}: {
  entry: BrokenIntegration;
  onReconnect: (id: string) => void;
  onDismiss?: () => void;
}) {
  return (
    <div
      style={{
        display: "flex",
        alignItems: "center",
        gap: "var(--space-3)",
      }}
    >
      <div
        data-testid="reauth-banner-row"
        data-integration-id={entry.integrationId}
        style={{
          display: "flex",
          alignItems: "center",
          gap: "var(--space-3)",
          flex: 1,
          minWidth: 0,
        }}
      >
        <ProviderIcon provider={entry.provider.key} size={20} />
        <div
          style={{
            fontFamily: T.font.sans,
            fontSize: T.fz.small,
            color: "hsl(var(--foreground))",
          }}
        >
          <span style={{ fontWeight: 600 }}>{entry.provider.name}</span>
          <span style={{ color: FAILED_INK, marginLeft: "var(--space-2)" }}>
            {reasonCopy(entry.reason)}
          </span>
        </div>
      </div>
      <ReconnectButton
        integrationId={entry.integrationId}
        providerName={entry.provider.name}
        onReconnect={onReconnect}
      />
      {onDismiss ? <DismissButton onDismiss={onDismiss} /> : null}
    </div>
  );
}

function MultiLayout({
  entries,
  onReconnect,
  onDismiss,
}: {
  entries: BrokenIntegration[];
  onReconnect: (id: string) => void;
  onDismiss?: () => void;
}) {
  return (
    <div style={{ display: "flex", flexDirection: "column", gap: "var(--space-2)" }}>
      <div
        style={{
          display: "flex",
          alignItems: "center",
          justifyContent: "space-between",
          gap: "var(--space-3)",
        }}
      >
        <h3
          style={{
            fontFamily: T.font.sans,
            fontSize: T.fz.md,
            fontWeight: 600,
            color: "hsl(var(--foreground))",
            margin: 0,
          }}
        >
          {entries.length} integrations need attention
        </h3>
        {onDismiss ? <DismissButton onDismiss={onDismiss} /> : null}
      </div>
      <div role="list" style={{ display: "flex", flexDirection: "column" }}>
        {entries.map((entry) => (
          <IntegrationRow
            key={entry.integrationId}
            entry={entry}
            onReconnect={onReconnect}
          />
        ))}
      </div>
    </div>
  );
}
