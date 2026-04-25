/**
 * Salesforce contact poll change-source.
 *
 * Mirrors `hubspot-poll-contact.change-source.ts` for the Salesforce provider.
 * See base class for the loopback-pre-filter + cursor-advance loop.
 *
 * Auth is injected via `CRM_AUTH_STRATEGY` (the global SFDC auth token) so
 * this class does not need to import `SalesforceAuthStrategy` directly —
 * consistent with the legacy `SalesforcePollStrategyBase` pattern.
 */

import { Inject, Injectable } from "@nestjs/common";
import type { IAuthStrategy } from "@integrations/ports/crm.port";
import { SalesforceCrmAdapter } from "@integrations/adapters/crm";
import { IntegrationService } from "@modules/integrations/integration.service";
import type { ILoopbackFingerprintStore } from "../../loopback";
import { CRM_AUTH_STRATEGY, LOOPBACK_FINGERPRINT_STORE } from "../../wiring/constants";
import { SalesforcePollChangeSourceBase } from "./salesforce-poll-base.change-source";

@Injectable()
export class SalesforcePollContactChangeSource extends SalesforcePollChangeSourceBase<"contact"> {
  readonly label = "salesforce-poll-contact";
  protected readonly entityType = "contact" as const;

  constructor(
    @Inject(CRM_AUTH_STRATEGY) auth: IAuthStrategy,
    adapter: SalesforceCrmAdapter,
    integrations: IntegrationService,
    @Inject(LOOPBACK_FINGERPRINT_STORE)
    fingerprints: ILoopbackFingerprintStore,
  ) {
    super(auth, adapter, integrations, fingerprints);
  }
}
