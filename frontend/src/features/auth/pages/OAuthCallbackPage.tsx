import { useEffect } from "react";
import { useNavigate, useParams, useSearchParams } from "react-router-dom";
import { Card, ProviderIcon, StatusDot } from "../../../atoms";
import { T } from "../../../atoms/tokens";
import { PROVIDER_REGISTRY } from "../provider-registry";

type CallbackStatus = "pending" | "success" | "error";

const SUCCESS_REDIRECT_MS = 1500;
const INTEGRATIONS_PATH = "/settings/integrations";
const ERROR_MAX_LEN = 240;

function parseStatus(raw: string | null): CallbackStatus {
  return raw === "success" || raw === "error" || raw === "pending"
    ? raw
    : "pending";
}

/**
 * Sanitize an error message coming from the URL — strip ASCII control
 * characters, collapse whitespace, cap length. The query string is
 * attacker-influenced so we never trust it raw.
 */
function sanitizeError(raw: string | null): string | null {
  if (!raw) return null;
  let cleaned = "";
  for (const ch of raw) {
    const code = ch.charCodeAt(0);
    cleaned += code < 32 || code === 127 ? " " : ch;
  }
  cleaned = cleaned.replace(/\s+/g, " ").trim();
  if (cleaned.length === 0) return null;
  return cleaned.length > ERROR_MAX_LEN
    ? `${cleaned.slice(0, ERROR_MAX_LEN)}…`
    : cleaned;
}

export function OAuthCallbackPage() {
  const { provider: providerParam } = useParams<{ provider: string }>();
  const [search] = useSearchParams();
  const navigate = useNavigate();

  const providerKey = providerParam ?? "";
  const provider = PROVIDER_REGISTRY[providerKey];

  // Unknown provider → ERROR variant with a synthetic message.
  const isUnknownProvider = !provider;
  const status: CallbackStatus = isUnknownProvider
    ? "error"
    : parseStatus(search.get("status"));

  const errorMessage = isUnknownProvider
    ? "Unknown provider"
    : sanitizeError(search.get("error")) ??
      "Something went wrong during the OAuth handshake.";

  const providerName = provider?.name ?? (providerKey || "provider");

  // SUCCESS auto-redirect — owns its own timer with cleanup.
  useEffect(() => {
    if (status !== "success") return;
    const handle = window.setTimeout(() => {
      navigate(INTEGRATIONS_PATH);
    }, SUCCESS_REDIRECT_MS);
    return () => window.clearTimeout(handle);
  }, [status, navigate]);

  const wrapperStyle: React.CSSProperties = {
    minHeight: "100vh",
    display: "flex",
    alignItems: "center",
    justifyContent: "center",
    padding: "var(--space-6)",
    background: "hsl(var(--background))",
  };

  const innerStyle: React.CSSProperties = {
    width: "100%",
    maxWidth: "28rem",
  };

  const stackStyle: React.CSSProperties = {
    display: "flex",
    flexDirection: "column",
    alignItems: "center",
    gap: "var(--space-3)",
    textAlign: "center",
    padding: "var(--space-4) var(--space-2)",
  };

  const headingStyle: React.CSSProperties = {
    fontFamily: T.font.sans,
    fontSize: T.fz.lg,
    fontWeight: 600,
    color: "hsl(var(--foreground))",
    margin: 0,
  };

  const bodyStyle: React.CSSProperties = {
    fontFamily: T.font.sans,
    fontSize: T.fz.small,
    color: "hsl(var(--muted-foreground))",
    margin: 0,
    lineHeight: T.lh.base,
  };

  const errorBodyStyle: React.CSSProperties = {
    ...bodyStyle,
    color: "hsl(var(--destructive))",
  };

  const renderIconRow = (variant: CallbackStatus) => (
    <div
      style={{
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
        gap: "var(--space-2)",
      }}
    >
      <span
        // animate-pulse on the wrapper so the SVG/img child inherits the
        // animation — ProviderIcon has no className passthrough for keyframes.
        className={variant === "pending" ? "animate-pulse" : undefined}
        style={{ display: "inline-flex" }}
      >
        {provider ? (
          <ProviderIcon
            provider={providerKey}
            size={32}
            monochrome={variant === "error"}
          />
        ) : (
          // Placeholder square keeps layout stable for the unknown-provider
          // case, where ProviderIcon returns null.
          <span
            aria-hidden="true"
            style={{
              width: 32,
              height: 32,
              borderRadius: T.radius.md,
              background: "hsl(var(--muted))",
              display: "inline-block",
            }}
          />
        )}
      </span>
      {variant === "success" && (
        <StatusDot status="completed" size="md" label="Connection succeeded" />
      )}
      {variant === "error" && (
        <StatusDot status="failed" size="md" label="Connection failed" />
      )}
    </div>
  );

  return (
    <div
      style={wrapperStyle}
      data-testid="oauth-callback-page"
      data-status={status}
    >
      <div style={innerStyle}>
        <Card>
          <div style={stackStyle}>
            {renderIconRow(status)}

            {status === "pending" && (
              <>
                <h2 style={headingStyle} data-testid="oauth-callback-heading">
                  Connecting to {providerName}…
                </h2>
                <p style={bodyStyle}>
                  Exchanging credentials, this takes a few seconds.
                </p>
              </>
            )}

            {status === "success" && (
              <>
                <h2 style={headingStyle} data-testid="oauth-callback-heading">
                  {providerName} connected
                </h2>
                <p
                  style={bodyStyle}
                  data-testid="oauth-callback-success-body"
                >
                  Redirecting to your integrations…
                </p>
              </>
            )}

            {status === "error" && (
              <>
                <h2 style={headingStyle} data-testid="oauth-callback-heading">
                  Connection failed
                </h2>
                <p style={errorBodyStyle} data-testid="oauth-callback-error">
                  {errorMessage}
                </p>
                <div
                  style={{
                    display: "flex",
                    gap: "var(--space-2)",
                    marginTop: "var(--space-2)",
                    flexWrap: "wrap",
                    justifyContent: "center",
                  }}
                >
                  {!isUnknownProvider && (
                    <button
                      type="button"
                      data-testid="oauth-callback-retry"
                      onClick={() =>
                        navigate(
                          `/auth/oauth/start?provider=${encodeURIComponent(providerKey)}`,
                        )
                      }
                      style={ctaStyle("failed-primary")}
                    >
                      Try again
                    </button>
                  )}
                  <button
                    type="button"
                    data-testid="oauth-callback-back"
                    onClick={() => navigate(INTEGRATIONS_PATH)}
                    style={ctaStyle("secondary")}
                  >
                    Back to integrations
                  </button>
                </div>
              </>
            )}
          </div>
        </Card>
      </div>
    </div>
  );
}

function ctaStyle(
  kind: "primary" | "secondary" | "failed-primary",
): React.CSSProperties {
  const base: React.CSSProperties = {
    fontFamily: T.font.sans,
    fontSize: T.fz.small,
    fontWeight: 500,
    padding: "8px 14px",
    borderRadius: T.radius.md,
    cursor: "pointer",
    transition: `background ${T.motion.fast} ${T.motion.ease}`,
  };
  switch (kind) {
    case "primary":
      return {
        ...base,
        background: "hsl(var(--primary))",
        color: "hsl(var(--primary-foreground))",
        border: "1px solid hsl(var(--primary))",
      };
    case "failed-primary":
      // Try again on the ERROR variant — red-filled so the action matches
      // the failure surface; indigo primary clashed with the red error frame.
      return {
        ...base,
        background: "hsl(var(--status-failed))",
        color: "hsl(var(--background))",
        border: "1px solid hsl(var(--status-failed))",
      };
    case "secondary":
      return {
        ...base,
        background: "hsl(var(--muted))",
        color: "hsl(var(--foreground))",
        border: "1px solid hsl(var(--border))",
      };
  }
}
