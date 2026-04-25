/**
 * HubSpot opportunity (deal) poll change-source.
 *
 * Spec: /specs/2026-04-25-converge-crm-sync-on-subsystem.md §Design Phase 1b
 * Step 3. See base class for the loopback-pre-filter + cursor-advance loop.
 */

import { Inject, Injectable } from "@nestjs/common";
import { HubSpotAuthStrategy } from "@integrations/adapters/crm/hubspot/auth/hubspot-auth.strategy";
import { HubSpotCrmAdapter } from "@integrations/adapters/crm/hubspot/hubspot-crm.adapter";
import { IntegrationService } from "@modules/integrations/integration.service";
import type { ILoopbackFingerprintStore } from "../../loopback";
import { LOOPBACK_FINGERPRINT_STORE } from "../../wiring/constants";
import { HubSpotPollChangeSourceBase } from "./hubspot-poll-base.change-source";

@Injectable()
export class HubSpotPollOpportunityChangeSource extends HubSpotPollChangeSourceBase<"opportunity"> {
	readonly label = "hubspot-poll-opportunity";
	protected readonly entityType = "opportunity" as const;

	constructor(
		auth: HubSpotAuthStrategy,
		adapter: HubSpotCrmAdapter,
		integrations: IntegrationService,
		@Inject(LOOPBACK_FINGERPRINT_STORE)
		fingerprints: ILoopbackFingerprintStore,
	) {
		super(auth, adapter, integrations, fingerprints);
	}
}
