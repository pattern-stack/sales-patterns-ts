import type { SyncSubscription } from "@modules/sync_subscriptions/sync_subscription.entity";
import type { Change, IChangeSource } from "@subsystems/sync";
import type { CrmCredentials } from '@integrations/ports/crm.port';
import type { CrmEntityType, CrmSyncCursor } from '@integrations/ports/crm-types';

/**
 * Minimal adapter contract required by the base. Structural (not `ICrmPort`)
 * so the base stays decoupled from the full port interface — any adapter that
 * exposes a compatible `sync` signature satisfies this.
 */
export interface SyncCapableAdapter {
	sync(
		creds: CrmCredentials,
		entityType: CrmEntityType,
		cursor: CrmSyncCursor,
	): Promise<{ records: unknown[]; cursor: CrmSyncCursor }>;
}

/**
 * Shared polling plumbing for CRM strategies.
 *
 * Encapsulates the cursor-bag build, `runAdapterSync` delegation, cursor
 * advance, and `Change<T>` yield — the three lines that were identical in
 * `SalesforcePollStrategyBase` and `HubSpotPollStrategyBase` (HS-9 verdict).
 *
 * Auth injection is intentionally absent from this base. SFDC injects via
 * `@Inject(CRM_AUTH_STRATEGY)` (a token); HubSpot injects via
 * `@Inject(HubSpotAuthStrategy)` (a class key). These two diverge in a way
 * that cannot be expressed on a shared constructor. Instead, concrete bases
 * inject their own `auth` and override `runAdapterSync` to wrap
 * `withAuthRetry(this.auth, integrationId, ...)`. See HS-9 findings.
 *
 * `TAdapter` — any adapter with a compatible `sync` method (structural).
 * `TCursor` — the strategy's cursor shape; must be an object type whose keys
 *   are strings and values are `string | undefined` (cursor values are ISO
 *   timestamps or similar opaque strings).
 */
export abstract class CrmPollStrategyBase<
	TAdapter extends SyncCapableAdapter,
	TCursor extends { [K in keyof TCursor]: string | undefined },
> implements IChangeSource<{ externalId: string }>
{
	abstract readonly label: string;
	protected abstract readonly entityType: CrmEntityType;
	/**
	 * The key on `TCursor` that maps to `CrmSyncCursor[entityType]`.
	 * e.g. `'systemModstamp'` for SFDC, `'lastModifiedDate'` for HubSpot.
	 */
	protected abstract readonly cursorKey: keyof TCursor & string;
	protected abstract readonly adapter: TAdapter;

	async *listChanges(
		subscription: SyncSubscription,
		cursor: unknown | null,
	): AsyncIterable<Change<{ externalId: string }>> {
		const stored = (cursor as TCursor | null) ?? ({} as TCursor);
		const cursorBag: CrmSyncCursor = {};
		const storedValue = stored[this.cursorKey] as string | undefined;
		if (storedValue) cursorBag[this.entityType] = storedValue;

		const result = await this.runAdapterSync(
			subscription.integrationId,
			cursorBag,
		);

		const newCursor = {
			...stored,
			[this.cursorKey]:
				result.cursor[this.entityType] ?? stored[this.cursorKey],
		} as TCursor;

		for (const record of result.records as Array<{ externalId: string }>) {
			yield {
				externalId: record.externalId,
				// Polling cannot distinguish created vs updated; deletion handled
				// via recycle-bin reconciliation in Phase 2+.
				operation: "updated",
				record,
				cursor: newCursor,
				source: "poll",
			};
		}
	}

	/**
	 * Template-method hook. Concrete provider bases override this to call
	 * `withAuthRetry(this.auth, integrationId, creds => this.adapter.sync(...))`.
	 * Kept abstract here to preserve the auth injection divergence.
	 */
	protected abstract runAdapterSync(
		integrationId: string,
		cursorBag: CrmSyncCursor,
	): Promise<{ records: unknown[]; cursor: CrmSyncCursor }>;
}
