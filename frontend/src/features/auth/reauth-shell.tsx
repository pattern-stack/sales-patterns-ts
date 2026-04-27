/**
 * ReauthShell — app-shell mount for the reauth surface.
 *
 * Wraps the route outlet so the broken-integration banner and the reauth
 * toast subscriber appear on every page. Per spec
 * `specs/auth/feature-components.md` §C.4 (three-tier reauth surface) +
 * AUTH-12 contract.
 *
 * Placement (when DESIGN-7 / TopBar lands): below `<TopBar>`, above the
 * route outlet. Until then, it sits at the top of each route's render.
 */

import { useCallback, useMemo, useState } from "react";
import { useLocation } from "react-router-dom";
import { ReauthBanner } from "../../organisms/ReauthBanner";
import { useIntegrations } from "./hooks/use-integrations";
import { useReauthEvents } from "./hooks/use-reauth-events";
import { useReconnect } from "./hooks/use-reconnect";
import { PROVIDER_REGISTRY } from "./provider-registry";
import type { ReauthEvent } from "./types";

const SESSION_DISMISS_KEY = "auth.reauth-banner.dismissed";

/**
 * Tiny session-scoped dismiss memory. Single consumer (this file) — kept
 * inline rather than promoted to a shared utility.
 *
 * Returns `[dismissed, setDismissed]`. Backed by `sessionStorage`; survives
 * reloads within a session, cleared when the tab/session ends.
 */
function useSessionDismiss(): [boolean, (v: boolean) => void] {
  const [dismissed, setDismissedState] = useState<boolean>(() => {
    if (typeof window === "undefined") return false;
    try {
      return window.sessionStorage.getItem(SESSION_DISMISS_KEY) === "1";
    } catch {
      return false;
    }
  });

  const setDismissed = useCallback((v: boolean) => {
    setDismissedState(v);
    if (typeof window === "undefined") return;
    try {
      if (v) {
        window.sessionStorage.setItem(SESSION_DISMISS_KEY, "1");
      } else {
        window.sessionStorage.removeItem(SESSION_DISMISS_KEY);
      }
    } catch {
      // sessionStorage unavailable (private mode, quota) — banner just won't
      // remember dismiss across reloads. Acceptable degradation.
    }
  }, []);

  return [dismissed, setDismissed];
}

export interface ReauthShellProps {
  children: React.ReactNode;
}

/**
 * Routes where the reauth banner is suppressed entirely. Avoids the
 * jarring "HubSpot needs to reconnect" banner appearing above the
 * "HubSpot connected" celebration on the OAuth callback page (validation
 * report TOP-3 #2).
 */
const SUPPRESS_PATHS = ["/auth/callback"] as const;

function shouldSuppress(pathname: string): boolean {
  return SUPPRESS_PATHS.some((p) => pathname.startsWith(p));
}

export function ReauthShell({ children }: ReauthShellProps) {
  const { data: integrations } = useIntegrations();
  const [dismissed, setDismissed] = useSessionDismiss();
  const reconnect = useReconnect();
  const location = useLocation();
  const suppressed = shouldSuppress(location.pathname);

  const broken = useMemo(
    () => (integrations ?? []).filter((i) => i.status === "requires_reauth"),
    [integrations],
  );

  const handleReauthEvent = useCallback((event: ReauthEvent) => {
    const entry = PROVIDER_REGISTRY[event.provider];
    const providerName = entry?.name ?? event.provider;
    // TODO(toast): replace with project toast lib (sonner / react-hot-toast)
    // once the team aligns on a dependency. Until then a console.warn keeps
    // the subscription wired so the cutover is a one-line swap.
    // biome-ignore lint/suspicious/noConsole: intentional placeholder, see TODO above
    console.warn(`[reauth] ${providerName} needs to reconnect`, event);
  }, []);

  useReauthEvents(handleReauthEvent, { enabled: true });

  const bannerEntries = useMemo(
    () =>
      broken
        .map((i) => {
          const provider = PROVIDER_REGISTRY[i.provider];
          if (!provider) return null;
          return {
            integrationId: i.id,
            provider,
            sinceAt: i.lastRefreshedAt ?? undefined,
          };
        })
        .filter((e): e is NonNullable<typeof e> => e !== null),
    [broken],
  );

  const showBanner = !dismissed && !suppressed && bannerEntries.length > 0;

  return (
    <>
      {showBanner ? (
        <div
          style={{
            padding: "var(--space-4) var(--space-6) 0",
            // Cap to a reasonable max so the banner doesn't stretch full
            // viewport width on wide screens — matches the showcase /
            // page-content gutter.
            maxWidth: "1200px",
            margin: "0 auto",
            width: "100%",
            boxSizing: "border-box",
          }}
        >
          <ReauthBanner
            brokenIntegrations={bannerEntries}
            onReconnect={(id) => reconnect.mutate(id)}
            onDismiss={() => setDismissed(true)}
          />
        </div>
      ) : null}
      {children}
    </>
  );
}
