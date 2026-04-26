/**
 * OpportunitySyncSourceModule
 *
 * Hand-authored analogue of the codegen-emitted (#226-7) factory module
 * for the opportunity × hubspot-crm pilot (Phase 2 of
 * feat/59-config-driven-change-sources). The upstream codegen template
 * (`sync-source.ejs.t`) gates emission on `isCleanArchitecture`, which
 * is `false` for dealbrain's `clean-lite-ps` pipeline. This file
 * provides the equivalent wiring for this project.
 *
 * When Phase 3 (upstream template support for clean-lite-ps) lands,
 * this file becomes a generated artifact.
 *
 * What this module wires:
 *   - `OPPORTUNITY_SYNC_ADAPTER` (consumer-supplied) — the
 *     `PollFetchCallback<CanonicalOpportunity>` the primitive invokes
 *     per run. Bind this token in the parent CrmSyncModule:
 *       { provide: OPPORTUNITY_SYNC_ADAPTER, useFactory: ... }
 *
 *   - `OPPORTUNITY_SYNC_LOOPBACK_STORE` (optional, consumer-supplied) —
 *     when an `ILoopbackFingerprintStore<CanonicalOpportunity>` is bound,
 *     the factory composes `createLoopbackMiddleware(store)` into the
 *     primitive's middleware chain. Loopback suppression is opt-in per
 *     entity (#226-5, ADR-033).
 *
 *   - `SYNC_CHANGE_SOURCE` — bound by the factory below to a
 *     `new PollChangeSource({ adapter, config: detectionConfig, middlewares })`.
 *     The detection literal is inlined from `entities/opportunity.yaml`;
 *     no runtime Zod parse — the codegen validation step already checked
 *     the YAML against `DetectionConfigSchema`.
 *
 * The module is NOT `global: true`. Import it alongside `ExecuteSyncUseCase`
 * and the `ISyncSink` binding.
 */

import { Module, type Provider } from "@nestjs/common";
import type { CanonicalOpportunity } from "@integrations/canonical/crm/canonical-opportunity";
import {
  createLoopbackMiddleware,
  PollChangeSource,
  SYNC_CHANGE_SOURCE,
  type ChangeMiddleware,
  type DetectionConfig,
  type ILoopbackFingerprintStore,
  type PollFetchCallback,
} from "@shared/subsystems/sync";

/**
 * Per-entity adapter-callback token. The consumer module provides a
 * `PollFetchCallback<CanonicalOpportunity>` value at this token; this
 * module declares the symbol and consumes it in the factory.
 */
export const OPPORTUNITY_SYNC_ADAPTER = "OPPORTUNITY_SYNC_ADAPTER" as const;

/**
 * Optional loopback fingerprint-store token. When bound (to a value
 * implementing `ILoopbackFingerprintStore<CanonicalOpportunity>`), the
 * factory composes `createLoopbackMiddleware(store)` as the outermost
 * middleware — suppressing echoes of our own outbound writes.
 */
export const OPPORTUNITY_SYNC_LOOPBACK_STORE =
  "OPPORTUNITY_SYNC_LOOPBACK_STORE" as const;

/**
 * Detection config inlined from `entities/opportunity.yaml` (hubspot-crm
 * provider, detection block). Edit the YAML, not this constant.
 *
 * Cursor kind `timestamp` matches HubSpot's `hs_lastmodifieddate` (ISO
 * datetime). The mapping entry with `target: 'external_id'` is required
 * by `PollChangeSource<T>` — it reads `record['external_id']` to derive
 * `Change.externalId`. The adapter callback adds `external_id` alongside
 * the canonical fields before yielding (see hubspot-opportunity-poll-fetch.ts).
 */
const detectionConfig: DetectionConfig = {
  mode: "poll",
  poll: {
    cursor: {
      kind: "timestamp",
      field: "hs_lastmodifieddate",
    },
  },
  mapping: [
    { source: "id", target: "external_id" },
    { source: "dealname", target: "name" },
    { source: "amount", target: "amount", transform: "decimal-string" },
    { source: "closedate", target: "close_date", transform: "date-iso" },
    { source: "dealstage", target: "stage_name" },
    { source: "pipeline", target: "pipeline_external_id" },
    { source: "hubspot_owner_id", target: "owner_external_id" },
    {
      source: "hs_lastmodifieddate",
      target: "last_modified_at",
      transform: "datetime-iso",
    },
  ],
  filters: [],
};

const syncSourceProvider: Provider = {
  provide: SYNC_CHANGE_SOURCE,
  useFactory: (
    adapter: PollFetchCallback<CanonicalOpportunity>,
    loopbackStore: ILoopbackFingerprintStore<CanonicalOpportunity> | null,
  ) => {
    const middlewares: ChangeMiddleware<CanonicalOpportunity>[] = loopbackStore
      ? [
          createLoopbackMiddleware<CanonicalOpportunity>(loopbackStore),
        ]
      : [];
    return new PollChangeSource<CanonicalOpportunity>({
      label: "hubspot-poll-opportunity",
      adapter,
      config: detectionConfig,
      middlewares,
    });
  },
  inject: [
    OPPORTUNITY_SYNC_ADAPTER,
    { token: OPPORTUNITY_SYNC_LOOPBACK_STORE, optional: true },
  ],
};

@Module({
  providers: [syncSourceProvider],
  exports: [SYNC_CHANGE_SOURCE],
})
export class OpportunitySyncSourceModule {}
