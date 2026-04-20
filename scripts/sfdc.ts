/**
 * SFDC CLI — run arbitrary queries, describes, and writes against the
 * connected Salesforce sandbox using the app's existing auth path.
 *
 * Boots AppModule → resolves CRM_AUTH_STRATEGY + integration credentials
 * → constructs a one-shot SalesforceRestClient. Everything prints JSON to
 * stdout; errors go to stderr with a non-zero exit.
 *
 * Usage:
 *   bun scripts/sfdc.ts query "SELECT Id, Name FROM Account LIMIT 3"
 *   bun scripts/sfdc.ts describe Opportunity
 *   bun scripts/sfdc.ts describe-global
 *   bun scripts/sfdc.ts get Opportunity <id> [--fields=Name,StageName]
 *   bun scripts/sfdc.ts update Opportunity <id> '{"Amount": 50000}'
 *   bun scripts/sfdc.ts create Opportunity '{"Name": "Test", "StageName": "Prospecting", "CloseDate": "2026-12-31"}'
 *   bun scripts/sfdc.ts delete Opportunity <id>
 *
 * Env:
 *   SYNC_INTEGRATION_ID — defaults to the seeded smoke integration
 */
import 'reflect-metadata';
import { NestFactory } from '@nestjs/core';
import { AppModule } from '../src/app.module';
import { CRM_AUTH_STRATEGY } from '../src/modules/crm/wiring/constants';
import type { IAuthStrategy } from '../src/modules/crm/ports/crm.port';
import { SalesforceRestClient } from '../src/modules/crm/clients/salesforce-rest.client';

const INTEGRATION_ID =
  process.env.SYNC_INTEGRATION_ID ?? '300937f6-39cd-4120-8f91-b8ef27e8c483';

function usage(exitCode = 1): never {
  console.error(
    `Usage:
  bun scripts/sfdc.ts query <SOQL>
  bun scripts/sfdc.ts describe <Object>
  bun scripts/sfdc.ts describe-global
  bun scripts/sfdc.ts get <Object> <Id> [--fields=a,b,c]
  bun scripts/sfdc.ts create <Object> <JSON>
  bun scripts/sfdc.ts update <Object> <Id> <JSON>
  bun scripts/sfdc.ts delete <Object> <Id>`,
  );
  process.exit(exitCode);
}

function parseFields(argv: string[]): string[] | undefined {
  const flag = argv.find((a) => a.startsWith('--fields='));
  if (!flag) return undefined;
  return flag
    .slice('--fields='.length)
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean);
}

async function restClient(): Promise<{
  client: SalesforceRestClient;
  close: () => Promise<void>;
}> {
  const app = await NestFactory.createApplicationContext(AppModule, {
    logger: ['error', 'warn'],
  });
  const auth = app.get<IAuthStrategy>(CRM_AUTH_STRATEGY);
  const creds = await auth.resolve(INTEGRATION_ID);
  const instanceUrl =
    typeof creds.instanceUrl === 'string' ? creds.instanceUrl : null;
  if (!instanceUrl) {
    await app.close();
    throw new Error('Credentials missing instanceUrl — is the integration seeded?');
  }
  const apiVersion =
    typeof creds.apiVersion === 'string' ? creds.apiVersion : undefined;
  const client = new SalesforceRestClient({
    credentials: {
      accessToken: creds.accessToken,
      instanceUrl,
      apiVersion,
    },
  });
  return { client, close: () => app.close() };
}

async function runQuery(soql: string): Promise<void> {
  const { client, close } = await restClient();
  try {
    const out: unknown[] = [];
    for await (const batch of client.query(soql)) {
      for (const r of batch) out.push(r);
    }
    console.log(JSON.stringify({ count: out.length, records: out }, null, 2));
  } finally {
    await close();
  }
}

async function runDescribe(object: string): Promise<void> {
  const { client, close } = await restClient();
  try {
    const d = await client.describe(object);
    // Trim — full describe is ~500KB. Emit just the fields consumers usually need.
    const slim = {
      name: d.name,
      label: d.label,
      custom: d.custom,
      recordTypeInfos: (d.recordTypeInfos ?? []).map((rt) => ({
        recordTypeId: rt.recordTypeId,
        name: rt.name,
        available: rt.available,
      })),
      fields: (d.fields ?? []).map((f) => ({
        name: f.name,
        label: f.label,
        type: f.type,
        custom: f.custom,
        nillable: f.nillable,
        picklistValues: f.type === 'picklist' || f.type === 'multipicklist'
          ? (f.picklistValues ?? []).map((p) => p.value)
          : undefined,
      })),
    };
    console.log(JSON.stringify(slim, null, 2));
  } finally {
    await close();
  }
}

async function runDescribeGlobal(): Promise<void> {
  const { client, close } = await restClient();
  try {
    const d = await client.describeGlobal();
    const slim = (d.sobjects ?? []).map((s) => ({
      name: s.name,
      label: s.label,
      custom: s.custom,
      queryable: s.queryable,
      updateable: s.updateable,
    }));
    console.log(JSON.stringify({ count: slim.length, sobjects: slim }, null, 2));
  } finally {
    await close();
  }
}

async function runGet(object: string, id: string, fields: string[] | undefined): Promise<void> {
  const { client, close } = await restClient();
  try {
    const row = await client.retrieve(object, id, fields);
    console.log(JSON.stringify(row, null, 2));
  } finally {
    await close();
  }
}

async function runCreate(object: string, json: string): Promise<void> {
  const { client, close } = await restClient();
  try {
    const fields = JSON.parse(json) as Record<string, unknown>;
    const result = await client.create(object, fields);
    console.log(JSON.stringify(result, null, 2));
  } finally {
    await close();
  }
}

async function runUpdate(object: string, id: string, json: string): Promise<void> {
  const { client, close } = await restClient();
  try {
    const fields = JSON.parse(json) as Record<string, unknown>;
    await client.update(object, id, fields);
    console.log(JSON.stringify({ updated: { object, id, fields } }, null, 2));
  } finally {
    await close();
  }
}

async function runDelete(object: string, id: string): Promise<void> {
  const { client, close } = await restClient();
  try {
    await client.delete(object, id);
    console.log(JSON.stringify({ deleted: { object, id } }, null, 2));
  } finally {
    await close();
  }
}

async function main(): Promise<void> {
  const [cmd, ...rest] = process.argv.slice(2);
  if (!cmd) usage();

  switch (cmd) {
    case 'query': {
      const soql = rest.join(' ');
      if (!soql) usage();
      await runQuery(soql);
      return;
    }
    case 'describe': {
      const [object] = rest;
      if (!object) usage();
      await runDescribe(object);
      return;
    }
    case 'describe-global': {
      await runDescribeGlobal();
      return;
    }
    case 'get': {
      const [object, id] = rest;
      if (!object || !id) usage();
      await runGet(object, id, parseFields(rest));
      return;
    }
    case 'create': {
      const [object, json] = rest;
      if (!object || !json) usage();
      await runCreate(object, json);
      return;
    }
    case 'update': {
      const [object, id, json] = rest;
      if (!object || !id || !json) usage();
      await runUpdate(object, id, json);
      return;
    }
    case 'delete': {
      const [object, id] = rest;
      if (!object || !id) usage();
      await runDelete(object, id);
      return;
    }
    default:
      usage();
  }
}

main().catch((err) => {
  console.error(err instanceof Error ? err.message : err);
  process.exit(1);
});
