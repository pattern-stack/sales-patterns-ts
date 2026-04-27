/**
 * Stub for the eventual WebSocket / SSE subscription that listens for
 * `IntegrationReauthRequired` events from the backend.
 *
 * Cutover: replace the body with a real subscription (likely a
 * `useEffect` that opens an `EventSource` or a SWR-style hook off our
 * existing tRPC client). The signature stays the same so the app-shell
 * subscriber registered in AUTH-12 doesn't change.
 *
 * `enabled` defaults to `false` so unit tests don't spawn timers; pass
 * `{ enabled: true }` from the app-shell mount only.
 */

import { useEffect } from "react";
import type { ReauthEvent } from "../types";

export interface UseReauthEventsOptions {
  enabled?: boolean;
}

export function useReauthEvents(
  callback: (event: ReauthEvent) => void,
  opts: UseReauthEventsOptions = {},
): void {
  const { enabled = false } = opts;

  useEffect(() => {
    if (!enabled) return;
    // No-op until backend lands. The subscription would be opened here,
    // call `callback(event)` on each push, and return its teardown.
    // We do NOT fire a synthetic timer in the stub: the app-shell
    // subscriber would otherwise pop a toast on every reload.
    return () => {
      // teardown placeholder
    };
  }, [enabled, callback]);
}
