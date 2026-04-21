/**
 * HubSpot seeded-data wipe — removes the Meridian dataset from the
 * connected sandbox, leaving the portal in a clean state for re-seeding.
 *
 * Deletes (in order):
 *   1. All deals whose name matches a DEALS[].name                 (archive)
 *   2. All contacts whose email matches a CONTACTS[].email         (soft-archive or GDPR-delete)
 *
 * **Contacts (default soft-archive):** Standard dev workflow. Contacts are
 * soft-archived (reversible within ~90 days via `?archived=true`). This is
 * the normal, safe approach for clearing dev data.
 *
 * **Contacts with `--gdpr` (permanent delete):** GDPR-delete is PERMANENT and
 * IRREVERSIBLE. It purges the identity and removes the contact from all
 * associated records. Reserved for real-PII cleanup (e.g., the 2026-04-20
 * Meridian wipe that had real executive names). Subsequent fictional data
 * wipes do NOT need `--gdpr`.
 *
 * Deals always use archive (soft-delete) — no PII in deal names, 90-day
 * recovery window is fine.
 *
 * Companies are intentionally NOT wiped — real public entities, not PII,
 * and we plan to re-seed against the same domains.
 *
 * Idempotent: each lookup is search-first, act-if-found. Missing records
 * are silently skipped.
 *
 * Usage:
 *   bun scripts/hubspot-wipe-seeded.ts                  — full wipe (soft-archive)
 *   bun scripts/hubspot-wipe-seeded.ts --dry-run        — count only
 *   bun scripts/hubspot-wipe-seeded.ts --gdpr           — GDPR-delete contacts (permanent)
 *
 * Env:
 *   SYNC_INTEGRATION_ID — defaults to most recent hubspot-crm integration
 */
import 'reflect-metadata';
import { NestFactory } from '@nestjs/core';
import { AppModule } from '../src/app.module';
import { HubSpotAuthStrategy } from '../src/modules/crm/auth/hubspot-auth.strategy';
import { HubSpotRestClient } from '../src/modules/crm/clients/hubspot-rest.client';
import { IntegrationRepository } from '../src/modules/integrations/integration.repository';
import { CONTACTS, DEALS } from './meridian/seed-data';

const SEARCH_DELAY_MS = 300; // 4 req/s HubSpot search rate limit
const WRITE_DELAY_MS = 120;

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

interface Opts {
  dryRun: boolean;
  gdpr: boolean;
}

function parseArgs(): Opts {
  return {
    dryRun: process.argv.includes('--dry-run'),
    gdpr: process.argv.includes('--gdpr'),
  };
}

async function findDealIdByName(
  client: HubSpotRestClient,
  name: string,
): Promise<string | null> {
  const res = await client.searchDealsByName(name);
  await sleep(SEARCH_DELAY_MS);
  return res.results[0]?.id ?? null;
}

async function findContactIdByEmail(
  client: HubSpotRestClient,
  email: string,
): Promise<string | null> {
  const res = await client.searchContactsByEmail(email);
  await sleep(SEARCH_DELAY_MS);
  return res.results[0]?.id ?? null;
}

async function archiveDeal(client: HubSpotRestClient, id: string): Promise<void> {
  await (
    client as unknown as {
      request: (p: string, init: RequestInit) => Promise<unknown>;
    }
  ).request(`/crm/v3/objects/deals/${id}`, { method: 'DELETE' });
  await sleep(WRITE_DELAY_MS);
}

async function archiveContact(client: HubSpotRestClient, id: string): Promise<void> {
  await (
    client as unknown as {
      request: (p: string, init: RequestInit) => Promise<unknown>;
    }
  ).request(`/crm/v3/objects/contacts/${id}`, { method: 'DELETE' });
  await sleep(WRITE_DELAY_MS);
}

/**
 * GDPR-delete a contact. This is a PERMANENT, IRREVERSIBLE delete — unlike
 * the default `DELETE /crm/v3/objects/contacts/{id}` which is a soft archive
 * with ~90-day recoverability. GDPR-delete removes the contact from all
 * associated records and purges the identity from HubSpot's retention.
 *
 * Required for the Meridian wipe because our prior seed inserted real
 * executive names (since refictionalized). Soft-archived contacts would
 * leave those identities recoverable via `?archived=true`.
 *
 * Endpoint: POST /crm/v3/objects/contacts/gdpr-delete
 * Body:    { objectId: "<id>" }  or  { idProperty: "email", objectId: "<email>" }
 */
async function gdprDeleteContact(
  client: HubSpotRestClient,
  id: string,
): Promise<void> {
  await (
    client as unknown as {
      request: (p: string, init: RequestInit) => Promise<unknown>;
    }
  ).request('/crm/v3/objects/contacts/gdpr-delete', {
    method: 'POST',
    body: JSON.stringify({ objectId: id }),
  });
  await sleep(WRITE_DELAY_MS);
}

async function main() {
  const opts = parseArgs();
  const app = await NestFactory.createApplicationContext(AppModule, {
    logger: ['error', 'warn'],
  });
  let exitCode = 0;
  try {
    const USER_ID = process.env.SYNC_USER_ID ?? '11111111-1111-1111-1111-111111111111';
    const integrationRepo = app.get(IntegrationRepository);
    let integrationId = process.env.SYNC_INTEGRATION_ID;
    if (!integrationId) {
      const rows = await integrationRepo.findActiveByUser(USER_ID);
      const hs = rows.find((r) => r.provider === 'hubspot-crm');
      if (!hs) throw new Error(`No hubspot-crm integration for user ${USER_ID}`);
      integrationId = hs.id;
    }
    const mode = opts.gdpr ? 'gdpr-delete' : 'soft-archive';
    console.log(`\n[HubSpot wipe] integration=${integrationId} dryRun=${opts.dryRun} mode=${mode}`);

    const auth = app.get(HubSpotAuthStrategy);
    const creds = await auth.resolve(integrationId);
    const client = new HubSpotRestClient({ credentials: creds });

    // ── Step 1: wipe deals ────────────────────────────────────────
    console.log(`\n=== Deals (${DEALS.length} candidates) ===`);
    let dealsFound = 0;
    let dealsArchived = 0;
    for (const d of DEALS) {
      const id = await findDealIdByName(client, d.name);
      if (!id) continue;
      dealsFound++;
      if (opts.dryRun) {
        console.log(`  [dry] would archive deal: ${d.name} (${id})`);
      } else {
        await archiveDeal(client, id);
        dealsArchived++;
        console.log(`  archived: ${d.name}`);
      }
    }
    console.log(`  found=${dealsFound} archived=${dealsArchived}`);

    // ── Step 2: wipe contacts ─────────────────────────────────────
    console.log(`\n=== Contacts (${CONTACTS.length} candidates) ===`);
    let contactsFound = 0;
    let contactsRemoved = 0;
    for (const c of CONTACTS) {
      const id = await findContactIdByEmail(client, c.email);
      if (!id) continue;
      contactsFound++;
      if (opts.dryRun) {
        const action = opts.gdpr ? 'GDPR-delete' : 'soft-archive';
        console.log(`  [dry] would ${action} contact: ${c.email} (${id})`);
      } else {
        if (opts.gdpr) {
          await gdprDeleteContact(client, id);
          console.log(`  gdpr-deleted: ${c.email}`);
        } else {
          await archiveContact(client, id);
          console.log(`  archived: ${c.email}`);
        }
        contactsRemoved++;
      }
    }
    const contactLabel = opts.gdpr ? 'gdpr_deleted' : 'archived';
    console.log(`  found=${contactsFound} ${contactLabel}=${contactsRemoved}`);

    console.log('\n[OK]');
  } catch (e) {
    console.error('\n[FATAL]', e);
    exitCode = 1;
  } finally {
    await app.close();
  }
  process.exit(exitCode);
}

void main();
