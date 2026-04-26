/**
 * Unit tests for SalesforcePollContactChangeSource.
 *
 * Mirrors hubspot-poll-contact.change-source.test.ts, adapted for Salesforce.
 * Entity-specific label + entityType + cursor checks. Shared body coverage
 * (loopback full path, cursor advance, etc.) lives in the opportunity sister
 * test.
 */

import { describe, expect, it, mock } from "bun:test";
import type { CanonicalContact } from "@integrations/canonical/crm/canonical-contact";
import type { SyncSubscription } from "@modules/sync_subscriptions/sync_subscription.entity";
import type { ILoopbackFingerprintStore } from "../../../loopback";
import { SalesforcePollContactChangeSource } from "../salesforce-poll-contact.change-source";

function makeAuth() {
  return { resolve: mock(async () => ({ accessToken: "tok" })) };
}

function makeAdapter(syncResult: {
  records: CanonicalContact[];
  cursor: Record<string, string | undefined>;
  hasMore: boolean;
}) {
  return { sync: mock(async () => syncResult) };
}

function makeIntegrationService(userId = "user-1") {
  return { findById: mock(async () => ({ id: "int-1", userId })) };
}

function makeFingerprintStore() {
  const port: ILoopbackFingerprintStore = {
    check: mock(async () => null) as ILoopbackFingerprintStore["check"],
    clear: mock(async () => undefined) as ILoopbackFingerprintStore["clear"],
    record: mock(async () => undefined) as ILoopbackFingerprintStore["record"],
  };
  return port;
}

function makeSub(): SyncSubscription {
  return {
    id: "sub-contact",
    integrationId: "int-1",
    adapter: "crm-sync",
    domain: "contact",
    externalRef: null,
    enabled: true,
    config: null,
    cursor: null,
    lastSyncAt: null,
    createdAt: new Date(),
    updatedAt: new Date(),
  } as SyncSubscription;
}

function makeContact(overrides: Partial<CanonicalContact> = {}): CanonicalContact {
  return {
    type: "contact",
    externalId: "contact-1",
    lastModifiedAt: new Date("2026-04-25T10:00:00Z"),
    fields: {},
    providerMetadata: {},
    firstName: "Ada",
    lastName: "Lovelace",
    email: "ada@example.com",
    accountExternalId: null,
    ...overrides,
  };
}

describe("SalesforcePollContactChangeSource", () => {
  it("has label 'salesforce-poll-contact'", () => {
    const source = new SalesforcePollContactChangeSource(
      makeAuth() as never,
      makeAdapter({ records: [], cursor: {}, hasMore: false }) as never,
      makeIntegrationService() as never,
      makeFingerprintStore(),
    );
    expect(source.label).toBe("salesforce-poll-contact");
  });

  it("calls adapter.sync with entityType='contact'", async () => {
    const adapter = makeAdapter({ records: [], cursor: {}, hasMore: false });
    const source = new SalesforcePollContactChangeSource(
      makeAuth() as never,
      adapter as never,
      makeIntegrationService() as never,
      makeFingerprintStore(),
    );

    await Array.fromAsync(source.listChanges(makeSub(), null));

    const [, entityType] = (adapter.sync as ReturnType<typeof mock>).mock
      .calls[0] as [unknown, string];
    expect(entityType).toBe("contact");
  });

  it("yields Change<CanonicalContact> with operation='updated' source='poll'", async () => {
    const rec = makeContact({ externalId: "c-sfdc" });
    const adapter = makeAdapter({
      records: [rec],
      cursor: {},
      hasMore: false,
    });
    const source = new SalesforcePollContactChangeSource(
      makeAuth() as never,
      adapter as never,
      makeIntegrationService() as never,
      makeFingerprintStore(),
    );

    const out = await Array.fromAsync(source.listChanges(makeSub(), null));
    expect(out).toHaveLength(1);
    expect(out[0]?.externalId).toBe("c-sfdc");
    expect(out[0]?.operation).toBe("updated");
    expect(out[0]?.source).toBe("poll");
    expect(out[0]?.cursor).toEqual({
      lastModifiedAt: rec.lastModifiedAt.toISOString(),
    });
  });
});
