/**
 * Salesforce account poll-fetch callback.
 *
 * Implements `PollFetchCallback<SalesforceAccountRecord>` — the adapter-side
 * half of the config-driven change-source split for the account × salesforce-crm
 * tuple (Phase 3, feat/59-config-driven-change-sources, ADR-033).
 *
 * Mirrors `salesforce-opportunity-poll-fetch.ts` for the account entity.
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
import type { CanonicalAccount } from "@integrations/canonical/crm/canonical-account";
import type { CrmSyncCursor } from "@integrations/ports/crm-types";
import { IntegrationService } from "@modules/integrations/integration.service";
import type { SyncSubscription } from "@modules/sync_subscriptions/sync_subscription.entity";
import type { PollFetchCallback } from "@shared/subsystems/sync";
import { CRM_AUTH_STRATEGY } from "../../wiring/constants";

/**
 * Extends `CanonicalAccount` with `external_id` (snake_case) so
 * `PollChangeSource<T>` can derive `Change.externalId`.
 */
export type SalesforceAccountRecord = CanonicalAccount & {
  readonly external_id: string;
};

/**
 * Cursor shape yielded per record — `{ lastModifiedAt: string }`.
 */
export interface SalesforceAccountPollCursor {
  lastModifiedAt: string;
}

/**
 * Factory for the `PollFetchCallback<SalesforceAccountRecord>` registered at
 * `SALESFORCE_ACCOUNT_SYNC_ADAPTER`. Injectable so NestJS DI resolves deps.
 */
@Injectable()
export class SalesforceAccountPollFetchFactory {
  constructor(
    @Inject(CRM_AUTH_STRATEGY) private readonly auth: IAuthStrategy,
    private readonly adapter: SalesforceCrmAdapter,
    private readonly integrations: IntegrationService,
  ) {}

  build(): PollFetchCallback<SalesforceAccountRecord> {
    const { auth, adapter, integrations } = this;

    return async function* ({ subscription, cursor }) {
      const fullSubscription = subscription as unknown as SyncSubscription;
      const integrationId = fullSubscription.integrationId;

      const integration = await integrations.findById(integrationId);
      if (!integration) {
        throw new Error(
          `salesforce-account-poll-fetch: integration ${integrationId} not found`,
        );
      }

      const typedCursor = cursor as SalesforceAccountPollCursor | null;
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

        const record: SalesforceAccountRecord = {
          ...account,
          external_id: account.externalId,
        };

        const nextCursor: SalesforceAccountPollCursor = {
          lastModifiedAt: lastModifiedIso,
        };

        yield { record, cursor: nextCursor };
      }
    };
  }
}
