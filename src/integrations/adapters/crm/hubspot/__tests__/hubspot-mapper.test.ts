import { describe, expect, it } from 'bun:test';
import type {
  HubSpotAssociationRef,
  HubSpotCompany,
  HubSpotContact,
  HubSpotDeal,
  HubSpotPipelineStage,
  HubSpotProperty,
} from '@integrations/adapters/crm/hubspot/clients/hubspot-rest.client';
import {
  buildStageLookup,
  toCanonicalAccount,
  toCanonicalContact,
  toCanonicalOpportunity,
  toCanonicalOpportunityContactAssociations,
  toCrmFieldDescriptor,
} from '../hubspot-mapper';

const DEAL: HubSpotDeal = {
  id: '208247109568',
  properties: {
    amount: '260000',
    closedate: '2026-08-15T00:00:00Z',
    createdate: '2026-04-20T12:56:52.990Z',
    dealname: 'Retool — Full Platform',
    dealstage: 'qualifiedtobuy',
    pipeline: 'default',
    hs_lastmodifieddate: '2026-04-20T12:57:58.633Z',
    hs_object_id: '208247109568',
    hubspot_owner_id: '987',
    meridian_custom_arr: '260000',
  },
  createdAt: '2026-04-20T12:56:52.990Z',
  updatedAt: '2026-04-20T12:57:58.633Z',
  archived: false,
};

const STAGES: HubSpotPipelineStage[] = [
  {
    id: 'qualifiedtobuy',
    label: 'Qualified To Buy',
    displayOrder: 1,
    metadata: { probability: '0.4' },
  },
  {
    id: 'closedwon',
    label: 'Closed Won',
    displayOrder: 6,
    metadata: { isClosed: 'true', probability: '1.0' },
  },
  {
    id: 'closedlost',
    label: 'Closed Lost',
    displayOrder: 7,
    metadata: { isClosed: 'true', probability: '0.0' },
  },
];

describe('hubspot-mapper', () => {
  describe('toCanonicalOpportunity', () => {
    it('maps core fields + stamps pipelineExternalId from properties.pipeline', () => {
      const result = toCanonicalOpportunity(DEAL);
      expect(result.type).toBe('opportunity');
      expect(result.externalId).toBe('208247109568');
      expect(result.name).toBe('Retool — Full Platform');
      expect(result.stage).toBe('qualifiedtobuy');
      expect(result.amount).toBe(260000);
      expect(result.closeDate).toEqual(new Date('2026-08-15T00:00:00Z'));
      expect(result.lastModifiedAt.toISOString()).toBe('2026-04-20T12:57:58.633Z');
      expect(result.ownerExternalId).toBe('987');
      expect(result.pipelineExternalId).toBe('default');
      // accountExternalId is stamped later via associations API, not a property
      expect(result.accountExternalId).toBeNull();
      expect(result.recordTypeExternalId).toBeNull();
    });

    it('fields bag carries every HubSpot property including custom ones', () => {
      const result = toCanonicalOpportunity(DEAL);
      expect(result.fields.meridian_custom_arr).toBe('260000');
      expect(result.fields.dealname).toBe('Retool — Full Platform');
      expect(result.fields.hs_object_id).toBe('208247109568');
    });

    it('uses stageLookup when provided to compute isClosed/isWon', () => {
      const lookup = buildStageLookup(STAGES);
      const wonDeal: HubSpotDeal = {
        ...DEAL,
        properties: { ...DEAL.properties, dealstage: 'closedwon' },
      };
      const result = toCanonicalOpportunity(wonDeal, lookup);
      expect(result.isClosed).toBe(true);
      expect(result.isWon).toBe(true);
    });

    it('falls back to stage-name heuristic when no lookup', () => {
      const lostDeal: HubSpotDeal = {
        ...DEAL,
        properties: { ...DEAL.properties, dealstage: 'closedlost' },
      };
      const result = toCanonicalOpportunity(lostDeal);
      expect(result.isClosed).toBe(true);
      expect(result.isWon).toBe(false);
    });

    it('handles missing close_date and missing amount', () => {
      const d: HubSpotDeal = {
        id: '1',
        properties: {
          dealname: 'Untriaged',
          dealstage: 'qualifiedtobuy',
          pipeline: 'default',
          hs_lastmodifieddate: '2026-04-20T00:00:00Z',
        },
      };
      const result = toCanonicalOpportunity(d);
      expect(result.closeDate).toBeNull();
      expect(result.amount).toBeNull();
    });

    it('defaults pipelineExternalId to default when property is missing', () => {
      const d: HubSpotDeal = {
        id: '1',
        properties: {
          dealname: 'x',
          hs_lastmodifieddate: '2026-04-20T00:00:00Z',
        },
      };
      const result = toCanonicalOpportunity(d);
      expect(result.pipelineExternalId).toBe('default');
    });
  });

  describe('toCanonicalAccount', () => {
    it('maps name + website, passes custom properties via fields', () => {
      const company: HubSpotCompany = {
        id: '88',
        properties: {
          name: 'Meridian Labs',
          website: 'https://meridian.example',
          domain: 'meridian.example',
          meridian_tier: 'gold',
          hs_lastmodifieddate: '2026-04-20T00:00:00Z',
        },
      };
      const result = toCanonicalAccount(company);
      expect(result.type).toBe('account');
      expect(result.name).toBe('Meridian Labs');
      expect(result.website).toBe('https://meridian.example');
      expect(result.fields.meridian_tier).toBe('gold');
      expect(result.parentAccountExternalId).toBeNull();
    });

    it('synthesizes website from domain when website is missing', () => {
      const company: HubSpotCompany = {
        id: '88',
        properties: {
          name: 'x',
          domain: 'findtempo.co',
          hs_lastmodifieddate: '2026-04-20T00:00:00Z',
        },
      };
      const result = toCanonicalAccount(company);
      expect(result.website).toBe('https://findtempo.co');
    });

    it('leaves website null when both website and domain are absent', () => {
      const company: HubSpotCompany = {
        id: '88',
        properties: { name: 'x', hs_lastmodifieddate: '2026-04-20T00:00:00Z' },
      };
      const result = toCanonicalAccount(company);
      expect(result.website).toBeNull();
    });

    it('honors custom parent_company_id when present', () => {
      const company: HubSpotCompany = {
        id: '88',
        properties: {
          name: 'Subsidiary',
          parent_company_id: '77',
          hs_lastmodifieddate: '2026-04-20T00:00:00Z',
        },
      };
      const result = toCanonicalAccount(company);
      expect(result.parentAccountExternalId).toBe('77');
    });
  });

  describe('toCanonicalContact', () => {
    it('maps firstname/lastname/email; leaves accountExternalId null', () => {
      const contact: HubSpotContact = {
        id: '99',
        properties: {
          firstname: 'Jane',
          lastname: 'Doe',
          email: 'jane@example.com',
          hs_lastmodifieddate: '2026-04-20T00:00:00Z',
          engagement_source: 'inbound',
        },
      };
      const result = toCanonicalContact(contact);
      expect(result.firstName).toBe('Jane');
      expect(result.lastName).toBe('Doe');
      expect(result.email).toBe('jane@example.com');
      expect(result.accountExternalId).toBeNull();
      expect(result.fields.engagement_source).toBe('inbound');
    });

    it('handles missing firstname without an account', () => {
      const contact: HubSpotContact = {
        id: '99',
        properties: {
          lastname: 'Smith',
          email: 'smith@example.com',
          hs_lastmodifieddate: '2026-04-20T00:00:00Z',
        },
      };
      const result = toCanonicalContact(contact);
      expect(result.firstName).toBeNull();
      expect(result.lastName).toBe('Smith');
    });
  });

  describe('toCanonicalOpportunityContactAssociations', () => {
    it('builds junction shapes from association refs', () => {
      const refs: HubSpotAssociationRef[] = [
        {
          toObjectId: '123',
          associationTypes: [
            { category: 'HUBSPOT_DEFINED', typeId: 3, label: null },
          ],
        },
        {
          toObjectId: '456',
          associationTypes: [
            { category: 'HUBSPOT_DEFINED', typeId: 3, label: null },
            { category: 'USER_DEFINED', typeId: 79, label: 'champion' },
          ],
        },
      ];
      const result = toCanonicalOpportunityContactAssociations('deal-1', refs);
      expect(result).toHaveLength(2);
      expect(result[0].sourceExternalId).toBe('deal-1');
      expect(result[0].targetExternalId).toBe('123');
      expect(result[0].metadata.role).toBeNull();
      expect(result[0].metadata.isPrimary).toBe(false);
      expect(result[1].metadata.role).toBe('champion');
    });

    it('marks primary when the label is named primary', () => {
      const refs: HubSpotAssociationRef[] = [
        {
          toObjectId: '123',
          associationTypes: [
            { category: 'USER_DEFINED', typeId: 10, label: 'Primary' },
          ],
        },
      ];
      const [assoc] = toCanonicalOpportunityContactAssociations('deal-1', refs);
      expect(assoc.metadata.isPrimary).toBe(true);
    });
  });

  describe('buildStageLookup', () => {
    it('marks isClosed=true + isWon=true when probability=1', () => {
      const lookup = buildStageLookup(STAGES);
      expect(lookup.byStageId.get('closedwon')).toEqual({
        isClosed: true,
        isWon: true,
      });
      expect(lookup.byStageId.get('closedlost')).toEqual({
        isClosed: true,
        isWon: false,
      });
      expect(lookup.byStageId.get('qualifiedtobuy')).toEqual({
        isClosed: false,
        isWon: false,
      });
    });
  });

  describe('toCrmFieldDescriptor', () => {
    it('treats hs_ prefixed fields and known core names as non-custom', () => {
      const prop: HubSpotProperty = {
        name: 'hs_object_id',
        label: 'Record ID',
        type: 'number',
        fieldType: 'number',
        groupName: 'dealinformation',
      };
      expect(toCrmFieldDescriptor(prop).isCustom).toBe(false);

      const name: HubSpotProperty = {
        name: 'dealname',
        label: 'Deal Name',
        type: 'string',
        fieldType: 'text',
        groupName: 'dealinformation',
      };
      expect(toCrmFieldDescriptor(name).isCustom).toBe(false);
    });

    it('treats user-named fields as custom', () => {
      const prop: HubSpotProperty = {
        name: 'meridian_custom_arr',
        label: 'Meridian Custom ARR',
        type: 'number',
        fieldType: 'number',
        groupName: 'dealinformation',
      };
      expect(toCrmFieldDescriptor(prop).isCustom).toBe(true);
    });

    it('marks select/radio/checkbox as picklist', () => {
      const prop: HubSpotProperty = {
        name: 'deal_category',
        label: 'Deal Category',
        type: 'enumeration',
        fieldType: 'select',
        groupName: 'dealinformation',
      };
      expect(toCrmFieldDescriptor(prop).isPicklist).toBe(true);
    });
  });
});
