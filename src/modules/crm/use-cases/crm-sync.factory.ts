/**
 * CrmSyncFactory — per-integration dispatch for the CRM sync job.
 *
 * The CrmModule wires a CRM_PORT_REGISTRY (Map<CrmAdapterDomain, ICrmPort>)
 * and a CRM_AUTH_STRATEGY_REGISTRY (Map<CrmAdapterDomain, IAuthStrategy>).
 * A sync request arrives with an integrationId; this factory loads the
 * integration row, picks the adapter + auth strategy keyed by
 * integration.provider, and returns a configured runner.
 *
 * Phase 2a (this commit): dispatch by provider.
 *   - `hubspot-crm` → `CrmSyncOrchestrator` (the new convergent path).
 *   - `salesforce-crm` → `SyncCrmEntitiesUseCase` (the legacy path,
 *     preserved unmodified through Phase 3).
 *
 * Both runners satisfy `ICrmSyncRunner` (a thin adapter interface; the
 * concrete result shapes differ — the legacy `counts` is `Record<string,
 * number>`, the orchestrator's is `Record<string, {created,updated,...}>`
 * — but both JSON-serialize cleanly and the only consumer
 * (`CrmSyncJob.run`) just `JSON.stringify`s for the log line). When
 * Phase 3 deletes the legacy use case, this interface collapses to the
 * orchestrator's concrete shape.
 *
 * Cross-cutting orchestration intentionally lives outside the domain
 * trio (controller → use case → service → repo): a factory is not a
 * service, and the dispatch concern spans multiple adapters.
 */
import { Inject, Injectable } from '@nestjs/common';

import { AccountRepository } from '@modules/accounts/account.repository';
import { AccountService } from '@modules/accounts/account.service';
import { ContactRepository } from '@modules/contacts/contact.repository';
import { ContactService } from '@modules/contacts/contact.service';
import { FieldDefinitionRepository } from '@modules/field_definitions/field_definition.repository';
import { FieldValueService } from '@modules/field_values/field_value.service';
import { IntegrationRepository } from '@modules/integrations/integration.repository';
import { OpportunityRepository } from '@modules/opportunities/opportunity.repository';
import { OpportunityService } from '@modules/opportunities/opportunity.service';
import { OpportunityContactRepository } from '@modules/opportunity_contacts/opportunity_contact.repository';
import { OpportunityContactService } from '@modules/opportunity_contacts/opportunity_contact.service';
import { DRIZZLE } from '@shared/constants/tokens';
import type { DrizzleClient } from '@shared/types/drizzle';
import { TYPED_EVENT_BUS, TypedEventBus } from '@shared/subsystems/events';

import type {
  IAuthStrategy,
  ICrmPort,
} from '@integrations/ports/crm.port';

import {
  CRM_ADAPTER_DOMAINS,
  type CrmAdapterDomain,
} from '../constants/adapter-domains';
import { StubLoopbackFingerprintStore } from '../loopback';
import { StubSyncSubscriptionStore } from '../subscriptions';
import { CrmSyncOrchestrator } from '../sync/orchestration/crm-sync.orchestrator';
import {
  CRM_AUTH_STRATEGY_REGISTRY,
  CRM_PORT_REGISTRY,
  LOOPBACK_FINGERPRINT_STORE,
  SYNC_SUBSCRIPTION_STORE,
} from '../wiring/constants';
import {
  createAccountSyncPort,
  createContactSyncPort,
  createFieldValueSyncPort,
  createOpportunitySyncPort,
  createTransactionRunner,
} from '../wiring/entity-sync-ports';
import { createOpportunityContactAssociationSyncPort } from '../wiring/association-sync-port';
import { SyncCrmEntitiesUseCase } from './sync-crm-entities.use-case';

/**
 * Common runner shape consumed by `CrmSyncJob`. Both the legacy
 * `SyncCrmEntitiesUseCase` and the new `CrmSyncOrchestrator` satisfy this
 * structurally (the concrete `counts` shapes differ, see file docstring).
 */
export interface CrmSyncRunnerInput {
  integrationId: string;
  userId: string;
  provider: CrmAdapterDomain;
  rootRunId?: string;
}

export interface CrmSyncRunnerResult {
  /** JSON-serializable; consumed by the job handler only for logging. */
  counts: Record<string, unknown>;
}

export interface ICrmSyncRunner {
  execute(input: CrmSyncRunnerInput): Promise<CrmSyncRunnerResult>;
}

export interface CrmSyncDispatch {
  runner: ICrmSyncRunner;
  provider: CrmAdapterDomain;
  userId: string;
}

@Injectable()
export class CrmSyncFactory {
  constructor(
    private readonly integrations: IntegrationRepository,
    @Inject(CRM_PORT_REGISTRY)
    private readonly adapters: Map<CrmAdapterDomain, ICrmPort>,
    @Inject(CRM_AUTH_STRATEGY_REGISTRY)
    private readonly authStrategies: Map<CrmAdapterDomain, IAuthStrategy>,
    @Inject(SYNC_SUBSCRIPTION_STORE)
    private readonly subscriptions: StubSyncSubscriptionStore,
    @Inject(LOOPBACK_FINGERPRINT_STORE)
    private readonly fingerprints: StubLoopbackFingerprintStore,
    @Inject(DRIZZLE) private readonly db: DrizzleClient,
    private readonly opportunities: OpportunityService,
    private readonly oppRepo: OpportunityRepository,
    private readonly accounts: AccountService,
    private readonly accountRepo: AccountRepository,
    private readonly contacts: ContactService,
    private readonly contactRepo: ContactRepository,
    private readonly fieldDefRepo: FieldDefinitionRepository,
    private readonly fieldValues: FieldValueService,
    private readonly oppContact: OpportunityContactService,
    private readonly oppContactRepo: OpportunityContactRepository,
    @Inject(TYPED_EVENT_BUS) private readonly events: TypedEventBus,
    private readonly orchestrator: CrmSyncOrchestrator,
  ) {}

  /**
   * Resolve a per-integration runner. Throws if the integration doesn't
   * exist or the provider has no adapter registered — both are caller
   * bugs; fail loud rather than dispatching to a wrong backend.
   */
  async build(integrationId: string): Promise<CrmSyncDispatch> {
    const integration = await this.integrations.findById(integrationId);
    if (!integration) {
      throw new Error(`Integration not found: ${integrationId}`);
    }

    const provider = integration.provider as CrmAdapterDomain;
    if (!isKnownDomain(provider)) {
      throw new Error(
        `Unknown CRM provider '${integration.provider}' on integration ${integrationId} ` +
          `(known: ${Object.values(CRM_ADAPTER_DOMAINS).join(', ')})`,
      );
    }

    // Verify the registries can serve this provider before we hand back a
    // runner. The orchestrator path also reads the registries internally
    // (CrmAssociationPostPass), but failing here too keeps error attribution
    // close to the caller.
    const adapter = this.adapters.get(provider);
    if (!adapter) {
      throw new Error(
        `No CRM adapter registered for provider '${provider}' — check CRM_PORT_REGISTRY`,
      );
    }
    const authStrategy = this.authStrategies.get(provider);
    if (!authStrategy) {
      throw new Error(
        `No CRM auth strategy registered for provider '${provider}' — check CRM_AUTH_STRATEGY_REGISTRY`,
      );
    }

    if (
      provider === CRM_ADAPTER_DOMAINS.HubspotCrm ||
      provider === CRM_ADAPTER_DOMAINS.SalesforceCrm
    ) {
      // Convergent path — both HubSpot and Salesforce route through
      // CrmSyncOrchestrator now that the SFDC poll change-sources are wired.
      // The orchestrator picks the correct per-provider change-sources via
      // its internal `sourcesFor(provider)` dispatch.
      return {
        runner: this.orchestrator as unknown as ICrmSyncRunner,
        provider,
        userId: integration.userId,
      };
    }

    // Legacy path — only reached if an unknown provider slips past
    // `isKnownDomain` (defensive; the check above should guard it).
    // SyncCrmEntitiesUseCase is preserved in tree until Phase 3 cleanup (#57).
    const useCase = new SyncCrmEntitiesUseCase({
      adapter,
      authStrategy,
      subscriptions: this.subscriptions,
      fingerprints: this.fingerprints,
      tx: createTransactionRunner(this.db),
      opportunities: createOpportunitySyncPort(this.opportunities, this.oppRepo),
      accounts: createAccountSyncPort(this.accounts, this.accountRepo),
      contacts: createContactSyncPort(this.contacts, this.contactRepo),
      fieldValues: createFieldValueSyncPort(
        this.fieldValues,
        this.fieldDefRepo,
        this.db,
      ),
      opportunityContacts: createOpportunityContactAssociationSyncPort(
        this.oppContact,
        this.oppContactRepo,
        this.oppRepo,
        this.contactRepo,
      ),
      events: this.events,
    });

    return {
      runner: useCase as unknown as ICrmSyncRunner,
      provider,
      userId: integration.userId,
    };
  }
}

function isKnownDomain(value: string): value is CrmAdapterDomain {
  return (
    value === CRM_ADAPTER_DOMAINS.SalesforceCrm ||
    value === CRM_ADAPTER_DOMAINS.HubspotCrm
  );
}
