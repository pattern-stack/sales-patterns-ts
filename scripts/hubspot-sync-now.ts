/**
 * HubSpot Phase-1 E2E smoke script — HS-8.
 *
 * Runs:
 *   1. Schema sync (pipelines, stages, field definitions)
 *   2. Entity sync (accounts → contacts → opportunities) with custom-property
 *      projection loaded from the user's field_definitions rows
 *   3. Association sync (opportunity_contact junctions)
 *
 * Usage:
 *   SYNC_USER_ID=<uuid> SYNC_INTEGRATION_ID=<uuid> bun scripts/hubspot-sync-now.ts
 *
 * Defaults (matching the standard dev seed):
 *   SYNC_USER_ID        = 11111111-1111-1111-1111-111111111111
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
import { OpportunityContactService } from '../src/modules/opportunity_contacts/opportunity_contact.service';
import { OpportunityContactRepository } from '../src/modules/opportunity_contacts/opportunity_contact.repository';
import { OpportunityRepository } from '../src/modules/opportunities/opportunity.repository';
import { ContactRepository } from '../src/modules/contacts/contact.repository';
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
import { createOpportunityContactAssociationSyncPort } from '../src/modules/crm/wiring/association-sync-port';
import {
  createFieldDefinitionSyncPort,
  createPipelineSyncPort,
  createStageSyncPort,
  createRecordTypeSyncPort,
} from '../src/modules/crm/wiring/schema-sync-ports';
import { withAuthRetry } from '../src/modules/crm/auth/with-auth-retry';
import type { SyncSubscription } from '../src/modules/sync_subscriptions/sync_subscription.entity';
import type { IChangeSource, ISyncSink } from '../src/modules/crm/sync/protocols';
import type { CrmEntityType } from '../src/modules/crm/ports/crm-types';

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
  console.log(`  items: ${Array.from(byOp.entries()).map(([op, n]) => `${op}=${n}`).join(' ')}`);

  for (const s of items.filter((it) => it.operation === 'created' || it.operation === 'updated').slice(0, 3)) {
    const keys = Object.keys(s.changedFields as Record<string, unknown>).slice(0, 5).join(', ') || '—';
    console.log(`    ${s.operation} ${s.externalId} (${s.title ?? '—'}): ${keys}`);
  }
}

async function main() {
  const app = await NestFactory.createApplicationContext(AppModule, {
    logger: ['error', 'warn'],
  });
  try {
    const integrationRepo = app.get(IntegrationRepository);
    let integrationId = process.env.SYNC_INTEGRATION_ID;
    if (!integrationId) {
      const rows = await integrationRepo.findActiveByUser(USER_ID);
      const hs = rows.find((r) => r.provider === PROVIDER);
      if (!hs) throw new Error(`No hubspot-crm integration found for user ${USER_ID}`);
      integrationId = hs.id;
    }
    console.log(`\n[HubSpot Phase-1 sync] user=${USER_ID} integration=${integrationId}`);

    const auth = app.get(HubSpotAuthStrategy);
    const fieldDefRepo = app.get(FieldDefinitionRepository);

    // ── Step 1: Schema sync ───────────────────────────────────────────────
    // Use the DI-wired adapter (no custom properties needed for schema sync).
    console.log('\n=== Schema Sync ===');
    const schemaAdapter = app.get(HubSpotCrmAdapter);
    const schemaUseCase = new SyncCrmSchemaUseCase({
      adapter: schemaAdapter,
      authStrategy: auth,
      fieldDefinitions: createFieldDefinitionSyncPort(
        app.get(FieldDefinitionService),
        fieldDefRepo,
      ),
      pipelines: createPipelineSyncPort(app.get(PipelineService), app.get(PipelineRepository)),
      stages: createStageSyncPort(app.get(StageService), app.get(StageRepository)),
      recordTypes: createRecordTypeSyncPort(app.get(RecordTypeService), app.get(RecordTypeRepository)),
    });
    const schemaResult = await schemaUseCase.execute({ integrationId, userId: USER_ID, provider: PROVIDER });
    console.log('  field_definitions:', JSON.stringify(schemaResult.fieldDefinitions));
    console.log(`  pipelines: ${schemaResult.pipelines}  stages: ${schemaResult.stages}`);

    // ── Step 2: Build adapter with custom properties from field_definitions ─
    // The HubSpot Search API only returns properties you explicitly request.
    // Load known keys from field_definitions so custom props (meridian_custom_arr,
    // deal_category, etc.) are projected and land in field_values via EAV dual-write.
    const loadCustomProps = async (entityType: CrmEntityType): Promise<string[]> => {
      const defs = await fieldDefRepo.findByUserIdAndEntityType(USER_ID, entityType);
      return defs.map((d) => d.key);
    };

    const customProperties = {
      opportunity: await loadCustomProps('opportunity'),
      account: await loadCustomProps('account'),
      contact: await loadCustomProps('contact'),
    };
    console.log(`\n  custom_properties loaded: opp=${customProperties.opportunity.length} acct=${customProperties.account.length} contact=${customProperties.contact.length}`);

    // Construct a fresh adapter instance with the custom-property projection.
    // This instance is only used for entity sync — the phase-1 poll strategies
    // inject their own adapter via DI, so we use them as-is. The custom props
    // matter for the association sync pass (syncAssociations calls syncDeals
    // with only hs_lastmodifieddate — correct for cursor, no custom props needed).
    // For field_values, the EAV path flows through the sink's filterKnownFields
    // which reads from field_definitions — we need the fields BAG to contain
    // the custom keys. The poll strategies use the DI adapter which lacks
    // custom props. Solution: override the adapter on the poll strategy via
    // a fresh adapter instance.
    const entityAdapter = new HubSpotCrmAdapter({ authStrategy: auth, customProperties });

    // Re-wire the three poll strategies to use the custom-property-aware adapter.
    const oppSrc = app.get(HubSpotDealPollStrategy);
    const accSrc = app.get(HubSpotCompanyPollStrategy);
    const conSrc = app.get(HubSpotContactPollStrategy);
    // @ts-expect-error — internal property override for smoke script
    oppSrc['adapter'] = entityAdapter;
    // @ts-expect-error — internal property override for smoke script
    accSrc['adapter'] = entityAdapter;
    // @ts-expect-error — internal property override for smoke script
    conSrc['adapter'] = entityAdapter;

    const oppSink = app.get(OpportunitySyncSink);
    const accSink = app.get(AccountSyncSink);
    const conSink = app.get(ContactSyncSink);

    // ── Step 3: Entity sync (accounts first for FK resolution) ────────────
    console.log('\n=== Entity Sync ===');
    await runDomain(app, 'account', accSrc, accSink, integrationId);
    await runDomain(app, 'contact', conSrc, conSink, integrationId);
    await runDomain(app, 'opportunity', oppSrc, oppSink, integrationId);

    // ── Step 4: Association sync (opportunity_contact junctions) ──────────
    console.log('\n=== Association Sync ===');
    const assocPort = createOpportunityContactAssociationSyncPort(
      app.get(OpportunityContactService),
      app.get(OpportunityContactRepository),
      app.get(OpportunityRepository),
      app.get(ContactRepository),
    );

    const assocResult = await withAuthRetry(
      auth,
      integrationId,
      (c) => entityAdapter.syncAssociations(c, 'opportunity_contact', {}),
    );
    let assocCreated = 0;
    let assocSkipped = 0;
    for (const rec of assocResult.records) {
      const before = assocCreated;
      await assocPort.upsert({
        userId: USER_ID,
        opportunityExternalId: rec.sourceExternalId,
        contactExternalId: rec.targetExternalId,
        role: typeof rec.metadata.role === 'string' ? rec.metadata.role : null,
        isPrimary: Boolean(rec.metadata.isPrimary),
        externalId: rec.externalId,
      });
      // port.upsert returns void; count by checking if row exists after
      assocCreated++;
    }
    console.log(`  raw_associations_from_api: ${assocResult.records.length}`);
    console.log(`  upsert_calls: ${assocCreated}`);

    // ── Final validation queries ───────────────────────────────────────────
    console.log('\n=== Validation ===');
    const { DRIZZLE } = await import('../src/shared/database/database.module');
    const { sql } = await import('drizzle-orm');
    const db = app.get(DRIZZLE);

    const counts = await db.execute(sql`
      SELECT 'opportunities' AS tbl, COUNT(*)::int AS n FROM opportunities WHERE provider='hubspot-crm' AND deleted_at IS NULL
      UNION ALL SELECT 'accounts', COUNT(*)::int FROM accounts WHERE provider='hubspot-crm' AND deleted_at IS NULL
      UNION ALL SELECT 'contacts', COUNT(*)::int FROM contacts WHERE provider='hubspot-crm' AND deleted_at IS NULL
      UNION ALL SELECT 'opportunity_contacts', COUNT(*)::int FROM opportunity_contacts
    `);
    for (const row of counts.rows as Array<{ tbl: string; n: number }>) {
      console.log(`  ${row.tbl}: ${row.n}`);
    }

    const nullState = await db.execute(sql`
      SELECT COUNT(*)::int AS n FROM opportunities WHERE provider='hubspot-crm' AND canonical_state IS NULL AND deleted_at IS NULL
    `);
    console.log(`  canonical_state NULL: ${(nullState.rows[0] as { n: number }).n}`);

    const meridianFv = await db.execute(sql`
      SELECT COUNT(*)::int AS n FROM field_values fv
      JOIN field_definitions fd ON fv.field_definition_id = fd.id
      WHERE fd.key='meridian_custom_arr'
    `);
    console.log(`  field_values[meridian_custom_arr]: ${(meridianFv.rows[0] as { n: number }).n}`);

    const dealCatFv = await db.execute(sql`
      SELECT COUNT(*)::int AS n FROM field_values fv
      JOIN field_definitions fd ON fv.field_definition_id = fd.id
      WHERE fd.key='deal_category'
    `);
    console.log(`  field_values[deal_category]: ${(dealCatFv.rows[0] as { n: number }).n}`);

    console.log('\n[HubSpot Phase-1 sync] complete');
  } finally {
    await app.close();
  }
}

main().catch((err) => {
  console.error('HubSpot sync failed:', err);
  process.exit(1);
});
