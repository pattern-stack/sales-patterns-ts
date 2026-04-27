/**
 * Stub for the eventual `useQuery(["integrations", "list"], ...)` call.
 * Returns the documented TanStack Query shape so consumers don't change at
 * cutover.
 */

import { STUB_INTEGRATIONS } from "../__fixtures__/stub-data";
import type { IntegrationSummary } from "../types";

export interface UseIntegrationsResult {
  data: IntegrationSummary[] | undefined;
  isLoading: boolean;
  error: Error | null;
}

export function useIntegrations(): UseIntegrationsResult {
  return { data: STUB_INTEGRATIONS, isLoading: false, error: null };
}
