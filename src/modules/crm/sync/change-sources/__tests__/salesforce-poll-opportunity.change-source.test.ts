/**
 * Unit tests for SalesforcePollOpportunityChangeSource.
 *
 * Mirrors hubspot-poll-opportunity.change-source.test.ts exactly, adapted for
 * Salesforce. The base class carries the shared body — these tests cover:
 *   - iterator yields a Change per record with operation='updated', source='poll'
 *   - cursor advances per record (ISO of record.lastModifiedAt)
 *   - dedupKey + providerChangedFields undefined (poll-only fields)
 *   - loopback skip: stored fingerprint matching incoming → record dropped
 *     AND fingerprint store .clear() invoked (single-shot)
 *   - mismatched stored fingerprint → record still yielded (legitimate user edit)
 *   - empty adapter response → empty iterator, no errors
 *   - throws when integration not found
 *   - passes cursor.lastModifiedAt to adapter as cursorBag[entityType]
 *   - passes userId from integration to adapter.sync config
 *   - label is 'salesforce-poll-opportunity'
 */

import { describe, expect, it, mock } from "bun:test";
import type { CanonicalOpportunity } from "@integrations/canonical/crm/canonical-opportunity";
import type { SyncSubscription } from "@modules/sync_subscriptions/sync_subscription.entity";
import { fingerprintFields } from "../../../loopback/fingerprint";
import type { ILoopbackFingerprintStore } from "../../../loopback";
import { SalesforcePollOpportunityChangeSource } from "../salesforce-poll-opportunity.change-source";

function makeAuth() {
  return {
    resolve: mock(async () => ({ accessToken: "tok" })),
  };
}

function makeAdapter(syncResult: {
  records: CanonicalOpportunity[];
  cursor: Record<string, string | undefined>;
  hasMore: boolean;
}) {
  return {
    sync: mock(async () => syncResult),
  };
}

function makeIntegrationService(userId = "user-1") {
  return {
    findById: mock(async () => ({ id: "int-1", userId })),
  };
}

function makeFingerprintStore(initial: Map<string, string> = new Map()) {
  const store = new Map(initial);
  const checkMock = mock(async (entityType: string, externalId: string) => {
    const key = `${entityType}:${externalId}`;
    const fp = store.get(key);
    return fp
      ? { fingerprint: fp, recordedAt: new Date("2026-04-25T00:00:00Z") }
      : null;
  });
  const clearMock = mock(async (entityType: string, externalId: string) => {
    store.delete(`${entityType}:${externalId}`);
  });
  const recordMock = mock(async () => undefined);
  const port: ILoopbackFingerprintStore = {
    check: checkMock as ILoopbackFingerprintStore["check"],
    clear: clearMock as ILoopbackFingerprintStore["clear"],
    record: recordMock as ILoopbackFingerprintStore["record"],
  };
  return { port, store, checkMock, clearMock };
}

function makeSubscription(
  cursor: Record<string, unknown> | null = null,
  integrationId = "int-1",
): SyncSubscription {
  return {
    id: "sub-1",
    integrationId,
    adapter: "crm-sync",
    domain: "opportunity",
    externalRef: null,
    enabled: true,
    config: null,
    cursor,
    lastSyncAt: null,
    createdAt: new Date(),
    updatedAt: new Date(),
  } as SyncSubscription;
}

function makeOpp(overrides: Partial<CanonicalOpportunity> = {}): CanonicalOpportunity {
  return {
    type: "opportunity",
    externalId: "opp-1",
    lastModifiedAt: new Date("2026-04-18T10:00:00Z"),
    fields: {},
    providerMetadata: {},
    name: "Deal A",
    stage: "qualifying",
    amount: 1000,
    closeDate: null,
    isClosed: false,
    isWon: false,
    ownerExternalId: null,
    accountExternalId: null,
    recordTypeExternalId: null,
    pipelineExternalId: "default",
    ...overrides,
  };
}

describe("SalesforcePollOpportunityChangeSource", () => {
  it("yields a Change for each record with operation='updated', source='poll'", async () => {
    const auth = makeAuth();
    const adapter = makeAdapter({
      records: [makeOpp({ externalId: "opp-1" })],
      cursor: { opportunity: "2026-04-18T10:00:00.000Z" },
      hasMore: false,
    });
    const fp = makeFingerprintStore();
    const source = new SalesforcePollOpportunityChangeSource(
      auth as never,
      adapter as never,
      makeIntegrationService() as never,
      fp.port,
    );

    const out = [];
    for await (const c of source.listChanges(makeSubscription(), null)) {
      out.push(c);
    }

    expect(out).toHaveLength(1);
    expect(out[0]?.externalId).toBe("opp-1");
    expect(out[0]?.operation).toBe("updated");
    expect(out[0]?.source).toBe("poll");
    expect(out[0]?.dedupKey).toBeUndefined();
    expect(out[0]?.providerChangedFields).toBeUndefined();
  });

  it("advances cursor per record to ISO of record.lastModifiedAt", async () => {
    const auth = makeAuth();
    const recA = makeOpp({
      externalId: "a",
      lastModifiedAt: new Date("2026-04-18T10:00:00Z"),
    });
    const recB = makeOpp({
      externalId: "b",
      lastModifiedAt: new Date("2026-04-18T11:30:00Z"),
    });
    const adapter = makeAdapter({
      records: [recA, recB],
      cursor: { opportunity: "ignored — change-source builds its own" },
      hasMore: false,
    });
    const fp = makeFingerprintStore();
    const source = new SalesforcePollOpportunityChangeSource(
      auth as never,
      adapter as never,
      makeIntegrationService() as never,
      fp.port,
    );

    const out = [];
    for await (const c of source.listChanges(makeSubscription(), null)) {
      out.push(c);
    }

    expect(out[0]?.cursor).toEqual({
      lastModifiedAt: "2026-04-18T10:00:00.000Z",
    });
    expect(out[1]?.cursor).toEqual({
      lastModifiedAt: "2026-04-18T11:30:00.000Z",
    });
  });

  it("passes stored cursor.lastModifiedAt to adapter as cursorBag[entityType]", async () => {
    const auth = makeAuth();
    const adapter = makeAdapter({ records: [], cursor: {}, hasMore: false });
    const fp = makeFingerprintStore();
    const source = new SalesforcePollOpportunityChangeSource(
      auth as never,
      adapter as never,
      makeIntegrationService() as never,
      fp.port,
    );

    const cursor = { lastModifiedAt: "2026-04-15T00:00:00.000Z" };
    await Array.fromAsync(source.listChanges(makeSubscription(), cursor));

    expect(adapter.sync).toHaveBeenCalledTimes(1);
    const [, entityType, cursorBag] = (adapter.sync as ReturnType<typeof mock>)
      .mock.calls[0] as [unknown, string, Record<string, unknown>];
    expect(entityType).toBe("opportunity");
    expect(cursorBag).toEqual({ opportunity: "2026-04-15T00:00:00.000Z" });
  });

  it("loopback skip: stored fingerprint matches incoming → drops record and clears", async () => {
    const auth = makeAuth();
    const rec = makeOpp({ externalId: "opp-loop" });
    const incomingFp = fingerprintFields(rec as unknown as Record<string, unknown>);
    const fp = makeFingerprintStore(
      new Map([[`opportunity:opp-loop`, incomingFp]]),
    );
    const adapter = makeAdapter({
      records: [rec],
      cursor: {},
      hasMore: false,
    });
    const source = new SalesforcePollOpportunityChangeSource(
      auth as never,
      adapter as never,
      makeIntegrationService() as never,
      fp.port,
    );

    const out = [];
    for await (const c of source.listChanges(makeSubscription(), null)) {
      out.push(c);
    }

    expect(out).toHaveLength(0);
    expect(fp.clearMock).toHaveBeenCalledTimes(1);
    expect(fp.clearMock).toHaveBeenCalledWith("opportunity", "opp-loop");
  });

  it("loopback mismatch: stored fingerprint differs → record still yielded, no clear", async () => {
    const auth = makeAuth();
    const rec = makeOpp({ externalId: "opp-edit" });
    const fp = makeFingerprintStore(
      new Map([[`opportunity:opp-edit`, "stale-fp"]]),
    );
    const adapter = makeAdapter({
      records: [rec],
      cursor: {},
      hasMore: false,
    });
    const source = new SalesforcePollOpportunityChangeSource(
      auth as never,
      adapter as never,
      makeIntegrationService() as never,
      fp.port,
    );

    const out = [];
    for await (const c of source.listChanges(makeSubscription(), null)) {
      out.push(c);
    }

    expect(out).toHaveLength(1);
    expect(out[0]?.externalId).toBe("opp-edit");
    expect(fp.clearMock).not.toHaveBeenCalled();
  });

  it("empty adapter response → empty iterator, no fingerprint check", async () => {
    const auth = makeAuth();
    const adapter = makeAdapter({ records: [], cursor: {}, hasMore: false });
    const fp = makeFingerprintStore();
    const source = new SalesforcePollOpportunityChangeSource(
      auth as never,
      adapter as never,
      makeIntegrationService() as never,
      fp.port,
    );

    const out = [];
    for await (const c of source.listChanges(makeSubscription(), null)) {
      out.push(c);
    }

    expect(out).toHaveLength(0);
    expect(fp.checkMock).not.toHaveBeenCalled();
    expect(fp.clearMock).not.toHaveBeenCalled();
  });

  it("has label 'salesforce-poll-opportunity'", () => {
    const fp = makeFingerprintStore();
    const source = new SalesforcePollOpportunityChangeSource(
      makeAuth() as never,
      makeAdapter({ records: [], cursor: {}, hasMore: false }) as never,
      makeIntegrationService() as never,
      fp.port,
    );
    expect(source.label).toBe("salesforce-poll-opportunity");
  });

  it("throws when integration not found (resolves to null)", async () => {
    const integrations = {
      findById: mock(async () => null),
    };
    const fp = makeFingerprintStore();
    const source = new SalesforcePollOpportunityChangeSource(
      makeAuth() as never,
      makeAdapter({ records: [], cursor: {}, hasMore: false }) as never,
      integrations as never,
      fp.port,
    );

    await expect(
      Array.fromAsync(source.listChanges(makeSubscription(null, "missing"), null)),
    ).rejects.toThrow(/integration missing not found/);
  });

  it("passes userId from integration to adapter.sync config", async () => {
    const auth = makeAuth();
    const adapter = makeAdapter({ records: [], cursor: {}, hasMore: false });
    const fp = makeFingerprintStore();
    const source = new SalesforcePollOpportunityChangeSource(
      auth as never,
      adapter as never,
      makeIntegrationService("user-sfdc") as never,
      fp.port,
    );

    await Array.fromAsync(source.listChanges(makeSubscription(), null));

    const call = (adapter.sync as ReturnType<typeof mock>).mock.calls[0] as [
      unknown,
      string,
      Record<string, unknown>,
      { userId?: string },
    ];
    expect(call[3]?.userId).toBe("user-sfdc");
  });
});
