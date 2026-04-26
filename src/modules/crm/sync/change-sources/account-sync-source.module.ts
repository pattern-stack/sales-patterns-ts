/**
 * AccountSyncSourceModule
 *
 * Hand-authored analogue of the codegen-emitted (#226-7) factory module for
 * the account entity (both hubspot-crm and salesforce-crm providers, Phase 3
 * of feat/59-config-driven-change-sources). The upstream codegen template
 * (`sync-source.ejs.t`) gates emission on `isCleanArchitecture`, which is
 * `false` for dealbrain's `clean-lite-ps` pipeline. This file provides the
 * equivalent wiring for this project.
 *
 * What this module wires (one tuple per provider):
 *
 * hubspot-crm:
 *   - `HUBSPOT_ACCOUNT_SYNC_ADAPTER` — `PollFetchCallback<CanonicalAccount>`
 *     (provided by CrmSyncModule via HubSpotAccountPollFetchFactory)
 *   - `HUBSPOT_ACCOUNT_SYNC_LOOPBACK_STORE` (optional) — loopback middleware
 *   - `HUBSPOT_ACCOUNT_CHANGE_SOURCE` — `PollChangeSource` instance
 *
 * salesforce-crm:
 *   - `SALESFORCE_ACCOUNT_SYNC_ADAPTER` — `PollFetchCallback<CanonicalAccount>`
 *     (provided by CrmSyncModule via SalesforceAccountPollFetchFactory)
 *   - `SALESFORCE_ACCOUNT_SYNC_LOOPBACK_STORE` (optional) — loopback middleware
 *   - `SALESFORCE_ACCOUNT_CHANGE_SOURCE` — `PollChangeSource` instance
 *
 * Detection configs are inlined from `entities/account.yaml`
 * (sync.providers.<provider>.detection). Edit the YAML, not the constants.
 */

import { Module, type Provider } from "@nestjs/common";
import type { CanonicalAccount } from "@integrations/canonical/crm/canonical-account";
import {
  createLoopbackMiddleware,
  PollChangeSource,
  type ChangeMiddleware,
  type DetectionConfig,
  type ILoopbackFingerprintStore,
  type PollFetchCallback,
} from "@shared/subsystems/sync";

// ── Tokens ────────────────────────────────────────────────────────────────────

export const HUBSPOT_ACCOUNT_SYNC_ADAPTER =
  "HUBSPOT_ACCOUNT_SYNC_ADAPTER" as const;
export const HUBSPOT_ACCOUNT_SYNC_LOOPBACK_STORE =
  "HUBSPOT_ACCOUNT_SYNC_LOOPBACK_STORE" as const;
export const HUBSPOT_ACCOUNT_CHANGE_SOURCE =
  "HUBSPOT_ACCOUNT_CHANGE_SOURCE" as const;

export const SALESFORCE_ACCOUNT_SYNC_ADAPTER =
  "SALESFORCE_ACCOUNT_SYNC_ADAPTER" as const;
export const SALESFORCE_ACCOUNT_SYNC_LOOPBACK_STORE =
  "SALESFORCE_ACCOUNT_SYNC_LOOPBACK_STORE" as const;
export const SALESFORCE_ACCOUNT_CHANGE_SOURCE =
  "SALESFORCE_ACCOUNT_CHANGE_SOURCE" as const;

// ── Detection configs (inlined from entities/account.yaml) ────────────────────

/**
 * hubspot-crm detection config — account.
 * Cursor: hs_lastmodifieddate (ISO datetime → timestamp cursor kind).
 */
const hubspotAccountDetection: DetectionConfig = {
  mode: "poll",
  poll: {
    cursor: {
      kind: "timestamp",
      field: "hs_lastmodifieddate",
    },
  },
  mapping: [
    { source: "companyId", target: "external_id" },
    { source: "name", target: "name" },
    { source: "website", target: "website" },
    { source: "industry", target: "industry" },
    {
      source: "hs_lastmodifieddate",
      target: "last_modified_at",
      transform: "datetime-iso",
    },
  ],
  filters: [],
};

/**
 * salesforce-crm detection config — account.
 * Cursor: SystemModstamp (ISO datetime → timestamp cursor kind).
 */
const salesforceAccountDetection: DetectionConfig = {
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
    { source: "Website", target: "website" },
    { source: "Industry", target: "industry" },
    {
      source: "SystemModstamp",
      target: "last_modified_at",
      transform: "datetime-iso",
    },
  ],
  filters: [],
};

// ── Providers ─────────────────────────────────────────────────────────────────

const hubspotAccountSourceProvider: Provider = {
  provide: HUBSPOT_ACCOUNT_CHANGE_SOURCE,
  useFactory: (
    adapter: PollFetchCallback<CanonicalAccount>,
    loopbackStore: ILoopbackFingerprintStore<CanonicalAccount> | null,
  ) => {
    const middlewares: ChangeMiddleware<CanonicalAccount>[] = loopbackStore
      ? [createLoopbackMiddleware<CanonicalAccount>(loopbackStore)]
      : [];
    return new PollChangeSource<CanonicalAccount>({
      label: "hubspot-poll-account",
      adapter,
      config: hubspotAccountDetection,
      middlewares,
    });
  },
  inject: [
    HUBSPOT_ACCOUNT_SYNC_ADAPTER,
    { token: HUBSPOT_ACCOUNT_SYNC_LOOPBACK_STORE, optional: true },
  ],
};

const salesforceAccountSourceProvider: Provider = {
  provide: SALESFORCE_ACCOUNT_CHANGE_SOURCE,
  useFactory: (
    adapter: PollFetchCallback<CanonicalAccount>,
    loopbackStore: ILoopbackFingerprintStore<CanonicalAccount> | null,
  ) => {
    const middlewares: ChangeMiddleware<CanonicalAccount>[] = loopbackStore
      ? [createLoopbackMiddleware<CanonicalAccount>(loopbackStore)]
      : [];
    return new PollChangeSource<CanonicalAccount>({
      label: "salesforce-poll-account",
      adapter,
      config: salesforceAccountDetection,
      middlewares,
    });
  },
  inject: [
    SALESFORCE_ACCOUNT_SYNC_ADAPTER,
    { token: SALESFORCE_ACCOUNT_SYNC_LOOPBACK_STORE, optional: true },
  ],
};

@Module({
  providers: [hubspotAccountSourceProvider, salesforceAccountSourceProvider],
  exports: [HUBSPOT_ACCOUNT_CHANGE_SOURCE, SALESFORCE_ACCOUNT_CHANGE_SOURCE],
})
export class AccountSyncSourceModule {}
