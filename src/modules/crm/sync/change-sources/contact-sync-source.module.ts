/**
 * ContactSyncSourceModule
 *
 * Hand-authored analogue of the codegen-emitted (#226-7) factory module for
 * the contact entity (both hubspot-crm and salesforce-crm providers, Phase 3
 * of feat/59-config-driven-change-sources). The upstream codegen template
 * (`sync-source.ejs.t`) gates emission on `isCleanArchitecture`, which is
 * `false` for dealbrain's `clean-lite-ps` pipeline. This file provides the
 * equivalent wiring for this project.
 *
 * What this module wires (one tuple per provider):
 *
 * hubspot-crm:
 *   - `HUBSPOT_CONTACT_SYNC_ADAPTER` — `PollFetchCallback<CanonicalContact>`
 *     (provided by CrmSyncModule via HubSpotContactPollFetchFactory)
 *   - `HUBSPOT_CONTACT_SYNC_LOOPBACK_STORE` (optional) — loopback middleware
 *   - `HUBSPOT_CONTACT_CHANGE_SOURCE` — `PollChangeSource` instance
 *
 * salesforce-crm:
 *   - `SALESFORCE_CONTACT_SYNC_ADAPTER` — `PollFetchCallback<CanonicalContact>`
 *     (provided by CrmSyncModule via SalesforceContactPollFetchFactory)
 *   - `SALESFORCE_CONTACT_SYNC_LOOPBACK_STORE` (optional) — loopback middleware
 *   - `SALESFORCE_CONTACT_CHANGE_SOURCE` — `PollChangeSource` instance
 *
 * Detection configs are inlined from `entities/contact.yaml`
 * (sync.providers.<provider>.detection). Edit the YAML, not the constants.
 */

import { Module, type Provider } from "@nestjs/common";
import type { CanonicalContact } from "@integrations/canonical/crm/canonical-contact";
import {
  createLoopbackMiddleware,
  PollChangeSource,
  type ChangeMiddleware,
  type DetectionConfig,
  type ILoopbackFingerprintStore,
  type PollFetchCallback,
} from "@shared/subsystems/sync";

// ── Tokens ────────────────────────────────────────────────────────────────────

export const HUBSPOT_CONTACT_SYNC_ADAPTER =
  "HUBSPOT_CONTACT_SYNC_ADAPTER" as const;
export const HUBSPOT_CONTACT_SYNC_LOOPBACK_STORE =
  "HUBSPOT_CONTACT_SYNC_LOOPBACK_STORE" as const;
export const HUBSPOT_CONTACT_CHANGE_SOURCE =
  "HUBSPOT_CONTACT_CHANGE_SOURCE" as const;

export const SALESFORCE_CONTACT_SYNC_ADAPTER =
  "SALESFORCE_CONTACT_SYNC_ADAPTER" as const;
export const SALESFORCE_CONTACT_SYNC_LOOPBACK_STORE =
  "SALESFORCE_CONTACT_SYNC_LOOPBACK_STORE" as const;
export const SALESFORCE_CONTACT_CHANGE_SOURCE =
  "SALESFORCE_CONTACT_CHANGE_SOURCE" as const;

// ── Detection configs (inlined from entities/contact.yaml) ────────────────────

/**
 * hubspot-crm detection config — contact.
 * Cursor: hs_lastmodifieddate (ISO datetime → timestamp cursor kind).
 */
const hubspotContactDetection: DetectionConfig = {
  mode: "poll",
  poll: {
    cursor: {
      kind: "timestamp",
      field: "hs_lastmodifieddate",
    },
  },
  mapping: [
    { source: "vid", target: "external_id" },
    { source: "firstname", target: "first_name" },
    { source: "lastname", target: "last_name" },
    { source: "email", target: "email" },
    { source: "associatedcompanyid", target: "account_external_id" },
    {
      source: "hs_lastmodifieddate",
      target: "last_modified_at",
      transform: "datetime-iso",
    },
  ],
  filters: [],
};

/**
 * salesforce-crm detection config — contact.
 * Cursor: SystemModstamp (ISO datetime → timestamp cursor kind).
 */
const salesforceContactDetection: DetectionConfig = {
  mode: "poll",
  poll: {
    cursor: {
      kind: "timestamp",
      field: "SystemModstamp",
    },
  },
  mapping: [
    { source: "Id", target: "external_id" },
    { source: "FirstName", target: "first_name" },
    { source: "LastName", target: "last_name" },
    { source: "Email", target: "email" },
    { source: "AccountId", target: "account_external_id" },
    {
      source: "SystemModstamp",
      target: "last_modified_at",
      transform: "datetime-iso",
    },
  ],
  filters: [],
};

// ── Providers ─────────────────────────────────────────────────────────────────

const hubspotContactSourceProvider: Provider = {
  provide: HUBSPOT_CONTACT_CHANGE_SOURCE,
  useFactory: (
    adapter: PollFetchCallback<CanonicalContact>,
    loopbackStore: ILoopbackFingerprintStore<CanonicalContact> | null,
  ) => {
    const middlewares: ChangeMiddleware<CanonicalContact>[] = loopbackStore
      ? [createLoopbackMiddleware<CanonicalContact>(loopbackStore)]
      : [];
    return new PollChangeSource<CanonicalContact>({
      label: "hubspot-poll-contact",
      adapter,
      config: hubspotContactDetection,
      middlewares,
    });
  },
  inject: [
    HUBSPOT_CONTACT_SYNC_ADAPTER,
    { token: HUBSPOT_CONTACT_SYNC_LOOPBACK_STORE, optional: true },
  ],
};

const salesforceContactSourceProvider: Provider = {
  provide: SALESFORCE_CONTACT_CHANGE_SOURCE,
  useFactory: (
    adapter: PollFetchCallback<CanonicalContact>,
    loopbackStore: ILoopbackFingerprintStore<CanonicalContact> | null,
  ) => {
    const middlewares: ChangeMiddleware<CanonicalContact>[] = loopbackStore
      ? [createLoopbackMiddleware<CanonicalContact>(loopbackStore)]
      : [];
    return new PollChangeSource<CanonicalContact>({
      label: "salesforce-poll-contact",
      adapter,
      config: salesforceContactDetection,
      middlewares,
    });
  },
  inject: [
    SALESFORCE_CONTACT_SYNC_ADAPTER,
    { token: SALESFORCE_CONTACT_SYNC_LOOPBACK_STORE, optional: true },
  ],
};

@Module({
  providers: [hubspotContactSourceProvider, salesforceContactSourceProvider],
  exports: [HUBSPOT_CONTACT_CHANGE_SOURCE, SALESFORCE_CONTACT_CHANGE_SOURCE],
})
export class ContactSyncSourceModule {}
