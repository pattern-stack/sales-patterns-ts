import type { CrmEntityType } from '@integrations/ports/crm-types';

/**
 * Loopback prevention cache — outbound fingerprints stored with a short TTL.
 *
 * Hybrid approach per spec: when we push an update we record
 * `{entityType, externalId, fingerprint, timestamp}`. Inbound sync asks
 * "did we just write these exact values?" — if yes the record is our own
 * echo via modstamp, skip it. Fingerprint is a stable hash of the
 * normalized payload (see fingerprint.ts).
 *
 * Interface so B7 can DI-swap to a Redis impl when the cache subsystem
 * lands. Stub (this file) is Map-based with lazy TTL sweep on read.
 */
export interface LoopbackFingerprint {
  fingerprint: string;
  recordedAt: Date;
}

export interface ILoopbackFingerprintStore {
  record(
    entityType: CrmEntityType,
    externalId: string,
    fingerprint: string,
  ): Promise<void>;
  check(
    entityType: CrmEntityType,
    externalId: string,
  ): Promise<LoopbackFingerprint | null>;
  clear(entityType: CrmEntityType, externalId: string): Promise<void>;
}

export interface StubLoopbackFingerprintStoreOptions {
  /** TTL in ms. Records older than this are treated as absent. Default 60s. */
  ttlMs?: number;
  /** Clock for tests. Defaults to Date.now(). */
  now?: () => number;
}

// TODO(Stack D / task #22): replace with Redis-backed store for cross-process loopback suppression
export class StubLoopbackFingerprintStore implements ILoopbackFingerprintStore {
  private readonly store = new Map<string, { fingerprint: string; expiresAt: number; recordedAt: number }>();
  private readonly ttlMs: number;
  private readonly now: () => number;

  constructor(opts: StubLoopbackFingerprintStoreOptions = {}) {
    this.ttlMs = opts.ttlMs ?? 60_000;
    this.now = opts.now ?? (() => Date.now());
  }

  async record(
    entityType: CrmEntityType,
    externalId: string,
    fingerprint: string,
  ): Promise<void> {
    const recordedAt = this.now();
    this.store.set(this.key(entityType, externalId), {
      fingerprint,
      recordedAt,
      expiresAt: recordedAt + this.ttlMs,
    });
  }

  async check(
    entityType: CrmEntityType,
    externalId: string,
  ): Promise<LoopbackFingerprint | null> {
    const entry = this.store.get(this.key(entityType, externalId));
    if (!entry) return null;
    if (entry.expiresAt <= this.now()) {
      this.store.delete(this.key(entityType, externalId));
      return null;
    }
    return { fingerprint: entry.fingerprint, recordedAt: new Date(entry.recordedAt) };
  }

  async clear(entityType: CrmEntityType, externalId: string): Promise<void> {
    this.store.delete(this.key(entityType, externalId));
  }

  private key(entityType: string, externalId: string): string {
    return `${entityType}:${externalId}`;
  }
}
