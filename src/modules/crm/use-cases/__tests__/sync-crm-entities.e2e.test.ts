/**
 * B8 end-to-end smoke test.
 *
 * Env-gated: skips unless CRM_E2E_DATABASE_URL points at a Postgres with
 * the v2 schema already applied (team-lead ran the schema push). When set,
 * this test connects directly, wires the use case manually against real
 * services + repositories (bypassing NestJS DI complexity in tests), mocks
 * the Salesforce Connection, and asserts the full graph sync lands
 * opportunities + field_values with FK resolution.
 *
 * Why manual wiring vs NestJS Testing: the concrete entity modules don't
 * export repository providers publicly, so Test.createTestingModule can't
 * resolve them from CrmModule's inject array. Rather than modifying
 * production module exports for test visibility, we build the minimum
 * dependency graph by hand — 20 lines, no DI surprises.
 */
import { afterEach, beforeAll, describe, expect } from 'bun:test';
import { and, eq } from 'drizzle-orm';
import { drizzle } from 'drizzle-orm/node-postgres';
import { Pool } from 'pg';
import type { Connection } from '@jsforce/jsforce-node';
import * as schema from '../../../../schema';
import { field_definitions } from '@modules/field_definitions/field_definition.entity';
import { field_values } from '@modules/field_values/field_value.entity';
import { opportunities } from '@modules/opportunities/opportunity.entity';
import { accounts } from '@modules/accounts/account.entity';
import { OpportunityRepository } from '@modules/opportunities/opportunity.repository';
import { OpportunityService } from '@modules/opportunities/opportunity.service';
import { AccountRepository } from '@modules/accounts/account.repository';
import { AccountService } from '@modules/accounts/account.service';
import { ContactRepository } from '@modules/contacts/contact.repository';
import { ContactService } from '@modules/contacts/contact.service';
import { FieldDefinitionRepository } from '@modules/field_definitions/field_definition.repository';
import { FieldValueRepository } from '@modules/field_values/field_value.repository';
import { FieldValueService } from '@modules/field_values/field_value.service';
import { OpportunityContactRepository } from '@modules/opportunity_contacts/opportunity_contact.repository';
import { OpportunityContactService } from '@modules/opportunity_contacts/opportunity_contact.service';
import { SalesforceCrmAdapter } from '@integrations/adapters/crm';
import type { ConnectionFactory } from '@integrations/adapters/crm';
import { StubLoopbackFingerprintStore, fingerprintFields } from '../../loopback';
import { StubSyncSubscriptionStore } from '../../subscriptions';
import type { IAuthStrategy } from '@integrations/ports/crm.port';
import { SyncCrmEntitiesUseCase } from '../sync-crm-entities.use-case';
import {
  createAccountSyncPort,
  createContactSyncPort,
  createFieldValueSyncPort,
  createOpportunitySyncPort,
  createTransactionRunner,
} from '../../wiring/entity-sync-ports';
import { createOpportunityContactAssociationSyncPort } from '../../wiring/association-sync-port';

const DATABASE_URL = process.env.CRM_E2E_DATABASE_URL;
const TEST_USER_ID = '00000000-0000-4000-8000-000000b8e2e1';

const describeE2E = DATABASE_URL ? describe : describe.skip;

function makeSfdcConnectionFactory(): ConnectionFactory {
  const byEntity = new Map<string, Record<string, unknown>[]>([
    [
      'Account',
      [
        {
          attributes: { type: 'Account', url: '/' },
          Id: '001B8',
          Name: 'B8 Acme',
          Website: 'https://acme.b8',
          ParentId: null,
          LastModifiedDate: '2026-04-18T12:00:00.000Z',
          SystemModstamp: '2026-04-18T12:00:00.000Z',
          Custom_Acme__c: 'acme-tag',
        },
      ],
    ],
    [
      'Contact',
      [
        {
          attributes: { type: 'Contact', url: '/' },
          Id: '003B8',
          FirstName: 'Jane',
          LastName: 'B8',
          Email: 'jane@b8',
          AccountId: '001B8',
          LastModifiedDate: '2026-04-18T12:05:00.000Z',
          SystemModstamp: '2026-04-18T12:05:00.000Z',
        },
      ],
    ],
    [
      'Opportunity',
      [
        {
          attributes: { type: 'Opportunity', url: '/' },
          Id: '006B8',
          Name: 'B8 Deal',
          StageName: 'Proposal',
          Amount: 42000,
          CloseDate: '2026-07-01',
          IsClosed: false,
          IsWon: false,
          OwnerId: '005OWN',
          AccountId: '001B8',
          RecordTypeId: null,
          LastModifiedDate: '2026-04-18T12:10:00.000Z',
          SystemModstamp: '2026-04-18T12:10:00.000Z',
          Custom_ARR__c: 42000,
        },
      ],
    ],
    ['OpportunityContactRole', []],
  ]);

  return () => {
    const conn = {
      query: (soql: string) => {
        const match = soql.match(/FROM\s+(\w+)/i);
        const entity = match?.[1] ?? '';
        const records = byEntity.get(entity) ?? [];
        const builder = {
          scanAll: () => builder,
          then: (cb: (v: unknown) => unknown) =>
            Promise.resolve({ done: true, records }).then(cb),
        };
        return builder;
      },
      queryMore: async () => ({ done: true, records: [] }),
    };
    return conn as unknown as Connection;
  };
}

const authStrategy: IAuthStrategy = {
  async resolve() {
    return {
      accessToken: 'test-token',
      instanceUrl: 'https://ex.my.salesforce.com',
      apiVersion: '60.0',
    };
  },
};

describeE2E('SyncCrmEntitiesUseCase E2E (B8)', () => {
  let pool: Pool;
  let db: ReturnType<typeof drizzle<typeof schema>>;
  let syncUseCase: SyncCrmEntitiesUseCase;
  let fingerprints: StubLoopbackFingerprintStore;

  beforeAll(async () => {
    pool = new Pool({ connectionString: DATABASE_URL });
    db = drizzle(pool, { schema });

    // Instantiate services manually. Each takes DRIZZLE + whatever deps.
    const opportunityRepo = new OpportunityRepository(db);
    const accountRepo = new AccountRepository(db);
    const contactRepo = new ContactRepository(db);
    const fieldDefRepo = new FieldDefinitionRepository(db);
    const fieldValueRepo = new FieldValueRepository(db);
    const opportunityContactRepo = new OpportunityContactRepository(db);
    const fieldValueService = new FieldValueService(fieldValueRepo, fieldDefRepo);
    const opportunityService = new OpportunityService(opportunityRepo, fieldValueService);
    const accountService = new AccountService(accountRepo, fieldValueService);
    const contactService = new ContactService(contactRepo, fieldValueService);
    const opportunityContactService = new OpportunityContactService(opportunityContactRepo);

    const adapter = new SalesforceCrmAdapter({
      authStrategy,
      connectionFactory: makeSfdcConnectionFactory(),
    });

    fingerprints = new StubLoopbackFingerprintStore();

    syncUseCase = new SyncCrmEntitiesUseCase({
      adapter,
      authStrategy,
      subscriptions: new StubSyncSubscriptionStore(),
      fingerprints,
      tx: createTransactionRunner(db),
      opportunities: createOpportunitySyncPort(opportunityService, opportunityRepo),
      accounts: createAccountSyncPort(accountService, accountRepo),
      contacts: createContactSyncPort(contactService, contactRepo),
      fieldValues: createFieldValueSyncPort(fieldValueService, fieldDefRepo, db),
      opportunityContacts: createOpportunityContactAssociationSyncPort(
        opportunityContactService,
        opportunityContactRepo,
        opportunityRepo,
        contactRepo,
      ),
    });

    // Seed field_definitions for the custom keys the mocked SFDC emits
    await db
      .insert(field_definitions)
      .values([
        {
          userId: TEST_USER_ID,
          entityType: 'account',
          provider: 'salesforce-crm',
          key: 'Custom_Acme__c',
          label: 'Acme Tag',
          dataType: 'string',
          isRequired: false,
          isCustom: true,
          picklistValues: null,
        },
        {
          userId: TEST_USER_ID,
          entityType: 'opportunity',
          provider: 'salesforce-crm',
          key: 'Custom_ARR__c',
          label: 'ARR',
          dataType: 'decimal',
          isRequired: false,
          isCustom: true,
          picklistValues: null,
        },
      ])
      .onConflictDoNothing();
  });

  afterEach(async () => {
    await db.delete(field_values).where(eq(field_values.userId, TEST_USER_ID));
    await db.delete(opportunities).where(eq(opportunities.userId, TEST_USER_ID));
    await db.delete(accounts).where(eq(accounts.userId, TEST_USER_ID));
  });

  (DATABASE_URL ? require('bun:test').it : require('bun:test').it.skip)(
    'runs the full topological sync cycle against Postgres',
    async () => {
      const result = await syncUseCase.execute({
        integrationId: 'b8-integration',
        userId: TEST_USER_ID,
        provider: 'salesforce-crm',
      });

      expect(result.counts.account).toBe(1);
      expect(result.counts.contact).toBe(1);
      expect(result.counts.opportunity).toBe(1);

      const accountRows = await db
        .select()
        .from(accounts)
        .where(and(eq(accounts.userId, TEST_USER_ID), eq(accounts.externalId, '001B8')));
      expect(accountRows).toHaveLength(1);

      const oppRows = await db
        .select()
        .from(opportunities)
        .where(
          and(
            eq(opportunities.userId, TEST_USER_ID),
            eq(opportunities.externalId, '006B8'),
          ),
        );
      expect(oppRows).toHaveLength(1);
      expect(oppRows[0]?.accountId).toBe(accountRows[0]?.id);

      const evalRows = await db
        .select()
        .from(field_values)
        .where(eq(field_values.userId, TEST_USER_ID));
      expect(evalRows.length).toBeGreaterThanOrEqual(2);
    },
  );

  (DATABASE_URL ? require('bun:test').it : require('bun:test').it.skip)(
    'loopback suppression prevents own-echo persistence',
    async () => {
      // Fingerprint must match exactly what pickFields emits in the canonical record.
      // pickFields strips `attributes` so the fingerprint must too.
      const echoedFields = {
        Id: '006B8',
        Name: 'B8 Deal',
        StageName: 'Proposal',
        Amount: 42000,
        CloseDate: '2026-07-01',
        IsClosed: false,
        IsWon: false,
        OwnerId: '005OWN',
        AccountId: '001B8',
        RecordTypeId: null,
        LastModifiedDate: '2026-04-18T12:10:00.000Z',
        SystemModstamp: '2026-04-18T12:10:00.000Z',
        Custom_ARR__c: 42000,
      };
      await fingerprints.record(
        'opportunity',
        '006B8',
        fingerprintFields(echoedFields),
      );

      const result = await syncUseCase.execute({
        integrationId: 'b8-integration',
        userId: TEST_USER_ID,
        provider: 'salesforce-crm',
      });

      expect(result.counts.account).toBe(1);
      const oppRows = await db
        .select()
        .from(opportunities)
        .where(
          and(
            eq(opportunities.userId, TEST_USER_ID),
            eq(opportunities.externalId, '006B8'),
          ),
        );
      expect(oppRows).toHaveLength(0);
    },
  );
});
