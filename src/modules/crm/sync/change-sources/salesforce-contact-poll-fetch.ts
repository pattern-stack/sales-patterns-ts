/**
 * Salesforce contact poll-fetch callback.
 *
 * Implements `PollFetchCallback<SalesforceContactRecord>` — the adapter-side
 * half of the config-driven change-source split for the contact × salesforce-crm
 * tuple (Phase 3, feat/59-config-driven-change-sources, ADR-033).
 *
 * Mirrors `salesforce-account-poll-fetch.ts` for the contact entity.
 * Auth uses `CRM_AUTH_STRATEGY` token (SFDC strategy from CrmModule) —
 * consistent with the legacy `SalesforcePollChangeSourceBase` pattern.
 *
 * Note — `integrationId` access (Phase 4 cleanup target):
 * `PollFetchContext.subscription` is typed as `SyncSubscriptionView` but at
 * runtime the orchestrator passes the full `SyncSubscription` row. We cast
 * here. Tracked: docs/post-crm-sync-followups.md.
 */

import { Inject, Injectable } from "@nestjs/common";
import { withAuthRetry } from "@subsystems/auth";
import type { IAuthStrategy } from "@integrations/ports/crm.port";
import { SalesforceCrmAdapter } from "@integrations/adapters/crm";
import type { CanonicalContact } from "@integrations/canonical/crm/canonical-contact";
import type { CrmSyncCursor } from "@integrations/ports/crm-types";
import { IntegrationService } from "@modules/integrations/integration.service";
import type { SyncSubscription } from "@modules/sync_subscriptions/sync_subscription.entity";
import type { PollFetchCallback } from "@shared/subsystems/sync";
import { CRM_AUTH_STRATEGY } from "../../wiring/constants";

/**
 * Extends `CanonicalContact` with `external_id` (snake_case) so
 * `PollChangeSource<T>` can derive `Change.externalId`.
 */
export type SalesforceContactRecord = CanonicalContact & {
  readonly external_id: string;
};

/**
 * Cursor shape yielded per record — `{ lastModifiedAt: string }`.
 */
export interface SalesforceContactPollCursor {
  lastModifiedAt: string;
}

/**
 * Factory for the `PollFetchCallback<SalesforceContactRecord>` registered at
 * `SALESFORCE_CONTACT_SYNC_ADAPTER`. Injectable so NestJS DI resolves deps.
 */
@Injectable()
export class SalesforceContactPollFetchFactory {
  constructor(
    @Inject(CRM_AUTH_STRATEGY) private readonly auth: IAuthStrategy,
    private readonly adapter: SalesforceCrmAdapter,
    private readonly integrations: IntegrationService,
  ) {}

  build(): PollFetchCallback<SalesforceContactRecord> {
    const { auth, adapter, integrations } = this;

    return async function* ({ subscription, cursor }) {
      const fullSubscription = subscription as unknown as SyncSubscription;
      const integrationId = fullSubscription.integrationId;

      const integration = await integrations.findById(integrationId);
      if (!integration) {
        throw new Error(
          `salesforce-contact-poll-fetch: integration ${integrationId} not found`,
        );
      }

      const typedCursor = cursor as SalesforceContactPollCursor | null;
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

        const record: SalesforceContactRecord = {
          ...contact,
          external_id: contact.externalId,
        };

        const nextCursor: SalesforceContactPollCursor = {
          lastModifiedAt: lastModifiedIso,
        };

        yield { record, cursor: nextCursor };
      }
    };
  }
}
