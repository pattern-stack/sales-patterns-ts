import { describe, expect, it } from 'bun:test';
import type { SalesforceRecord } from '@integrations/adapters/crm';
import {
  suggestCanonicalState,
  toCanonicalAccount,
  toCanonicalContact,
  toCanonicalOpportunity,
  toCanonicalOpportunityContactAssociation,
  toCrmFieldDescriptor,
  toCrmPicklistValues,
} from '../salesforce-mapper';
import { CanonicalStageState } from '@integrations/ports/crm-types';

const oppRecord: SalesforceRecord = {
  attributes: { type: 'Opportunity', url: '/services/data/v60.0/sobjects/Opportunity/006xx' },
  Id: '006xx',
  Name: 'Acme Deal',
  StageName: 'Proposal/Price Quote',
  Amount: 12500.5,
  CloseDate: '2026-06-30',
  IsClosed: false,
  IsWon: false,
  OwnerId: '005abc',
  AccountId: '001xyz',
  RecordTypeId: '012xxx',
  LastModifiedDate: '2026-04-18T12:00:00.000Z',
  SystemModstamp: '2026-04-18T12:00:00.000Z',
  Custom_Field__c: 'custom value',
};

describe('salesforce-mapper', () => {
  it('toCanonicalOpportunity maps core fields + fields bag', () => {
    const result = toCanonicalOpportunity(oppRecord);
    expect(result.type).toBe('opportunity');
    expect(result.externalId).toBe('006xx');
    expect(result.name).toBe('Acme Deal');
    expect(result.stage).toBe('Proposal/Price Quote');
    expect(result.amount).toBe(12500.5);
    expect(result.closeDate).toEqual(new Date('2026-06-30'));
    expect(result.isClosed).toBe(false);
    expect(result.accountExternalId).toBe('001xyz');
    expect(result.recordTypeExternalId).toBe('012xxx');
    expect(result.lastModifiedAt.toISOString()).toBe('2026-04-18T12:00:00.000Z');
    // fields bag retains both core + custom keys (attributes excluded)
    expect(result.fields.Custom_Field__c).toBe('custom value');
    expect(result.fields.Amount).toBe(12500.5);
    expect(result.fields.attributes).toBeUndefined();
    // providerMetadata carries SObject url/type
    expect(result.providerMetadata.sobjectType).toBe('Opportunity');
  });

  it("toCanonicalOpportunity stamps pipelineExternalId='default' (SFDC has one synthetic pipeline)", () => {
    const result = toCanonicalOpportunity(oppRecord);
    expect(result.pipelineExternalId).toBe('default');
  });

  it('toCanonicalOpportunity throws when Id is missing', () => {
    expect(() =>
      toCanonicalOpportunity({ attributes: { type: 'Opportunity', url: '' } } as SalesforceRecord),
    ).toThrow(/missing Id/);
  });

  it('toCanonicalAccount handles self-ref parent', () => {
    const record: SalesforceRecord = {
      attributes: { type: 'Account', url: '/' },
      Id: '001a',
      Name: 'Acme',
      Website: 'https://acme.example',
      ParentId: '001parent',
      LastModifiedDate: '2026-04-01T00:00:00.000Z',
    };
    const result = toCanonicalAccount(record);
    expect(result.parentAccountExternalId).toBe('001parent');
    expect(result.website).toBe('https://acme.example');
  });

  it('toCanonicalContact preserves nullable firstName', () => {
    const record: SalesforceRecord = {
      attributes: { type: 'Contact', url: '/' },
      Id: '003a',
      FirstName: null,
      LastName: 'Doe',
      Email: 'jane@example.com',
      AccountId: '001xyz',
      LastModifiedDate: '2026-04-10T00:00:00.000Z',
    };
    const result = toCanonicalContact(record);
    expect(result.firstName).toBeNull();
    expect(result.lastName).toBe('Doe');
    expect(result.email).toBe('jane@example.com');
    expect(result.accountExternalId).toBe('001xyz');
  });

  it('toCanonicalOpportunityContactAssociation captures role + isPrimary', () => {
    const result = toCanonicalOpportunityContactAssociation({
      attributes: { type: 'OpportunityContactRole', url: '/' },
      Id: '0xyz',
      OpportunityId: '006xx',
      ContactId: '003a',
      Role: 'Economic Buyer',
      IsPrimary: true,
    });
    expect(result.type).toBe('opportunity_contact');
    expect(result.sourceExternalId).toBe('006xx');
    expect(result.targetExternalId).toBe('003a');
    expect(result.metadata.role).toBe('Economic Buyer');
    expect(result.metadata.isPrimary).toBe(true);
  });

  it('toCrmFieldDescriptor marks picklist + required', () => {
    const descriptor = toCrmFieldDescriptor({
      name: 'StageName',
      label: 'Stage',
      type: 'picklist',
      custom: false,
      nillable: false,
      updateable: true,
      createable: true,
      picklistValues: [],
      referenceTo: [],
    } as unknown as Parameters<typeof toCrmFieldDescriptor>[0]);
    expect(descriptor.isPicklist).toBe(true);
    expect(descriptor.isRequired).toBe(true);
    expect(descriptor.isCustom).toBe(false);
  });

  it('toCrmPicklistValues extracts only picklist-type fields', () => {
    const picklists = toCrmPicklistValues({
      fields: [
        {
          name: 'StageName',
          type: 'picklist',
          picklistValues: [
            { value: 'Prospecting', label: 'Prospecting', active: true, defaultValue: true },
            { value: 'Closed Lost', label: 'Lost', active: true, defaultValue: false },
          ],
        },
        {
          name: 'Name',
          type: 'string',
          picklistValues: [],
        },
      ],
    } as unknown as Parameters<typeof toCrmPicklistValues>[0]);
    expect(picklists.StageName).toHaveLength(2);
    expect(picklists.StageName?.[0]?.isDefault).toBe(true);
    expect(picklists.Name).toBeUndefined();
  });

  describe('suggestCanonicalState', () => {
    it('maps closed-won and closed-lost via flags', () => {
      expect(suggestCanonicalState('Closed Won', true, true)).toBe(
        CanonicalStageState.ClosedWon,
      );
      expect(suggestCanonicalState('Closed Lost', true, false)).toBe(
        CanonicalStageState.ClosedLost,
      );
    });
    it('classifies common stage names', () => {
      expect(suggestCanonicalState('Prospecting', false, false)).toBe(
        CanonicalStageState.Qualifying,
      );
      expect(suggestCanonicalState('Proposal/Price Quote', false, false)).toBe(
        CanonicalStageState.Proposing,
      );
      expect(suggestCanonicalState('Negotiation/Review', false, false)).toBe(
        CanonicalStageState.Negotiating,
      );
      expect(suggestCanonicalState('Demo Scheduled', false, false)).toBe(
        CanonicalStageState.Developing,
      );
    });
  });
});
