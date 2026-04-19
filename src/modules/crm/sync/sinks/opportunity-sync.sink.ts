import { Inject, Injectable } from '@nestjs/common';
import { DRIZZLE, type DrizzleDB } from '@shared/database/database.module';
import { OpportunityService } from '@modules/opportunities/opportunity.service';
import { OpportunityRepository } from '@modules/opportunities/opportunity.repository';
import { AccountRepository } from '@modules/accounts/account.repository';
import type { Opportunity } from '@modules/opportunities/opportunity.entity';
import type { CanonicalOpportunity } from '../../models/canonical-opportunity';
import type { ISyncSink } from '../protocols';

const PROVIDER = 'salesforce-crm';

@Injectable()
export class OpportunitySyncSink implements ISyncSink<CanonicalOpportunity> {
  constructor(
    private readonly opportunities: OpportunityService,
    private readonly opportunityRepo: OpportunityRepository,
    private readonly accountRepo: AccountRepository,
    @Inject(DRIZZLE) private readonly db: DrizzleDB,
  ) {}

  async findByExternalId(
    userId: string,
    externalId: string,
  ): Promise<CanonicalOpportunity | null> {
    const row = await this.opportunityRepo.findByUserIdAndExternalId(userId, externalId);
    if (!row) return null;
    return this.localToCanonical(row, await this.accountExternalId(row.accountId));
  }

  async upsertByExternalId(
    userId: string,
    record: CanonicalOpportunity,
  ): Promise<{ id: string; saved: CanonicalOpportunity }> {
    const accountId = record.accountExternalId
      ? await this.localAccountId(userId, record.accountExternalId)
      : null;

    const write: Partial<Opportunity> = {
      userId,
      externalId: record.externalId,
      provider: PROVIDER,
      name: record.name,
      stageName: record.stage,
      amount: record.amount !== null ? record.amount.toString() : null,
      closeDate: record.closeDate,
      isClosed: record.isClosed,
      isWon: record.isWon,
      ownerExternalId: record.ownerExternalId,
      accountId,
      providerMetadata: record.providerMetadata,
    };

    return this.db.transaction(async (tx) => {
      const existing = await this.opportunityRepo.findByUserIdAndExternalId(
        userId,
        record.externalId,
      );
      const saved = existing
        ? await this.opportunities.update(existing.id, write, tx)
        : await this.opportunities.create(write, tx);

      // Phase 1: skip EAV dual-write. Adapter delivers raw SFDC field names
      // (e.g. `Custom_ARR__c`) but no `field_definitions` rows exist for this
      // org until the schema-sync-first flow lands (smoke-findings D9 / D13).
      // Re-enable after D9: `await this.fieldValues.upsertFieldsTransactional(
      //   'opportunity', saved.id, userId, record.fields, tx)`

      return {
        id: saved.id,
        saved: this.localToCanonical(saved, record.accountExternalId),
      };
    });
  }

  async softDeleteByExternalId(
    userId: string,
    externalId: string,
  ): Promise<{ id: string } | null> {
    const existing = await this.opportunityRepo.findByUserIdAndExternalId(userId, externalId);
    if (!existing) return null;
    await this.opportunities.delete(existing.id);
    return { id: existing.id };
  }

  private localToCanonical(
    row: Opportunity,
    accountExternalId: string | null,
  ): CanonicalOpportunity {
    return {
      type: 'opportunity',
      externalId: row.externalId ?? '',
      lastModifiedAt: row.updatedAt,
      fields: {},
      providerMetadata: (row.providerMetadata as Record<string, unknown>) ?? {},
      name: row.name,
      stage: row.stageName,
      amount: row.amount !== null ? Number(row.amount) : null,
      closeDate: row.closeDate,
      isClosed: row.isClosed,
      isWon: row.isWon,
      ownerExternalId: row.ownerExternalId,
      accountExternalId,
      recordTypeExternalId: null,
    };
  }

  private async localAccountId(userId: string, externalId: string): Promise<string | null> {
    const acct = await this.accountRepo.findByUserIdAndExternalId(userId, externalId);
    return acct?.id ?? null;
  }

  private async accountExternalId(localId: string | null): Promise<string | null> {
    if (!localId) return null;
    const acct = await this.accountRepo.findById(localId);
    return acct?.externalId ?? null;
  }
}
