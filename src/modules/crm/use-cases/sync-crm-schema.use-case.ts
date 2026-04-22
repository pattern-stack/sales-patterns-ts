import { withAuthRetry } from '@subsystems/auth';
import type { IAuthStrategy, ICrmPort } from '@integrations/ports/crm.port';
import type { CrmEntityType } from '@integrations/ports/crm-types';
import {
  descriptorToFieldDefinition,
  type FieldDefinitionSyncPort,
  type PipelineSyncPort,
  type RecordTypeSyncPort,
  type StageSyncPort,
} from './sync-crm-schema.contracts';

export interface SyncCrmSchemaInput {
  integrationId: string;
  userId: string;
  provider: string;
}

export interface SyncCrmSchemaResult {
  fieldDefinitions: Record<CrmEntityType, number>;
  pipelines: number;
  stages: number;
  recordTypes: Record<CrmEntityType, number>;
}

export interface SyncCrmSchemaUseCaseOptions {
  adapter: ICrmPort;
  authStrategy: IAuthStrategy;
  fieldDefinitions: FieldDefinitionSyncPort;
  pipelines: PipelineSyncPort;
  stages: StageSyncPort;
  recordTypes: RecordTypeSyncPort;
}

/**
 * Schema discovery + persistence (spec Stack 2 Branch 6).
 *
 * Pulls field definitions, record types, stages + pipelines, and picklist
 * values from the adapter and upserts into the canonical schema tables.
 *
 * Runs as an onboarding step and on explicit resync — NOT part of the
 * inbound row-sync loop (B4). Stage canonical_state is auto-suggested
 * via `suggestCanonicalState` from B3; orgs override at onboarding.
 *
 * Per-entity scope: opportunity / account / contact. Stages describe
 * OpportunityStage only (SFDC convention). Pipelines are emitted by the
 * adapter (SFDC returns a synthetic default).
 */
export class SyncCrmSchemaUseCase {
  private readonly adapter: ICrmPort;
  private readonly authStrategy: IAuthStrategy;
  private readonly fieldDefinitions: FieldDefinitionSyncPort;
  private readonly pipelines: PipelineSyncPort;
  private readonly stages: StageSyncPort;
  private readonly recordTypes: RecordTypeSyncPort;

  constructor(opts: SyncCrmSchemaUseCaseOptions) {
    this.adapter = opts.adapter;
    this.authStrategy = opts.authStrategy;
    this.fieldDefinitions = opts.fieldDefinitions;
    this.pipelines = opts.pipelines;
    this.stages = opts.stages;
    this.recordTypes = opts.recordTypes;
  }

  async execute(input: SyncCrmSchemaInput): Promise<SyncCrmSchemaResult> {
    const entityTypes: CrmEntityType[] = ['opportunity', 'account', 'contact'];

    const fieldCounts: Record<CrmEntityType, number> = {
      opportunity: 0,
      account: 0,
      contact: 0,
    };
    const recordTypeCounts: Record<CrmEntityType, number> = {
      opportunity: 0,
      account: 0,
      contact: 0,
    };

    for (const entityType of entityTypes) {
      fieldCounts[entityType] = await this.syncFieldDefinitions(input, entityType);
      recordTypeCounts[entityType] = await this.syncRecordTypes(input, entityType);
    }

    const { pipelineCount, stageCount } = await this.syncPipelinesAndStages(input);

    return {
      fieldDefinitions: fieldCounts,
      pipelines: pipelineCount,
      stages: stageCount,
      recordTypes: recordTypeCounts,
    };
  }

  private async syncFieldDefinitions(
    input: SyncCrmSchemaInput,
    entityType: CrmEntityType,
  ): Promise<number> {
    const descriptors = await withAuthRetry(
      this.authStrategy,
      input.integrationId,
      (creds) => this.adapter.describeEntity(creds, entityType),
    );
    const picklists = await withAuthRetry(
      this.authStrategy,
      input.integrationId,
      (creds) => this.adapter.describePicklists(creds, entityType),
    );
    for (const descriptor of descriptors) {
      const row = descriptorToFieldDefinition(
        input.userId,
        input.provider,
        entityType,
        descriptor,
        picklists,
      );
      await this.fieldDefinitions.upsertByProviderKey(row);
    }
    return descriptors.length;
  }

  private async syncRecordTypes(
    input: SyncCrmSchemaInput,
    entityType: CrmEntityType,
  ): Promise<number> {
    const rows = await withAuthRetry(
      this.authStrategy,
      input.integrationId,
      (creds) => this.adapter.describeRecordTypes(creds, entityType),
    );
    for (const row of rows) {
      await this.recordTypes.upsertByExternalId({
        userId: input.userId,
        provider: input.provider,
        entityType,
        externalId: row.externalId,
        name: row.name,
      });
    }
    return rows.length;
  }

  private async syncPipelinesAndStages(
    input: SyncCrmSchemaInput,
  ): Promise<{ pipelineCount: number; stageCount: number }> {
    // describeStages returns stages with pipelineExternalId baked in.
    // SFDC emits a single synthetic default pipeline; HubSpot emits real ones.
    // We infer pipeline rows from distinct pipelineExternalIds on the stage set.
    const stages = await withAuthRetry(
      this.authStrategy,
      input.integrationId,
      (creds) => this.adapter.describeStages(creds),
    );

    const pipelineIds = new Map<string, { id: string }>();
    const seenPipelineDisplayOrder = new Map<string, number>();
    for (const stage of stages) {
      if (!pipelineIds.has(stage.pipelineExternalId)) {
        seenPipelineDisplayOrder.set(
          stage.pipelineExternalId,
          pipelineIds.size,
        );
      }
    }
    for (const [externalId, displayOrder] of seenPipelineDisplayOrder) {
      const pipeline = await this.pipelines.upsertByExternalId({
        userId: input.userId,
        provider: input.provider,
        externalId,
        name: externalId === 'default' ? 'Sales Pipeline' : externalId,
        isDefault: externalId === 'default' || displayOrder === 0,
        displayOrder,
      });
      pipelineIds.set(externalId, pipeline);
    }

    for (const stage of stages) {
      const pipeline = pipelineIds.get(stage.pipelineExternalId);
      if (!pipeline) continue;
      await this.stages.upsertByExternalId({
        userId: input.userId,
        pipelineId: pipeline.id,
        externalId: stage.externalId,
        name: stage.name,
        canonicalState: stage.canonicalState,
        displayOrder: stage.displayOrder,
        isClosed: stage.isClosed,
        isWon: stage.isWon,
        probability: stage.probability,
      });
    }

    return { pipelineCount: pipelineIds.size, stageCount: stages.length };
  }
}
