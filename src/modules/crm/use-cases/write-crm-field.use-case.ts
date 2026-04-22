import { withAuthRetry } from '@subsystems/auth';
import { fingerprintFields, type ILoopbackFingerprintStore } from '../loopback';
import type { IAuthStrategy, ICrmPort } from '@integrations/ports/crm.port';
import type { CrmEntityType } from '@integrations/ports/crm-types';

/**
 * Outbound CRM writes + loopback fingerprint recording (spec Layer 3 write path).
 *
 * Every outbound create/update records a fingerprint in the loopback store.
 * The inbound sync path (B4's SyncCrmEntitiesUseCase) SHOULD consult the same
 * store before accepting a record back from the adapter — if the fingerprint
 * matches, the record is our own echo (SFDC modstamp tick from our PATCH) and
 * can be skipped. Wiring that check into B4 happens during B7 module wiring;
 * the store interface is shared already.
 *
 * All adapter calls are wrapped in withAuthRetry: resolve creds → run →
 * on SessionExpired refresh + retry once → propagate.
 */
export interface WriteCrmFieldUseCaseOptions {
  adapter: ICrmPort;
  authStrategy: IAuthStrategy;
  fingerprints: ILoopbackFingerprintStore;
}

export interface CreateInput {
  integrationId: string;
  entityType: CrmEntityType;
  fields: Record<string, unknown>;
}

export interface UpdateInput {
  integrationId: string;
  entityType: CrmEntityType;
  externalId: string;
  fields: Record<string, unknown>;
}

export interface UpdateManyInput {
  integrationId: string;
  entityType: CrmEntityType;
  records: { externalId: string; fields: Record<string, unknown> }[];
}

export class WriteCrmFieldUseCase {
  private readonly adapter: ICrmPort;
  private readonly authStrategy: IAuthStrategy;
  private readonly fingerprints: ILoopbackFingerprintStore;

  constructor(opts: WriteCrmFieldUseCaseOptions) {
    this.adapter = opts.adapter;
    this.authStrategy = opts.authStrategy;
    this.fingerprints = opts.fingerprints;
  }

  async create(input: CreateInput): Promise<{ externalId: string }> {
    const result = await withAuthRetry(
      this.authStrategy,
      input.integrationId,
      (creds) => this.adapter.create(creds, input.entityType, input.fields),
    );
    await this.fingerprints.record(
      input.entityType,
      result.externalId,
      fingerprintFields(input.fields),
    );
    return result;
  }

  async update(input: UpdateInput): Promise<void> {
    await withAuthRetry(
      this.authStrategy,
      input.integrationId,
      (creds) =>
        this.adapter.update(
          creds,
          input.entityType,
          input.externalId,
          input.fields,
        ),
    );
    await this.fingerprints.record(
      input.entityType,
      input.externalId,
      fingerprintFields(input.fields),
    );
  }

  async updateMany(input: UpdateManyInput): Promise<void> {
    if (input.records.length === 0) return;
    await withAuthRetry(
      this.authStrategy,
      input.integrationId,
      (creds) =>
        this.adapter.updateMany(creds, input.entityType, input.records),
    );
    for (const row of input.records) {
      await this.fingerprints.record(
        input.entityType,
        row.externalId,
        fingerprintFields(row.fields),
      );
    }
  }
}

/**
 * Check whether an inbound record matches a recently-recorded outbound
 * fingerprint. Consumer (B4 sync use case) calls this per record; on hit,
 * skip persisting and clear the fingerprint (single-shot suppression).
 *
 * Shipped as a standalone function rather than a method because the
 * inbound side uses a different input shape (canonical model fields bag)
 * than the outbound write input.
 */
export async function isOwnEcho(
  fingerprints: ILoopbackFingerprintStore,
  entityType: CrmEntityType,
  externalId: string,
  fields: Record<string, unknown>,
): Promise<boolean> {
  const entry = await fingerprints.check(entityType, externalId);
  if (!entry) return false;
  const incoming = fingerprintFields(fields);
  if (entry.fingerprint !== incoming) return false;
  await fingerprints.clear(entityType, externalId);
  return true;
}
