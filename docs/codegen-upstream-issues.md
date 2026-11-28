# Codegen Upstream Issues

Cumulative log of bugs and gaps in `@pattern-stack/codegen` discovered while
booting sales-patterns from `codegen project init` + `codegen entity new --all`.

Each entry: symptom → root cause → local workaround → suggested upstream fix.

---

## 1. `external_id_tracking` behavior fields are not injected into entity tables

- **Symptom (sales-patterns):** `account.entity.ts`, `contact.entity.ts`,
  `opportunity.entity.ts` are missing `external_id`, `provider`, and
  `provider_metadata` columns even though their YAML lists
  `behaviors: [..., external_id_tracking]`. Yet the generated repository and
  declarative-query files reference `this.table['externalId']` (e.g.
  `findByUserIdAndExternalId`, plus the inherited `findByExternalId` in
  `SyncedEntityRepository`). Result: `Property 'externalId' does not exist on
  type ...` and runtime SQL referencing a non-existent column.
- **Root cause:** `src/behaviors/external-id-tracking.ts` defines the field
  set, but the clean-lite-ps entity template
  `templates/entity/new/clean-lite-ps/entity.ejs.t` never iterates a
  "behavior fields" list — it only emits `clpProcessedFields` (user-defined
  fields), `hasTimestamps`, and `hasSoftDelete`. There is no equivalent
  `hasExternalIdTracking` block injecting the three columns. The behavior
  exists in code but is never wired into the clean-lite-ps entity template.
  (The repository templates correctly assume the columns are there, hence the
  asymmetry.)
- **Local workaround:** Hand-added `externalId varchar`, `provider varchar`,
  `providerMetadata jsonb` to all three synced entity tables in sales-patterns.
- **Suggested upstream fix:** In `entity.ejs.t`, after the `hasSoftDelete`
  block, emit columns from every active behavior's `fields[]` (driven by
  `behaviors/index.ts`). Same for the `clpDrizzleImports` collection — it
  must include each behavior's `drizzleImports`. `hasTimestamps` /
  `hasSoftDelete` should ideally collapse into the same generic loop.

---

## 2. clean-lite-ps entity template emits self-referential import for self-FK relationships

- **Symptom (sales-patterns):** `account.entity.ts` was generated with
  `import { accounts } from '../accounts/account.entity';` at the top of its
  own file (a self-import) AND a duplicate `export const accounts = pgTable(...)`
  later — TS2300 "Duplicate identifier 'accounts'" / TS2440 import conflict.
  The Account YAML has `parent_account_id → accounts.id`, a self-reference.
- **Root cause:** `templates/entity/new/clean-lite-ps/entity.ejs.t` lines
  16–18 iterate `clpBelongsTo` and emit
  `import { <%= rel.relatedTable %> } from '<%= rel.importPath %>';` without
  filtering out relationships whose `relatedTable === entityNamePlural` (i.e.
  the table is itself). The `clean` architecture template at
  `templates/entity/new/backend/domain/entity.ejs.t` has the right idea
  (`if (rel.target !== name) importedEntities.add(rel.target)`) but
  clean-lite-ps lost that guard. Bonus: the relations block hard-codes
  `<%= rel.relatedEntity %>: one(...)` which on a self-FK named
  `parent_account_id` produced a relation key of `account` (the wrong noun;
  it should be `parentAccount`) — see issue #6.
- **Local workaround:** Removed the self-import and renamed the relation key.
- **Suggested upstream fix:** In the clean-lite-ps entity template's belongs-to
  loop, skip imports where `rel.relatedTable === entityNamePlural`. The
  `pgTable` reference inside the `relations()` block can use the local symbol
  unconditionally.

---

## 3. `tokens.ts` shim authored by `codegen project init` only re-exports `DRIZZLE`

- **Symptom (sales-patterns):** Generated services do
  `import { EVENT_BUS } from '@shared/constants/tokens'`, but the project-init
  scaffold of `src/shared/constants/tokens.ts` only re-exports `DRIZZLE`.
  Result: `Module has no exported member 'EVENT_BUS'`.
- **Root cause:** Whichever scaffold step writes
  `src/shared/constants/tokens.ts` (presumably from
  `codegen project init`) emits a single-token re-export. The runtime's
  `runtime/constants/tokens.ts` actually exports both `DRIZZLE` and
  `EVENT_BUS`. CONSUMER-SETUP.md only documents the `DRIZZLE` shim too.
- **Local workaround:** Added `EVENT_BUS` to the re-export.
- **Suggested upstream fix:** Update both the `project init` template and
  CONSUMER-SETUP.md so the shim re-exports every public token from the
  runtime (`export * from '...runtime/constants/tokens'` is the cleanest).

---

## 4. `codegen relationship new` emits import paths off by one directory level

- **Symptom (sales-patterns):** `opportunity_contact.entity.ts` was generated
  with `import { contacts } from '../../contacts/contact.entity';` and
  `import { opportunities } from '../../opportunities/opportunity.entity';`,
  but the file lives at `src/modules/opportunity_contacts/`, so the correct
  relative path is `../contacts/...` and `../opportunities/...`. Two `..`
  segments resolve to `src/contacts/...` which doesn't exist → TS2307
  "Cannot find module".
- **Root cause:** The relationship template (under
  `templates/relationship/new/`) presumably assumes the junction table sits
  one level deeper than the related entities — likely a leftover from an
  older directory layout where junctions were grouped under
  `src/modules/junctions/<name>/`. clean-lite-ps places junctions as
  siblings of regular modules.
- **Local workaround:** Edited both imports to use a single `..` segment.
- **Suggested upstream fix:** Rebase the import-path computation in the
  relationship entity template on the `clpBelongsTo` machinery already used
  by entity codegen — it computes `importPath` correctly for siblings.

---

## 5. Junction module from `codegen relationship new` is not added to the `GENERATED_MODULES` barrel

- **Symptom (sales-patterns):** `src/generated/modules.ts` listed only the 5
  entity modules, not the `OpportunityContactsModule` produced from
  `relationships/opportunity_contact.yaml`. `src/generated/schema.ts`
  similarly omitted `opportunity_contact.entity`. The relationship's tables,
  routes, and providers were silently absent from AppModule on boot.
- **Root cause:** The barrel-writing pass (presumably the same one ADR-017
  introduced) only walks `entities/` and ignores `relationships/`. Either the
  barrel writer needs to scan both directories, or junction modules need to
  be promoted into the entity scan.
- **Local workaround:** Added `OpportunityContactsModule` to
  `GENERATED_MODULES` and `opportunity_contact.entity` to the schema barrel
  by hand.
- **Suggested upstream fix:** When iterating the source files for barrel
  generation, include relationship YAMLs whose `relationship.table` is set
  (i.e. they produce a junction table + module). Same logic applies to the
  schema barrel.

---

## 6. Self-FK relationships generate a relation key named after the target entity, not the FK column

- **Symptom (sales-patterns):** Account's self-FK `parent_account_id` produced
  `accountsRelations = relations(accounts, ({ one }) => ({ account: one(...)
  }))` — the relation key is `account`, which is misleading and collides if
  there were ever a non-parent account FK.
- **Root cause:** Same template
  (`templates/entity/new/clean-lite-ps/entity.ejs.t`) line 43:
  `<%= rel.relatedEntity %>: one(...)` uses the related entity's singular
  name. For self-FKs the FK column name (`parent_account_id` → `parentAccount`)
  is the meaningful semantic.
- **Local workaround:** Renamed the relation key to `parentAccount` in
  `account.entity.ts`.
- **Suggested upstream fix:** Derive the relation key from the FK column's
  base name (`parent_account_id` minus the `_id` suffix) when
  `rel.relatedTable === entityNamePlural`, or always when there's an explicit
  `relationships:` YAML block giving the relationship a name.

---

## 7. Drizzle "two copies" type clash when `@shared/base-classes/*` re-exports from the sibling repo

- **Symptom (sales-patterns):** Out of the box, `bunx tsc --noEmit` produced ~30
  errors of the form `Types have separate declarations of a private property
  'shouldInlineParams'` and "type 'PgTableWithColumns<...>' is not assignable
  to type 'PgTableWithColumns<any>'". Both projects had `drizzle-orm@0.45.2`
  installed, but in different `node_modules` trees → distinct TS identities.
- **Root cause:** `codegen project init` writes shim files under
  `src/shared/base-classes/` that do
  `export * from '../../../../codegen-patterns/runtime/base-classes/...'`.
  TS resolves the runtime's drizzle types from
  `codegen-patterns/node_modules/drizzle-orm`, but the consumer's generated
  code uses `sales-patterns/node_modules/drizzle-orm`. The resulting two
  `PgTable` types don't unify even at identical versions. CONSUMER-SETUP.md
  even documents this in Troubleshooting and tells the user to vendor the
  files instead — but `codegen project init` writes the broken re-export
  form by default.
- **Local workaround:** Replaced every shim under `src/shared/base-classes/`
  (plus `shared/types/drizzle.ts`, `shared/constants/tokens.ts`,
  `shared/subsystems/events/event-bus.protocol.ts`) with a verbatim copy of
  the runtime file. `lifecycle-events.ts` and `event-bus.protocol.ts` are
  transitive deps of `base-service.ts` and were missed by the original
  shim list in CONSUMER-SETUP.md.
- **Suggested upstream fix:** Either (a) make `codegen project init` vendor
  by default (copy runtime files instead of re-exporting), or (b) publish
  the runtime as a real npm package so there's only one resolved
  `drizzle-orm` in the dep graph. Also: the shim list in CONSUMER-SETUP.md
  should include `lifecycle-events.ts` and the `subsystems/events/` files
  that base-service transitively imports.
