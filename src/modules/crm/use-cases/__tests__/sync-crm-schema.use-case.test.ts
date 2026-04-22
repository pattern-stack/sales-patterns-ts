import { describe, expect, it, mock } from 'bun:test';
import type { CrmCredentials, IAuthStrategy, ICrmPort } from '@integrations/ports/crm.port';
import {
  descriptorToFieldDefinition,
  mapFieldDataType,
  type FieldDefinitionSyncPort,
  type PipelineSyncPort,
  type RecordTypeSyncPort,
  type StageSyncPort,
} from '../sync-crm-schema.contracts';
import { SyncCrmSchemaUseCase } from '../sync-crm-schema.use-case';

const CREDS: CrmCredentials = { accessToken: 'tok', instanceUrl: 'https://ex' };

function makeAdapter(overrides: Partial<ICrmPort>): ICrmPort {
  return {
    authStrategy: { resolve: async () => CREDS },
    syncCapabilities: { inbound: ['polling'], outbound: ['single'] },
    sync: mock() as unknown as ICrmPort['sync'],
    get: mock() as unknown as ICrmPort['get'],
    backfill: mock() as unknown as ICrmPort['backfill'],
    syncAssociations: mock() as unknown as ICrmPort['syncAssociations'],
    create: mock(async () => ({ externalId: 'x' })),
    update: mock(async () => undefined),
    updateMany: mock(async () => undefined),
    describeEntity: mock(async () => []),
    describeStages: mock(async () => []),
    describeRecordTypes: mock(async () => []),
    describePicklists: mock(async () => ({})),
    ...overrides,
  };
}

describe('mapFieldDataType', () => {
  it('maps common SFDC types', () => {
    expect(mapFieldDataType('boolean')).toBe('boolean');
    expect(mapFieldDataType('int')).toBe('integer');
    expect(mapFieldDataType('currency')).toBe('decimal');
    expect(mapFieldDataType('percent')).toBe('decimal');
    expect(mapFieldDataType('date')).toBe('date');
    expect(mapFieldDataType('datetime')).toBe('datetime');
    expect(mapFieldDataType('picklist')).toBe('picklist');
    expect(mapFieldDataType('multipicklist')).toBe('multipicklist');
    expect(mapFieldDataType('reference')).toBe('reference');
  });
  it('falls back to string for unknown types', () => {
    expect(mapFieldDataType('encryptedstring')).toBe('string');
    expect(mapFieldDataType('base64')).toBe('string');
  });
});

describe('descriptorToFieldDefinition', () => {
  it('attaches picklist values only for picklist-type fields', () => {
    const picklists = {
      StageName: [
        { value: 'Prospecting', label: 'Prospect', isDefault: true, isActive: true },
      ],
    };
    const row = descriptorToFieldDefinition(
      'u1',
      'salesforce-crm',
      'opportunity',
      {
        key: 'StageName',
        label: 'Stage',
        type: 'picklist',
        isCustom: false,
        isRequired: true,
        isPicklist: true,
      },
      picklists,
    );
    expect(row.dataType).toBe('picklist');
    expect(row.picklistValues).toHaveLength(1);
  });
  it('null picklist values for non-picklist fields', () => {
    const row = descriptorToFieldDefinition(
      'u1',
      'salesforce-crm',
      'opportunity',
      {
        key: 'Amount',
        label: 'Amount',
        type: 'currency',
        isCustom: false,
        isRequired: false,
        isPicklist: false,
      },
      {},
    );
    expect(row.picklistValues).toBeNull();
    expect(row.dataType).toBe('decimal');
  });
});

describe('SyncCrmSchemaUseCase', () => {
  function makeDeps() {
    return {
      authStrategy: { resolve: mock(async () => CREDS) } as IAuthStrategy,
      fieldDefinitions: {
        upsertByProviderKey: mock(async () => undefined),
      } satisfies FieldDefinitionSyncPort,
      pipelines: {
        upsertByExternalId: mock(async (input: { externalId: string }) => ({
          id: `p-${input.externalId}`,
        })),
      } satisfies PipelineSyncPort,
      stages: {
        upsertByExternalId: mock(async () => undefined),
      } satisfies StageSyncPort,
      recordTypes: {
        upsertByExternalId: mock(async () => undefined),
      } satisfies RecordTypeSyncPort,
    };
  }

  it('syncs field definitions for each entity type with picklist attachment', async () => {
    const describeEntity = mock(async (_c: CrmCredentials, entity: string) => {
      if (entity === 'opportunity') {
        return [
          {
            key: 'StageName',
            label: 'Stage',
            type: 'picklist',
            isCustom: false,
            isRequired: true,
            isPicklist: true,
          },
          {
            key: 'Amount',
            label: 'Amount',
            type: 'currency',
            isCustom: false,
            isRequired: false,
            isPicklist: false,
          },
        ];
      }
      return [];
    });
    const describePicklists = mock(async (_c: CrmCredentials, entity: string) => {
      if (entity === 'opportunity') {
        return {
          StageName: [
            { value: 'Prospecting', label: 'Prospect', isDefault: true, isActive: true },
          ],
        };
      }
      return {};
    });
    const adapter = makeAdapter({
      describeEntity: describeEntity as unknown as ICrmPort['describeEntity'],
      describePicklists: describePicklists as unknown as ICrmPort['describePicklists'],
    });
    const deps = makeDeps();
    const useCase = new SyncCrmSchemaUseCase({ adapter, ...deps });

    const result = await useCase.execute({
      integrationId: 'int-1',
      userId: 'u1',
      provider: 'salesforce-crm',
    });

    expect(result.fieldDefinitions.opportunity).toBe(2);
    expect(result.fieldDefinitions.account).toBe(0);
    expect(deps.fieldDefinitions.upsertByProviderKey).toHaveBeenCalledTimes(2);
    const firstCall = (deps.fieldDefinitions.upsertByProviderKey as unknown as { mock: { calls: unknown[][] } }).mock.calls[0]?.[0] as { key: string; picklistValues: unknown[] | null };
    expect(firstCall.key).toBe('StageName');
    expect(firstCall.picklistValues).toHaveLength(1);
  });

  it('infers a single default pipeline when adapter returns one pipelineExternalId', async () => {
    const describeStages = mock(async () => [
      {
        externalId: 's1',
        name: 'Prospecting',
        canonicalState: 'qualifying' as const,
        pipelineExternalId: 'default',
        displayOrder: 1,
        isClosed: false,
        isWon: false,
        probability: 10,
      },
      {
        externalId: 's2',
        name: 'Closed Won',
        canonicalState: 'closed_won' as const,
        pipelineExternalId: 'default',
        displayOrder: 7,
        isClosed: true,
        isWon: true,
        probability: 100,
      },
    ]);
    const adapter = makeAdapter({
      describeStages: describeStages as unknown as ICrmPort['describeStages'],
    });
    const deps = makeDeps();
    const useCase = new SyncCrmSchemaUseCase({ adapter, ...deps });

    const result = await useCase.execute({
      integrationId: 'int-1',
      userId: 'u1',
      provider: 'salesforce-crm',
    });

    expect(result.pipelines).toBe(1);
    expect(result.stages).toBe(2);
    expect(deps.pipelines.upsertByExternalId).toHaveBeenCalledTimes(1);
    const pipelineCall = (deps.pipelines.upsertByExternalId as unknown as { mock: { calls: unknown[][] } }).mock.calls[0]?.[0] as { isDefault: boolean };
    expect(pipelineCall.isDefault).toBe(true);

    // Stages linked to resolved pipeline id
    const stageCalls = (deps.stages.upsertByExternalId as unknown as { mock: { calls: unknown[][] } }).mock.calls;
    expect((stageCalls[0]?.[0] as { pipelineId: string }).pipelineId).toBe('p-default');
  });

  it('creates distinct pipelines when adapter emits multiple pipelineExternalIds', async () => {
    const describeStages = mock(async () => [
      {
        externalId: 's1',
        name: 'Sales-Qualifying',
        canonicalState: 'qualifying' as const,
        pipelineExternalId: 'sales-pipeline',
        displayOrder: 1,
        isClosed: false,
        isWon: false,
        probability: null,
      },
      {
        externalId: 's2',
        name: 'Renewal-Evaluating',
        canonicalState: 'developing' as const,
        pipelineExternalId: 'renewal-pipeline',
        displayOrder: 1,
        isClosed: false,
        isWon: false,
        probability: null,
      },
    ]);
    const adapter = makeAdapter({
      describeStages: describeStages as unknown as ICrmPort['describeStages'],
    });
    const deps = makeDeps();
    const useCase = new SyncCrmSchemaUseCase({ adapter, ...deps });

    const result = await useCase.execute({
      integrationId: 'int-1',
      userId: 'u1',
      provider: 'salesforce-crm',
    });

    expect(result.pipelines).toBe(2);
    expect(deps.pipelines.upsertByExternalId).toHaveBeenCalledTimes(2);
  });

  it('syncs record types for each entity type', async () => {
    const describeRecordTypes = mock(async (_c: CrmCredentials, entity: string) => [
      { externalId: `${entity}-rt`, name: `${entity} Default`, isActive: true, isDefault: true },
    ]);
    const adapter = makeAdapter({
      describeRecordTypes: describeRecordTypes as unknown as ICrmPort['describeRecordTypes'],
    });
    const deps = makeDeps();
    const useCase = new SyncCrmSchemaUseCase({ adapter, ...deps });

    const result = await useCase.execute({
      integrationId: 'int-1',
      userId: 'u1',
      provider: 'salesforce-crm',
    });

    expect(result.recordTypes.opportunity).toBe(1);
    expect(result.recordTypes.account).toBe(1);
    expect(result.recordTypes.contact).toBe(1);
    expect(deps.recordTypes.upsertByExternalId).toHaveBeenCalledTimes(3);
  });

  it('withAuthRetry wraps adapter schema calls', async () => {
    const resolve = mock(async () => CREDS);
    const auth: IAuthStrategy = { resolve };
    const adapter = makeAdapter({});
    const deps = makeDeps();
    deps.authStrategy = auth;
    const useCase = new SyncCrmSchemaUseCase({ adapter, ...deps });
    await useCase.execute({ integrationId: 'int-1', userId: 'u1', provider: 'salesforce-crm' });
    // 3 entity types × (describeEntity + describePicklists + describeRecordTypes) = 9
    // + 1 describeStages
    expect(resolve).toHaveBeenCalledTimes(10);
  });
});
