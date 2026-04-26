/**
 * HubSpot account poll-fetch callback.
 *
 * Implements `PollFetchCallback<HubSpotAccountRecord>` — the adapter-side
 * half of the config-driven change-source split for the account × hubspot-crm
 * tuple (Phase 3, feat/59-config-driven-change-sources, ADR-033).
 *
 * Mirrors `hubspot-opportunity-poll-fetch.ts` for the account entity. The
 * `PollChangeSource<T>` primitive owns the detection loop; this callback owns
 * the provider-side concerns:
 *   - resolving integration credentials via `subscription.integrationId`
 *   - wrapping the adapter call in `withAuthRetry`
 *   - adding `external_id` (snake_case) so `PollChangeSource` can derive
 *     `Change.externalId` (reads `record['external_id']` per the mapping
 *     target in account.yaml hubspot-crm detection block)
 *
 * Note — `integrationId` access (Phase 4 cleanup target):
 * `PollFetchContext.subscription` is typed as `SyncSubscriptionView`
 * but at runtime the orchestrator passes the full `SyncSubscription` row.
 * We cast here to extract integrationId. Tracked: docs/post-crm-sync-followups.md.
 */

import { Injectable } from "@nestjs/common";
import { withAuthRetry } from "@subsystems/auth";
import { HubSpotAuthStrategy } from "@integrations/adapters/crm/hubspot/auth/hubspot-auth.strategy";
import { HubSpotCrmAdapter } from "@integrations/adapters/crm/hubspot/hubspot-crm.adapter";
import type { CanonicalAccount } from "@integrations/canonical/crm/canonical-account";
import type { CrmSyncCursor } from "@integrations/ports/crm-types";
import { IntegrationService } from "@modules/integrations/integration.service";
import type { SyncSubscription } from "@modules/sync_subscriptions/sync_subscription.entity";
import type { PollFetchCallback } from "@shared/subsystems/sync";

/**
 * Extends `CanonicalAccount` with `external_id` (snake_case) so
 * `PollChangeSource<T>` can derive `Change.externalId`.
 */
export type HubSpotAccountRecord = CanonicalAccount & {
  readonly external_id: string;
};

/**
 * Cursor shape yielded per record — `{ lastModifiedAt: string }` matching
 * the shared cursor convention across all HubSpot entity poll-fetches.
 */
export interface HubSpotAccountPollCursor {
  lastModifiedAt: string;
}

/**
 * Factory for the `PollFetchCallback<HubSpotAccountRecord>` registered at
 * `HUBSPOT_ACCOUNT_SYNC_ADAPTER`. Injectable so NestJS DI resolves deps.
 */
@Injectable()
export class HubSpotAccountPollFetchFactory {
  constructor(
    private readonly auth: HubSpotAuthStrategy,
    private readonly adapter: HubSpotCrmAdapter,
    private readonly integrations: IntegrationService,
  ) {}

  build(): PollFetchCallback<HubSpotAccountRecord> {
    const { auth, adapter, integrations } = this;

    return async function* ({ subscription, cursor }) {
      const fullSubscription = subscription as unknown as SyncSubscription;
      const integrationId = fullSubscription.integrationId;

      const integration = await integrations.findById(integrationId);
      if (!integration) {
        throw new Error(
          `hubspot-account-poll-fetch: integration ${integrationId} not found`,
        );
      }

      const typedCursor = cursor as HubSpotAccountPollCursor | null;
      const cursorBag: CrmSyncCursor = {};
      if (typedCursor?.lastModifiedAt) {
        cursorBag.account = typedCursor.lastModifiedAt;
      }

      const result = await withAuthRetry(auth, integrationId, (creds) =>
        adapter.sync(creds, "account", cursorBag, {
          userId: integration.userId,
        }),
      );

      for (const account of result.records as CanonicalAccount[]) {
        const lastModifiedIso = account.lastModifiedAt.toISOString();

        const record: HubSpotAccountRecord = {
          ...account,
          external_id: account.externalId,
        };

        const nextCursor: HubSpotAccountPollCursor = {
          lastModifiedAt: lastModifiedIso,
        };

        yield { record, cursor: nextCursor };
      }
    };
  }
}
