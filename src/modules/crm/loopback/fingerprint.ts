/**
 * Stable fingerprint hash for loopback detection.
 *
 * Requirements: same input → same fingerprint (order-independent), cheap
 * to compute, small string. FNV-1a over canonicalized JSON (sorted keys,
 * undefined stripped, dates ISO-stringified). Equality-only; not cryptographic.
 */

function canonicalize(value: unknown): unknown {
  if (value === null || value === undefined) return null;
  if (value instanceof Date) return value.toISOString();
  if (Array.isArray(value)) return value.map(canonicalize);
  if (typeof value === 'object') {
    return Object.entries(value as Record<string, unknown>)
      .filter(([, v]) => v !== undefined)
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([k, v]) => [k, canonicalize(v)]);
  }
  return value;
}

function fnv1a(input: string): string {
  let hash = 0x811c9dc5;
  for (let i = 0; i < input.length; i++) {
    hash ^= input.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193) >>> 0;
  }
  return hash.toString(16).padStart(8, '0');
}

export function fingerprintFields(fields: Record<string, unknown>): string {
  return fnv1a(JSON.stringify(canonicalize(fields)));
}
