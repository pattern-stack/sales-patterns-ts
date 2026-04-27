# AUTH-3 — Feature scaffold + `PROVIDER_REGISTRY`

**Owns:**
- `frontend/src/features/auth/index.ts` (barrel)
- `frontend/src/features/auth/types.ts` (shared types)
- `frontend/src/features/auth/provider-registry.ts`
- `frontend/src/features/auth/icons/salesforce.svg` + `hubspot.svg` (placeholder ok)
- `frontend/src/features/auth/hooks/index.ts`
- `frontend/src/features/auth/hooks/use-integrations.ts`
- `frontend/src/features/auth/hooks/use-integration.ts`
- `frontend/src/features/auth/hooks/use-connect-flow.ts`
- `frontend/src/features/auth/hooks/use-reconnect.ts`
- `frontend/src/features/auth/hooks/use-disconnect.ts`
- `frontend/src/features/auth/hooks/use-reauth-events.ts`
- `frontend/src/features/auth/__fixtures__/stub-data.ts`

**Wave:** A (parallelizable with AUTH-1, AUTH-2)
**Depends on:** none
**Spec:** `specs/auth/feature-components.md` §A.8 + §B

## Goal

Stand up the `features/auth/` directory: shared types, the `PROVIDER_REGISTRY` (the single dispatch point for provider-specific knowledge), stub-data hooks that return realistic shapes, and the barrel.

Backend doesn't exist yet. Hooks return stub data with `{ data, isLoading: false, error: null }` shape so molecules/organisms can be built and tested against realistic data. Cutover when backend lands = swap the hook bodies; UI unchanged.

## Types contract (`types.ts`)

```ts
export type IntegrationStatus =
  | "connected"
  | "requires_reauth"
  | "disconnected"
  | "refreshing"
  | "error";

export interface IntegrationSummary {
  id: string;
  provider: string;            // PROVIDER_REGISTRY key
  status: IntegrationStatus;
  externalAccountLabel?: string;
  lastRefreshedAt?: string | null;  // ISO
  scopeCount?: number;
  connectedAt?: string;
  connectedByEmail?: string;
}

export interface IntegrationDetail extends IntegrationSummary {
  scopes: Array<{
    key: string;
    label: string;
    icon?: string;             // serialized lucide name; component re-resolves
    granted: boolean;
  }>;
  authMethod: "oauth2" | "api_key" | "connected_app";
  revision: number;
}

export interface ReauthEvent {
  integrationId: string;
  provider: string;
  reason?: "invalid_grant" | "revoked" | "scope_changed";
  detectedAt: string;
}
```

## Registry contract (`provider-registry.ts`)

Per `feature-components.md` §B.1. Two seed entries: `salesforce-crm`, `hubspot-crm`. Icon SVGs in `icons/` — placeholder content is fine (a labeled rectangle if you don't have brand SVGs handy; replace with real later).

## Hook contract (each `use-*.ts`)

All hooks export the **TanStack Query / mutation shape** consumers expect, but return stub data synchronously. Example:

```ts
// hooks/use-integrations.ts
import { STUB_INTEGRATIONS } from "../__fixtures__/stub-data";
import type { IntegrationSummary } from "../types";

export function useIntegrations(): {
  data: IntegrationSummary[] | undefined;
  isLoading: boolean;
  error: Error | null;
} {
  return { data: STUB_INTEGRATIONS, isLoading: false, error: null };
}
```

Mutation hooks return `{ mutate, isPending: false, error: null }`. WebSocket hook (`use-reauth-events.ts`) returns a `useEffect`-based no-op subscriber that calls a passed callback whenever a stub timer fires (use `setInterval` only when explicitly enabled via a `enabled?: boolean` flag, default `false`, so tests don't fire timers).

## Stub data shape

Realistic mix that exercises the UI: 1 connected, 1 requires_reauth, 1 disconnected, 1 refreshing. ~4 integrations total across 2 providers.

## Acceptance

- [ ] All listed files present.
- [ ] `index.ts` re-exports types, registry, hooks.
- [ ] No imports from outside `features/auth/` except atoms/molecules (which don't exist yet here — none needed in scaffold).
- [ ] No backend imports.
- [ ] `pnpm tsc --noEmit` green.
- [ ] Provider strings appear ONLY in `provider-registry.ts` and `__fixtures__/stub-data.ts`.

## Out of scope

- Real React Query usage (added at backend cutover).
- Real WebSocket subscription (added at backend cutover).
- Pages — those land in Wave D (AUTH-9..11).
