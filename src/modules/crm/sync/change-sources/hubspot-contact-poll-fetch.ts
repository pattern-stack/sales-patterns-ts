/**
 * HubSpot contact poll-fetch callback.
 *
 * Implements `PollFetchCallback<HubSpotContactRecord>` — the adapter-side
 * half of the config-driven change-source split for the contact × hubspot-crm
 * tuple (Phase 3, feat/59-config-driven-change-sources, ADR-033).
 *
 * Mirrors `hubspot-account-poll-fetch.ts` for the contact entity. The
 * `PollChangeSource<T>` primitive owns the detection loop; this callback owns
 * the provider-side concerns:
 *   - resolving integration credentials via `subscription.integrationId`
 *   - wrapping the adapter call in `withAuthRetry`
 *   - adding `external_id` (snake_case) so `PollChangeSource` can derive
 *     `Change.externalId` (reads `record['external_id']` per the mapping
 *     target in contact.yaml hubspot-crm detection block)
 *
 * Note — `integrationId` access (Phase 4 cleanup target):
 * `PollFetchContext.subscription` is typed as `SyncSubscriptionView` but at
 * runtime the orchestrator passes the full `SyncSubscription` row. We cast
 * here. Tracked: docs/post-crm-sync-followups.md.
 */

import { Injectable } from "@nestjs/common";
import { withAuthRetry } from "@subsystems/auth";
import { HubSpotAuthStrategy } from "@integrations/adapters/crm/hubspot/auth/hubspot-auth.strategy";
import { HubSpotCrmAdapter } from "@integrations/adapters/crm/hubspot/hubspot-crm.adapter";
import type { CanonicalContact } from "@integrations/canonical/crm/canonical-contact";
import type { CrmSyncCursor } from "@integrations/ports/crm-types";
import { IntegrationService } from "@modules/integrations/integration.service";
import type { SyncSubscription } from "@modules/sync_subscriptions/sync_subscription.entity";
import type { PollFetchCallback } from "@shared/subsystems/sync";

/**
 * Extends `CanonicalContact` with `external_id` (snake_case) so
 * `PollChangeSource<T>` can derive `Change.externalId`.
 */
export type HubSpotContactRecord = CanonicalContact & {
  readonly external_id: string;
};

/**
 * Cursor shape yielded per record — `{ lastModifiedAt: string }`.
 */
export interface HubSpotContactPollCursor {
  lastModifiedAt: string;
}

/**
 * Factory for the `PollFetchCallback<HubSpotContactRecord>` registered at
 * `HUBSPOT_CONTACT_SYNC_ADAPTER`. Injectable so NestJS DI resolves deps.
 */
@Injectable()
export class HubSpotContactPollFetchFactory {
  constructor(
    private readonly auth: HubSpotAuthStrategy,
    private readonly adapter: HubSpotCrmAdapter,
    private readonly integrations: IntegrationService,
  ) {}

  build(): PollFetchCallback<HubSpotContactRecord> {
    const { auth, adapter, integrations } = this;

    return async function* ({ subscription, cursor }) {
      const fullSubscription = subscription as unknown as SyncSubscription;
      const integrationId = fullSubscription.integrationId;

      const integration = await integrations.findById(integrationId);
      if (!integration) {
        throw new Error(
          `hubspot-contact-poll-fetch: integration ${integrationId} not found`,
        );
      }

      const typedCursor = cursor as HubSpotContactPollCursor | null;
      const cursorBag: CrmSyncCursor = {};
      if (typedCursor?.lastModifiedAt) {
        cursorBag.contact = typedCursor.lastModifiedAt;
      }

      const result = await withAuthRetry(auth, integrationId, (creds) =>
        adapter.sync(creds, "contact", cursorBag, {
          userId: integration.userId,
        }),
      );

      for (const contact of result.records as CanonicalContact[]) {
        const lastModifiedIso = contact.lastModifiedAt.toISOString();

        const record: HubSpotContactRecord = {
          ...contact,
          external_id: contact.externalId,
        };

        const nextCursor: HubSpotContactPollCursor = {
          lastModifiedAt: lastModifiedIso,
        };

        yield { record, cursor: nextCursor };
      }
    };
  }
}
