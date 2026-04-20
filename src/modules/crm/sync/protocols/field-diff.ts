/**
 * Shim — canonical home is `@subsystems/sync/protocols/field-diff`.
 * Remove after import sweep (commit 5 of #11).
 * Uses `export *` (not `export type *`) because field-diff exports Zod schemas (runtime values).
 */
export * from "@subsystems/sync/protocols/field-diff";
