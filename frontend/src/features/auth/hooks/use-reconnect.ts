/**
 * Stub mutation for re-running the OAuth flow on a broken integration.
 * Real implementation will reuse `useConnectFlow` server-side and
 * preserve the integration row id.
 */

export interface UseReconnectResult {
  mutate: (integrationId: string) => void;
  isPending: boolean;
  error: Error | null;
}

export function useReconnect(): UseReconnectResult {
  return {
    mutate: (_integrationId: string) => {
      void _integrationId;
    },
    isPending: false,
    error: null,
  };
}
