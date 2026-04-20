/**
 * HubSpot Phase-1 E2E smoke script — HS-8.
 *
 * Runs schema sync (pipelines, stages, field definitions) then entity sync
 * (accounts, contacts, opportunities) against the seeded HubSpot dev portal.
 *
 * Usage:
 *   SYNC_USER_ID=<uuid> SYNC_INTEGRATION_ID=<uuid> bun scripts/hubspot-sync-now.ts
 *
 * Defaults (matching the standard dev seed):
 *   SYNC_USER_ID   = 11111111-1111-1111-1111-111111111111
 *   SYNC_INTEGRATION_ID = (looked up from integrations table by provider=hubspot-crm)
 */
import 'reflect-metadata';
import { NestFactory } from '@nestjs/core';
import { AppModule } from '../src/app.module';
import { IntegrationRepository } from '../src/modules/integrations/integration.repository';
import { FieldDefinitionService } from '../src/modules/field_definitions/field_definition.service';
import { FieldDefinitionRepository } from '../src/modules/field_definitions/field_definition.repository';
import { PipelineService } from '../src/modules/pipelines/pipeline.service';
import { PipelineRepository } from '../src/modules/pipelines/pipeline.repository';
import { StageService } from '../src/modules/stages/stage.service';
import { StageRepository } from '../src/modules/stages/stage.repository';
import { RecordTypeService } from '../src/modules/record_types/record_type.service';
import { RecordTypeRepository } from '../src/modules/record_types/record_type.repository';
import { SyncSubscriptionService } from '../src/modules/sync_subscriptions/sync_subscription.service';
import { SyncSubscriptionRepository } from '../src/modules/sync_subscriptions/sync_subscription.repository';
import {
  HubSpotCompanyPollStrategy,
  HubSpotContactPollStrategy,
  HubSpotDealPollStrategy,
} from '../src/modules/crm/sync/strategies/hubspot-poll.strategy';
import {
  AccountSyncSink,
  ContactSyncSink,
  OpportunitySyncSink,
} from '../src/modules/crm/sync/sinks';
import { PostgresCursorStore } from '../src/modules/crm/sync/stores/postgres-cursor.store';
import { SyncRunRecorderService } from '../src/modules/crm/sync/orchestration/sync-run-recorder.service';
import { ExecuteSyncUseCase } from '../src/modules/crm/sync/orchestration/execute-sync.use-case';
import { DeepEqualDiffer } from '../src/modules/crm/sync/orchestration/deep-equal-differ';
import { SyncRunItemRepository } from '../src/modules/sync_run_items/sync_run_item.repository';
import { HubSpotAuthStrategy } from '../src/modules/crm/auth/hubspot-auth.strategy';
import { HubSpotCrmAdapter } from '../src/modules/crm/adapters/hubspot-crm.adapter';
import { SyncCrmSchemaUseCase } from '../src/modules/crm/use-cases/sync-crm-schema.use-case';
import {
  createFieldDefinitionSyncPort,
  createPipelineSyncPort,
  createStageSyncPort,
  createRecordTypeSyncPort,
} from '../src/modules/crm/wiring/schema-sync-ports';
import type { SyncSubscription } from '../src/modules/sync_subscriptions/sync_subscription.entity';
import type { IChangeSource, ISyncSink } from '../src/modules/crm/sync/protocols';

const USER_ID = process.env.SYNC_USER_ID ?? '11111111-1111-1111-1111-111111111111';
const PROVIDER = 'hubspot-crm';
const ADAPTER_LABEL = 'hubspot-poll';

async function findOrCreateSubscription(
  subRepo: SyncSubscriptionRepository,
  subSvc: SyncSubscriptionService,
  integrationId: string,
  domain: string,
): Promise<SyncSubscription> {
  const existing = await subRepo.findByIntegrationIdAndAdapterAndDomain(
    integrationId,
    ADAPTER_LABEL,
    domain,
  );
  if (existing.length > 0) return existing[0];
  return subSvc.create({ integrationId, adapter: ADAPTER_LABEL, domain, enabled: true });
}

async function runDomain<T extends Record<string, unknown>>(
  app: Awaited<ReturnType<typeof NestFactory.createApplicationContext>>,
  domain: string,
  source: IChangeSource<T>,
  sink: ISyncSink<T>,
  integrationId: string,
): Promise<void> {
  const subRepo = app.get(SyncSubscriptionRepository);
  const subSvc = app.get(SyncSubscriptionService);
  const recorder = app.get(SyncRunRecorderService);
  const cursors = app.get(PostgresCursorStore);
  const sub = await findOrCreateSubscription(subRepo, subSvc, integrationId, domain);

  console.log(`\n--- ${source.label} ---`);
  const orchestrator = new ExecuteSyncUseCase<T>();
  const result = await orchestrator.execute({
    subscription: sub,
    source,
    sink,
    differ: new DeepEqualDiffer<T>(),
    recorder,
    cursors,
    action: 'manual',
    provider: PROVIDER,
    integrationId,
    userId: USER_ID,
  });
  console.log(`  run_id=${result.runId}  status=${result.status}`);
  console.log(`  counts: ${JSON.stringify(result.counts)}`);

  const itemRepo = app.get(SyncRunItemRepository);
  const items = await itemRepo.findBySyncRunId(result.runId);
  if (items.length === 0) {
    console.log('  (no items recorded)');
    return;
  }

  const byOp = new Map<string, number>();
  for (const it of items) byOp.set(it.operation, (byOp.get(it.operation) ?? 0) + 1);
  const opLine = Array.from(byOp.entries())
    .map(([op, n]) => `${op}=${n}`)
    .join(' ');
  console.log(`  items: ${opLine}`);

  const samples = items
    .filter((it) => it.operation === 'created' || it.operation === 'updated')
    .slice(0, 3);
  for (const s of samples) {
    const changed = s.changedFields as Record<string, unknown>;
    const keys = Object.keys(changed).slice(0, 5).join(', ') || '—';
    console.log(`    ${s.operation} ${s.externalId} (${s.title ?? '—'}): ${keys}`);
  }
}

async function main() {
  const app = await NestFactory.createApplicationContext(AppModule, {
    logger: ['error', 'warn'],
  });
  try {
    // Resolve HubSpot integration row
    const integrationRepo = app.get(IntegrationRepository);
    let integrationId = process.env.SYNC_INTEGRATION_ID;
    if (!integrationId) {
      const rows = await integrationRepo.findActiveByUser(USER_ID);
      const hs = rows.find((r) => r.provider === PROVIDER);
      if (!hs) {
        throw new Error(
          `No hubspot-crm integration found for user ${USER_ID}. ` +
            'Run the HubSpot OAuth flow first or set SYNC_INTEGRATION_ID.',
        );
      }
      integrationId = hs.id;
    }
    console.log(`\n[HubSpot Phase-1 sync] user=${USER_ID} integration=${integrationId}`);

    // ── Step 1: Schema sync (pipelines, stages, field definitions) ────────
    console.log('\n=== Schema Sync ===');
    const auth = app.get(HubSpotAuthStrategy);
    const adapter = app.get(HubSpotCrmAdapter);
    const schemaUseCase = new SyncCrmSchemaUseCase({
      adapter,
      authStrategy: auth,
      fieldDefinitions: createFieldDefinitionSyncPort(
        app.get(FieldDefinitionService),
        app.get(FieldDefinitionRepository),
      ),
      pipelines: createPipelineSyncPort(
        app.get(PipelineService),
        app.get(PipelineRepository),
      ),
      stages: createStageSyncPort(
        app.get(StageService),
        app.get(StageRepository),
      ),
      recordTypes: createRecordTypeSyncPort(
        app.get(RecordTypeService),
        app.get(RecordTypeRepository),
      ),
    });

    const schemaResult = await schemaUseCase.execute({
      integrationId,
      userId: USER_ID,
      provider: PROVIDER,
    });
    console.log('  field_definitions:', JSON.stringify(schemaResult.fieldDefinitions));
    console.log(`  pipelines: ${schemaResult.pipelines}  stages: ${schemaResult.stages}`);
    console.log('  record_types:', JSON.stringify(schemaResult.recordTypes));

    // ── Step 2: Entity sync — accounts first (FK resolution order) ────────
    console.log('\n=== Entity Sync ===');
    const oppSrc = app.get(HubSpotDealPollStrategy);
    const accSrc = app.get(HubSpotCompanyPollStrategy);
    const conSrc = app.get(HubSpotContactPollStrategy);
    const oppSink = app.get(OpportunitySyncSink);
    const accSink = app.get(AccountSyncSink);
    const conSink = app.get(ContactSyncSink);

    await runDomain(app, 'account', accSrc, accSink, integrationId);
    await runDomain(app, 'contact', conSrc, conSink, integrationId);
    await runDomain(app, 'opportunity', oppSrc, oppSink, integrationId);

    console.log('\n[HubSpot Phase-1 sync] complete');
  } finally {
    await app.close();
  }
}

main().catch((err) => {
  console.error('HubSpot sync failed:', err);
  process.exit(1);
});
