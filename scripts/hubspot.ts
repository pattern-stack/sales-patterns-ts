/**
 * HubSpot CLI — run queries + writes against the connected HubSpot sandbox
 * using the app's existing auth path (HubSpotAuthStrategy + encrypted
 * integration row).
 *
 * Mirrors `scripts/sfdc.ts` for HubSpot. Boots AppModule → resolves
 * `HubSpotAuthStrategy` → uses it to construct a one-shot `HubSpotRestClient`.
 * Everything prints JSON to stdout; errors go to stderr with a non-zero exit.
 *
 * Usage:
 *   bun scripts/hubspot.ts token-info
 *   bun scripts/hubspot.ts list-deals [--limit=10] [--after=<cursor>] [--properties=dealname,amount,dealstage]
 *   bun scripts/hubspot.ts list-companies [--limit=10]
 *   bun scripts/hubspot.ts list-contacts [--limit=10]
 *
 * Env:
 *   SYNC_INTEGRATION_ID — defaults to the HubSpot integration id discovered
 *     via SELECT id FROM integrations WHERE provider='hubspot-crm'.
 *     If multiple exist, pick the most recent non-deleted row.
 */
import 'reflect-metadata';
import { NestFactory } from '@nestjs/core';
import { AppModule } from '../src/app.module';
import { HubSpotAuthStrategy } from '../src/modules/crm/auth/hubspot-auth.strategy';
import { HubSpotRestClient } from '../src/modules/crm/clients/hubspot-rest.client';
import { IntegrationRepository } from '../src/modules/integrations/integration.repository';

function usage(exitCode = 1): never {
  console.error(
    `Usage:
  bun scripts/hubspot.ts token-info
  bun scripts/hubspot.ts list-deals [--limit=N] [--after=X] [--properties=a,b,c]
  bun scripts/hubspot.ts list-companies [--limit=N] [--after=X] [--properties=a,b,c]
  bun scripts/hubspot.ts list-contacts [--limit=N] [--after=X] [--properties=a,b,c]`,
  );
  process.exit(exitCode);
}

function parseFlag(argv: string[], key: string): string | undefined {
  const prefix = `--${key}=`;
  const flag = argv.find((a) => a.startsWith(prefix));
  return flag?.slice(prefix.length);
}

function parseFlagInt(argv: string[], key: string, fallback: number): number {
  const raw = parseFlag(argv, key);
  if (raw === undefined) return fallback;
  const n = Number(raw);
  if (!Number.isFinite(n) || n <= 0) return fallback;
  return Math.floor(n);
}

function parseFlagList(argv: string[], key: string): string[] | undefined {
  const raw = parseFlag(argv, key);
  if (!raw) return undefined;
  return raw.split(',').map((s) => s.trim()).filter(Boolean);
}

async function resolveIntegrationId(app: Awaited<ReturnType<typeof NestFactory.createApplicationContext>>): Promise<string> {
  if (process.env.SYNC_INTEGRATION_ID) return process.env.SYNC_INTEGRATION_ID;
  const repo = app.get(IntegrationRepository);
  const rows = await repo.list({ limit: 50 });
  const hub = rows
    .filter((r) => r.provider === 'hubspot-crm' && r.deletedAt === null)
    .sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime());
  if (hub.length === 0) {
    throw new Error(
      'No hubspot-crm integration found. Run the OAuth flow first: ' +
      'curl -v "http://localhost:9000/crm/oauth/hubspot/start?userId=<uuid>"',
    );
  }
  return hub[0].id;
}

async function restClient(): Promise<{
  client: HubSpotRestClient;
  integrationId: string;
  close: () => Promise<void>;
}> {
  const app = await NestFactory.createApplicationContext(AppModule, {
    logger: ['error', 'warn'],
  });
  const auth = app.get(HubSpotAuthStrategy);
  const integrationId = await resolveIntegrationId(app);
  const creds = await auth.resolve(integrationId);
  const client = new HubSpotRestClient({ credentials: creds });
  return { client, integrationId, close: () => app.close() };
}

async function runTokenInfo(): Promise<void> {
  const { client, close } = await restClient();
  try {
    const info = await client.tokenInfo();
    console.log(JSON.stringify(info, null, 2));
  } finally {
    await close();
  }
}

async function runListDeals(argv: string[]): Promise<void> {
  const limit = parseFlagInt(argv, 'limit', 10);
  const after = parseFlag(argv, 'after');
  const properties = parseFlagList(argv, 'properties');
  const { client, close } = await restClient();
  try {
    const page = await client.listDeals(limit, after, properties);
    console.log(JSON.stringify(page, null, 2));
  } finally {
    await close();
  }
}

async function runListCompanies(argv: string[]): Promise<void> {
  const limit = parseFlagInt(argv, 'limit', 10);
  const after = parseFlag(argv, 'after');
  const properties = parseFlagList(argv, 'properties');
  const { client, close } = await restClient();
  try {
    const page = await client.listCompanies(limit, after, properties);
    console.log(JSON.stringify(page, null, 2));
  } finally {
    await close();
  }
}

async function runListContacts(argv: string[]): Promise<void> {
  const limit = parseFlagInt(argv, 'limit', 10);
  const after = parseFlag(argv, 'after');
  const properties = parseFlagList(argv, 'properties');
  const { client, close } = await restClient();
  try {
    const page = await client.listContacts(limit, after, properties);
    console.log(JSON.stringify(page, null, 2));
  } finally {
    await close();
  }
}

async function main(): Promise<void> {
  const [cmd, ...rest] = process.argv.slice(2);
  if (!cmd) usage();

  switch (cmd) {
    case 'token-info':
      await runTokenInfo();
      return;
    case 'list-deals':
      await runListDeals(rest);
      return;
    case 'list-companies':
      await runListCompanies(rest);
      return;
    case 'list-contacts':
      await runListContacts(rest);
      return;
    default:
      usage();
  }
}

main().catch((err) => {
  console.error(err instanceof Error ? err.message : err);
  process.exit(1);
});
