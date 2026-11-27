/**
 * OpenAPI smoke test — programmatic verification of /docs-json schema population.
 *
 * Follows the OPENAPI-4 two-pass document build pattern:
 *   1. NestFactory.create(TestAppModule) — slim module without CRM sync
 *      (issue #23 pre-existing DI error blocks full AppModule boot).
 *      No app.listen() so no socket opens; pg.Pool does NOT connect
 *      until a query runs.
 *   2. registry.build({ ... }) → component schemas (Zod DTOs registered at onModuleInit)
 *   3. SwaggerModule.createDocument(...) → paths (from @Api* controller decorators)
 *   4. Merge and assert populated schemas.
 *
 * Usage: bun scripts/openapi-smoke.ts
 *
 * Expected: exits 0 with a summary of registered schemas.
 * Fail: exits 1 if any required schema is missing.
 */

import 'reflect-metadata';
import { Module, Global } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import { DocumentBuilder, SwaggerModule } from '@nestjs/swagger';
import { DatabaseModule } from '../src/shared/database/database.module';
import { CryptoModule } from '../src/shared/crypto/crypto.module';
import { GENERATED_MODULES } from '../src/generated/modules';
import { OPENAPI_REGISTRY, OpenApiRegistry } from '../src/shared/openapi';

/**
 * Slim test app — same GENERATED_MODULES as AppModule but without CrmModule /
 * CrmSyncModule which trigger the pre-existing #23 PipelineRepository DI error.
 * OpenApiModule is included (needed for OPENAPI_REGISTRY injection into entity modules).
 */
@Global()
@Module({
  providers: [{ provide: OPENAPI_REGISTRY, useValue: new OpenApiRegistry() }],
  exports: [OPENAPI_REGISTRY],
})
class OpenApiModule {}

@Module({
  imports: [
    DatabaseModule,
    CryptoModule,
    OpenApiModule,
    ...GENERATED_MODULES,
  ],
})
class TestAppModule {}

const REQUIRED_SCHEMAS = [
  'CreateOpportunityDto',
  'UpdateOpportunityDto',
  'OpportunityOutputDto',
  'CreateAccountDto',
  'UpdateAccountDto',
  'AccountOutputDto',
  'CreateContactDto',
  'UpdateContactDto',
  'ContactOutputDto',
  'ErrorResponseDto',
];

async function main(): Promise<void> {
  console.log('[openapi-smoke] Booting TestAppModule (no listen, no CRM sync)...');

  // TOKEN_ENCRYPTION_KEY needed by EnvEncryptionKey in CryptoModule
  if (!process.env.TOKEN_ENCRYPTION_KEY) {
    // Use a dummy key for smoke testing
    process.env.TOKEN_ENCRYPTION_KEY = Buffer.from('a'.repeat(32)).toString('base64');
  }

  const app = await NestFactory.create(TestAppModule, { logger: false });
  await app.init();

  const registry = app.get<OpenApiRegistry>(OPENAPI_REGISTRY);
  const registryDocument = await registry.build({
    title: 'Sales Patterns',
    version: '0.1.0',
    description: 'CRM domain API — account, contact, opportunity + EAV.',
  });

  const docBuilder = new DocumentBuilder()
    .setTitle('Sales Patterns')
    .setVersion('0.1.0')
    .addBearerAuth()
    .build();
  const nestDocument = SwaggerModule.createDocument(app, docBuilder);

  // Merge registry schemas into nest document
  const mergedDocument = {
    ...nestDocument,
    components: {
      ...nestDocument.components,
      schemas: {
        ...(nestDocument.components?.schemas ?? {}),
        ...registryDocument.components.schemas,
      },
    },
  };

  const schemas = Object.keys(mergedDocument.components?.schemas ?? {});
  const paths = Object.keys(mergedDocument.paths ?? {});

  console.log(`\n[openapi-smoke] Document summary:`);
  console.log(`  paths:   ${paths.length}`);
  console.log(`  schemas: ${schemas.length}`);
  console.log(`\n[openapi-smoke] Registered schemas:`);
  for (const name of schemas.sort()) {
    console.log(`  - ${name}`);
  }

  // Assert required schemas are present
  const missing = REQUIRED_SCHEMAS.filter((s) => !schemas.includes(s));
  if (missing.length > 0) {
    console.error(`\n[openapi-smoke] FAIL — missing required schemas:`);
    for (const s of missing) console.error(`  - ${s}`);
    await app.close();
    process.exit(1);
  }

  console.log(`\n[openapi-smoke] PASS — all ${REQUIRED_SCHEMAS.length} required schemas present`);
  await app.close();
  process.exit(0);
}

main().catch((err) => {
  console.error('[openapi-smoke] FAIL — exception:', err);
  process.exit(1);
});
