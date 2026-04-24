import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { renderHook, waitFor } from "@testing-library/react";
import type { ReactNode } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { useCorrelation } from "../../features/jobs-events/hooks/useCorrelation";

const mockGet = vi.fn();

vi.mock("../../features/jobs-events/api/correlations", () => ({
  getCorrelationByRootRunId: (...args: unknown[]) => mockGet(...args),
}));

function wrapper({ children }: { children: ReactNode }) {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false, gcTime: 0 } },
  });
  return (
    <QueryClientProvider client={client}>{children}</QueryClientProvider>
  );
}

const UUID = "7f8e9d2a-1111-2222-3333-444455556666";

describe("useCorrelation", () => {
  beforeEach(() => mockGet.mockReset());
  afterEach(() => vi.clearAllMocks());

  it("is disabled when rootRunId is null", async () => {
    const { result } = renderHook(() => useCorrelation(null), { wrapper });
    expect(result.current.fetchStatus).toBe("idle");
    expect(mockGet).not.toHaveBeenCalled();
  });

  it("is disabled when rootRunId is not a valid UUID", async () => {
    const { result } = renderHook(() => useCorrelation("not-a-uuid"), {
      wrapper,
    });
    expect(result.current.fetchStatus).toBe("idle");
    expect(mockGet).not.toHaveBeenCalled();
  });

  it("queries when rootRunId is a valid UUID", async () => {
    mockGet.mockResolvedValue({
      rootRunId: UUID,
      events: [],
      jobs: [],
      timeline: [],
      summary: { events: 0, jobs: 0, completed: 0, running: 0, failed: 0 },
      generatedAt: new Date().toISOString(),
    });
    const { result } = renderHook(() => useCorrelation(UUID), { wrapper });
    await waitFor(() => expect(result.current.isSuccess).toBe(true));
    expect(mockGet).toHaveBeenCalledWith(UUID);
  });
});
