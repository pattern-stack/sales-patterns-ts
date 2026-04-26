/**
 * Unit tests for SalesforceContactPollFetchFactory.
 *
 * Mirrors hubspot-contact-poll-fetch.test.ts for the Salesforce provider
 * (Phase 3, feat/59-config-driven-change-sources).
 *
 * Behaviors tested:
 *   - callback yields a record per contact with `external_id` added
 *   - callback yields cursor `{ lastModifiedAt }` advancing per record
 *   - missing integration throws a descriptive error
 *   - empty adapter result → empty iterator
 *   - passes prior cursor as watermark when cursor is set
 *   - calls adapter.sync with contact entity type and userId
 */

import { describe, expect, it, mock } from "bun:test";
import type { CanonicalContact } from "@integrations/canonical/crm/canonical-contact";
import type { SyncSubscription } from "@modules/sync_subscriptions/sync_subscription.entity";
import { SalesforceContactPollFetchFactory } from "../salesforce-contact-poll-fetch";

function makeAuth() {
  return { resolve: mock(async () => ({ accessToken: "tok" })) };
}

function makeAdapter(records: CanonicalContact[]) {
  return {
    sync: mock(async () => ({ records, cursor: {}, hasMore: false })),
  };
}

function makeIntegrations(userId = "user-1") {
  return { findById: mock(async () => ({ id: "int-1", userId })) };
}

function makeContact(
  overrides: Partial<CanonicalContact> = {},
): CanonicalContact {
  return {
    type: "contact",
    externalId: "contact-sfdc-1",
    lastModifiedAt: new Date("2026-04-26T12:00:00Z"),
    fields: {},
    providerMetadata: {},
    firstName: "John",
    lastName: "Doe",
    email: "john.doe@example.com",
    accountExternalId: "acct-sfdc-1",
    ...overrides,
  };
}

function makeContext(
  integrationId = "int-1",
  cursor: unknown = null,
): Parameters<ReturnType<SalesforceContactPollFetchFactory["build"]>>[0] {
  const subscription = {
    id: "sub-1",
    domain: "contact",
    externalRef: null,
    integrationId,
  } as unknown as Parameters<
    ReturnType<SalesforceContactPollFetchFactory["build"]>
  >[0]["subscription"];
  return { subscription, cursor, filters: [] };
}

async function collect<T>(iterable: AsyncIterable<T>): Promise<T[]> {
  const out: T[] = [];
  for await (const item of iterable) out.push(item);
  return out;
}

describe("SalesforceContactPollFetchFactory", () => {
  it("yields one record per contact with external_id added", async () => {
    const contact = makeContact({ externalId: "contact-sfdc-abc" });
    const factory = new SalesforceContactPollFetchFactory(
      makeAuth() as never,
      makeAdapter([contact]) as never,
      makeIntegrations() as never,
    );

    const items = await collect(factory.build()(makeContext()));

    expect(items).toHaveLength(1);
    const { record } = items[0]!;
    expect(record.externalId).toBe("contact-sfdc-abc");
    expect(record.lastName).toBe("Doe");
    expect(record.external_id).toBe("contact-sfdc-abc");
  });

  it("yields cursor { lastModifiedAt } per record", async () => {
    const contact = makeContact({
      lastModifiedAt: new Date("2026-04-26T16:00:00.000Z"),
    });
    const factory = new SalesforceContactPollFetchFactory(
      makeAuth() as never,
      makeAdapter([contact]) as never,
      makeIntegrations() as never,
    );

    const items = await collect(factory.build()(makeContext()));

    expect(items).toHaveLength(1);
    const cursor = items[0]!.cursor as { lastModifiedAt: string };
    expect(cursor.lastModifiedAt).toBe("2026-04-26T16:00:00.000Z");
  });

  it("produces empty iterator when adapter returns no records", async () => {
    const factory = new SalesforceContactPollFetchFactory(
      makeAuth() as never,
      makeAdapter([]) as never,
      makeIntegrations() as never,
    );

    const items = await collect(factory.build()(makeContext()));

    expect(items).toHaveLength(0);
  });

  it("calls adapter.sync with contact entity type and userId", async () => {
    const adapter = makeAdapter([makeContact()]);
    const factory = new SalesforceContactPollFetchFactory(
      makeAuth() as never,
      adapter as never,
      makeIntegrations("user-sfdc-contact") as never,
    );

    await collect(factory.build()(makeContext()));

    expect(adapter.sync).toHaveBeenCalledTimes(1);
    const [, entityType, , config] = (adapter.sync as ReturnType<typeof mock>)
      .mock.calls[0] as [unknown, string, unknown, { userId: string }];
    expect(entityType).toBe("contact");
    expect(config.userId).toBe("user-sfdc-contact");
  });

  it("throws when integration is not found", async () => {
    const factory = new SalesforceContactPollFetchFactory(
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
    const factory = new SalesforceContactPollFetchFactory(
      makeAuth() as never,
      adapter as never,
      makeIntegrations() as never,
    );

    const cursor = { lastModifiedAt: "2026-04-24T18:00:00.000Z" };
    await collect(factory.build()(makeContext("int-1", cursor)));

    expect(adapter.sync).toHaveBeenCalledTimes(1);
    const [, , cursorBag] = (adapter.sync as ReturnType<typeof mock>)
      .mock.calls[0] as [unknown, string, Record<string, unknown>];
    expect(cursorBag.contact).toBe("2026-04-24T18:00:00.000Z");
  });
});
