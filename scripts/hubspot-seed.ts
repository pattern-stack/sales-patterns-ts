/**
 * HubSpot Meridian seed — idempotent populate of the connected sandbox.
 *
 * Creates a realistic 4-pipeline shape:
 *   - Sales Pipeline   (HubSpot default, discovered)
 *   - Prospecting      (programmatic create if absent)
 *   - Renewals         (programmatic create if absent)
 *   - Partnerships     (programmatic create if absent)
 *
 * Plus: 3 custom properties (one per object type), 18 companies, 44 contacts,
 * 22 deals, and deal↔contact associations.
 *
 * Every create is guarded by a search-first check (by domain for companies,
 * by email for contacts, by name for deals) so rerunning the script is a
 * no-op on already-seeded state.
 *
 * Usage:
 *   bun scripts/hubspot-seed.ts                  — full seed
 *   bun scripts/hubspot-seed.ts --dry-run        — plan + count, no writes
 *   bun scripts/hubspot-seed.ts --only=sales     — just Sales pipeline deals
 *   bun scripts/hubspot-seed.ts --only=partnerships
 *
 * Env:
 *   SYNC_INTEGRATION_ID — hubspot-crm integration id; defaults to most
 *   recent non-deleted row.
 */
import 'reflect-metadata';
import { NestFactory } from '@nestjs/core';
import { AppModule } from '../src/app.module';
import { HubSpotAuthStrategy } from '../src/modules/crm/auth/hubspot-auth.strategy';
import {
  HubSpotRestClient,
  type CreatePipelineInput,
  type HubSpotPipeline,
  type HubSpotProperty,
} from '../src/modules/crm/clients/hubspot-rest.client';
import { IntegrationRepository } from '../src/modules/integrations/integration.repository';
import {
  CONTACTS,
  COMPANY_TIERS,
  CUSTOM_PROPERTIES,
  DEALS,
  DEAL_TO_CONTACT_ASSOCIATION_TYPE_ID,
  PIPELINES,
  PARTNERSHIP_COMPANIES,
  SALES_COMPANIES,
  STAGE_REMAP_TO_SALES,
  allSeededCompanies,
  meridianCompanyByName,
  partnerCompanyByName,
  type PipelineDef,
} from './meridian/seed-data';

interface SeedOptions {
  dryRun: boolean;
  only: 'all' | 'sales' | 'prospecting' | 'renewals' | 'partnerships';
}

/**
 * HubSpot search endpoints enforce a SECONDLY rate limit of 4 req/s. We run
 * sequentially with a small delay between operations to stay under that
 * without implementing a full token bucket — the seed is a one-shot, not
 * production code. 300ms ≈ 3 req/s, safely under the 4 ceiling.
 */
const SEARCH_DELAY_MS = 300;
const WRITE_DELAY_MS = 120; // writes get ~100/10s = 10/s; 120ms ≈ 8/s

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function parseArgs(): SeedOptions {
  const argv = process.argv.slice(2);
  const only = argv.find((a) => a.startsWith('--only='));
  const value = only?.slice('--only='.length) ?? 'all';
  if (!['all', 'sales', 'prospecting', 'renewals', 'partnerships'].includes(value)) {
    console.error(`--only must be one of all|sales|prospecting|renewals|partnerships`);
    process.exit(1);
  }
  return {
    dryRun: argv.includes('--dry-run'),
    only: value as SeedOptions['only'],
  };
}

// Deal counters — bump per mutation for a runtime report at the end.
const counts = {
  pipelinesCreated: 0,
  propertiesCreated: 0,
  companiesCreated: 0,
  companiesUpdated: 0,
  companiesSkipped: 0,
  contactsCreated: 0,
  contactsSkipped: 0,
  dealsCreated: 0,
  dealsSkipped: 0,
  associationsCreated: 0,
  associationsSkipped: 0,
};

async function resolveClient(): Promise<{
  client: HubSpotRestClient;
  close: () => Promise<void>;
}> {
  const app = await NestFactory.createApplicationContext(AppModule, {
    logger: ['error', 'warn'],
  });
  const auth = app.get(HubSpotAuthStrategy);
  const repo = app.get(IntegrationRepository);
  const rows = await repo.list({ limit: 50 });
  const hub = rows
    .filter((r) => r.provider === 'hubspot-crm' && r.deletedAt === null)
    .sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime());
  if (hub.length === 0) {
    await app.close();
    throw new Error(
      'No hubspot-crm integration row. Run the OAuth flow first: ' +
        '/crm/oauth/hubspot/start',
    );
  }
  const integrationId = process.env.SYNC_INTEGRATION_ID ?? hub[0].id;
  const creds = await auth.resolve(integrationId);
  const client = new HubSpotRestClient({ credentials: creds });
  return { client, close: () => app.close() };
}

// ────────────────────────────────────────────────────────────────
// Pipelines + stages
// ────────────────────────────────────────────────────────────────

/**
 * Resolve every pipeline definition into its live HubSpot ids (pipeline id +
 * per-stage id) so later deal creates can reference them.
 *
 * For `managed` pipelines (Sales default) — discover by label match.
 * For `custom` pipelines — create if absent, otherwise reuse.
 */
async function resolvePipelines(
  client: HubSpotRestClient,
  opts: SeedOptions,
): Promise<Map<string, { pipelineId: string; stages: Map<string, string> }>> {
  const { results: live } = await client.listPipelines('deals');
  const byLabel = new Map(live.map((p) => [p.label, p]));
  const out = new Map<string, { pipelineId: string; stages: Map<string, string> }>();

  for (let i = 0; i < PIPELINES.length; i++) {
    const def = PIPELINES[i];
    const existing = byLabel.get(def.label);

    if (existing) {
      out.set(def.key, makePipelineMapping(def, existing));
      console.log(`  pipeline="${def.label}" ✓ exists (id=${existing.id}, stages=${existing.stages.length})`);
      continue;
    }

    if (def.kind === 'managed') {
      throw new Error(
        `Managed pipeline "${def.label}" not found — HubSpot should ship this by default. Check portal state.`,
      );
    }

    if (opts.dryRun) {
      console.log(`  pipeline="${def.label}" ⊘ would create (custom, ${def.stages.length} stages)`);
      // Dry-run: invent a placeholder mapping so downstream code can plan
      out.set(def.key, {
        pipelineId: `dry-run-${def.key}`,
        stages: new Map(def.stages.map((s) => [s.key, `dry-run-${s.key}`])),
      });
      continue;
    }

    const payload: CreatePipelineInput = {
      label: def.label,
      displayOrder: i,
      stages: def.stages.map((s, j) => ({
        label: s.label,
        displayOrder: j,
        metadata: {
          isClosed: s.isClosed,
          probability: s.probability,
        },
      })),
    };
    const created = await client.createPipeline('deals', payload);
    counts.pipelinesCreated++;
    console.log(`  pipeline="${def.label}" ✓ created (id=${created.id}, ${created.stages.length} stages)`);
    out.set(def.key, makePipelineMapping(def, created));
  }
  return out;
}

function makePipelineMapping(
  def: PipelineDef,
  live: HubSpotPipeline,
): { pipelineId: string; stages: Map<string, string> } {
  const stageMap = new Map<string, string>();
  // HubSpot stores our stage "key" as its id in the default pipeline (appointmentscheduled etc.).
  // For custom pipelines, match by label since we don't control the generated id.
  for (const defStage of def.stages) {
    const liveStage =
      live.stages.find((s) => s.id === defStage.key) ??
      live.stages.find((s) => s.label === defStage.label);
    if (!liveStage) {
      throw new Error(
        `Stage "${defStage.label}" not found in pipeline "${def.label}"`,
      );
    }
    stageMap.set(defStage.key, liveStage.id);
  }
  return { pipelineId: live.id, stages: stageMap };
}

// ────────────────────────────────────────────────────────────────
// Custom properties
// ────────────────────────────────────────────────────────────────

async function ensureCustomProperties(client: HubSpotRestClient, opts: SeedOptions): Promise<void> {
  const byObject = new Map<'deals' | 'companies' | 'contacts', Set<string>>();
  for (const ot of ['deals', 'companies', 'contacts'] as const) {
    const { results } = await client.listProperties(ot);
    byObject.set(ot, new Set(results.map((p: HubSpotProperty) => p.name)));
  }

  for (const def of CUSTOM_PROPERTIES) {
    const existing = byObject.get(def.objectType)?.has(def.name);
    if (existing) {
      console.log(`  property "${def.objectType}.${def.name}" ✓ exists`);
      continue;
    }
    if (opts.dryRun) {
      console.log(`  property "${def.objectType}.${def.name}" ⊘ would create (${def.type}/${def.fieldType})`);
      continue;
    }
    await client.createProperty(def.objectType, {
      name: def.name,
      label: def.label,
      type: def.type,
      fieldType: def.fieldType,
      groupName: def.groupName,
      description: def.description,
      options: def.options,
    });
    counts.propertiesCreated++;
    console.log(`  property "${def.objectType}.${def.name}" ✓ created`);
  }
}

// ────────────────────────────────────────────────────────────────
// Companies — upsert by domain
// ────────────────────────────────────────────────────────────────

function domainFromWebsite(website: string): string {
  return website.replace(/^https?:\/\//, '').replace(/^www\./, '').replace(/\/.*$/, '');
}

async function upsertCompanies(
  client: HubSpotRestClient,
  opts: SeedOptions,
): Promise<Map<string, string>> {
  const out = new Map<string, string>(); // companyName → hubspot id
  const companies = allSeededCompanies();

  for (const c of companies) {
    const domain = domainFromWebsite(c.website);
    const tier = COMPANY_TIERS[c.name];
    const props: Record<string, string> = {
      name: c.name,
      domain,
      industry: mapIndustry(c.industry),
      city: c.city,
      state: c.state,
      description: c.description,
    };
    if (tier) props.meridian_tier = tier;

    await sleep(SEARCH_DELAY_MS);
    const { results } = await client.searchCompaniesByDomain(domain);
    if (results.length > 0) {
      const existing = results[0];
      out.set(c.name, existing.id);
      if (opts.dryRun) {
        console.log(`  company "${c.name}" ✓ exists (${existing.id}) — would update tier=${tier ?? '—'}`);
      } else if (tier) {
        await client.updateCompany(existing.id, { meridian_tier: tier });
        counts.companiesUpdated++;
        console.log(`  company "${c.name}" ↺ tier=${tier}`);
      } else {
        counts.companiesSkipped++;
        console.log(`  company "${c.name}" ✓ exists`);
      }
      continue;
    }

    if (opts.dryRun) {
      console.log(`  company "${c.name}" ⊘ would create (domain=${domain}, tier=${tier ?? '—'})`);
      out.set(c.name, `dry-run-company-${c.name}`);
      continue;
    }

    await sleep(WRITE_DELAY_MS);
    const created = await client.createCompany({ properties: props });
    counts.companiesCreated++;
    out.set(c.name, created.id);
    console.log(`  company "${c.name}" ✓ created (${created.id})`);
  }
  return out;
}

/** Normalize Meridian "Technology" → HubSpot's allowed "Computer Software" picklist value. */
function mapIndustry(input: string): string {
  if (input === 'Technology') return 'COMPUTER_SOFTWARE';
  if (input === 'Financial Services') return 'FINANCIAL_SERVICES';
  return input;
}

// ────────────────────────────────────────────────────────────────
// Contacts — upsert by email
// ────────────────────────────────────────────────────────────────

async function upsertContacts(
  client: HubSpotRestClient,
  companyIds: Map<string, string>,
  opts: SeedOptions,
): Promise<Map<string, string>> {
  const out = new Map<string, string>(); // email → hubspot id

  for (const c of CONTACTS) {
    await sleep(SEARCH_DELAY_MS);
    const { results } = await client.searchContactsByEmail(c.email);
    if (results.length > 0) {
      out.set(c.email, results[0].id);
      counts.contactsSkipped++;
      continue;
    }
    const props: Record<string, string> = {
      firstname: c.firstName,
      lastname: c.lastName,
      email: c.email,
      jobtitle: c.jobTitle,
    };
    if (c.engagementSource) props.engagement_source = c.engagementSource;
    const companyId = companyIds.get(c.companyName);
    if (companyId && !companyId.startsWith('dry-run-')) {
      props.company = c.companyName;
    }

    if (opts.dryRun) {
      console.log(`  contact "${c.email}" ⊘ would create`);
      out.set(c.email, `dry-run-contact-${c.email}`);
      continue;
    }

    await sleep(WRITE_DELAY_MS);
    const created = await client.createContact({ properties: props });
    counts.contactsCreated++;
    out.set(c.email, created.id);
  }
  return out;
}

// ────────────────────────────────────────────────────────────────
// Deals — upsert by name
// ────────────────────────────────────────────────────────────────

async function upsertDeals(
  client: HubSpotRestClient,
  pipelineMap: Map<string, { pipelineId: string; stages: Map<string, string> }>,
  companyIds: Map<string, string>,
  contactIds: Map<string, string>,
  opts: SeedOptions,
): Promise<void> {
  const filtered = opts.only === 'all' ? DEALS : DEALS.filter((d) => d.pipelineKey === opts.only);
  // Everything lands in Sales Pipeline on free-tier portals. The deal's
  // original pipelineKey becomes a `deal_category` custom-property value so
  // we preserve the semantic split (sales/prospecting/renewals/partnerships)
  // inside the single-pipeline reality.
  const salesMapping = pipelineMap.get('sales');
  if (!salesMapping) {
    throw new Error('Sales Pipeline mapping missing — expected the managed default to be discovered');
  }
  for (const d of filtered) {
    const remappedStage = STAGE_REMAP_TO_SALES[d.pipelineKey]?.[d.stageKey];
    if (!remappedStage) {
      console.warn(`  deal "${d.name}" ⚠ skipped (no stage remap for ${d.pipelineKey}/${d.stageKey})`);
      continue;
    }
    const stageId = salesMapping.stages.get(remappedStage);
    if (!stageId) {
      console.warn(`  deal "${d.name}" ⚠ skipped (remapped stage "${remappedStage}" not found in Sales Pipeline)`);
      continue;
    }
    const mapping = salesMapping;

    await sleep(SEARCH_DELAY_MS);
    const { results } = await client.searchDealsByName(d.name);
    if (results.length > 0) {
      counts.dealsSkipped++;
      await associateDealContacts(client, results[0].id, d.contactEmails, contactIds, opts);
      continue;
    }

    const props: Record<string, string | number> = {
      dealname: d.name,
      pipeline: mapping.pipelineId,
      dealstage: stageId,
      closedate: d.closeDate,
      deal_category: d.pipelineKey, // sales/prospecting/renewals/partnerships
    };
    if (d.amount !== undefined) props.amount = d.amount;
    if (d.customArr !== undefined) props.meridian_custom_arr = d.customArr;

    if (opts.dryRun) {
      console.log(`  deal "${d.name}" ⊘ would create (pipeline=${d.pipelineKey}, stage=${d.stageKey}, amount=${d.amount ?? '—'})`);
      continue;
    }

    await sleep(WRITE_DELAY_MS);
    const created = await client.createDeal({ properties: props });
    counts.dealsCreated++;
    console.log(`  deal "${d.name}" ✓ created (${created.id})`);

    // Associate created company
    const companyId = companyIds.get(d.companyName);
    if (companyId && !companyId.startsWith('dry-run-')) {
      // HubSpot's default deal↔company association type is 5 (companyId ≠ deal_to_contact 3)
      await client.associate('deal', created.id, 'company', companyId, 5);
      counts.associationsCreated++;
    }

    await associateDealContacts(client, created.id, d.contactEmails, contactIds, opts);
  }
}

async function associateDealContacts(
  client: HubSpotRestClient,
  dealId: string,
  emails: string[],
  contactIds: Map<string, string>,
  opts: SeedOptions,
): Promise<void> {
  for (const email of emails) {
    const contactId = contactIds.get(email);
    if (!contactId || contactId.startsWith('dry-run-')) continue;
    if (opts.dryRun) {
      counts.associationsSkipped++;
      continue;
    }
    try {
      await client.associate(
        'deal',
        dealId,
        'contact',
        contactId,
        DEAL_TO_CONTACT_ASSOCIATION_TYPE_ID,
      );
      counts.associationsCreated++;
    } catch {
      // HubSpot returns an error if the association already exists; treat as idempotent
      counts.associationsSkipped++;
    }
  }
}

// ────────────────────────────────────────────────────────────────
// Main
// ────────────────────────────────────────────────────────────────

async function main(): Promise<void> {
  const opts = parseArgs();
  console.log(
    `\n[hubspot-seed] dry_run=${opts.dryRun}  only=${opts.only}\n` +
      `Target: 4 pipelines, ${CUSTOM_PROPERTIES.length} custom props, ` +
      `${allSeededCompanies().length} companies, ${CONTACTS.length} contacts, ${DEALS.length} deals\n`,
  );

  const { client, close } = await resolveClient();
  try {
    console.log('[1/5] Ensuring pipelines…');
    const pipelineMap = await resolvePipelines(client, opts);

    console.log('\n[2/5] Ensuring custom properties…');
    await ensureCustomProperties(client, opts);

    console.log('\n[3/5] Upserting companies…');
    const companyIds = await upsertCompanies(client, opts);

    console.log('\n[4/5] Upserting contacts…');
    const contactIds = await upsertContacts(client, companyIds, opts);
    console.log(`  contacts: +${counts.contactsCreated} created, ${counts.contactsSkipped} already present`);

    console.log('\n[5/5] Upserting deals + associations…');
    await upsertDeals(client, pipelineMap, companyIds, contactIds, opts);

    console.log('\n[hubspot-seed] report:');
    console.log(`  pipelines created:  ${counts.pipelinesCreated}`);
    console.log(`  properties created: ${counts.propertiesCreated}`);
    console.log(`  companies:          +${counts.companiesCreated} new, ↺${counts.companiesUpdated} updated, ${counts.companiesSkipped} unchanged`);
    console.log(`  contacts:           +${counts.contactsCreated} new, ${counts.contactsSkipped} already present`);
    console.log(`  deals:              +${counts.dealsCreated} new, ${counts.dealsSkipped} already present`);
    console.log(`  associations:       +${counts.associationsCreated} new, ${counts.associationsSkipped} skipped`);
    if (opts.dryRun) console.log('\n  ** dry-run — no writes performed **\n');
  } finally {
    await close();
  }
}

main().catch((err) => {
  console.error('\n[hubspot-seed] ✗ failed:', err);
  process.exit(1);
});
