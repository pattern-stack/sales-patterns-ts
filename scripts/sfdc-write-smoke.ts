/**
 * Salesforce outbound-write smoke — mirrors hubspot-write-smoke.ts.
 *
 * Verifies:
 *   1. adapter.update() hits SFDC REST and succeeds
 *   2. adapter.get() reads back the new value
 *   3. WriteCrmFieldUseCase records a loopback fingerprint
 *   4. isOwnEcho returns true for the same record (inbound will suppress)
 *   5. Second echo check returns false (single-shot clear)
 *   6. Reverts the change
 *
 * Target selection:
 *   - TARGET_OPP_ID=<sfdc id>   → update that opportunity
 *   - default                    → first SFDC-synced opportunity in DB
 *
 * Usage:
 *   SYNC_USER_ID=<uuid> bun scripts/sfdc-write-smoke.ts
 */
import 'reflect-metadata';
import { NestFactory } from '@nestjs/core';
import { sql } from 'drizzle-orm';
import { AppModule } from '../src/app.module';
import { IntegrationRepository } from '../src/modules/integrations/integration.repository';
import { SalesforceCrmAdapter } from '../src/modules/crm/adapters/salesforce-crm.adapter';
import { WriteCrmFieldUseCase, isOwnEcho } from '../src/modules/crm/use-cases/write-crm-field.use-case';
import { CRM_AUTH_STRATEGY, LOOPBACK_FINGERPRINT_STORE } from '../src/modules/crm/wiring/constants';
import type { IAuthStrategy } from '../src/modules/crm/ports/crm.port';
import type { ILoopbackFingerprintStore } from '../src/modules/crm/loopback';

const USER_ID = process.env.SYNC_USER_ID ?? '11111111-1111-1111-1111-111111111111';
const PROVIDER = 'salesforce-crm';

async function main() {
  const app = await NestFactory.createApplicationContext(AppModule, {
    logger: ['error', 'warn'],
  });
  let exitCode = 0;
  try {
    const integrationRepo = app.get(IntegrationRepository);
    let integrationId = process.env.SYNC_INTEGRATION_ID;
    if (!integrationId) {
      const rows = await integrationRepo.findActiveByUser(USER_ID);
      const sfdc = rows.find((r) => r.provider === PROVIDER);
      if (!sfdc) throw new Error(`No salesforce-crm integration for user ${USER_ID}`);
      integrationId = sfdc.id;
    }
    console.log(`\n[SFDC outbound smoke] user=${USER_ID} integration=${integrationId}`);

    const auth = app.get<IAuthStrategy>(CRM_AUTH_STRATEGY);
    const adapter = app.get(SalesforceCrmAdapter);
    const fingerprints = app.get<ILoopbackFingerprintStore>(LOOPBACK_FINGERPRINT_STORE);
    const write = new WriteCrmFieldUseCase({ adapter, authStrategy: auth, fingerprints });

    let targetId = process.env.TARGET_OPP_ID;
    if (!targetId) {
      const db = app.get<{ execute: (q: ReturnType<typeof sql>) => Promise<{ rows: unknown[] }> }>(
        (await import('../src/shared/database/database.module')).DRIZZLE,
      );
      const rows = (
        await db.execute(sql`
          SELECT external_id FROM opportunities
          WHERE provider='salesforce-crm' AND deleted_at IS NULL
          ORDER BY updated_at DESC LIMIT 1
        `)
      ).rows as Array<{ external_id: string }>;
      if (!rows.length) throw new Error('No SFDC opportunities in DB — run sync-now first');
      targetId = rows[0].external_id;
    }
    console.log(`  target_opp_external_id=${targetId}`);

    const creds = await auth.resolve(integrationId);
    const before = await adapter.get(creds, 'opportunity', targetId);
    if (!before) throw new Error(`Opportunity ${targetId} not found at source`);
    const originalAmount =
      typeof before.amount === 'number' ? before.amount : Number(before.amount ?? 0);
    const newAmount = originalAmount + 1;
    console.log(`  Amount: ${originalAmount} → ${newAmount}`);

    await write.update({
      integrationId,
      entityType: 'opportunity',
      externalId: targetId,
      fields: { Amount: newAmount },
    });
    console.log('  ✓ adapter.update succeeded');

    const after = await adapter.get(creds, 'opportunity', targetId);
    if (!after) throw new Error('Opportunity vanished after update?');
    const readback = typeof after.amount === 'number' ? after.amount : Number(after.amount ?? 0);
    if (readback !== newAmount) {
      console.log(`  ✗ readback mismatch: expected ${newAmount}, got ${readback}`);
      exitCode = 1;
    } else {
      console.log(`  ✓ readback matches: ${readback}`);
    }

    const echoMatch = await isOwnEcho(fingerprints, 'opportunity', targetId, {
      Amount: newAmount,
    });
    if (echoMatch) console.log('  ✓ loopback fingerprint matches (inbound sync will suppress)');
    else {
      console.log('  ✗ loopback fingerprint MISSING');
      exitCode = 1;
    }

    const secondCheck = await isOwnEcho(fingerprints, 'opportunity', targetId, {
      Amount: newAmount,
    });
    if (!secondCheck) console.log('  ✓ fingerprint cleared after first match (single-shot)');
    else {
      console.log('  ✗ fingerprint NOT cleared');
      exitCode = 1;
    }

    await write.update({
      integrationId,
      entityType: 'opportunity',
      externalId: targetId,
      fields: { Amount: originalAmount },
    });
    console.log(`  ✓ reverted Amount to ${originalAmount}`);

    console.log(exitCode === 0 ? '\n[OK]' : '\n[FAILED]');
  } catch (e) {
    console.error('\n[FATAL]', e);
    exitCode = 1;
  } finally {
    await app.close();
  }
  process.exit(exitCode);
}

void main();
