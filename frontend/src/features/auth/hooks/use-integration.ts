/**
 * Stub for the eventual `useQuery(["integrations", "detail", id], ...)`.
 */

import { STUB_INTEGRATION_DETAILS } from "../__fixtures__/stub-data";
import type { IntegrationDetail } from "../types";

export interface UseIntegrationResult {
  data: IntegrationDetail | undefined;
  isLoading: boolean;
  error: Error | null;
}

export function useIntegration(id: string | null | undefined): UseIntegrationResult {
  if (!id) {
    return { data: undefined, isLoading: false, error: null };
  }
  return {
    data: STUB_INTEGRATION_DETAILS[id],
    isLoading: false,
    error: null,
  };
}
