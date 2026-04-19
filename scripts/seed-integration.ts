/**
 * One-shot seed: takes SFDC tokens from env (pulled from v1 DB by the caller)
 * and upserts the `integrations` row with encrypted tokens + the real
 * `salesforce-crm` provider slug so `SalesforceAuthStrategy` is selected by
 * the CrmModule factory.
 *
 * Run after exporting SF_ACCESS_TOKEN / SF_REFRESH_TOKEN / SF_INSTANCE_URL.
 * Phase 1 only — once OAuth-via-app is wired, this script becomes obsolete.
 */

import 'reflect-metadata';
import { NestFactory } from '@nestjs/core';
import { eq } from 'drizzle-orm';
import { AppModule } from '../src/app.module';
import { DRIZZLE, type DrizzleDB } from '../src/shared/database/database.module';
import { IntegrationService } from '../src/modules/integrations/integration.service';
import { integrations } from '../src/modules/integrations/integration.entity';

const USER_ID = process.env.SYNC_USER_ID ?? '11111111-1111-1111-1111-111111111111';
const ACCESS = process.env.SF_ACCESS_TOKEN ?? process.env.SALESFORCE_ACCESS_TOKEN;
const REFRESH = process.env.SF_REFRESH_TOKEN;
const INSTANCE = process.env.SF_INSTANCE_URL ?? process.env.SALESFORCE_INSTANCE_URL;
// Deliberately stale — proves the refresh path fires on the first sync attempt
const EXPIRES_AT = new Date(Date.now() - 60_000);

async function main() {
  if (!ACCESS || !REFRESH || !INSTANCE) {
    console.error('Missing env: SF_ACCESS_TOKEN, SF_REFRESH_TOKEN, SF_INSTANCE_URL');
    process.exit(1);
  }

  const app = await NestFactory.createApplicationContext(AppModule, {
    logger: ['error', 'warn'],
  });
  try {
    const svc = app.get(IntegrationService);
    const db = app.get<DrizzleDB>(DRIZZLE);
    const [encAccess, encRefresh] = await Promise.all([
      svc.encryptToken(ACCESS),
      svc.encryptToken(REFRESH),
    ]);

    const existing = await db.query.integrations.findFirst({
      where: (i, { and, eq }) => and(eq(i.userId, USER_ID), eq(i.provider, 'salesforce-crm')),
    });

    if (existing) {
      await db
        .update(integrations)
        .set({
          accessToken: encAccess,
          refreshToken: encRefresh,
          expiresAt: EXPIRES_AT,
          providerMetadata: { instanceUrl: INSTANCE },
          updatedAt: new Date(),
        })
        .where(eq(integrations.id, existing.id));
      console.log(`✓ updated integration ${existing.id} (provider=salesforce-crm, expires stale)`);
    } else {
      const [row] = await db
        .insert(integrations)
        .values({
          userId: USER_ID,
          provider: 'salesforce-crm',
          externalAccountId: null,
          accessToken: encAccess,
          refreshToken: encRefresh,
          expiresAt: EXPIRES_AT,
          providerMetadata: { instanceUrl: INSTANCE },
        })
        .returning();
      console.log(`✓ created integration ${row.id} (provider=salesforce-crm, expires stale)`);
    }

    // Clean up the legacy 'salesforce' row (if any) so there's one canonical integration
    await db
      .delete(integrations)
      .where(eq(integrations.provider, 'salesforce'));
  } finally {
    await app.close();
  }
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
