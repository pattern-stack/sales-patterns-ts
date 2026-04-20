import { describe, expect, it } from 'bun:test';
import {
  HubSpotRateLimitError,
  HubSpotSessionExpiredError,
} from '../../clients';
import type { CrmCredentials, IAuthStrategy } from '../../ports/crm.port';
import { HubSpotCrmAdapter } from '../hubspot-crm.adapter';

type FetchLike = (
  input: string | URL | Request,
  init?: RequestInit,
) => Promise<Response>;

const CREDS: CrmCredentials = { accessToken: 'tok' };
const AUTH: IAuthStrategy = { resolve: async () => CREDS };

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json' },
  });
}

function routedFetch(
  handlers: Array<{
    matcher: (url: string, init?: RequestInit) => boolean;
    response: Response;
  }>,
): FetchLike {
  return async (input, init) => {
    const url = String(input);
    for (const h of handlers) {
      if (h.matcher(url, init)) return h.response;
    }
    throw new Error(`no matching handler for ${init?.method ?? 'GET'} ${url}`);
  };
}

function matchPath(path: string) {
  return (url: string) => url.includes(path);
}

describe('HubSpotCrmAdapter', () => {
  describe('sync(opportunity)', () => {
    it('returns canonical opportunities with advanced cursor and stamps pipelineExternalId', async () => {
      const fetchImpl = routedFetch([
        // listPipelines for stage lookup (cache miss)
        {
          matcher: matchPath('/crm/v3/pipelines/deals'),
          response: jsonResponse({
            results: [
              {
                id: 'default',
                label: 'Sales Pipeline',
                displayOrder: 0,
                stages: [
                  {
                    id: 'qualifiedtobuy',
                    label: 'Qualified',
                    displayOrder: 1,
                    metadata: { probability: '0.4' },
                  },
                  {
                    id: 'closedwon',
                    label: 'Won',
                    displayOrder: 6,
                    metadata: { isClosed: 'true', probability: '1.0' },
                  },
                ],
              },
            ],
          }),
        },
        // deals/search page
        {
          matcher: matchPath('/crm/v3/objects/deals/search'),
          response: jsonResponse({
            total: 2,
            results: [
              {
                id: 'd1',
                properties: {
                  dealname: 'Deal A',
                  dealstage: 'qualifiedtobuy',
                  pipeline: 'default',
                  amount: '100',
                  closedate: '2026-07-01T00:00:00Z',
                  hs_lastmodifieddate: '2026-04-18T10:00:00Z',
                },
              },
              {
                id: 'd2',
                properties: {
                  dealname: 'Deal B',
                  dealstage: 'closedwon',
                  pipeline: 'default',
                  hs_lastmodifieddate: '2026-04-18T11:00:00Z',
                },
              },
            ],
            paging: { next: { after: 'cur1' } },
          }),
        },
      ]);
      const adapter = new HubSpotCrmAdapter({
        authStrategy: AUTH,
        fetch: fetchImpl,
      });

      const result = await adapter.sync(CREDS, 'opportunity', {});
      expect(result.records).toHaveLength(2);
      expect(result.records[0]?.name).toBe('Deal A');
      expect(result.records[0]?.pipelineExternalId).toBe('default');
      expect(result.records[1]?.isClosed).toBe(true);
      expect(result.records[1]?.isWon).toBe(true);
      expect(result.cursor.opportunity).toBe('2026-04-18T11:00:00.000Z');
      expect(result.hasMore).toBe(true);
    });

    it('applies since-cursor to the Search API filter', async () => {
      const sentBodies: string[] = [];
      const fetchImpl: FetchLike = async (input, init) => {
        const url = String(input);
        if (url.includes('/crm/v3/pipelines/deals')) {
          return jsonResponse({ results: [] });
        }
        if (url.includes('/crm/v3/objects/deals/search')) {
          sentBodies.push(String(init?.body));
          return jsonResponse({ total: 0, results: [] });
        }
        throw new Error(`unmatched ${url}`);
      };
      const adapter = new HubSpotCrmAdapter({ authStrategy: AUTH, fetch: fetchImpl });
      await adapter.sync(CREDS, 'opportunity', {
        opportunity: '2026-04-01T00:00:00.000Z',
      });
      const body = JSON.parse(sentBodies[0]);
      const filter = body.filterGroups[0].filters[0];
      expect(filter.propertyName).toBe('hs_lastmodifieddate');
      expect(filter.operator).toBe('GTE');
      // epoch millis for 2026-04-01T00:00:00.000Z
      expect(filter.value).toBe(String(new Date('2026-04-01T00:00:00.000Z').getTime()));
    });

    it('forwards pageSize via Search API limit', async () => {
      const seenBodies: string[] = [];
      const fetchImpl: FetchLike = async (input, init) => {
        const url = String(input);
        if (url.includes('/pipelines/')) return jsonResponse({ results: [] });
        seenBodies.push(String(init?.body));
        return jsonResponse({ total: 0, results: [] });
      };
      const adapter = new HubSpotCrmAdapter({ authStrategy: AUTH, fetch: fetchImpl });
      await adapter.sync(CREDS, 'opportunity', {}, { pageSize: 25 });
      const body = JSON.parse(seenBodies[0]);
      expect(body.limit).toBe(25);
    });
  });

  describe('sync(account) + sync(contact)', () => {
    it('account sync hits /companies/search and skips pipeline lookup', async () => {
      let pipelineCalled = false;
      const fetchImpl: FetchLike = async (input) => {
        const url = String(input);
        if (url.includes('/pipelines/')) {
          pipelineCalled = true;
          return jsonResponse({ results: [] });
        }
        if (url.includes('/crm/v3/objects/companies/search')) {
          return jsonResponse({
            results: [
              {
                id: 'c1',
                properties: {
                  name: 'Meridian',
                  domain: 'meridian.example',
                  hs_lastmodifieddate: '2026-04-10T00:00:00Z',
                },
              },
            ],
          });
        }
        throw new Error(`unmatched ${url}`);
      };
      const adapter = new HubSpotCrmAdapter({ authStrategy: AUTH, fetch: fetchImpl });
      const result = await adapter.sync(CREDS, 'account', {});
      expect(pipelineCalled).toBe(false);
      expect(result.records[0]?.name).toBe('Meridian');
      expect(result.records[0]?.website).toBe('https://meridian.example');
    });

    it('contact sync returns canonical contacts', async () => {
      const fetchImpl: FetchLike = async (input) => {
        if (String(input).includes('/crm/v3/objects/contacts/search')) {
          return jsonResponse({
            results: [
              {
                id: 'ct1',
                properties: {
                  firstname: 'Jane',
                  lastname: 'Doe',
                  email: 'jane@example.com',
                  hs_lastmodifieddate: '2026-04-01T00:00:00Z',
                },
              },
            ],
          });
        }
        throw new Error('unexpected');
      };
      const adapter = new HubSpotCrmAdapter({ authStrategy: AUTH, fetch: fetchImpl });
      const result = await adapter.sync(CREDS, 'contact', {});
      expect(result.records[0]?.firstName).toBe('Jane');
      expect(result.records[0]?.email).toBe('jane@example.com');
    });
  });

  describe('get', () => {
    it('get(opportunity) single-record + uses stage lookup for flags', async () => {
      const fetchImpl: FetchLike = async (input) => {
        const url = String(input);
        if (url.includes('/pipelines/deals')) {
          return jsonResponse({
            results: [
              {
                id: 'default',
                label: 'Sales',
                displayOrder: 0,
                stages: [
                  {
                    id: 'closedlost',
                    label: 'Lost',
                    displayOrder: 7,
                    metadata: { isClosed: 'true', probability: '0.0' },
                  },
                ],
              },
            ],
          });
        }
        if (url.includes('/crm/v3/objects/deals/d1')) {
          return jsonResponse({
            id: 'd1',
            properties: {
              dealname: 'Lost Deal',
              dealstage: 'closedlost',
              pipeline: 'default',
              hs_lastmodifieddate: '2026-04-01T00:00:00Z',
            },
          });
        }
        throw new Error(`unmatched ${url}`);
      };
      const adapter = new HubSpotCrmAdapter({ authStrategy: AUTH, fetch: fetchImpl });
      const rec = await adapter.get(CREDS, 'opportunity', 'd1');
      expect(rec?.isClosed).toBe(true);
      expect(rec?.isWon).toBe(false);
    });

    it('get(account) projects properties list into the URL', async () => {
      let seenUrl = '';
      const fetchImpl: FetchLike = async (input) => {
        seenUrl = String(input);
        return jsonResponse({
          id: 'c1',
          properties: { name: 'X', hs_lastmodifieddate: '2026-04-01T00:00:00Z' },
        });
      };
      const adapter = new HubSpotCrmAdapter({ authStrategy: AUTH, fetch: fetchImpl });
      await adapter.get(CREDS, 'account', 'c1');
      expect(seenUrl).toContain('properties=');
      expect(seenUrl).toContain('name');
    });
  });

  describe('backfill', () => {
    it('by externalIds issues one get per id', async () => {
      const calls: string[] = [];
      const fetchImpl: FetchLike = async (input) => {
        const url = String(input);
        calls.push(url);
        if (url.includes('/pipelines/deals'))
          return jsonResponse({ results: [] });
        return jsonResponse({
          id: url.split('/').pop() ?? '?',
          properties: {
            dealname: 'X',
            pipeline: 'default',
            hs_lastmodifieddate: '2026-04-01T00:00:00Z',
          },
        });
      };
      const adapter = new HubSpotCrmAdapter({ authStrategy: AUTH, fetch: fetchImpl });
      const result = await adapter.backfill(CREDS, 'opportunity', {
        externalIds: ['d1', 'd2', 'd3'],
      });
      expect(result.records).toHaveLength(3);
      expect(calls.filter((u) => u.includes('/crm/v3/objects/deals/d'))).toHaveLength(
        3,
      );
    });

    it('by modifiedSince uses search endpoint', async () => {
      let searchCalled = false;
      const fetchImpl: FetchLike = async (input) => {
        const url = String(input);
        if (url.includes('/pipelines/'))
          return jsonResponse({ results: [] });
        if (url.includes('/search')) {
          searchCalled = true;
          return jsonResponse({ total: 0, results: [] });
        }
        throw new Error(`unmatched ${url}`);
      };
      const adapter = new HubSpotCrmAdapter({ authStrategy: AUTH, fetch: fetchImpl });
      await adapter.backfill(CREDS, 'opportunity', {
        modifiedSince: new Date('2026-01-01T00:00:00Z'),
      });
      expect(searchCalled).toBe(true);
    });
  });

  describe('syncAssociations(opportunity_contact)', () => {
    it('walks deals + their contact associations, emits junctions', async () => {
      const fetchImpl: FetchLike = async (input) => {
        const url = String(input);
        if (url.includes('/crm/v3/objects/deals/search')) {
          return jsonResponse({
            total: 2,
            results: [
              {
                id: 'd1',
                properties: { hs_lastmodifieddate: '2026-04-18T10:00:00Z' },
              },
              {
                id: 'd2',
                properties: { hs_lastmodifieddate: '2026-04-18T11:00:00Z' },
              },
            ],
          });
        }
        if (url.includes('/crm/v4/objects/deal/d1/associations/contact')) {
          return jsonResponse({
            results: [
              {
                toObjectId: 'ct1',
                associationTypes: [
                  { category: 'HUBSPOT_DEFINED', typeId: 3, label: null },
                ],
              },
            ],
          });
        }
        if (url.includes('/crm/v4/objects/deal/d2/associations/contact')) {
          return jsonResponse({
            results: [
              {
                toObjectId: 'ct2',
                associationTypes: [
                  { category: 'USER_DEFINED', typeId: 79, label: 'champion' },
                ],
              },
            ],
          });
        }
        throw new Error(`unmatched ${url}`);
      };
      const adapter = new HubSpotCrmAdapter({ authStrategy: AUTH, fetch: fetchImpl });
      const result = await adapter.syncAssociations(CREDS, 'opportunity_contact', {});
      expect(result.records).toHaveLength(2);
      expect(result.records[0].sourceExternalId).toBe('d1');
      expect(result.records[1].metadata.role).toBe('champion');
      expect(result.cursor.opportunity_contact).toBe('2026-04-18T11:00:00Z');
    });

    it('throws on unsupported association types', async () => {
      const adapter = new HubSpotCrmAdapter({
        authStrategy: AUTH,
        fetch: async () => jsonResponse({}),
      });
      await expect(
        // @ts-expect-error — testing unsupported type
        adapter.syncAssociations(CREDS, 'not_a_real_assoc', {}),
      ).rejects.toThrow(/Unsupported association type/);
    });
  });

  describe('error wrapping', () => {
    it('converts 401 into HubSpotSessionExpiredError', async () => {
      const fetchImpl: FetchLike = async () =>
        new Response(JSON.stringify({ message: 'expired' }), { status: 401 });
      const adapter = new HubSpotCrmAdapter({ authStrategy: AUTH, fetch: fetchImpl });
      await expect(adapter.sync(CREDS, 'account', {})).rejects.toBeInstanceOf(
        HubSpotSessionExpiredError,
      );
    });

    it('converts 429 into HubSpotRateLimitError', async () => {
      const fetchImpl: FetchLike = async () =>
        new Response(JSON.stringify({ retryAfter: 10 }), { status: 429 });
      const adapter = new HubSpotCrmAdapter({ authStrategy: AUTH, fetch: fetchImpl });
      let caught: unknown;
      try {
        await adapter.sync(CREDS, 'account', {});
      } catch (e) {
        caught = e;
      }
      expect(caught).toBeInstanceOf(HubSpotRateLimitError);
      expect((caught as HubSpotRateLimitError).retryAfter).toBe(10);
    });
  });

  describe('outbound stubs + describe stubs', () => {
    it('create/update/updateMany throw not-implemented', () => {
      const adapter = new HubSpotCrmAdapter({
        authStrategy: AUTH,
        fetch: async () => jsonResponse({}),
      });
      expect(() => adapter.create()).toThrow(/not yet implemented/);
      expect(() => adapter.update()).toThrow(/not yet implemented/);
      expect(() => adapter.updateMany()).toThrow(/not yet implemented/);
    });

    it('describe methods throw HS-5 placeholder errors', () => {
      const adapter = new HubSpotCrmAdapter({
        authStrategy: AUTH,
        fetch: async () => jsonResponse({}),
      });
      expect(() => adapter.describeEntity()).toThrow(/HS-5/);
      expect(() => adapter.describeStages()).toThrow(/HS-5/);
    });
  });

  describe('custom properties', () => {
    it('merges opts.customProperties into the search properties list', async () => {
      const seenBodies: string[] = [];
      const fetchImpl: FetchLike = async (input, init) => {
        const url = String(input);
        if (url.includes('/pipelines/'))
          return jsonResponse({ results: [] });
        if (url.includes('/search')) {
          seenBodies.push(String(init?.body));
          return jsonResponse({ total: 0, results: [] });
        }
        throw new Error(`unmatched ${url}`);
      };
      const adapter = new HubSpotCrmAdapter({
        authStrategy: AUTH,
        fetch: fetchImpl,
        customProperties: {
          opportunity: ['meridian_custom_arr', 'deal_category'],
        },
      });
      await adapter.sync(CREDS, 'opportunity', {});
      const body = JSON.parse(seenBodies[0]);
      expect(body.properties).toEqual(expect.arrayContaining(['meridian_custom_arr']));
      expect(body.properties).toEqual(expect.arrayContaining(['deal_category']));
      expect(body.properties).toEqual(expect.arrayContaining(['dealname']));
    });
  });
});
