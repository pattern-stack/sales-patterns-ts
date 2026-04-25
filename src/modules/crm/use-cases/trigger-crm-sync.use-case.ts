/**
 * TriggerCrmSyncUseCase — enqueue a CRM sync job.
 *
 * The HTTP controller (sync-trigger.controller.ts) calls this; it
 * resolves the integration just far enough to pick a pool + fail loudly
 * on unknown providers, then enqueues a `crm.sync.poll` job. The job
 * handler (crm-sync.job.ts) dispatches through CrmSyncFactory to the
 * provider-correct SyncCrmEntitiesUseCase.
 *
 * Keep this use case thin: its job is to route a request into the job
 * queue, nothing more. All real work happens in the handler.
 */
import { Inject, Injectable } from '@nestjs/common';

import { IntegrationRepository } from '@modules/integrations/integration.repository';
import { JOB_ORCHESTRATOR } from '@shared/subsystems/jobs';
import type { IJobOrchestrator } from '@shared/subsystems/jobs';

import {
  CRM_ADAPTER_DOMAINS,
  type CrmAdapterDomain,
} from '../constants/adapter-domains';

export interface TriggerCrmSyncInput {
  integrationId: string;
}

export interface TriggerCrmSyncResult {
  jobId: string;
  integrationId: string;
  provider: CrmAdapterDomain;
}

export interface CrmSyncJobPayload extends Record<string, unknown> {
  integrationId: string;
  userId: string;
  provider: CrmAdapterDomain;
}

export const CRM_SYNC_JOB_TYPE = 'crm.sync.poll';

@Injectable()
export class TriggerCrmSyncUseCase {
  constructor(
    private readonly integrations: IntegrationRepository,
    @Inject(JOB_ORCHESTRATOR)
    private readonly orchestrator: IJobOrchestrator,
  ) {}

  async execute(input: TriggerCrmSyncInput): Promise<TriggerCrmSyncResult> {
    const integration = await this.integrations.findById(input.integrationId);
    if (!integration) {
      throw new Error(`Integration not found: ${input.integrationId}`);
    }

    const provider = integration.provider as CrmAdapterDomain;
    if (
      provider !== CRM_ADAPTER_DOMAINS.SalesforceCrm &&
      provider !== CRM_ADAPTER_DOMAINS.HubspotCrm
    ) {
      throw new Error(
        `Unknown CRM provider '${integration.provider}' on integration ` +
          `${input.integrationId} — cannot enqueue sync job`,
      );
    }

    const payload: CrmSyncJobPayload = {
      integrationId: integration.id,
      userId: integration.userId,
      provider,
    };

    const run = await this.orchestrator.start(CRM_SYNC_JOB_TYPE, payload, {
      triggerSource: 'manual',
      triggerRef: `integration:${integration.id}`,
      tenantId: integration.userId,
      // Scope so the observability viewer can group runs by the integration.
      // Convention for any handler enqueued against a domain entity:
      // scope = the entity the work is "about." Future handlers
      // (crm.outbound.write, transcript sync, etc.) should follow this.
      scope: { entityType: 'integration', entityId: integration.id },
    });

    return { jobId: run.id, integrationId: integration.id, provider };
  }
}
