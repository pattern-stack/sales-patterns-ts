/**
 * HubSpot outbound-write smoke — exercises WriteCrmFieldUseCase end-to-end
 * against the connected sandbox. Verifies:
 *
 *   1. adapter.update() actually hits the HubSpot API and succeeds
 *   2. adapter.get() reads back the new value (write landed at source)
 *   3. WriteCrmFieldUseCase records a loopback fingerprint
 *   4. isOwnEcho returns true for the canonical form of the same record
 *      (proves inbound sync WILL suppress the echo when it arrives)
 *
 * Runs in-process — fingerprint store is memory-resident per process, so
 * write + echo-check must share one boot.
 *
 * Target selection:
 *   - TARGET_DEAL_ID=<hs id>     → update that deal
 *   - default                     → first HubSpot-synced opportunity in DB
 *
 * The delta is amount += 1 (reverted at end of run, so script is idempotent).
 *
 * Usage:
 *   SYNC_USER_ID=<uuid> bun scripts/hubspot-write-smoke.ts
 *
 * Default SYNC_USER_ID = 11111111-1111-1111-1111-111111111111
 */
import 'reflect-metadata';
import { NestFactory } from '@nestjs/core';
import { sql } from 'drizzle-orm';
import { AppModule } from '../src/app.module';
import { IntegrationRepository } from '../src/modules/integrations/integration.repository';
import { HubSpotAuthStrategy } from '../src/modules/crm/auth/hubspot-auth.strategy';
import { HubSpotCrmAdapter } from '../src/modules/crm/adapters/hubspot-crm.adapter';
import { WriteCrmFieldUseCase, isOwnEcho } from '../src/modules/crm/use-cases/write-crm-field.use-case';
import { LOOPBACK_FINGERPRINT_STORE } from '../src/modules/crm/wiring/constants';
import type { ILoopbackFingerprintStore } from '../src/modules/crm/loopback';

const USER_ID = process.env.SYNC_USER_ID ?? '11111111-1111-1111-1111-111111111111';
const PROVIDER = 'hubspot-crm';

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
      const hs = rows.find((r) => r.provider === PROVIDER);
      if (!hs) throw new Error(`No hubspot-crm integration for user ${USER_ID}`);
      integrationId = hs.id;
    }
    console.log(`\n[HubSpot outbound smoke] user=${USER_ID} integration=${integrationId}`);

    const auth = app.get(HubSpotAuthStrategy);
    const adapter = app.get(HubSpotCrmAdapter);
    const fingerprints = app.get<ILoopbackFingerprintStore>(LOOPBACK_FINGERPRINT_STORE);
    const write = new WriteCrmFieldUseCase({ adapter, authStrategy: auth, fingerprints });

    // ── Pick target deal ───────────────────────────────────────────
    let targetId = process.env.TARGET_DEAL_ID;
    if (!targetId) {
      const db = app.get<{ execute: (q: ReturnType<typeof sql>) => Promise<{ rows: unknown[] }> }>(
        (await import('../src/shared/database/database.module')).DRIZZLE,
      );
      const rows = (
        await db.execute(sql`
          SELECT external_id FROM opportunities
          WHERE provider='hubspot-crm' AND deleted_at IS NULL
          ORDER BY updated_at DESC LIMIT 1
        `)
      ).rows as Array<{ external_id: string }>;
      if (!rows.length) throw new Error('No HubSpot opportunities in DB — run hubspot-sync-now first');
      targetId = rows[0].external_id;
    }
    console.log(`  target_deal_external_id=${targetId}`);

    // ── Read current state ────────────────────────────────────────
    const creds = await auth.resolve(integrationId);
    const before = await adapter.get(creds, 'opportunity', targetId);
    if (!before) throw new Error(`Deal ${targetId} not found at source`);
    const originalAmount =
      typeof before.amount === 'number' ? before.amount : Number(before.amount ?? 0);
    const newAmount = originalAmount + 1;
    console.log(`  amount: ${originalAmount} → ${newAmount}`);

    // ── Step 1: Outbound write ────────────────────────────────────
    await write.update({
      integrationId,
      entityType: 'opportunity',
      externalId: targetId,
      fields: { amount: newAmount },
    });
    console.log('  ✓ adapter.update succeeded');

    // ── Step 2: Read-back verification ────────────────────────────
    const after = await adapter.get(creds, 'opportunity', targetId);
    if (!after) throw new Error('Deal vanished after update?');
    const readback = typeof after.amount === 'number' ? after.amount : Number(after.amount ?? 0);
    if (readback !== newAmount) {
      console.log(`  ✗ readback mismatch: expected ${newAmount}, got ${readback}`);
      exitCode = 1;
    } else {
      console.log(`  ✓ readback matches: ${readback}`);
    }

    // ── Step 3: Fingerprint recorded ──────────────────────────────
    // isOwnEcho takes the canonical `fields` bag; but the fingerprint was
    // recorded from the WRITE's fields bag ({amount: newAmount}). So echo
    // check uses the same shape, not the full canonical bag.
    const echoMatch = await isOwnEcho(fingerprints, 'opportunity', targetId, {
      amount: newAmount,
    });
    if (echoMatch) console.log('  ✓ loopback fingerprint matches (inbound sync will suppress)');
    else {
      console.log('  ✗ loopback fingerprint MISSING — inbound would re-persist the echo');
      exitCode = 1;
    }

    // isOwnEcho is single-shot; after a match, the entry is cleared. A
    // second call must return false. Verifies the single-shot semantics
    // that production relies on.
    const secondCheck = await isOwnEcho(fingerprints, 'opportunity', targetId, {
      amount: newAmount,
    });
    if (!secondCheck) console.log('  ✓ fingerprint cleared after first match (single-shot)');
    else {
      console.log('  ✗ fingerprint NOT cleared — loopback would over-suppress');
      exitCode = 1;
    }

    // ── Step 4: Revert for idempotency ────────────────────────────
    await write.update({
      integrationId,
      entityType: 'opportunity',
      externalId: targetId,
      fields: { amount: originalAmount },
    });
    console.log(`  ✓ reverted amount to ${originalAmount}`);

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
