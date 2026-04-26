/**
 * Static-metadata test for CrmSyncModule's DI surface.
 *
 * Phase 2a (spec/2026-04-25-converge-crm-sync-on-subsystem.md) wires the
 * orchestration providers. A full `Test.createTestingModule` boot would
 * also have to wire JobsDomainModule + EventsModule + every codegen
 * entity module's deps — heavy and brittle for what we want to assert.
 *
 * Instead, this test reflects the @Module metadata directly and verifies
 * the provider list contains the new symbol-token bindings + the
 * orchestrator class. Catches structural regressions (provider deleted,
 * symbol renamed, factory binding lost) without booting the container.
 *
 * Live DI resolution is exercised by Phase 2b (`pts dev` + the smoke
 * recipe in docs/b8-smoke-recipe.md).
 */
import 'reflect-metadata';
import { describe, expect, it } from 'bun:test';

import {
  CrmAssociationPostPass,
  OPPORTUNITY_CONTACT_ASSOCIATION_SYNC_PORT,
} from '../orchestration/crm-association-post-pass';
import {
  ACCOUNT_SINK,
  CONTACT_SINK,
  CrmSyncOrchestrator,
  HUBSPOT_POLL_ACCOUNT_CHANGE_SOURCE,
  HUBSPOT_POLL_CONTACT_CHANGE_SOURCE,
  HUBSPOT_POLL_OPPORTUNITY_CHANGE_SOURCE,
  OPPORTUNITY_SINK,
} from '../orchestration/crm-sync.orchestrator';
import { CrmSubscriptionSeeder } from '../orchestration/crm-subscription-seeder';
import { AccountSink } from '../sinks/account.sink';
import { ContactSink } from '../sinks/contact.sink';
import { OpportunitySink } from '../sinks/opportunity.sink';
import { CrmSyncJob } from '../../jobs/crm-sync.job';
import { CrmSyncFactory } from '../../use-cases/crm-sync.factory';
import { CrmSyncModule } from '../crm-sync.module';
import { HubSpotOpportunityPollFetchFactory } from '../change-sources/hubspot-opportunity-poll-fetch';
import {
  OPPORTUNITY_SYNC_ADAPTER,
  OPPORTUNITY_SYNC_LOOPBACK_STORE,
  SALESFORCE_OPPORTUNITY_SYNC_ADAPTER,
  SALESFORCE_OPPORTUNITY_SYNC_LOOPBACK_STORE,
  OpportunitySyncSourceModule,
} from '../change-sources/opportunity-sync-source.module';
import {
  AccountSyncSourceModule,
  HUBSPOT_ACCOUNT_SYNC_ADAPTER,
  HUBSPOT_ACCOUNT_SYNC_LOOPBACK_STORE,
  SALESFORCE_ACCOUNT_SYNC_ADAPTER,
  SALESFORCE_ACCOUNT_SYNC_LOOPBACK_STORE,
} from '../change-sources/account-sync-source.module';
import {
  ContactSyncSourceModule,
  HUBSPOT_CONTACT_SYNC_ADAPTER,
  HUBSPOT_CONTACT_SYNC_LOOPBACK_STORE,
  SALESFORCE_CONTACT_SYNC_ADAPTER,
  SALESFORCE_CONTACT_SYNC_LOOPBACK_STORE,
} from '../change-sources/contact-sync-source.module';
import { SalesforceOpportunityPollFetchFactory } from '../change-sources/salesforce-opportunity-poll-fetch';
import { HubSpotAccountPollFetchFactory } from '../change-sources/hubspot-account-poll-fetch';
import { SalesforceAccountPollFetchFactory } from '../change-sources/salesforce-account-poll-fetch';
import { HubSpotContactPollFetchFactory } from '../change-sources/hubspot-contact-poll-fetch';
import { SalesforceContactPollFetchFactory } from '../change-sources/salesforce-contact-poll-fetch';
import {
  SALESFORCE_POLL_ACCOUNT_CHANGE_SOURCE,
  SALESFORCE_POLL_CONTACT_CHANGE_SOURCE,
  SALESFORCE_POLL_OPPORTUNITY_CHANGE_SOURCE,
} from '../orchestration/crm-sync.orchestrator';

type ProviderEntry =
  | { provide: unknown; useExisting?: unknown; useFactory?: unknown; useValue?: unknown }
  | (new (...args: unknown[]) => unknown);

function getProviders(moduleClass: object): ProviderEntry[] {
  return (Reflect.getMetadata('providers', moduleClass) as ProviderEntry[]) ?? [];
}

function isClassProvider(p: ProviderEntry, cls: object): boolean {
  return p === cls;
}

function hasTokenBinding(providers: ProviderEntry[], token: unknown): boolean {
  return providers.some(
    (p) =>
      typeof p === 'object' && p !== null && (p as { provide?: unknown }).provide === token,
  );
}

describe('CrmSyncModule wiring', () => {
  const providers = getProviders(CrmSyncModule);

  it('declares the new sink classes as direct providers', () => {
    expect(providers.some((p) => isClassProvider(p, AccountSink))).toBe(true);
    expect(providers.some((p) => isClassProvider(p, ContactSink))).toBe(true);
    expect(providers.some((p) => isClassProvider(p, OpportunitySink))).toBe(true);
  });

  it('binds the OPPORTUNITY_SINK / ACCOUNT_SINK / CONTACT_SINK symbol tokens', () => {
    expect(hasTokenBinding(providers, OPPORTUNITY_SINK)).toBe(true);
    expect(hasTokenBinding(providers, ACCOUNT_SINK)).toBe(true);
    expect(hasTokenBinding(providers, CONTACT_SINK)).toBe(true);
  });

  it('binds the HUBSPOT_POLL_*_CHANGE_SOURCE symbol tokens', () => {
    expect(hasTokenBinding(providers, HUBSPOT_POLL_ACCOUNT_CHANGE_SOURCE)).toBe(true);
    expect(hasTokenBinding(providers, HUBSPOT_POLL_CONTACT_CHANGE_SOURCE)).toBe(true);
    expect(hasTokenBinding(providers, HUBSPOT_POLL_OPPORTUNITY_CHANGE_SOURCE)).toBe(true);
  });

  it("binds the 'ICursorStore' string token", () => {
    expect(hasTokenBinding(providers, 'ICursorStore')).toBe(true);
  });

  it('binds OPPORTUNITY_CONTACT_ASSOCIATION_SYNC_PORT for the post-pass', () => {
    expect(hasTokenBinding(providers, OPPORTUNITY_CONTACT_ASSOCIATION_SYNC_PORT)).toBe(true);
  });

  it('declares orchestration injectables (orchestrator, seeder, post-pass)', () => {
    expect(providers.some((p) => isClassProvider(p, CrmSyncOrchestrator))).toBe(true);
    expect(providers.some((p) => isClassProvider(p, CrmSubscriptionSeeder))).toBe(true);
    expect(providers.some((p) => isClassProvider(p, CrmAssociationPostPass))).toBe(true);
  });

  it('declares CrmSyncFactory + CrmSyncJob (moved from CrmModule)', () => {
    expect(providers.some((p) => isClassProvider(p, CrmSyncFactory))).toBe(true);
    expect(providers.some((p) => isClassProvider(p, CrmSyncJob))).toBe(true);
  });

  it('exports CrmSyncOrchestrator + CrmSyncFactory', () => {
    const exports = (Reflect.getMetadata('exports', CrmSyncModule) as unknown[]) ?? [];
    expect(exports).toContain(CrmSyncOrchestrator);
    expect(exports).toContain(CrmSyncFactory);
  });

  // ── Phase 2 (config-driven change sources) ───────────────────────────
  it('imports OpportunitySyncSourceModule (Phase 2 config-driven source)', () => {
    const imports = (Reflect.getMetadata('imports', CrmSyncModule) as unknown[]) ?? [];
    expect(imports).toContain(OpportunitySyncSourceModule);
  });

  it('declares HubSpotOpportunityPollFetchFactory as a provider', () => {
    expect(providers.some((p) => isClassProvider(p, HubSpotOpportunityPollFetchFactory))).toBe(true);
  });

  it('binds OPPORTUNITY_SYNC_ADAPTER token (the PollFetchCallback)', () => {
    expect(hasTokenBinding(providers, OPPORTUNITY_SYNC_ADAPTER)).toBe(true);
  });

  it('binds OPPORTUNITY_SYNC_LOOPBACK_STORE token (the LoopbackStoreAdapter)', () => {
    expect(hasTokenBinding(providers, OPPORTUNITY_SYNC_LOOPBACK_STORE)).toBe(true);
  });

  it('wires HUBSPOT_POLL_OPPORTUNITY_CHANGE_SOURCE to the config-driven source token', () => {
    // Phase 3: the orchestrator symbol token aliases HUBSPOT_OPPORTUNITY_CHANGE_SOURCE
    // (exported by OpportunitySyncSourceModule). Phase 2 aliased SYNC_CHANGE_SOURCE
    // (the generic upstream token); Phase 3 uses the named per-tuple token instead.
    const binding = providers.find(
      (p) =>
        typeof p === 'object' &&
        p !== null &&
        (p as { provide?: unknown }).provide === HUBSPOT_POLL_OPPORTUNITY_CHANGE_SOURCE,
    ) as { provide?: unknown; useExisting?: string } | undefined;
    expect(binding).toBeDefined();
    // useExisting is the HUBSPOT_OPPORTUNITY_CHANGE_SOURCE string token (Phase 3).
    expect(binding?.useExisting).toBe('HUBSPOT_OPPORTUNITY_CHANGE_SOURCE');
  });

  // ── Phase 3 (config-driven sources for all 5 remaining tuples) ───────────

  it('imports AccountSyncSourceModule + ContactSyncSourceModule', () => {
    const imports = (Reflect.getMetadata('imports', CrmSyncModule) as unknown[]) ?? [];
    expect(imports).toContain(AccountSyncSourceModule);
    expect(imports).toContain(ContactSyncSourceModule);
  });

  it('declares all Phase 3 poll-fetch factories as providers', () => {
    expect(providers.some((p) => isClassProvider(p, SalesforceOpportunityPollFetchFactory))).toBe(true);
    expect(providers.some((p) => isClassProvider(p, HubSpotAccountPollFetchFactory))).toBe(true);
    expect(providers.some((p) => isClassProvider(p, SalesforceAccountPollFetchFactory))).toBe(true);
    expect(providers.some((p) => isClassProvider(p, HubSpotContactPollFetchFactory))).toBe(true);
    expect(providers.some((p) => isClassProvider(p, SalesforceContactPollFetchFactory))).toBe(true);
  });

  it('binds all Phase 3 adapter-callback tokens', () => {
    expect(hasTokenBinding(providers, SALESFORCE_OPPORTUNITY_SYNC_ADAPTER)).toBe(true);
    expect(hasTokenBinding(providers, HUBSPOT_ACCOUNT_SYNC_ADAPTER)).toBe(true);
    expect(hasTokenBinding(providers, SALESFORCE_ACCOUNT_SYNC_ADAPTER)).toBe(true);
    expect(hasTokenBinding(providers, HUBSPOT_CONTACT_SYNC_ADAPTER)).toBe(true);
    expect(hasTokenBinding(providers, SALESFORCE_CONTACT_SYNC_ADAPTER)).toBe(true);
  });

  it('binds all Phase 3 loopback-store tokens', () => {
    expect(hasTokenBinding(providers, SALESFORCE_OPPORTUNITY_SYNC_LOOPBACK_STORE)).toBe(true);
    expect(hasTokenBinding(providers, HUBSPOT_ACCOUNT_SYNC_LOOPBACK_STORE)).toBe(true);
    expect(hasTokenBinding(providers, SALESFORCE_ACCOUNT_SYNC_LOOPBACK_STORE)).toBe(true);
    expect(hasTokenBinding(providers, HUBSPOT_CONTACT_SYNC_LOOPBACK_STORE)).toBe(true);
    expect(hasTokenBinding(providers, SALESFORCE_CONTACT_SYNC_LOOPBACK_STORE)).toBe(true);
  });

  it('binds all SALESFORCE_POLL_*_CHANGE_SOURCE symbol tokens', () => {
    expect(hasTokenBinding(providers, SALESFORCE_POLL_OPPORTUNITY_CHANGE_SOURCE)).toBe(true);
    expect(hasTokenBinding(providers, SALESFORCE_POLL_ACCOUNT_CHANGE_SOURCE)).toBe(true);
    expect(hasTokenBinding(providers, SALESFORCE_POLL_CONTACT_CHANGE_SOURCE)).toBe(true);
  });
});
