import type { DiffResult, FieldDiff, IFieldDiffer } from '../protocols';

/**
 * Default IFieldDiffer — deep-equals every field of T except an ignore list.
 *
 * When `providerChangedFields` is supplied (CDC), restricts comparison to
 * those fields. Otherwise walks every key present on either side and flags
 * structural differences via `JSON.stringify` equality (handles nested
 * objects, arrays, and `Date` instances via their serialized form).
 *
 * Creates collapse to `{ from: null, to: <value> }`; deletes to
 * `{ from: <value>, to: null }`; no-changes to `'noop'`.
 */
export interface DeepEqualDifferOptions {
  /** Keys to ignore even when values differ. Defaults to row-metadata columns. */
  ignore?: ReadonlyArray<string>;
}

const DEFAULT_IGNORE = [
  'id',
  'createdAt',
  'updatedAt',
  'deletedAt',
  'providerMetadata',
  'providerMetadataRaw',
  // Canonical-sync metadata — bumps on every sync even when no semantic change
  'type',
  'lastModifiedAt',
  // Phase 1 scope: skip EAV bag diffing; covered once schema-sync + EAV merge
  // lands (see smoke-test findings D13)
  'fields',
] as const;

export class DeepEqualDiffer<T extends Record<string, unknown>> implements IFieldDiffer<T> {
  private readonly ignore: ReadonlySet<string>;

  constructor(opts: DeepEqualDifferOptions = {}) {
    this.ignore = new Set(opts.ignore ?? DEFAULT_IGNORE);
  }

  diff(existing: T | null, incoming: T, providerChangedFields?: string[]): DiffResult {
    if (existing === null) {
      return this.createDiff(incoming);
    }

    const result: FieldDiff = {};
    const keys = providerChangedFields
      ? providerChangedFields.filter((k) => !this.ignore.has(k))
      : this.keysToCompare(existing, incoming);

    for (const key of keys) {
      const before = existing[key];
      const after = incoming[key];
      if (!this.equals(before, after)) {
        result[key] = { from: this.serialize(before), to: this.serialize(after) };
      }
    }

    return Object.keys(result).length === 0 ? 'noop' : result;
  }

  private createDiff(incoming: T): FieldDiff {
    const result: FieldDiff = {};
    for (const [key, value] of Object.entries(incoming)) {
      if (this.ignore.has(key)) continue;
      if (value === null || value === undefined) continue;
      result[key] = { from: null, to: this.serialize(value) };
    }
    return result;
  }

  private keysToCompare(a: T, b: T): string[] {
    const keys = new Set<string>();
    for (const k of Object.keys(a)) if (!this.ignore.has(k)) keys.add(k);
    for (const k of Object.keys(b)) if (!this.ignore.has(k)) keys.add(k);
    return [...keys];
  }

  private equals(a: unknown, b: unknown): boolean {
    if (a === b) return true;
    if (a === null || a === undefined) return b === null || b === undefined;
    if (b === null || b === undefined) return false;
    if (a instanceof Date || b instanceof Date) {
      const sa = a instanceof Date ? a.toISOString() : String(a);
      const sb = b instanceof Date ? b.toISOString() : String(b);
      return sa === sb;
    }
    // Normalize numbers stored as decimal strings vs numbers.
    if (typeof a === 'string' && typeof b === 'number') return a === String(b);
    if (typeof a === 'number' && typeof b === 'string') return String(a) === b;
    return JSON.stringify(a) === JSON.stringify(b);
  }

  private serialize(v: unknown): unknown {
    if (v instanceof Date) return v.toISOString();
    return v ?? null;
  }
}
