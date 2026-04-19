import 'reflect-metadata';
import { NestFactory } from '@nestjs/core';
import { AppModule } from '../src/app.module';
import { SyncSubscriptionService } from '../src/modules/sync_subscriptions/sync_subscription.service';
import { SyncSubscriptionRepository } from '../src/modules/sync_subscriptions/sync_subscription.repository';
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
import type { SyncSubscription } from '../src/modules/sync_subscriptions/sync_subscription.entity';
import type { IChangeSource, ISyncSink } from '../src/modules/crm/sync/protocols';

const USER_ID = process.env.SYNC_USER_ID ?? '11111111-1111-1111-1111-111111111111';
const INTEGRATION_ID =
  process.env.SYNC_INTEGRATION_ID ?? 'd67f5a3c-0b92-443f-970f-6058a3fea242';
const PROVIDER = process.env.SYNC_PROVIDER ?? 'salesforce-crm';
const ADAPTER = 'salesforce-poll';
const DOMAINS = ['account', 'contact', 'opportunity'] as const;

async function ensureSubscription(
  subRepo: SyncSubscriptionRepository,
  subSvc: SyncSubscriptionService,
  domain: string,
  integrationId: string,
): Promise<SyncSubscription> {
  const existing = await subRepo.findByIntegrationIdAndAdapterAndDomain(
    integrationId,
    ADAPTER,
    domain,
  );
  if (existing.length > 0) return existing[0];
  return subSvc.create({
    integrationId,
    adapter: ADAPTER,
    domain,
    enabled: true,
  });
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
  const sub = await ensureSubscription(subRepo, subSvc, domain, integrationId);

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
}

async function main() {
  const app = await NestFactory.createApplicationContext(AppModule, {
    logger: ['error', 'warn'],
  });
  try {
    console.log(`\n[Phase 1 sync] user=${USER_ID} integration=${INTEGRATION_ID} provider=${PROVIDER}`);

    const oppSrc = app.get(SalesforceOpportunityPollStrategy);
    const accSrc = app.get(SalesforceAccountPollStrategy);
    const conSrc = app.get(SalesforceContactPollStrategy);
    const oppSink = app.get(OpportunitySyncSink);
    const accSink = app.get(AccountSyncSink);
    const conSink = app.get(ContactSyncSink);

    // Topological order: accounts first so contact.account_id / opp.account_id resolve
    await runDomain(app, 'account', accSrc, accSink, INTEGRATION_ID);
    await runDomain(app, 'contact', conSrc, conSink, INTEGRATION_ID);
    await runDomain(app, 'opportunity', oppSrc, oppSink, INTEGRATION_ID);

    console.log('\n[Phase 1 sync] complete');
  } finally {
    await app.close();
  }
}

main().catch((err) => {
  console.error('Sync failed:', err);
  process.exit(1);
});
