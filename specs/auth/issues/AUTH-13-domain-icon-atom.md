# AUTH-13 — `DomainIcon` atom + ConnectionGrid section header integration

**Owns:**
- `frontend/src/atoms/DomainIcon.tsx` (NEW)
- `frontend/src/__tests__/atoms/DomainIcon.test.tsx` (NEW)
- `frontend/src/atoms/index.ts` (re-export)
- `frontend/src/organisms/ConnectionGrid.tsx` (use the atom in section headers)

**Wave:** post-foundation
**Depends on:** none (pure atom). ConnectionGrid integration depends on type changes from AUTH-16 OR can land first using a string→Lucide map.
**Spec:** `specs/auth/iconography-system.md` §"DomainIcon" + "Migration plan" #1

## Goal

Render a domain category as a Lucide-backed icon. Used in section headers
of `ConnectionGrid` (`crm` → Briefcase, `mail` → Mail, etc.) and adjacent
filter chips.

## API

```ts
import type { LucideIcon } from "lucide-react";

export type IntegrationDomain =
  | "crm"
  | "mail"
  | "calendar"
  | "transcript"
  | "comms"
  | "docs";

export interface DomainIconProps {
  domain: IntegrationDomain;
  size?: 12 | 14 | 16 | 20 | 24;  // default 16
  className?: string;
}
```

## Mapping (LOCKED)

| domain | Lucide icon |
|---|---|
| `crm` | `Briefcase` |
| `mail` | `Mail` |
| `calendar` | `Calendar` |
| `transcript` | `Mic` |
| `comms` | `MessageSquare` |
| `docs` | `FileText` |

## Acceptance

- [ ] Mapping table is a const Record. No switch.
- [ ] Aria-label = capitalized domain (e.g. `"CRM"`, `"Mail"`).
- [ ] Default size 16; 5 supported sizes.
- [ ] Test covers each domain renders the correct Lucide icon, all sizes, default size.
- [ ] ConnectionGrid section header renders `<DomainIcon domain={category} size={14} />` left of the label text.
- [ ] No new color tokens; uses `currentColor`.

## Out of scope

- Sourcing brand SVGs (AUTH-14).
- Adapter icon (AUTH-15).
- Registry shape changes (AUTH-16).
