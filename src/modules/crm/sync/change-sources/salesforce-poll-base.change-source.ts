/**
 * Salesforce polling change-source base.
 *
 * Mirrors `hubspot-poll-base.change-source.ts` for the Salesforce provider.
 * The pattern is identical: read the stored cursor, call `adapter.sync`,
 * pre-filter loopback echoes, yield surviving records as `Change<TCanonical>`
 * with cursor advance per record.
 *
 * Cursor shape: `{ lastModifiedAt: string } | null` — same bag key as the
 * HubSpot base so the `sync_subscriptions.cursor` column format is
 * provider-agnostic. SFDC's watermark is `LastModifiedDate` (ISO 8601),
 * which the mapper projects onto `canonical.lastModifiedAt`.
 *
 * Loopback pre-filter: for each record, compare
 * `fingerprintFields(record)` against the stored fingerprint at
 * `(entityType, externalId)`. Match → clear + skip (own-write echo);
 * mismatch → keep (legitimate user edit overlapping our write).
 *
 * `operation: 'updated'` — polling cannot distinguish created vs updated vs
 * deleted; `ExecuteSyncUseCase` reconciles via `sink.findByExternalId`
 * (existing row → 'updated'; null → 'created'). Matches the legacy
 * `CrmPollStrategyBase` / HubSpot base behavior.
 *
 * `source: 'poll'` — provenance for run logs.
 *
 * `dedupKey` / `providerChangedFields` undefined — CDC/webhook concerns.
 */

import { Inject } from "@nestjs/common";
import { withAuthRetry } from "@subsystems/auth";
import type { IAuthStrategy } from "@integrations/ports/crm.port";
import { SalesforceCrmAdapter } from "@integrations/adapters/crm";
import type { CanonicalAccount } from "@integrations/canonical/crm/canonical-account";
import type { CanonicalContact } from "@integrations/canonical/crm/canonical-contact";
import type { CanonicalOpportunity } from "@integrations/canonical/crm/canonical-opportunity";
import type { CrmEntityType, CrmSyncCursor } from "@integrations/ports/crm-types";
import { IntegrationService } from "@modules/integrations/integration.service";
import type { SyncSubscription } from "@modules/sync_subscriptions/sync_subscription.entity";
import type { Change, IChangeSource } from "@subsystems/sync";
import { fingerprintFields } from "../../loopback/fingerprint";
import type { ILoopbackFingerprintStore } from "../../loopback";
import { CRM_AUTH_STRATEGY, LOOPBACK_FINGERPRINT_STORE } from "../../wiring/constants";

/**
 * Cursor stored on `sync_subscriptions.cursor` for Salesforce poll change-sources.
 * Single-key bag — same shape as `HubSpotPollCursor` so cursor rows remain
 * provider-agnostic on the subscription side.
 */
export interface SalesforcePollCursor {
  lastModifiedAt: string;
}

export type SalesforcePollEntityType = "opportunity" | "account" | "contact";

export type SalesforceCanonicalFor<T extends SalesforcePollEntityType> =
  T extends "opportunity"
    ? CanonicalOpportunity
    : T extends "account"
      ? CanonicalAccount
      : T extends "contact"
        ? CanonicalContact
        : never;

/**
 * Shared body for the three Salesforce poll change-sources.
 *
 * Concrete subclasses set `entityType` + `label`. The base reads the
 * subscription cursor, calls `adapter.sync(creds, entityType, cursor)`,
 * pre-filters loopback echoes, and yields surviving records as
 * `Change<TCanonical>` with cursor advance per record.
 */
export abstract class SalesforcePollChangeSourceBase<
  TEntity extends SalesforcePollEntityType,
> implements IChangeSource<SalesforceCanonicalFor<TEntity>>
{
  abstract readonly label: string;
  protected abstract readonly entityType: TEntity;

  constructor(
    @Inject(CRM_AUTH_STRATEGY) protected readonly auth: IAuthStrategy,
    protected readonly adapter: SalesforceCrmAdapter,
    protected readonly integrations: IntegrationService,
    @Inject(LOOPBACK_FINGERPRINT_STORE)
    protected readonly fingerprints: ILoopbackFingerprintStore,
  ) {}

  async *listChanges(
    subscription: SyncSubscription,
    cursor: unknown | null,
  ): AsyncIterable<Change<SalesforceCanonicalFor<TEntity>>> {
    const stored = (cursor as SalesforcePollCursor | null) ?? null;
    const cursorBag: CrmSyncCursor = {};
    if (stored?.lastModifiedAt) {
      cursorBag[this.entityType] = stored.lastModifiedAt;
    }

    const integration = await this.integrations.findById(
      subscription.integrationId,
    );
    if (!integration) {
      throw new Error(
        `salesforce-poll change-source: integration ${subscription.integrationId} not found`,
      );
    }

    const result = await withAuthRetry(
      this.auth,
      subscription.integrationId,
      (creds) =>
        this.adapter.sync(creds, this.entityType, cursorBag, {
          userId: integration.userId,
        }),
    );

    for (const record of result.records as unknown as Array<
      SalesforceCanonicalFor<TEntity>
    >) {
      // Loopback pre-filter — see class docblock for rationale.
      const stored = await this.fingerprints.check(
        this.entityType,
        record.externalId,
      );
      if (
        stored !== null &&
        stored.fingerprint ===
          fingerprintFields(record as unknown as Record<string, unknown>)
      ) {
        await this.fingerprints.clear(this.entityType, record.externalId);
        continue;
      }

      const lastModifiedIso = record.lastModifiedAt.toISOString();
      yield {
        externalId: record.externalId,
        operation: "updated",
        record,
        cursor: { lastModifiedAt: lastModifiedIso } satisfies SalesforcePollCursor,
        source: "poll",
      };
    }
  }
}

/**
 * Concrete adapter type re-exports for downstream Change<T> typing without
 * pulling subclasses into a circular import.
 */
export type { CanonicalAccount, CanonicalContact, CanonicalOpportunity };
export type { CrmEntityType };
