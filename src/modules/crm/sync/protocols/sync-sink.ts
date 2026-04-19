/**
 * Write surface for the generic orchestrator. One per canonical entity type.
 *
 * Implementations compose the entity's service + (when `eav: true`)
 * FieldValueService inside a single transaction, splitting `{ fields, ...core }`
 * as the adapter delivered it. Per spec §3 and ADR-13-revised.
 *
 * The orchestrator calls `findByExternalId` for the diff, then
 * `upsertByExternalId` to apply. Both must address rows by provider id,
 * not local uuid.
 */
export interface ISyncSink<T extends { externalId?: string | null }> {
  /** Local state or null. Used by the differ. */
  findByExternalId(externalId: string): Promise<T | null>;

  /**
   * Insert or update by external_id. Returns the saved canonical record.
   * Implementations must:
   *   - run inside a single DB transaction when the entity has EAV fields
   *   - split `{ fields, ...core }` from `record` if T has the `fields` bag
   *   - set `provider` / `external_id` / `user_id` from the record
   */
  upsertByExternalId(record: T & { userId: string }): Promise<T>;

  /** Soft-delete by external_id. Called on `Change.operation === 'deleted'`. */
  softDeleteByExternalId(externalId: string, userId: string): Promise<void>;
}
