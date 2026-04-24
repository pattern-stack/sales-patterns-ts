import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { renderHook, waitFor } from "@testing-library/react";
import type { ReactNode } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { useEvents } from "../../features/jobs-events/hooks/useEvents";

const mockListEvents = vi.fn();

vi.mock("../../features/jobs-events/api/events", () => ({
  listEvents: (...args: unknown[]) => mockListEvents(...args),
}));

function wrapper({ children }: { children: ReactNode }) {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false, gcTime: 0 } },
  });
  return (
    <QueryClientProvider client={client}>{children}</QueryClientProvider>
  );
}

describe("useEvents", () => {
  beforeEach(() => mockListEvents.mockReset());
  afterEach(() => vi.clearAllMocks());

  it("calls the API with the provided args", async () => {
    mockListEvents.mockResolvedValue({
      items: [],
      nextCursor: null,
      generatedAt: new Date().toISOString(),
    });
    const { result } = renderHook(
      () => useEvents({ poolId: "interactive" }),
      { wrapper },
    );
    await waitFor(() => expect(result.current.isSuccess).toBe(true));
    expect(mockListEvents).toHaveBeenCalledWith({ poolId: "interactive" });
  });

  it("uses rootRunId arg name (not correlationId)", async () => {
    mockListEvents.mockResolvedValue({
      items: [],
      nextCursor: null,
      generatedAt: new Date().toISOString(),
    });
    const rootRunId = "7f8e9d2a-1111-2222-3333-444455556666";
    const { result } = renderHook(() => useEvents({ rootRunId }), {
      wrapper,
    });
    await waitFor(() => expect(result.current.isSuccess).toBe(true));
    expect(mockListEvents).toHaveBeenCalledWith({ rootRunId });
  });
});
