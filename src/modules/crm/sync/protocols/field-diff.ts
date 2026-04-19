import { z } from 'zod';

/**
 * Structured per-field change. Enforced shape for `sync_run_items.changed_fields`
 * per ADR-0003.
 *
 * `created` items set `from: null, to: <value>` for every non-null field.
 * `deleted` items set `from: <value>, to: null`.
 * `noop` items carry `{}`.
 */
export const FieldDiffValueSchema = z.object({
  from: z.unknown(),
  to: z.unknown(),
});

export const FieldDiffSchema = z.record(z.string(), FieldDiffValueSchema);

export type FieldDiffValue = z.infer<typeof FieldDiffValueSchema>;
export type FieldDiff = z.infer<typeof FieldDiffSchema>;

/** Result of comparing a new record against its existing local state. */
export type DiffResult = FieldDiff | 'noop';

/**
 * Pluggable differ. Default is deep-equal over every field except an
 * ignore list (`updated_at` and other row metadata); CDC-aware differs can
 * skip comparison for fields the provider didn't flag as changed.
 */
export interface IFieldDiffer<T> {
  /**
   * @param existing — current local state, or `null` when the record is new
   * @param incoming — the canonical record coming from the adapter
   * @param providerChangedFields — optional hint from CDC-capable sources;
   *   when present, differ may restrict the comparison to these fields
   */
  diff(
    existing: T | null,
    incoming: T,
    providerChangedFields?: string[],
  ): DiffResult;
}
