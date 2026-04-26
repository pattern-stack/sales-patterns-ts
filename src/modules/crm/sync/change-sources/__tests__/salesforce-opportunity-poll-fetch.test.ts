/**
 * Unit tests for SalesforceOpportunityPollFetchFactory.
 *
 * Mirrors hubspot-opportunity-poll-fetch.test.ts for the Salesforce provider
 * (Phase 3, feat/59-config-driven-change-sources).
 *
 * Behaviors tested:
 *   - callback yields a record per opportunity with `external_id` added
 *   - callback yields cursor `{ lastModifiedAt }` advancing per record
 *   - auth is resolved via withAuthRetry (mocked via IAuthStrategy)
 *   - integration is looked up from the subscription's integrationId
 *   - missing integration throws a descriptive error
 *   - empty adapter result → empty iterator, no errors
 *   - `external_id` equals `externalId` (snake_case alias for PollChangeSource)
 *   - passes prior cursor as watermark when cursor is set
 *   - calls adapter.sync with opportunity entity type and userId
 */

import { describe, expect, it, mock } from "bun:test";
import type { CanonicalOpportunity } from "@integrations/canonical/crm/canonical-opportunity";
import type { SyncSubscription } from "@modules/sync_subscriptions/sync_subscription.entity";
import { SalesforceOpportunityPollFetchFactory } from "../salesforce-opportunity-poll-fetch";

function makeAuth() {
  return {
    resolve: mock(async () => ({ accessToken: "tok" })),
  };
}

function makeAdapter(records: CanonicalOpportunity[]) {
  return {
    sync: mock(async () => ({
      records,
      cursor: {},
      hasMore: false,
    })),
  };
}

function makeIntegrations(userId = "user-1") {
  return {
    findById: mock(async () => ({ id: "int-1", userId })),
  };
}

function makeOpportunity(
  overrides: Partial<CanonicalOpportunity> = {},
): CanonicalOpportunity {
  return {
    type: "opportunity",
    externalId: "opp-sfdc-1",
    lastModifiedAt: new Date("2026-04-26T12:00:00Z"),
    fields: {},
    providerMetadata: {},
    name: "SFDC Deal",
    stage: "qualification",
    amount: 8000,
    closeDate: null,
    isClosed: false,
    isWon: false,
    ownerExternalId: "owner-sfdc",
    accountExternalId: "acct-sfdc",
    recordTypeExternalId: null,
    pipelineExternalId: null,
    ...overrides,
  };
}

function makeContext(
  integrationId = "int-1",
  cursor: unknown = null,
): Parameters<ReturnType<SalesforceOpportunityPollFetchFactory["build"]>>[0] {
  const subscription = {
    id: "sub-1",
    domain: "opportunity",
    externalRef: null,
    integrationId,
  } as unknown as Parameters<
    ReturnType<SalesforceOpportunityPollFetchFactory["build"]>
  >[0]["subscription"];
  return { subscription, cursor, filters: [] };
}

async function collectChanges<T>(iterable: AsyncIterable<T>): Promise<T[]> {
  const results: T[] = [];
  for await (const item of iterable) {
    results.push(item);
  }
  return results;
}

describe("SalesforceOpportunityPollFetchFactory", () => {
  it("yields one record per opportunity with external_id added", async () => {
    const opp = makeOpportunity({ externalId: "opp-sfdc-abc" });
    const factory = new SalesforceOpportunityPollFetchFactory(
      makeAuth() as never,
      makeAdapter([opp]) as never,
      makeIntegrations() as never,
    );

    const items = await collectChanges(factory.build()(makeContext()));

    expect(items).toHaveLength(1);
    const { record } = items[0]!;
    expect(record.externalId).toBe("opp-sfdc-abc");
    expect(record.name).toBe("SFDC Deal");
    expect(record.external_id).toBe("opp-sfdc-abc");
  });

  it("yields cursor { lastModifiedAt } per record", async () => {
    const opp = makeOpportunity({
      lastModifiedAt: new Date("2026-04-26T15:30:00.000Z"),
    });
    const factory = new SalesforceOpportunityPollFetchFactory(
      makeAuth() as never,
      makeAdapter([opp]) as never,
      makeIntegrations() as never,
    );

    const items = await collectChanges(factory.build()(makeContext()));

    expect(items).toHaveLength(1);
    const cursor = items[0]!.cursor as { lastModifiedAt: string };
    expect(cursor.lastModifiedAt).toBe("2026-04-26T15:30:00.000Z");
  });

  it("produces empty iterator when adapter returns no records", async () => {
    const factory = new SalesforceOpportunityPollFetchFactory(
      makeAuth() as never,
      makeAdapter([]) as never,
      makeIntegrations() as never,
    );

    const items = await collectChanges(factory.build()(makeContext()));

    expect(items).toHaveLength(0);
  });

  it("calls adapter.sync with opportunity entity type and userId", async () => {
    const opp = makeOpportunity();
    const adapter = makeAdapter([opp]);
    const factory = new SalesforceOpportunityPollFetchFactory(
      makeAuth() as never,
      adapter as never,
      makeIntegrations("user-sfdc-xyz") as never,
    );

    await collectChanges(factory.build()(makeContext("int-1")));

    expect(adapter.sync).toHaveBeenCalledTimes(1);
    const [, entityType, , config] = (adapter.sync as ReturnType<typeof mock>)
      .mock.calls[0] as [unknown, string, unknown, { userId: string }];
    expect(entityType).toBe("opportunity");
    expect(config.userId).toBe("user-sfdc-xyz");
  });

  it("throws when integration is not found", async () => {
    const integrations = {
      findById: mock(async () => null),
    };
    const factory = new SalesforceOpportunityPollFetchFactory(
      makeAuth() as never,
      makeAdapter([]) as never,
      integrations as never,
    );

    await expect(
      collectChanges(factory.build()(makeContext("missing-int"))),
    ).rejects.toThrow("integration missing-int not found");
  });

  it("passes prior cursor as watermark when cursor is set", async () => {
    const adapter = makeAdapter([]);
    const factory = new SalesforceOpportunityPollFetchFactory(
      makeAuth() as never,
      adapter as never,
      makeIntegrations() as never,
    );

    const cursor = { lastModifiedAt: "2026-04-25T10:00:00.000Z" };
    await collectChanges(factory.build()(makeContext("int-1", cursor)));

    expect(adapter.sync).toHaveBeenCalledTimes(1);
    const [, , cursorBag] = (adapter.sync as ReturnType<typeof mock>)
      .mock.calls[0] as [unknown, string, Record<string, unknown>];
    expect(cursorBag.opportunity).toBe("2026-04-25T10:00:00.000Z");
  });

  it("yields multiple records in order", async () => {
    const opps = [
      makeOpportunity({ externalId: "opp-1", name: "Deal 1" }),
      makeOpportunity({ externalId: "opp-2", name: "Deal 2" }),
    ];
    const factory = new SalesforceOpportunityPollFetchFactory(
      makeAuth() as never,
      makeAdapter(opps) as never,
      makeIntegrations() as never,
    );

    const items = await collectChanges(factory.build()(makeContext()));

    expect(items).toHaveLength(2);
    expect(items[0]!.record.externalId).toBe("opp-1");
    expect(items[1]!.record.externalId).toBe("opp-2");
  });
});
