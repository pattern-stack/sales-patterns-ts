/**
 * Trigger-a-CRM-sync HTTP surface.
 *
 * POST /crm/integrations/:id/sync — enqueue a crm.sync.poll job for the
 * given integration. Response: { jobId, integrationId, provider }.
 *
 * No auth guards (greenfield; sibling OAuth controllers are also
 * unguarded — per docs/handoff-observability-extraction.md §Active
 * gaps #3). Follow-up work: land a unified guard before any prod
 * exposure.
 */
import { Controller, Param, Post } from '@nestjs/common';
import {
  TriggerCrmSyncUseCase,
  type TriggerCrmSyncResult,
} from './use-cases/trigger-crm-sync.use-case';

@Controller('crm/integrations')
export class CrmSyncTriggerController {
  constructor(private readonly trigger: TriggerCrmSyncUseCase) {}

  @Post(':id/sync')
  async syncIntegration(
    @Param('id') id: string,
  ): Promise<TriggerCrmSyncResult> {
    return this.trigger.execute({ integrationId: id });
  }
}
