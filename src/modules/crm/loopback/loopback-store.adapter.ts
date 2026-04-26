/**
 * Upstream-interface adapter for the dealbrain loopback fingerprint store.
 *
 * The upstream `@pattern-stack/codegen` sync subsystem's
 * `ILoopbackFingerprintStore<T>` interface (#226-5, ADR-033) defines:
 *   `isEchoOfOwnWrite(entityType, externalId, record): Promise<boolean>`
 *
 * Dealbrain's existing `StubLoopbackFingerprintStore` (Stack D / task #22)
 * exposes `check / record / clear` instead. This adapter bridges the two
 * interfaces so the config-driven `OpportunitySyncSourceModule` (#226-7)
 * can compose `createLoopbackMiddleware(store)` without modifying the
 * existing stub (which is also consumed by the legacy change-source path).
 *
 * The `isEchoOfOwnWrite` logic mirrors what `HubSpotPollChangeSourceBase`
 * does inline:
 *   1. Fetch stored fingerprint for (entityType, externalId).
 *   2. Compare against `fingerprintFields(record)`.
 *   3. On MATCH — clear the entry (single-shot suppression) and return true.
 *   4. On MISMATCH — return false (legitimate external edit).
 *
 * Phase 4 / follow-up: replace `StubLoopbackFingerprintStore` with the
 * Redis-backed store and unify to the upstream interface. Until then this
 * adapter keeps the two paths independently testable.
 */

import type { ILoopbackFingerprintStore as UpstreamLoopbackStore } from "@shared/subsystems/sync";
import type { ILoopbackFingerprintStore as DealbrainLoopbackStore } from "./loopback-fingerprint.store";
import { fingerprintFields } from "./fingerprint";

/**
 * Wraps a dealbrain `ILoopbackFingerprintStore` (check/clear interface)
 * in the upstream `ILoopbackFingerprintStore<T>` (isEchoOfOwnWrite interface).
 */
export class LoopbackStoreAdapter<T>
  implements UpstreamLoopbackStore<T>
{
  constructor(
    private readonly inner: DealbrainLoopbackStore,
    /** Canonical entity type string (e.g. `'opportunity'`). */
    private readonly entityType: string,
  ) {}

  async isEchoOfOwnWrite(
    entityType: string,
    externalId: string,
    record: T,
  ): Promise<boolean> {
    // Prefer the constructor-bound entityType (more specific) but fall
    // through to the argument for callers that don't set it at construction.
    const type = this.entityType || entityType;
    const stored = await this.inner.check(type as Parameters<DealbrainLoopbackStore["check"]>[0], externalId);
    if (stored === null) return false;

    const incoming = fingerprintFields(record as unknown as Record<string, unknown>);
    if (stored.fingerprint !== incoming) return false;

    // Match — clear the entry (single-shot suppression) and suppress this change.
    await this.inner.clear(type as Parameters<DealbrainLoopbackStore["clear"]>[0], externalId);
    return true;
  }
}
