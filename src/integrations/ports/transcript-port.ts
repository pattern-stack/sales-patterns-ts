/**
 * Transcript provider port.
 *
 * Demonstration twin of `ICrmPort` for transcript-domain providers (Gong,
 * Otter, Fathom). Deliberately minimal — the demo only exercises one-way
 * ingest, so the port has no `upsert*` / `apply*` methods. Adding writeback
 * would mirror `ICrmPort.applyOpportunityChanges` and require a loopback
 * fingerprint store on the change source, neither of which is in scope.
 *
 * `providerKey` is narrowed to known stub values in the demo. A real
 * extraction would lift it to a string-typed registry (mirroring
 * `CrmAdapterDomain` at `src/modules/crm/constants/adapter-domains.ts`).
 */

import type { CanonicalTranscript } from "@integrations/canonical/transcript/canonical-transcript";

/**
 * Stub-friendly credentials shape. Real Gong/Otter adapters would carry
 * OAuth refresh tokens (mirror `OAuth2RefreshStrategy.Credentials`); here a
 * single API token is enough to demonstrate the port contract.
 */
export interface TranscriptProviderCreds {
	apiToken: string;
}

export interface ITranscriptPort {
	/** Adapter domain key (mirror `CrmAdapterDomain`). Narrowed for the demo. */
	readonly providerKey: "gong-mock" | string;

	/**
	 * Pull transcripts modified since `since`. The mock adapter ignores
	 * `since` and returns its hardcoded fixtures; a real provider would
	 * page the API filtered by `recordedAt >= since`.
	 *
	 * Returns:
	 *   - `records` — canonical projections (column projection + `fields` bag)
	 *   - `nextCursor` — high-water mark for the next poll. `null` when the
	 *      adapter has no more pages, signalling the change-source it can
	 *      stop iterating.
	 */
	listChanges(input: {
		creds: TranscriptProviderCreds;
		since: Date | null;
	}): Promise<{
		records: CanonicalTranscript[];
		nextCursor: Date | null;
	}>;
}
