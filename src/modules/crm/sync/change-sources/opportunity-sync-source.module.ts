/**
 * OpportunitySyncSourceModule
 *
 * Hand-authored analogue of the codegen-emitted (#226-7) factory module
 * for the opportunity entity (both hubspot-crm and salesforce-crm providers,
 * Phase 2 + Phase 3 of feat/59-config-driven-change-sources). The upstream
 * codegen template (`sync-source.ejs.t`) gates emission on
 * `isCleanArchitecture`, which is `false` for dealbrain's `clean-lite-ps`
 * pipeline. This file provides the equivalent wiring for this project.
 *
 * What this module wires (one tuple per provider):
 *
 * hubspot-crm:
 *   - `OPPORTUNITY_SYNC_ADAPTER` — `PollFetchCallback<CanonicalOpportunity>`
 *     (provided by CrmSyncModule via HubSpotOpportunityPollFetchFactory)
 *   - `OPPORTUNITY_SYNC_LOOPBACK_STORE` (optional) — loopback middleware
 *   - `HUBSPOT_OPPORTUNITY_CHANGE_SOURCE` — `PollChangeSource` instance
 *
 * salesforce-crm:
 *   - `SALESFORCE_OPPORTUNITY_SYNC_ADAPTER` — `PollFetchCallback<CanonicalOpportunity>`
 *     (provided by CrmSyncModule via SalesforceOpportunityPollFetchFactory)
 *   - `SALESFORCE_OPPORTUNITY_SYNC_LOOPBACK_STORE` (optional) — loopback middleware
 *   - `SALESFORCE_OPPORTUNITY_CHANGE_SOURCE` — `PollChangeSource` instance
 *
 * The module is NOT `global: true`. Import it alongside `ExecuteSyncUseCase`
 * and the `ISyncSink` binding.
 *
 * Detection configs are inlined from `entities/opportunity.yaml`
 * (sync.providers.<provider>.detection). Edit the YAML, not the constants.
 */

import { Module, type Provider } from "@nestjs/common";
import type { CanonicalOpportunity } from "@integrations/canonical/crm/canonical-opportunity";
import {
  createLoopbackMiddleware,
  PollChangeSource,
  type ChangeMiddleware,
  type DetectionConfig,
  type ILoopbackFingerprintStore,
  type PollFetchCallback,
} from "@shared/subsystems/sync";

// ── Tokens ────────────────────────────────────────────────────────────────────

/** HubSpot adapter-callback token for opportunity. */
export const OPPORTUNITY_SYNC_ADAPTER = "OPPORTUNITY_SYNC_ADAPTER" as const;

/** HubSpot loopback-store token for opportunity (optional). */
export const OPPORTUNITY_SYNC_LOOPBACK_STORE =
  "OPPORTUNITY_SYNC_LOOPBACK_STORE" as const;

/** The DI token for the hubspot-crm opportunity PollChangeSource instance. */
export const HUBSPOT_OPPORTUNITY_CHANGE_SOURCE =
  "HUBSPOT_OPPORTUNITY_CHANGE_SOURCE" as const;

/** Salesforce adapter-callback token for opportunity. */
export const SALESFORCE_OPPORTUNITY_SYNC_ADAPTER =
  "SALESFORCE_OPPORTUNITY_SYNC_ADAPTER" as const;

/** Salesforce loopback-store token for opportunity (optional). */
export const SALESFORCE_OPPORTUNITY_SYNC_LOOPBACK_STORE =
  "SALESFORCE_OPPORTUNITY_SYNC_LOOPBACK_STORE" as const;

/** The DI token for the salesforce-crm opportunity PollChangeSource instance. */
export const SALESFORCE_OPPORTUNITY_CHANGE_SOURCE =
  "SALESFORCE_OPPORTUNITY_CHANGE_SOURCE" as const;

// ── Detection configs (inlined from entities/opportunity.yaml) ────────────────

/**
 * hubspot-crm detection config — opportunity.
 * Cursor: hs_lastmodifieddate (ISO datetime → timestamp cursor kind).
 */
const hubspotOpportunityDetection: DetectionConfig = {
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

/**
 * salesforce-crm detection config — opportunity.
 * Cursor: SystemModstamp (ISO datetime → timestamp cursor kind).
 */
const salesforceOpportunityDetection: DetectionConfig = {
  mode: "poll",
  poll: {
    cursor: {
      kind: "timestamp",
      field: "SystemModstamp",
    },
  },
  mapping: [
    { source: "Id", target: "external_id" },
    { source: "Name", target: "name" },
    { source: "Amount", target: "amount", transform: "decimal-string" },
    { source: "CloseDate", target: "close_date", transform: "date-iso" },
    { source: "StageName", target: "stage_name" },
    { source: "AccountId", target: "account_external_id" },
    { source: "OwnerId", target: "owner_external_id" },
    {
      source: "SystemModstamp",
      target: "last_modified_at",
      transform: "datetime-iso",
    },
  ],
  filters: [],
};

// ── Providers ─────────────────────────────────────────────────────────────────

const hubspotOpportunitySourceProvider: Provider = {
  provide: HUBSPOT_OPPORTUNITY_CHANGE_SOURCE,
  useFactory: (
    adapter: PollFetchCallback<CanonicalOpportunity>,
    loopbackStore: ILoopbackFingerprintStore<CanonicalOpportunity> | null,
  ) => {
    const middlewares: ChangeMiddleware<CanonicalOpportunity>[] = loopbackStore
      ? [createLoopbackMiddleware<CanonicalOpportunity>(loopbackStore)]
      : [];
    return new PollChangeSource<CanonicalOpportunity>({
      label: "hubspot-poll-opportunity",
      adapter,
      config: hubspotOpportunityDetection,
      middlewares,
    });
  },
  inject: [
    OPPORTUNITY_SYNC_ADAPTER,
    { token: OPPORTUNITY_SYNC_LOOPBACK_STORE, optional: true },
  ],
};

const salesforceOpportunitySourceProvider: Provider = {
  provide: SALESFORCE_OPPORTUNITY_CHANGE_SOURCE,
  useFactory: (
    adapter: PollFetchCallback<CanonicalOpportunity>,
    loopbackStore: ILoopbackFingerprintStore<CanonicalOpportunity> | null,
  ) => {
    const middlewares: ChangeMiddleware<CanonicalOpportunity>[] = loopbackStore
      ? [createLoopbackMiddleware<CanonicalOpportunity>(loopbackStore)]
      : [];
    return new PollChangeSource<CanonicalOpportunity>({
      label: "salesforce-poll-opportunity",
      adapter,
      config: salesforceOpportunityDetection,
      middlewares,
    });
  },
  inject: [
    SALESFORCE_OPPORTUNITY_SYNC_ADAPTER,
    { token: SALESFORCE_OPPORTUNITY_SYNC_LOOPBACK_STORE, optional: true },
  ],
};

@Module({
  providers: [
    hubspotOpportunitySourceProvider,
    salesforceOpportunitySourceProvider,
  ],
  exports: [
    HUBSPOT_OPPORTUNITY_CHANGE_SOURCE,
    SALESFORCE_OPPORTUNITY_CHANGE_SOURCE,
  ],
})
export class OpportunitySyncSourceModule {}
