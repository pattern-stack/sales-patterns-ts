/**
 * HubSpot opportunity poll-fetch callback.
 *
 * Implements `PollFetchCallback<CanonicalOpportunity>` — the adapter-side
 * half of the config-driven change-source split (Phase 2,
 * feat/59-config-driven-change-sources, ADR-033).
 *
 * The `PollChangeSource<T>` primitive (upstream #226-3) owns the
 * detection loop (cursor read → filter resolution → middleware chain →
 * yield). This callback owns the provider-side concerns:
 *   - resolving integration credentials via `subscription.integrationId`
 *   - wrapping the adapter call in `withAuthRetry`
 *   - projecting each `CanonicalOpportunity` to a record that includes
 *     `external_id` (snake_case) so `PollChangeSource` can derive
 *     `Change.externalId` (it reads `record['external_id']` per the
 *     mapping target — see detection config in opportunity.yaml)
 *
 * Auth: same `withAuthRetry(hubSpotAuth, integrationId, ...)` pattern as
 * `HubSpotPollChangeSourceBase`. The strategy is resolved from the
 * registry (not injected directly) for parity with the orchestrator path.
 *
 * Note — `integrationId` access (Phase 4 cleanup target):
 * `PollFetchContext.subscription` is typed as `SyncSubscriptionView`
 * (`{ id, domain, externalRef }`) but at runtime the orchestrator passes
 * the full `SyncSubscription` row (which carries `integrationId`). We
 * cast here to extract it. Phase 4 should either (a) expand
 * `SyncSubscriptionView` to include `integrationId`, or (b) add a
 * `SyncSubscriptionRepository.findById` lookup to avoid the cast.
 * Tracked: docs/post-crm-sync-followups.md.
 */

import { Inject, Injectable } from "@nestjs/common";
import { withAuthRetry } from "@subsystems/auth";
import { HubSpotAuthStrategy } from "@integrations/adapters/crm/hubspot/auth/hubspot-auth.strategy";
import { HubSpotCrmAdapter } from "@integrations/adapters/crm/hubspot/hubspot-crm.adapter";
import type { CanonicalOpportunity } from "@integrations/canonical/crm/canonical-opportunity";
import type { CrmSyncCursor } from "@integrations/ports/crm-types";
import { IntegrationService } from "@modules/integrations/integration.service";
import type { SyncSubscription } from "@modules/sync_subscriptions/sync_subscription.entity";
import type { PollFetchCallback } from "@shared/subsystems/sync";

/**
 * The yielded record type extends `CanonicalOpportunity` with `external_id`
 * (snake_case) so `PollChangeSource<T>` can derive `Change.externalId` by
 * reading `record['external_id']` (the mapping target in opportunity.yaml).
 */
export type HubSpotOpportunityRecord = CanonicalOpportunity & {
  readonly external_id: string;
};

/**
 * Cursor shape yielded per record — mirrors `HubSpotPollCursor` so the
 * two paths remain interchangeable on the `sync_subscriptions.cursor`
 * column during the cutover period (Phase 2 A/B phase).
 */
export interface HubSpotOpportunityPollCursor {
  lastModifiedAt: string;
}

/**
 * Factory for the `PollFetchCallback<HubSpotOpportunityRecord>` that the
 * generated `OpportunitySyncSourceModule` registers at
 * `OPPORTUNITY_SYNC_ADAPTER`. The factory is `@Injectable()` so NestJS DI
 * can resolve its deps (HubSpotAuthStrategy, HubSpotCrmAdapter,
 * IntegrationService). The returned callback is a plain async-generator
 * function registered as the token value.
 */
@Injectable()
export class HubSpotOpportunityPollFetchFactory {
  constructor(
    private readonly auth: HubSpotAuthStrategy,
    private readonly adapter: HubSpotCrmAdapter,
    private readonly integrations: IntegrationService,
  ) {}

  /**
   * Build the `PollFetchCallback`. Called once at module init; the result
   * is bound to `OPPORTUNITY_SYNC_ADAPTER`.
   */
  build(): PollFetchCallback<HubSpotOpportunityRecord> {
    const { auth, adapter, integrations } = this;

    return async function* ({ subscription, cursor }) {
      // Resolve integrationId from the full subscription row. The orchestrator
      // passes the complete SyncSubscription (which has `integrationId`) but
      // it's typed narrowly as SyncSubscriptionView at this seam. Cast is safe
      // for the Phase 2 pilot; Phase 4 should add a first-class seam instead.
      // See file docblock for the full note.
      const fullSubscription = subscription as unknown as SyncSubscription;
      const integrationId = fullSubscription.integrationId;

      const integration = await integrations.findById(integrationId);
      if (!integration) {
        throw new Error(
          `hubspot-opportunity-poll-fetch: integration ${integrationId} not found`,
        );
      }

      // Convert the cursor to the CrmSyncCursor bag the legacy adapter expects.
      // Cursor shape: `{ lastModifiedAt: string } | null` — identical to
      // HubSpotPollCursor so subscription rows interchange between the legacy
      // and config-driven paths during the A/B window.
      const typedCursor = cursor as HubSpotOpportunityPollCursor | null;
      const cursorBag: CrmSyncCursor = {};
      if (typedCursor?.lastModifiedAt) {
        cursorBag.opportunity = typedCursor.lastModifiedAt;
      }

      const result = await withAuthRetry(auth, integrationId, (creds) =>
        adapter.sync(creds, "opportunity", cursorBag, {
          userId: integration.userId,
        }),
      );

      for (const opp of result.records as CanonicalOpportunity[]) {
        const lastModifiedIso = opp.lastModifiedAt.toISOString();

        // Add `external_id` (snake_case) alongside the canonical field so
        // PollChangeSource can derive Change.externalId via the mapping target.
        const record: HubSpotOpportunityRecord = {
          ...opp,
          external_id: opp.externalId,
        };

        const nextCursor: HubSpotOpportunityPollCursor = {
          lastModifiedAt: lastModifiedIso,
        };

        yield { record, cursor: nextCursor };
      }
    };
  }
}
