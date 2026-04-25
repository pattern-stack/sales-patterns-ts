/**
 * CrmSyncJob — @JobHandler that runs the inbound CRM poll sync.
 *
 * Boot path:
 *   POST /crm/integrations/:id/sync
 *     → TriggerCrmSyncUseCase.execute → IJobOrchestrator.start('crm.sync.poll')
 *     → worker claims the run on pool 'crm_sync'
 *     → CrmSyncJob.run → CrmSyncFactory.build(integrationId) →
 *       provider-correct runner (CrmSyncOrchestrator for hubspot-crm,
 *       SyncCrmEntitiesUseCase for salesforce-crm).
 *
 * The handler itself holds no sync logic. All per-provider dispatch is
 * delegated to CrmSyncFactory (see the factory's docstring for why this
 * lives outside the domain trio). The handler treats both runners via the
 * shared `ICrmSyncRunner` shape — the only thing it does with the result
 * is JSON.stringify the counts for the log line.
 */
import { Injectable, Logger } from '@nestjs/common';

import {
  JobHandler,
  JobHandlerBase,
  type JobContext,
} from '@shared/subsystems/jobs';

import { CrmSyncFactory } from '../use-cases/crm-sync.factory';
import {
  CRM_SYNC_JOB_TYPE,
  type CrmSyncJobPayload,
} from '../use-cases/trigger-crm-sync.use-case';

@Injectable()
@JobHandler<CrmSyncJobPayload>(CRM_SYNC_JOB_TYPE, {
  pool: 'crm_sync',
  // Retries land on the job_run via the orchestrator. CRM sync is
  // idempotent at the sink layer (upsert by externalId), so a retry
  // just re-walks the cursor — safe.
  retry: { attempts: 3, backoff: 'exponential', baseMs: 30_000 },
  // Collapse duplicate triggers for the same integration arriving within
  // a short window. The dedupe key is intentionally coarse — we don't
  // want two polls racing the cursor for one integration.
  dedupe: {
    key: (input) => `crm-sync:${input.integrationId}`,
    windowMs: 60_000,
  },
})
export class CrmSyncJob extends JobHandlerBase<CrmSyncJobPayload, void> {
  private readonly logger = new Logger(CrmSyncJob.name);

  constructor(private readonly factory: CrmSyncFactory) {
    super();
  }

  async run(ctx: JobContext<CrmSyncJobPayload>): Promise<void> {
    const { integrationId, userId, provider } = ctx.input;
    this.logger.log(
      `crm.sync.poll starting (integrationId=${integrationId} provider=${provider} runId=${ctx.run.id})`,
    );

    const { runner } = await this.factory.build(integrationId);
    const result = await runner.execute({
      integrationId,
      userId,
      provider,
      // Propagate the correlation primitive so every event emitted by
      // the sync carries `metadata.rootRunId`. The observability viewer's
      // correlation drawer stitches events + this job_run via this id.
      rootRunId: ctx.run.rootRunId,
    });

    this.logger.log(
      `crm.sync.poll complete (integrationId=${integrationId} runId=${ctx.run.id}) ` +
        `counts=${JSON.stringify(result.counts)}`,
    );
  }
}
