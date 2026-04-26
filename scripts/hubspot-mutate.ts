/**
 * Pick a random hubspot-synced opportunity in the DB and PATCH its
 * `amount` to a new random value via HubSpotCrmAdapter.update(). Used
 * by the dev sync-loop to provoke real changes between sync runs.
 *
 *   bun scripts/hubspot-mutate.ts
 */
import 'reflect-metadata';
import { NestFactory } from '@nestjs/core';
import { sql } from 'drizzle-orm';
import { AppModule } from '../src/app.module';
import { HubSpotAuthStrategy } from '../src/integrations/adapters/crm/hubspot/auth/hubspot-auth.strategy';
import { HubSpotCrmAdapter } from '../src/integrations/adapters/crm/hubspot/hubspot-crm.adapter';
import { IntegrationRepository } from '../src/modules/integrations/integration.repository';
import { DRIZZLE } from '../src/shared/database/database.module';

const USER_ID =
  process.env['SYNC_USER_ID'] ?? '11111111-1111-1111-1111-111111111111';

async function main() {
  const app = await NestFactory.createApplicationContext(AppModule, {
    logger: ['error'],
  });
  try {
    const rows = await app
      .get(IntegrationRepository)
      .findActiveByUser(USER_ID);
    const hs = rows.find((r) => r.provider === 'hubspot-crm');
    if (!hs) throw new Error('no hubspot-crm integration');
    const auth = app.get(HubSpotAuthStrategy);
    const adapter = app.get(HubSpotCrmAdapter);
    const creds = await auth.resolve(hs.id);
    const db = app.get<{
      execute: (q: ReturnType<typeof sql>) => Promise<{ rows: unknown[] }>;
    }>(DRIZZLE);
    const oppRows = (
      await db.execute(sql`
        SELECT external_id, name FROM opportunities
        WHERE provider='hubspot-crm' AND deleted_at IS NULL
        ORDER BY random() LIMIT 1
      `)
    ).rows as Array<{ external_id: string; name: string }>;
    if (!oppRows.length)
      throw new Error('no opportunities — run sync first');
    const target = oppRows[0]!;
    const newAmount = String(Math.floor(Math.random() * 900_000) + 100_000);
    await adapter.update(creds, 'opportunity', target.external_id, {
      amount: newAmount,
    });
    console.log(
      JSON.stringify({
        external_id: target.external_id,
        name: target.name,
        new_amount: newAmount,
      }),
    );
  } finally {
    await app.close();
  }
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
