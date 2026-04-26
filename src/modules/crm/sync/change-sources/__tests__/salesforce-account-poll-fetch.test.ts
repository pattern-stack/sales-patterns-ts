/**
 * Unit tests for SalesforceAccountPollFetchFactory.
 *
 * Mirrors hubspot-account-poll-fetch.test.ts for the Salesforce provider
 * (Phase 3, feat/59-config-driven-change-sources).
 *
 * Behaviors tested:
 *   - callback yields a record per account with `external_id` added
 *   - callback yields cursor `{ lastModifiedAt }` advancing per record
 *   - missing integration throws a descriptive error
 *   - empty adapter result → empty iterator
 *   - passes prior cursor as watermark when cursor is set
 *   - calls adapter.sync with account entity type and userId
 */

import { describe, expect, it, mock } from "bun:test";
import type { CanonicalAccount } from "@integrations/canonical/crm/canonical-account";
import type { SyncSubscription } from "@modules/sync_subscriptions/sync_subscription.entity";
import { SalesforceAccountPollFetchFactory } from "../salesforce-account-poll-fetch";

function makeAuth() {
  return { resolve: mock(async () => ({ accessToken: "tok" })) };
}

function makeAdapter(records: CanonicalAccount[]) {
  return {
    sync: mock(async () => ({ records, cursor: {}, hasMore: false })),
  };
}

function makeIntegrations(userId = "user-1") {
  return { findById: mock(async () => ({ id: "int-1", userId })) };
}

function makeAccount(
  overrides: Partial<CanonicalAccount> = {},
): CanonicalAccount {
  return {
    type: "account",
    externalId: "acct-sfdc-1",
    lastModifiedAt: new Date("2026-04-26T12:00:00Z"),
    fields: {},
    providerMetadata: {},
    name: "Global Corp",
    website: "https://globalcorp.example.com",
    parentAccountExternalId: null,
    ...overrides,
  };
}

function makeContext(
  integrationId = "int-1",
  cursor: unknown = null,
): Parameters<ReturnType<SalesforceAccountPollFetchFactory["build"]>>[0] {
  const subscription = {
    id: "sub-1",
    domain: "account",
    externalRef: null,
    integrationId,
  } as unknown as Parameters<
    ReturnType<SalesforceAccountPollFetchFactory["build"]>
  >[0]["subscription"];
  return { subscription, cursor, filters: [] };
}

async function collect<T>(iterable: AsyncIterable<T>): Promise<T[]> {
  const out: T[] = [];
  for await (const item of iterable) out.push(item);
  return out;
}

describe("SalesforceAccountPollFetchFactory", () => {
  it("yields one record per account with external_id added", async () => {
    const account = makeAccount({ externalId: "acct-sfdc-abc" });
    const factory = new SalesforceAccountPollFetchFactory(
      makeAuth() as never,
      makeAdapter([account]) as never,
      makeIntegrations() as never,
    );

    const items = await collect(factory.build()(makeContext()));

    expect(items).toHaveLength(1);
    const { record } = items[0]!;
    expect(record.externalId).toBe("acct-sfdc-abc");
    expect(record.name).toBe("Global Corp");
    expect(record.external_id).toBe("acct-sfdc-abc");
  });

  it("yields cursor { lastModifiedAt } per record", async () => {
    const account = makeAccount({
      lastModifiedAt: new Date("2026-04-26T14:20:00.000Z"),
    });
    const factory = new SalesforceAccountPollFetchFactory(
      makeAuth() as never,
      makeAdapter([account]) as never,
      makeIntegrations() as never,
    );

    const items = await collect(factory.build()(makeContext()));

    expect(items).toHaveLength(1);
    const cursor = items[0]!.cursor as { lastModifiedAt: string };
    expect(cursor.lastModifiedAt).toBe("2026-04-26T14:20:00.000Z");
  });

  it("produces empty iterator when adapter returns no records", async () => {
    const factory = new SalesforceAccountPollFetchFactory(
      makeAuth() as never,
      makeAdapter([]) as never,
      makeIntegrations() as never,
    );

    const items = await collect(factory.build()(makeContext()));

    expect(items).toHaveLength(0);
  });

  it("calls adapter.sync with account entity type and userId", async () => {
    const adapter = makeAdapter([makeAccount()]);
    const factory = new SalesforceAccountPollFetchFactory(
      makeAuth() as never,
      adapter as never,
      makeIntegrations("user-sfdc-acct") as never,
    );

    await collect(factory.build()(makeContext()));

    expect(adapter.sync).toHaveBeenCalledTimes(1);
    const [, entityType, , config] = (adapter.sync as ReturnType<typeof mock>)
      .mock.calls[0] as [unknown, string, unknown, { userId: string }];
    expect(entityType).toBe("account");
    expect(config.userId).toBe("user-sfdc-acct");
  });

  it("throws when integration is not found", async () => {
    const factory = new SalesforceAccountPollFetchFactory(
      makeAuth() as never,
      makeAdapter([]) as never,
      { findById: mock(async () => null) } as never,
    );

    await expect(
      collect(factory.build()(makeContext("missing-int"))),
    ).rejects.toThrow("integration missing-int not found");
  });

  it("passes prior cursor as watermark when cursor is set", async () => {
    const adapter = makeAdapter([]);
    const factory = new SalesforceAccountPollFetchFactory(
      makeAuth() as never,
      adapter as never,
      makeIntegrations() as never,
    );

    const cursor = { lastModifiedAt: "2026-04-24T06:00:00.000Z" };
    await collect(factory.build()(makeContext("int-1", cursor)));

    expect(adapter.sync).toHaveBeenCalledTimes(1);
    const [, , cursorBag] = (adapter.sync as ReturnType<typeof mock>)
      .mock.calls[0] as [unknown, string, Record<string, unknown>];
    expect(cursorBag.account).toBe("2026-04-24T06:00:00.000Z");
  });
});
