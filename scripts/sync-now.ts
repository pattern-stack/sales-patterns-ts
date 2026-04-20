import 'reflect-metadata';
import { NestFactory } from '@nestjs/core';
import { AppModule } from '../src/app.module';
import { IntegrationRepository } from '../src/modules/integrations/integration.repository';
import { SyncSubscriptionService } from '../src/modules/sync_subscriptions/sync_subscription.service';
import { SyncSubscriptionRepository } from '../src/modules/sync_subscriptions/sync_subscription.repository';
import {
  HubSpotCompanyPollStrategy,
  HubSpotContactPollStrategy,
  HubSpotDealPollStrategy,
} from '../src/modules/crm/sync/strategies/hubspot-poll.strategy';
import {
  SalesforceAccountPollStrategy,
  SalesforceContactPollStrategy,
  SalesforceOpportunityPollStrategy,
} from '../src/modules/crm/sync/strategies/salesforce-poll.strategy';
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
import type { SyncSubscription } from '../src/modules/sync_subscriptions/sync_subscription.entity';
import type { IChangeSource, ISyncSink } from '../src/modules/crm/sync/protocols';

const USER_ID = process.env.SYNC_USER_ID ?? '11111111-1111-1111-1111-111111111111';
const INTEGRATION_ID =
  process.env.SYNC_INTEGRATION_ID ?? '300937f6-39cd-4120-8f91-b8ef27e8c483';
const DOMAINS = ['account', 'contact', 'opportunity'] as const;

async function ensureSubscription(
  subRepo: SyncSubscriptionRepository,
  subSvc: SyncSubscriptionService,
  adapter: string,
  domain: string,
  integrationId: string,
): Promise<SyncSubscription> {
  const existing = await subRepo.findByIntegrationIdAndAdapterAndDomain(
    integrationId,
    adapter,
    domain,
  );
  if (existing.length > 0) return existing[0];
  return subSvc.create({
    integrationId,
    adapter,
    domain,
    enabled: true,
  });
}

async function runDomain<T extends Record<string, unknown>>(
  app: Awaited<ReturnType<typeof NestFactory.createApplicationContext>>,
  adapter: string,
  domain: string,
  source: IChangeSource<T>,
  sink: ISyncSink<T>,
  integrationId: string,
  provider: string,
): Promise<void> {
  const subRepo = app.get(SyncSubscriptionRepository);
  const subSvc = app.get(SyncSubscriptionService);
  const recorder = app.get(SyncRunRecorderService);
  const cursors = app.get(PostgresCursorStore);
  const sub = await ensureSubscription(subRepo, subSvc, adapter, domain, integrationId);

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
    provider,
    integrationId,
    userId: USER_ID,
  });
  console.log(`  run_id=${result.runId}  status=${result.status}`);
  console.log(`  counts: ${JSON.stringify(result.counts)}`);

  const itemRepo = app.get(SyncRunItemRepository);
  const items = await itemRepo.findBySyncRunId(result.runId);
  if (items.length === 0) return;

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
    // Resolve provider from the integration row rather than a hardcoded constant.
    const integrationRepo = app.get(IntegrationRepository);
    const integration = await integrationRepo.findById(INTEGRATION_ID);
    if (!integration) {
      throw new Error(`Integration ${INTEGRATION_ID} not found`);
    }
    const provider = integration.provider;

    console.log(`\n[Phase 1 sync] user=${USER_ID} integration=${INTEGRATION_ID} provider=${provider}`);

    if (provider === 'hubspot-crm') {
      const oppSrc = app.get(HubSpotDealPollStrategy);
      const accSrc = app.get(HubSpotCompanyPollStrategy);
      const conSrc = app.get(HubSpotContactPollStrategy);
      const oppSink = app.get(OpportunitySyncSink);
      const accSink = app.get(AccountSyncSink);
      const conSink = app.get(ContactSyncSink);

      await runDomain(app, 'hubspot-poll', 'account', accSrc, accSink, INTEGRATION_ID, provider);
      await runDomain(app, 'hubspot-poll', 'contact', conSrc, conSink, INTEGRATION_ID, provider);
      await runDomain(app, 'hubspot-poll', 'opportunity', oppSrc, oppSink, INTEGRATION_ID, provider);
    } else if (provider === 'salesforce-crm') {
      const oppSrc = app.get(SalesforceOpportunityPollStrategy);
      const accSrc = app.get(SalesforceAccountPollStrategy);
      const conSrc = app.get(SalesforceContactPollStrategy);
      const oppSink = app.get(OpportunitySyncSink);
      const accSink = app.get(AccountSyncSink);
      const conSink = app.get(ContactSyncSink);

      await runDomain(app, 'salesforce-poll', 'account', accSrc, accSink, INTEGRATION_ID, provider);
      await runDomain(app, 'salesforce-poll', 'contact', conSrc, conSink, INTEGRATION_ID, provider);
      await runDomain(app, 'salesforce-poll', 'opportunity', oppSrc, oppSink, INTEGRATION_ID, provider);
    } else {
      throw new Error(`Unknown provider '${provider}' for integration ${INTEGRATION_ID}`);
    }

    console.log('\n[Phase 1 sync] complete');
  } finally {
    await app.close();
  }
}

main().catch((err) => {
  console.error('Sync failed:', err);
  process.exit(1);
});
