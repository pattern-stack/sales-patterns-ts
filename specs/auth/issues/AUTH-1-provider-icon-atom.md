# AUTH-1 — `ProviderIcon` atom

**Owns:** `frontend/src/atoms/ProviderIcon.tsx`, `frontend/src/__tests__/atoms/ProviderIcon.test.tsx`, `frontend/src/atoms/index.ts` (re-export)
**Wave:** A (parallelizable with AUTH-2, AUTH-3)
**Depends on:** none
**Spec:** `specs/auth/feature-components.md` §A.1

## Goal

Render a provider's brand mark from a registry key. Generic across all providers — no provider strings inside the atom.

## API

```ts
export interface ProviderIconProps {
  provider: string;          // matches PROVIDER_REGISTRY key
  size?: 16 | 20 | 24 | 32;  // default 20
  monochrome?: boolean;      // force currentColor (chalkboard mode)
  className?: string;
}
```

## Acceptance

- [ ] Reads `PROVIDER_REGISTRY[provider]` from `@/features/auth/provider-registry` (AUTH-3 ships this; mock import allowed during parallel build — see "Stub strategy" below).
- [ ] Renders an `<img src={entry.iconUrl} width={size} height={size} alt={entry.name} />` for the colored case.
- [ ] When `monochrome={true}` AND `entry.iconMonochromeUrl` exists, render the monochrome SVG inline so `currentColor` applies.
- [ ] When `monochrome={true}` AND no monochrome variant exists, fall back to the color icon (don't break).
- [ ] When the registry lookup misses, return `null` (fail-soft per spec — `<KV>` consumers keep rendering).
- [ ] No provider strings inside the component body — registry lookup only.
- [ ] Test: covers all 4 sizes, monochrome on/off, missing-key returns null, `aria-label` correct.

## Stub strategy (parallel build)

If AUTH-3 hasn't landed when you start, declare a local stub at the top of the file:

```ts
// TODO(AUTH-3): replace with real registry import
const PROVIDER_REGISTRY: Record<string, { name: string; iconUrl: string; iconMonochromeUrl?: string }> = {};
```

Then change to `import { PROVIDER_REGISTRY } from '@/features/auth/provider-registry';` once AUTH-3 lands.

## Out of scope

- Registry data itself (AUTH-3).
- Sprite-sheet alternative (spec §E.5 deferred).
- Per-provider accent colors (spec §B.3 — chrome stays dealbrain palette).
