/**
 * HubSpot polling change-source base.
 *
 * Spec: /specs/2026-04-25-converge-crm-sync-on-subsystem.md §Design Phase 1b
 * Step 3 (R2 #4 — change sources implement IChangeSource<TCanonical> from
 * the sync subsystem; loopback pre-filter happens here, not in
 * ExecuteSyncUseCase, because the orchestrator does NOT pass the loopback
 * store through to ExecuteSyncUseCase per the convergence spec).
 *
 * Why a base + three concretes (not three independent files): the
 * cursor-bag → adapter.sync → fingerprint-pre-filter → yield loop is
 * identical across opportunity/account/contact. Only `entityType` differs.
 * Same trade-off as `crm-poll-strategy.base.ts` for the legacy strategy
 * trio.
 *
 * Cursor shape: `{ lastModifiedAt: string } | null` per the orchestrator
 * design notes. The protocol declares `cursor: unknown` so each strategy
 * types it internally — we read in, write out (as ISO string from
 * `record.lastModifiedAt.toISOString()`).
 *
 * Loopback pre-filter: for each record, compare incoming
 * `fingerprintFields(record)` against the stored fingerprint at
 * `(entityType, externalId)`. On MATCH → clear the entry and skip. On
 * MISMATCH → keep the record (legitimate user edit overlapping our
 * write). The clear is single-shot so a real follow-up edit syncs
 * normally on the next poll.
 *
 * `operation: 'updated'` — polling cannot distinguish created vs updated
 * vs deleted; ExecuteSyncUseCase reconciles via `sink.findByExternalId`
 * (existing row → 'updated'; null → 'created'). This matches the legacy
 * `CrmPollStrategyBase` behavior.
 *
 * `source: 'poll'` — provenance for run logs.
 *
 * `dedupKey` / `providerChangedFields` undefined — those are CDC/webhook
 * concerns, populated by `cdc-*.change-source.ts` (Phase 2+).
 */

import { Inject } from "@nestjs/common";
import { withAuthRetry } from "@subsystems/auth";
import { HubSpotAuthStrategy } from "@integrations/adapters/crm/hubspot/auth/hubspot-auth.strategy";
import { HubSpotCrmAdapter } from "@integrations/adapters/crm/hubspot/hubspot-crm.adapter";
import type { CanonicalAccount } from "@integrations/canonical/crm/canonical-account";
import type { CanonicalContact } from "@integrations/canonical/crm/canonical-contact";
import type { CanonicalOpportunity } from "@integrations/canonical/crm/canonical-opportunity";
import type { CrmEntityType, CrmSyncCursor } from "@integrations/ports/crm-types";
import { IntegrationService } from "@modules/integrations/integration.service";
import type { SyncSubscription } from "@modules/sync_subscriptions/sync_subscription.entity";
import type { Change, IChangeSource } from "@subsystems/sync";
import { fingerprintFields } from "../../loopback/fingerprint";
import type { ILoopbackFingerprintStore } from "../../loopback";
import { LOOPBACK_FINGERPRINT_STORE } from "../../wiring/constants";

/**
 * Cursor stored on `sync_subscriptions.cursor` for HubSpot poll change-sources.
 * Single-key bag matches the legacy `HubSpotPollStrategyBase` shape so the
 * subscription rows interchange between the two paths during cutover.
 */
export interface HubSpotPollCursor {
	lastModifiedAt: string;
}

export type HubSpotPollEntityType = "opportunity" | "account" | "contact";

export type HubSpotCanonicalFor<T extends HubSpotPollEntityType> =
	T extends "opportunity"
		? CanonicalOpportunity
		: T extends "account"
			? CanonicalAccount
			: T extends "contact"
				? CanonicalContact
				: never;

/**
 * Shared body for the three HubSpot poll change-sources.
 *
 * Concrete subclasses set `entityType` + `label`. The base reads the
 * subscription cursor, calls `adapter.sync(creds, entityType, cursor)`,
 * pre-filters loopback echoes, and yields surviving records as
 * `Change<TCanonical>` with cursor advance per record.
 */
export abstract class HubSpotPollChangeSourceBase<
	TEntity extends HubSpotPollEntityType,
> implements IChangeSource<HubSpotCanonicalFor<TEntity>>
{
	abstract readonly label: string;
	protected abstract readonly entityType: TEntity;

	constructor(
		protected readonly auth: HubSpotAuthStrategy,
		protected readonly adapter: HubSpotCrmAdapter,
		protected readonly integrations: IntegrationService,
		@Inject(LOOPBACK_FINGERPRINT_STORE)
		protected readonly fingerprints: ILoopbackFingerprintStore,
	) {}

	async *listChanges(
		subscription: SyncSubscription,
		cursor: unknown | null,
	): AsyncIterable<Change<HubSpotCanonicalFor<TEntity>>> {
		const stored = (cursor as HubSpotPollCursor | null) ?? null;
		const cursorBag: CrmSyncCursor = {};
		if (stored?.lastModifiedAt) {
			cursorBag[this.entityType] = stored.lastModifiedAt;
		}

		const integration = await this.integrations.findById(
			subscription.integrationId,
		);
		if (!integration) {
			throw new Error(
				`hubspot-poll change-source: integration ${subscription.integrationId} not found`,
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
			HubSpotCanonicalFor<TEntity>
		>) {
			// Loopback pre-filter — see class docblock for rationale.
			// The fingerprint store key is the canonical entity type, which
			// matches the loopback record path's writer side.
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
				cursor: { lastModifiedAt: lastModifiedIso } satisfies HubSpotPollCursor,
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
