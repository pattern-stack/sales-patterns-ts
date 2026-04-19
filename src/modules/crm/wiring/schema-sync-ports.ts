import type { FieldDefinition } from '@modules/field_definitions/field_definition.entity';
import type { FieldDefinitionRepository } from '@modules/field_definitions/field_definition.repository';
import type { FieldDefinitionService } from '@modules/field_definitions/field_definition.service';
import type { Pipeline } from '@modules/pipelines/pipeline.entity';
import type { PipelineRepository } from '@modules/pipelines/pipeline.repository';
import type { PipelineService } from '@modules/pipelines/pipeline.service';
import type { RecordType } from '@modules/record_types/record_type.entity';
import type { RecordTypeRepository } from '@modules/record_types/record_type.repository';
import type { RecordTypeService } from '@modules/record_types/record_type.service';
import type { Stage } from '@modules/stages/stage.entity';
import type { StageRepository } from '@modules/stages/stage.repository';
import type { StageService } from '@modules/stages/stage.service';
import type {
  FieldDefinitionSyncPort,
  PipelineSyncPort,
  RecordTypeSyncPort,
  StageSyncPort,
} from '../use-cases/sync-crm-schema.contracts';

/**
 * Wiring adapters from real schema services → B6 SyncPort interfaces.
 *
 * All ports implement upsert-by-external-id: look up existing row via
 * repo.findBy…, create if absent, update if present. Keeps B6's use case
 * oblivious to Drizzle and service lifecycle events.
 */

export function createFieldDefinitionSyncPort(
  service: FieldDefinitionService,
  repo: FieldDefinitionRepository,
): FieldDefinitionSyncPort {
  return {
    async upsertByProviderKey(input) {
      const existing = await repo.findByUserIdAndEntityTypeAndKey(
        input.userId,
        input.entityType,
        input.key,
      );
      const row: Partial<FieldDefinition> = {
        userId: input.userId,
        entityType: input.entityType,
        provider: input.provider,
        key: input.key,
        label: input.label,
        dataType: input.dataType,
        isRequired: input.isRequired,
        isCustom: input.isCustom,
        picklistValues: input.picklistValues,
      };
      if (existing) {
        await service.update(existing.id, row);
      } else {
        await service.create(row);
      }
    },
  };
}

export function createPipelineSyncPort(
  service: PipelineService,
  repo: PipelineRepository,
): PipelineSyncPort {
  return {
    async upsertByExternalId(input) {
      const existing = await findByUserIdAndExternalId(repo, input.userId, input.externalId);
      const row: Partial<Pipeline> = {
        userId: input.userId,
        provider: input.provider,
        externalId: input.externalId,
        name: input.name,
        isDefault: input.isDefault,
        displayOrder: input.displayOrder,
      };
      if (existing) {
        const updated = await service.update(existing.id, row);
        return { id: updated.id };
      }
      const created = await service.create(row);
      return { id: created.id };
    },
  };
}

export function createStageSyncPort(
  service: StageService,
  repo: StageRepository,
): StageSyncPort {
  return {
    async upsertByExternalId(input) {
      const existing = await findByUserIdAndExternalId(repo, input.userId, input.externalId);
      const row: Partial<Stage> = {
        userId: input.userId,
        pipelineId: input.pipelineId,
        externalId: input.externalId,
        name: input.name,
        canonicalState: input.canonicalState,
        displayOrder: input.displayOrder,
        isClosed: input.isClosed,
        isWon: input.isWon,
        probability:
          input.probability !== null && input.probability !== undefined
            ? String(input.probability)
            : null,
      };
      if (existing) {
        await service.update(existing.id, row);
      } else {
        await service.create(row);
      }
    },
  };
}

export function createRecordTypeSyncPort(
  service: RecordTypeService,
  repo: RecordTypeRepository,
): RecordTypeSyncPort {
  return {
    async upsertByExternalId(input) {
      const existing = await findByUserIdAndExternalId(repo, input.userId, input.externalId);
      const row: Partial<RecordType> = {
        userId: input.userId,
        provider: input.provider,
        entityType: input.entityType,
        externalId: input.externalId,
        name: input.name,
      };
      if (existing) {
        await service.update(existing.id, row);
      } else {
        await service.create(row);
      }
    },
  };
}

/**
 * Shared lookup helper — base-family repositories don't auto-generate a
 * findByUserIdAndExternalId, so we fall back to list + filter. Tolerable at
 * onboarding scale (schema sync = tens of rows per entity); replace with a
 * query method once codegen `queries:` block supports composite lookups.
 */
async function findByUserIdAndExternalId<
  T extends { id: string; userId: string; externalId: string | null },
>(
  repo: { list(): Promise<T[]> },
  userId: string,
  externalId: string,
): Promise<T | null> {
  const rows = await repo.list();
  return rows.find((r) => r.userId === userId && r.externalId === externalId) ?? null;
}
