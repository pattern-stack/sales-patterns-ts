/**
 * Stub mutation for revoking an integration. Real implementation will call
 * `DELETE /api/integrations/:id` then invalidate the list query.
 */

export interface UseDisconnectResult {
  mutate: (integrationId: string) => void;
  isPending: boolean;
  error: Error | null;
}

export function useDisconnect(): UseDisconnectResult {
  return {
    mutate: (_integrationId: string) => {
      void _integrationId;
    },
    isPending: false,
    error: null,
  };
}
