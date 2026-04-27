/**
 * Stub mutation that will eventually POST to `/api/integrations/connect-url`
 * and redirect to the provider's OAuth consent screen.
 */

export interface UseConnectFlowResult {
  mutate: (provider: string) => void;
  isPending: boolean;
  error: Error | null;
}

export function useConnectFlow(): UseConnectFlowResult {
  return {
    mutate: (_provider: string) => {
      // No-op until backend lands. UI may still log the intent for visual QA.
      void _provider;
    },
    isPending: false,
    error: null,
  };
}
