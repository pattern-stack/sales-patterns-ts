/**
 * Salesforce opportunity poll-fetch callback.
 *
 * Implements `PollFetchCallback<SalesforceOpportunityRecord>` — the
 * adapter-side half of the config-driven change-source split for the
 * opportunity × salesforce-crm tuple (Phase 3,
 * feat/59-config-driven-change-sources, ADR-033).
 *
 * Mirrors `hubspot-opportunity-poll-fetch.ts` for the Salesforce provider.
 * The `PollChangeSource<T>` primitive owns the detection loop; this callback
 * owns the provider-side concerns:
 *   - resolving integration credentials via `subscription.integrationId`
 *   - wrapping the adapter call in `withAuthRetry` (SFDC auth token)
 *   - projecting each `CanonicalOpportunity` to a record that includes
 *     `external_id` (snake_case) so `PollChangeSource` can derive
 *     `Change.externalId` (reads `record['external_id']` per the mapping
 *     target in opportunity.yaml salesforce-crm detection block)
 *
 * Auth: uses `CRM_AUTH_STRATEGY` token (the SFDC auth strategy registered
 * in CrmModule) via `@Inject(CRM_AUTH_STRATEGY)` — consistent with the
 * legacy `SalesforcePollChangeSourceBase` pattern.
 *
 * Note — `integrationId` access (Phase 4 cleanup target):
 * `PollFetchContext.subscription` is typed as `SyncSubscriptionView`
 * (`{ id, domain, externalRef }`) but at runtime the orchestrator passes
 * the full `SyncSubscription` row (which carries `integrationId`). We
 * cast here to extract it. Tracked: docs/post-crm-sync-followups.md.
 */

import { Inject, Injectable } from "@nestjs/common";
import { withAuthRetry } from "@subsystems/auth";
import type { IAuthStrategy } from "@integrations/ports/crm.port";
import { SalesforceCrmAdapter } from "@integrations/adapters/crm";
import type { CanonicalOpportunity } from "@integrations/canonical/crm/canonical-opportunity";
import type { CrmSyncCursor } from "@integrations/ports/crm-types";
import { IntegrationService } from "@modules/integrations/integration.service";
import type { SyncSubscription } from "@modules/sync_subscriptions/sync_subscription.entity";
import type { PollFetchCallback } from "@shared/subsystems/sync";
import { CRM_AUTH_STRATEGY } from "../../wiring/constants";

/**
 * The yielded record type extends `CanonicalOpportunity` with `external_id`
 * (snake_case) so `PollChangeSource<T>` can derive `Change.externalId` by
 * reading `record['external_id']` (the mapping target in opportunity.yaml).
 */
export type SalesforceOpportunityRecord = CanonicalOpportunity & {
  readonly external_id: string;
};

/**
 * Cursor shape yielded per record — `{ lastModifiedAt: string }` matching
 * the HubSpot opportunity cursor shape so subscription rows interchange
 * between providers during the A/B cutover period.
 */
export interface SalesforceOpportunityPollCursor {
  lastModifiedAt: string;
}

/**
 * Factory for the `PollFetchCallback<SalesforceOpportunityRecord>` registered
 * at `SALESFORCE_OPPORTUNITY_SYNC_ADAPTER`. Injectable so NestJS DI resolves
 * IAuthStrategy, SalesforceCrmAdapter, and IntegrationService.
 */
@Injectable()
export class SalesforceOpportunityPollFetchFactory {
  constructor(
    @Inject(CRM_AUTH_STRATEGY) private readonly auth: IAuthStrategy,
    private readonly adapter: SalesforceCrmAdapter,
    private readonly integrations: IntegrationService,
  ) {}

  /**
   * Build the `PollFetchCallback`. Called once at module init; the result
   * is bound to `SALESFORCE_OPPORTUNITY_SYNC_ADAPTER`.
   */
  build(): PollFetchCallback<SalesforceOpportunityRecord> {
    const { auth, adapter, integrations } = this;

    return async function* ({ subscription, cursor }) {
      // Resolve integrationId from the full subscription row. See file docblock.
      const fullSubscription = subscription as unknown as SyncSubscription;
      const integrationId = fullSubscription.integrationId;

      const integration = await integrations.findById(integrationId);
      if (!integration) {
        throw new Error(
          `salesforce-opportunity-poll-fetch: integration ${integrationId} not found`,
        );
      }

      // Convert cursor to CrmSyncCursor bag the legacy adapter expects.
      const typedCursor = cursor as SalesforceOpportunityPollCursor | null;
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

        const record: SalesforceOpportunityRecord = {
          ...opp,
          external_id: opp.externalId,
        };

        const nextCursor: SalesforceOpportunityPollCursor = {
          lastModifiedAt: lastModifiedIso,
        };

        yield { record, cursor: nextCursor };
      }
    };
  }
}
