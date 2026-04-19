import { Inject, Injectable } from '@nestjs/common';
import type { IAuthStrategy } from '../../ports/crm.port';
import type {
  CanonicalAccount,
  CanonicalContact,
  CanonicalOpportunity,
} from '../../models';
import { SalesforceCrmAdapter } from '../../adapters/salesforce-crm.adapter';
import { CRM_AUTH_STRATEGY } from '../../wiring/constants';
import { withAuthRetry } from '../../auth/with-auth-retry';
import type { CrmSyncCursor, CrmEntityType } from '../../ports/crm-types';
import type { SyncSubscription } from '@modules/sync_subscriptions/sync_subscription.entity';
import type { Change, IChangeSource } from '../protocols';

/**
 * Polling strategy cursor — persisted on `sync_subscriptions.cursor`.
 * Shape lives in the strategy, not the adapter, so each mode's storage is
 * owned end-to-end by the strategy class.
 */
interface PollCursor {
  systemModstamp?: string | undefined;
}

/**
 * Shared plumbing for the three Salesforce-polling strategies.
 *
 * Wraps the existing `SalesforceCrmAdapter.sync()` with credential refresh
 * and cursor extraction. Each per-entity strategy delegates here.
 */
abstract class SalesforcePollStrategyBase<T extends { externalId: string }>
  implements IChangeSource<T>
{
  abstract readonly label: string;
  protected abstract readonly entityType: CrmEntityType;

  constructor(
    @Inject(CRM_AUTH_STRATEGY) protected readonly auth: IAuthStrategy,
    protected readonly adapter: SalesforceCrmAdapter,
  ) {}

  async *listChanges(subscription: SyncSubscription): AsyncIterable<Change<T>> {
    const stored = (subscription.cursor as PollCursor | null) ?? {};
    const cursorBag: CrmSyncCursor = {};
    if (stored.systemModstamp) cursorBag[this.entityType] = stored.systemModstamp;

    const result = await withAuthRetry(
      this.auth,
      subscription.integrationId,
      (creds) => this.adapter.sync(creds, this.entityType, cursorBag),
    );

    const newCursor: PollCursor = {
      systemModstamp: result.cursor[this.entityType] ?? stored.systemModstamp,
    };

    for (const record of result.records as unknown as T[]) {
      yield {
        externalId: record.externalId,
        operation: 'updated', // SFDC polling cannot distinguish created / updated;
        // deletion handling comes via recycle-bin reconciliation (Phase 2+)
        record,
        cursor: newCursor,
        source: 'poll',
      };
    }
  }
}

@Injectable()
export class SalesforceOpportunityPollStrategy extends SalesforcePollStrategyBase<CanonicalOpportunity> {
  readonly label = 'salesforce-poll-opportunity';
  protected readonly entityType = 'opportunity' as const;
}

@Injectable()
export class SalesforceAccountPollStrategy extends SalesforcePollStrategyBase<CanonicalAccount> {
  readonly label = 'salesforce-poll-account';
  protected readonly entityType = 'account' as const;
}

@Injectable()
export class SalesforceContactPollStrategy extends SalesforcePollStrategyBase<CanonicalContact> {
  readonly label = 'salesforce-poll-contact';
  protected readonly entityType = 'contact' as const;
}
