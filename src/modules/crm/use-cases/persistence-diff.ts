import type {
  AccountExistingRow,
  AccountWriteInput,
  ContactExistingRow,
  ContactWriteInput,
  OpportunityExistingRow,
  OpportunityWriteInput,
} from './sync-crm-entities.contracts';

/**
 * Pure column-equality helpers used by SyncCrmEntitiesUseCase to skip the
 * `service.update()` call (and downstream lifecycle event emission) when the
 * incoming canonical record is byte-identical to the existing row.
 *
 * Why here, not on the service: deciding "did anything change in this
 * aggregate's full surface (columns + EAV)" is a cross-domain composition.
 * Per ADR-13 revised (specs/2026-04-18-adr-13-14-eav-and-patterns.md) and
 * ADR-004, that decision belongs in the use case layer. The service layer
 * stays pure-own-domain; the use case composes column diff + EAV diff.
 *
 * Normalization rules:
 * - amount: incoming write is `number | null`; stored row column is the
 *   Drizzle `numeric` type which returns `string | null`. We normalize the
 *   write side via String() before comparing.
 * - closeDate: both sides are Date | null; equality via getTime().
 * - Missing fields on `existing` (not present on the row shape) are ignored
 *   — only the columns the sink writes are compared.
 * - providerMetadata is intentionally NOT compared. HubSpot/Salesforce
 *   refresh metadata on every read (timestamps, hashes); diffing it would
 *   defeat the whole idempotency guarantee. The only canonical signal that
 *   "the record changed" is a column or EAV value change.
 */

export function opportunityChanged(
  existing: OpportunityExistingRow,
  write: OpportunityWriteInput,
): boolean {
  const writeAmount = write.amount !== null ? String(write.amount) : null;
  const diffs: string[] = [];
  if (existing.name !== write.name) diffs.push(`name: ${JSON.stringify(existing.name)} → ${JSON.stringify(write.name)}`);
  if (existing.stageName !== write.stageName) diffs.push(`stageName: ${JSON.stringify(existing.stageName)} → ${JSON.stringify(write.stageName)}`);
  if (existing.amount !== writeAmount) diffs.push(`amount: ${JSON.stringify(existing.amount)} → ${JSON.stringify(writeAmount)}`);
  if (!sameDate(existing.closeDate, write.closeDate)) diffs.push(`closeDate: ${existing.closeDate?.toISOString() ?? 'null'} → ${write.closeDate?.toISOString() ?? 'null'}`);
  if (existing.isClosed !== write.isClosed) diffs.push(`isClosed: ${existing.isClosed} → ${write.isClosed}`);
  if (existing.isWon !== write.isWon) diffs.push(`isWon: ${existing.isWon} → ${write.isWon}`);
  if (existing.ownerExternalId !== write.ownerExternalId) diffs.push(`ownerExternalId: ${JSON.stringify(existing.ownerExternalId)} → ${JSON.stringify(write.ownerExternalId)}`);
  if (existing.accountId !== write.accountId) diffs.push(`accountId: ${JSON.stringify(existing.accountId)} → ${JSON.stringify(write.accountId)}`);
  if (diffs.length > 0) appendDiagnostic(`opp ${existing.id} differs: ${diffs.join(' | ')}`);
  return diffs.length > 0;
}

export function accountChanged(
  existing: AccountExistingRow,
  write: AccountWriteInput,
): boolean {
  const diffs: string[] = [];
  if (existing.name !== write.name) diffs.push(`name: ${JSON.stringify(existing.name)} → ${JSON.stringify(write.name)}`);
  if (existing.website !== write.website) diffs.push(`website: ${JSON.stringify(existing.website)} → ${JSON.stringify(write.website)}`);
  if (existing.parentAccountId !== write.parentAccountId) diffs.push(`parentAccountId: ${JSON.stringify(existing.parentAccountId)} → ${JSON.stringify(write.parentAccountId)}`);
  if (diffs.length > 0) appendDiagnostic(`acct ${existing.id} differs: ${diffs.join(' | ')}`);
  return diffs.length > 0;
}

function appendDiagnostic(line: string): void {
  void Bun.file('/tmp/dealbrain-persist-diff.log').text().catch(() => '').then((prev) =>
    Bun.write('/tmp/dealbrain-persist-diff.log', new Blob([prev + `[persist-diff] ${line}\n`])),
  );
}

export function contactChanged(
  existing: ContactExistingRow,
  write: ContactWriteInput,
): boolean {
  return (
    existing.firstName !== write.firstName ||
    existing.lastName !== write.lastName ||
    existing.email !== write.email ||
    existing.accountId !== write.accountId
  );
}

function sameDate(a: Date | null, b: Date | null): boolean {
  if (a === null && b === null) return true;
  if (a === null || b === null) return false;
  return a.getTime() === b.getTime();
}
