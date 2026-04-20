/**
 * HubSpot smoke test — Gate-1 proof that the extracted OAuth2RefreshStrategy
 * works unchanged for a second provider.
 *
 * Flow:
 *   1. Boot AppModule, resolve HubSpotAuthStrategy
 *   2. Discover the seeded hubspot-crm integration
 *   3. `resolve()` — should hit cache path (returns existing access token)
 *   4. Force-expire the integration (mark expires_at stale), `resolve()` again
 *      — should hit the refresh path, return new token
 *   5. Use the refreshed credentials to call HubSpot's token-info endpoint
 *      (self-identification; no portal data required) + list 5 Deals
 *   6. Print a structured report
 *
 * Run:
 *   bun scripts/hubspot-smoke.ts
 *
 * Expected outcome on a fresh-OAuth portal: step 3 returns cached token, step
 * 4 mints a new refreshed one, step 5 prints token info with hub_id matching
 * portal 343182496 + an empty deals page (sandbox hasn't been seeded yet).
 * That's success — Gate 1 doesn't require populated data.
 */
import 'reflect-metadata';
import { NestFactory } from '@nestjs/core';
import { eq } from 'drizzle-orm';
import { AppModule } from '../src/app.module';
import { DRIZZLE, type DrizzleDB } from '../src/shared/database/database.module';
import { HubSpotAuthStrategy } from '../src/modules/crm/auth/hubspot-auth.strategy';
import { HubSpotRestClient } from '../src/modules/crm/clients/hubspot-rest.client';
import { IntegrationRepository } from '../src/modules/integrations/integration.repository';
import { integrations } from '../src/modules/integrations/integration.entity';

async function main(): Promise<void> {
  const app = await NestFactory.createApplicationContext(AppModule, {
    logger: ['error', 'warn'],
  });
  try {
    const auth = app.get(HubSpotAuthStrategy);
    const repo = app.get(IntegrationRepository);
    const db = app.get<DrizzleDB>(DRIZZLE);

    console.log('\n[Gate-1 HubSpot smoke] discovering hubspot-crm integration...');
    const rows = await repo.list({ limit: 50 });
    const hub = rows
      .filter((r) => r.provider === 'hubspot-crm' && r.deletedAt === null)
      .sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime());
    if (hub.length === 0) {
      console.error(
        '  ✗ No hubspot-crm integration row. Complete the OAuth flow first:\n' +
        '    1. boot the backend  (bun src/main.ts)\n' +
        '    2. curl "http://localhost:9000/crm/oauth/hubspot/start?userId=<your-uuid>"\n' +
        '    3. open the returned 302 URL in Arc, click "Install app"\n' +
        '    4. verify by `SELECT id, provider FROM integrations WHERE provider=\'hubspot-crm\'`',
      );
      process.exit(1);
    }
    const integrationId = hub[0].id;
    console.log(`  ✓ integrationId=${integrationId}  portal=${hub[0].externalAccountId}`);

    // Step 1 — cache path (no refresh expected if expires_at > now + 5min)
    console.log('\n[1/3] resolve() without forceRefresh — expect cache hit if not stale...');
    const t0 = Date.now();
    const credsCached = await auth.resolve(integrationId);
    const ms0 = Date.now() - t0;
    console.log(`  access_token_prefix=${credsCached.accessToken.slice(0, 12)}...  (${ms0}ms)`);

    // Step 2 — force-expire then resolve, exercising the refresh path
    console.log('\n[2/3] force-expire integration, then resolve() — expect refresh path...');
    await db
      .update(integrations)
      .set({ expiresAt: new Date(Date.now() - 60_000) })
      .where(eq(integrations.id, integrationId));
    const t1 = Date.now();
    const credsRefreshed = await auth.resolve(integrationId);
    const ms1 = Date.now() - t1;
    const tokenChanged = credsRefreshed.accessToken !== credsCached.accessToken;
    console.log(
      `  access_token_prefix=${credsRefreshed.accessToken.slice(0, 12)}...  (${ms1}ms)`,
    );
    console.log(`  token_rotated=${tokenChanged ? 'yes' : 'no'}`);
    if (!tokenChanged) {
      console.warn(
        '  ⚠ Token did not change — force-expire may not have triggered refresh. ' +
        'Check expiresAt safety window (5 min) and provider response.',
      );
    }

    // Step 3 — use refreshed creds against real HubSpot endpoints
    console.log('\n[3/3] real API calls using refreshed credentials...');
    const client = new HubSpotRestClient({ credentials: credsRefreshed });

    const tokenInfo = await client.tokenInfo();
    console.log('  /oauth/v1/access-tokens/{token} →');
    console.log(`    hub_id=${tokenInfo.hub_id}  hub_domain=${tokenInfo.hub_domain}`);
    console.log(`    user=${tokenInfo.user}  app_id=${tokenInfo.app_id}`);
    console.log(`    scopes=${(tokenInfo.scopes ?? []).join(' ')}`);
    console.log(`    expires_in=${tokenInfo.expires_in}s`);

    const dealsPage = await client.listDeals(5);
    console.log(
      `  /crm/v3/objects/deals?limit=5 → ${dealsPage.results.length} deals` +
        (dealsPage.paging?.next?.after ? ` (more: after=${dealsPage.paging.next.after})` : ''),
    );
    for (const d of dealsPage.results) {
      const name = (d.properties as Record<string, unknown>).dealname ?? '(unnamed)';
      const stage = (d.properties as Record<string, unknown>).dealstage ?? '(no stage)';
      const amount = (d.properties as Record<string, unknown>).amount ?? '(no amount)';
      console.log(`    ${d.id}  ${name}  stage=${stage}  amount=${amount}`);
    }

    console.log('\n[Gate-1 HubSpot smoke] ✓ pass — auth + API path work end-to-end.');
  } finally {
    await app.close();
  }
}

main().catch((err) => {
  console.error('\n[Gate-1 HubSpot smoke] ✗ fail:', err);
  process.exit(1);
});
