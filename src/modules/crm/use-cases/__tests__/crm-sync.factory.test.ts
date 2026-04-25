/**
 * Unit tests for CrmSyncFactory dispatch.
 *
 * Phase 2a (spec/2026-04-25-converge-crm-sync-on-subsystem.md) — verify
 * provider-keyed dispatch:
 *   - hubspot-crm → returns the orchestrator instance unchanged
 *   - salesforce-crm → returns a freshly-built SyncCrmEntitiesUseCase
 *   - unknown provider / missing registry entry / missing integration → throws
 *
 * The factory composes 13 deps; we mock only what's hit on the dispatch
 * path. The orchestrator is treated as an opaque sentinel — the test
 * does not exercise its execute(), only that it's the value handed back
 * for the HubSpot path.
 */
import { describe, expect, it, mock } from 'bun:test';

import type {
  IAuthStrategy,
  ICrmPort,
} from '@integrations/ports/crm.port';

import { CRM_ADAPTER_DOMAINS, type CrmAdapterDomain } from '../../constants/adapter-domains';
import type { CrmSyncOrchestrator } from '../../sync/orchestration/crm-sync.orchestrator';
import { CrmSyncFactory } from '../crm-sync.factory';
import { SyncCrmEntitiesUseCase } from '../sync-crm-entities.use-case';

// ── helpers ───────────────────────────────────────────────────────

interface MakeFactoryOpts {
  /** Custom integration row keyed by id. Defaults to one HubSpot + one SFDC. */
  integrations?: Record<
    string,
    | { id: string; provider: string; userId: string }
    | null
  >;
  /** Pretend the registries are missing entries. */
  missingAdapter?: boolean;
  missingAuth?: boolean;
}

function makeFactory(opts: MakeFactoryOpts = {}) {
  const orchestrator = { __sentinel: 'orchestrator' } as unknown as CrmSyncOrchestrator;
  const adapters = new Map<CrmAdapterDomain, ICrmPort>();
  const authStrategies = new Map<CrmAdapterDomain, IAuthStrategy>();

  const stubAdapter = {} as ICrmPort;
  const stubAuth = {} as IAuthStrategy;
  if (!opts.missingAdapter) {
    adapters.set(CRM_ADAPTER_DOMAINS.HubspotCrm, stubAdapter);
    adapters.set(CRM_ADAPTER_DOMAINS.SalesforceCrm, stubAdapter);
  }
  if (!opts.missingAuth) {
    authStrategies.set(CRM_ADAPTER_DOMAINS.HubspotCrm, stubAuth);
    authStrategies.set(CRM_ADAPTER_DOMAINS.SalesforceCrm, stubAuth);
  }

  const integrations = opts.integrations ?? {
    'int-hs': {
      id: 'int-hs',
      provider: CRM_ADAPTER_DOMAINS.HubspotCrm,
      userId: 'user-hs',
    },
    'int-sfdc': {
      id: 'int-sfdc',
      provider: CRM_ADAPTER_DOMAINS.SalesforceCrm,
      userId: 'user-sfdc',
    },
  };

  const integrationRepo = {
    findById: mock(async (id: string) => integrations[id] ?? null),
  };

  const factory = new CrmSyncFactory(
    integrationRepo as never,
    adapters as never,
    authStrategies as never,
    {} as never,
    {} as never,
    { transaction: mock(async (cb: (tx: unknown) => unknown) => cb({})) } as never,
    {} as never,
    {} as never,
    {} as never,
    {} as never,
    {} as never,
    {} as never,
    {} as never,
    {} as never,
    {} as never,
    {} as never,
    {} as never,
    orchestrator,
  );
  return { factory, orchestrator, integrationRepo };
}

// ── tests ─────────────────────────────────────────────────────────

describe('CrmSyncFactory dispatch', () => {
  it("returns the orchestrator for provider='hubspot-crm'", async () => {
    const { factory, orchestrator } = makeFactory();
    const dispatch = await factory.build('int-hs');
    expect(dispatch.runner).toBe(orchestrator as never);
    expect(dispatch.provider).toBe(CRM_ADAPTER_DOMAINS.HubspotCrm);
    expect(dispatch.userId).toBe('user-hs');
  });

  it("returns the orchestrator for provider='salesforce-crm' (convergent path)", async () => {
    const { factory, orchestrator } = makeFactory();
    const dispatch = await factory.build('int-sfdc');
    // SFDC now routes through CrmSyncOrchestrator (Phase 2 — #56).
    // Legacy SyncCrmEntitiesUseCase is preserved in tree but no longer dispatched to.
    expect(dispatch.runner).toBe(orchestrator as never);
    expect(dispatch.provider).toBe(CRM_ADAPTER_DOMAINS.SalesforceCrm);
    expect(dispatch.userId).toBe('user-sfdc');
  });

  it('throws when the integration row is missing', async () => {
    const { factory } = makeFactory({
      integrations: { 'int-missing': null },
    });
    await expect(factory.build('int-missing')).rejects.toThrow(
      /Integration not found: int-missing/,
    );
  });

  it("throws when the provider isn't a known CrmAdapterDomain", async () => {
    const { factory } = makeFactory({
      integrations: {
        'int-bad': { id: 'int-bad', provider: 'made-up-crm', userId: 'u' },
      },
    });
    await expect(factory.build('int-bad')).rejects.toThrow(
      /Unknown CRM provider 'made-up-crm'/,
    );
  });

  it('throws when CRM_PORT_REGISTRY has no entry for the provider', async () => {
    const { factory } = makeFactory({ missingAdapter: true });
    await expect(factory.build('int-hs')).rejects.toThrow(
      /No CRM adapter registered for provider 'hubspot-crm'/,
    );
  });

  it('throws when CRM_AUTH_STRATEGY_REGISTRY has no entry for the provider', async () => {
    const { factory } = makeFactory({ missingAuth: true });
    await expect(factory.build('int-hs')).rejects.toThrow(
      /No CRM auth strategy registered for provider 'hubspot-crm'/,
    );
  });
});
