import 'reflect-metadata';
import { NestFactory } from '@nestjs/core';
import { sql } from 'drizzle-orm';
import { AppModule } from '../src/app.module';
import { DRIZZLE, type DrizzleDB } from '../src/shared/database/database.module';
import { SyncCrmEntitiesUseCase } from '../src/modules/crm/use-cases/sync-crm-entities.use-case';

const USER_ID = process.env.SYNC_USER_ID ?? '11111111-1111-1111-1111-111111111111';
const INTEGRATION_ID = process.env.SYNC_INTEGRATION_ID ?? 'stub-integration';
const PROVIDER = process.env.SYNC_PROVIDER ?? 'salesforce-crm';

type Row = Record<string, unknown>;

const IGNORE_FIELDS = new Set(['updated_at', 'created_at', 'provider_metadata']);

const TABLES = [
  { label: 'opportunity', table: 'opportunities', titleCol: 'name' },
  { label: 'account', table: 'accounts', titleCol: 'name' },
  { label: 'contact', table: 'contacts', titleCol: 'first_name' },
] as const;

async function snapshot(db: DrizzleDB, table: string): Promise<Map<string, Row>> {
  const result = await db.execute(
    sql.raw(`SELECT * FROM ${table} WHERE provider = '${PROVIDER}'`),
  );
  const list = (result as { rows?: Row[] }).rows ?? (result as unknown as Row[]);
  const map = new Map<string, Row>();
  for (const r of list) {
    const ext = r.external_id as string | null;
    if (ext) map.set(ext, r);
  }
  return map;
}

function diffRow(before: Row | undefined, after: Row): Record<string, { from: unknown; to: unknown }> {
  const diff: Record<string, { from: unknown; to: unknown }> = {};
  if (!before) return diff;
  for (const key of Object.keys(after)) {
    if (IGNORE_FIELDS.has(key)) continue;
    const a = after[key];
    const b = before[key];
    if (a instanceof Date || b instanceof Date) {
      if (String(a) !== String(b)) diff[key] = { from: b, to: a };
      continue;
    }
    if (JSON.stringify(a) !== JSON.stringify(b)) {
      diff[key] = { from: b, to: a };
    }
  }
  return diff;
}

function formatValue(v: unknown): string {
  if (v === null || v === undefined) return 'null';
  if (v instanceof Date) return v.toISOString();
  if (typeof v === 'string') return `"${v}"`;
  return JSON.stringify(v);
}

async function main() {
  const app = await NestFactory.createApplicationContext(AppModule, {
    logger: ['error', 'warn'],
  });
  try {
    const db = app.get<DrizzleDB>(DRIZZLE);

    console.log(`\n[phase 0 smoke] Sync for integration=${INTEGRATION_ID} provider=${PROVIDER}\n`);

    const before = new Map<string, Map<string, Row>>();
    for (const { label, table } of TABLES) {
      before.set(label, await snapshot(db, table));
    }

    const useCase = app.get(SyncCrmEntitiesUseCase);
    const result = await useCase.execute({
      integrationId: INTEGRATION_ID,
      userId: USER_ID,
      provider: PROVIDER,
    });

    const after = new Map<string, Map<string, Row>>();
    for (const { label, table } of TABLES) {
      after.set(label, await snapshot(db, table));
    }

    console.log('=== Upstream counts (adapter reported) ===');
    console.log(JSON.stringify(result.counts, null, 2));

    console.log('\n=== Local deltas (before → after) ===');
    let totalCreated = 0;
    let totalUpdated = 0;
    let totalNoChange = 0;

    for (const { label, titleCol } of TABLES) {
      const b = before.get(label)!;
      const a = after.get(label)!;

      const created: string[] = [];
      const updatedPairs: Array<{ ext: string; title: string; diff: Record<string, { from: unknown; to: unknown }> }> = [];
      let noChange = 0;

      for (const [ext, row] of a) {
        const prev = b.get(ext);
        if (!prev) {
          created.push(ext);
          continue;
        }
        const diff = diffRow(prev, row);
        if (Object.keys(diff).length === 0) {
          noChange += 1;
        } else {
          updatedPairs.push({ ext, title: String(row[titleCol] ?? ''), diff });
        }
      }

      totalCreated += created.length;
      totalUpdated += updatedPairs.length;
      totalNoChange += noChange;

      console.log(`\n${label}:  created=${created.length}  updated=${updatedPairs.length}  no_change=${noChange}`);

      if (created.length > 0 && created.length <= 10) {
        for (const ext of created) {
          const row = a.get(ext)!;
          console.log(`  + ${ext}  ${String(row[titleCol] ?? '')}`);
        }
      } else if (created.length > 10) {
        console.log(`  + (${created.length} new rows — first 3)`);
        for (const ext of created.slice(0, 3)) {
          const row = a.get(ext)!;
          console.log(`    ${ext}  ${String(row[titleCol] ?? '')}`);
        }
      }

      for (const { ext, title, diff } of updatedPairs) {
        console.log(`  ~ ${ext}  ${title}`);
        for (const [field, { from, to }] of Object.entries(diff)) {
          console.log(`      ${field}: ${formatValue(from)} → ${formatValue(to)}`);
        }
      }
    }

    console.log(`\nSummary: +${totalCreated} created   ~${totalUpdated} updated   =${totalNoChange} no_change`);
  } finally {
    await app.close();
  }
}

main().catch((err) => {
  console.error('Sync failed:', err);
  process.exit(1);
});
