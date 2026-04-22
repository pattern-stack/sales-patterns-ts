/**
 * BridgeMetricsReporter tests — drive `tick()` directly against a stubbed
 * Drizzle select chain so we verify log shape without standing up Postgres.
 * The reporter's SQL correctness is covered by the RUNBOOK's query set
 * (operator-facing); the test here fences the log contract that tooling
 * and the runbook rely on.
 */
import { afterEach, beforeEach, describe, expect, it } from 'bun:test';
import { Logger } from '@nestjs/common';
import { SchedulerRegistry } from '@nestjs/schedule';

import { BridgeMetricsReporter, type BridgeMetricsRow } from '../bridge-metrics.reporter';
import type { DrizzleDB } from '../../database/database.module';

type LogCall = { level: 'log' | 'warn' | 'error'; message: string };

function captureLogger(): { calls: LogCall[]; restore: () => void } {
  const calls: LogCall[] = [];
  const origLog = Logger.prototype.log;
  const origWarn = Logger.prototype.warn;
  const origError = Logger.prototype.error;

  Logger.prototype.log = function (msg: unknown) {
    calls.push({ level: 'log', message: String(msg) });
  } as never;
  Logger.prototype.warn = function (msg: unknown) {
    calls.push({ level: 'warn', message: String(msg) });
  } as never;
  Logger.prototype.error = function (msg: unknown) {
    calls.push({ level: 'error', message: String(msg) });
  } as never;

  return {
    calls,
    restore: () => {
      Logger.prototype.log = origLog;
      Logger.prototype.warn = origWarn;
      Logger.prototype.error = origError;
    },
  };
}

/**
 * Minimal drizzle-select stub — returns whatever rows are handed to it.
 * The reporter calls `.select({...}).from(t).innerJoin(...).where(...).groupBy(...)`
 * and awaits the final builder; each method returns `this` until the
 * awaited terminal resolves to the rows array.
 */
function stubDb(rows: Array<{
  status: string;
  eventType: string;
  skipReason: string | null;
  count: number;
}>): DrizzleDB {
  const builder: Record<string, unknown> = {};
  const chain = new Proxy(builder, {
    get(_target, prop) {
      if (prop === 'then') {
        // Support `await builder` — resolve to rows.
        return (resolve: (v: unknown) => void) => resolve(rows);
      }
      // every other method returns the same chainable proxy
      return () => chain;
    },
  });
  return {
    select: () => chain,
  } as unknown as DrizzleDB;
}

describe('BridgeMetricsReporter.tick', () => {
  let capture: ReturnType<typeof captureLogger>;

  beforeEach(() => {
    capture = captureLogger();
    delete process.env['BRIDGE_METRICS_INTERVAL_MS'];
  });

  afterEach(() => {
    capture.restore();
  });

  it('emits a heartbeat when no rows transitioned in the window', async () => {
    const reporter = new BridgeMetricsReporter(stubDb([]), new SchedulerRegistry());

    const result = await reporter.tick();
    expect(result.rows).toEqual([]);

    const log = capture.calls.find((c) => c.level === 'log' && c.message.includes('tick=empty'));
    expect(log).toBeDefined();
    expect(log!.message).toMatch(/window=\[.+\.\..+\]/);
  });

  it('emits a detail line with grouped counts when rows are present', async () => {
    const rows = [
      { status: 'delivered', eventType: 'crm_entity_persisted', skipReason: null, count: 14 },
      { status: 'skipped', eventType: 'crm_entity_persisted', skipReason: 'predicate_false', count: 2 },
      { status: 'failed', eventType: 'crm_sync_failed', skipReason: null, count: 1 },
    ];
    const reporter = new BridgeMetricsReporter(stubDb(rows), new SchedulerRegistry());

    const result = await reporter.tick();
    expect(result.rows).toEqual(rows as BridgeMetricsRow[]);

    const log = capture.calls.find(
      (c) => c.level === 'log' && c.message.startsWith('bridge_metrics tick '),
    );
    expect(log).toBeDefined();

    // Totals object present and correct
    expect(log!.message).toContain('"delivered":14');
    expect(log!.message).toContain('"skipped":2');
    expect(log!.message).toContain('"failed":1');

    // Detail encodes event type + status + skip_reason
    expect(log!.message).toContain('crm_entity_persisted|delivered=14');
    expect(log!.message).toContain('crm_entity_persisted|skipped:predicate_false=2');
    expect(log!.message).toContain('crm_sync_failed|failed=1');
  });

  it('advances the window — second tick starts where the first ended', async () => {
    const reporter = new BridgeMetricsReporter(stubDb([]), new SchedulerRegistry());
    const first = await reporter.tick();
    const second = await reporter.tick();

    // Tick #2's windowStart equals tick #1's windowEnd (state advances
    // deterministically so no row is double-counted across ticks).
    expect(second.windowStart.getTime()).toBe(first.windowEnd.getTime());
  });

  it('logs an error and returns empty rows when the query throws', async () => {
    const brokenDb = {
      select: () => {
        throw new Error('DB unreachable');
      },
    } as unknown as DrizzleDB;

    const reporter = new BridgeMetricsReporter(brokenDb, new SchedulerRegistry());
    const result = await reporter.tick();

    expect(result.rows).toEqual([]);
    const err = capture.calls.find((c) => c.level === 'error');
    expect(err).toBeDefined();
    expect(err!.message).toContain('bridge metrics sample failed');
  });
});

describe('BridgeMetricsReporter — interval resolution', () => {
  let capture: ReturnType<typeof captureLogger>;

  beforeEach(() => {
    capture = captureLogger();
  });

  afterEach(() => {
    capture.restore();
    delete process.env['BRIDGE_METRICS_INTERVAL_MS'];
  });

  it('uses the default 60s when env is unset', () => {
    delete process.env['BRIDGE_METRICS_INTERVAL_MS'];
    const reporter = new BridgeMetricsReporter(stubDb([]), new SchedulerRegistry());
    reporter.onModuleInit();
    const startLog = capture.calls.find((c) => c.message.includes('BridgeMetricsReporter starting'));
    expect(startLog?.message).toContain('intervalMs=60000');
    reporter.onModuleDestroy();
  });

  it('honors BRIDGE_METRICS_INTERVAL_MS when set to a valid value', () => {
    process.env['BRIDGE_METRICS_INTERVAL_MS'] = '5000';
    const reporter = new BridgeMetricsReporter(stubDb([]), new SchedulerRegistry());
    reporter.onModuleInit();
    const startLog = capture.calls.find((c) => c.message.includes('BridgeMetricsReporter starting'));
    expect(startLog?.message).toContain('intervalMs=5000');
    reporter.onModuleDestroy();
  });

  it('falls back to default on an invalid env value (< 1s)', () => {
    process.env['BRIDGE_METRICS_INTERVAL_MS'] = '50';
    const reporter = new BridgeMetricsReporter(stubDb([]), new SchedulerRegistry());
    reporter.onModuleInit();
    const startLog = capture.calls.find((c) => c.message.includes('BridgeMetricsReporter starting'));
    expect(startLog?.message).toContain('intervalMs=60000');
    // And warns about the ignored value
    const warn = capture.calls.find(
      (c) => c.level === 'warn' && c.message.includes("Ignoring BRIDGE_METRICS_INTERVAL_MS='50'"),
    );
    expect(warn).toBeDefined();
    reporter.onModuleDestroy();
  });
});
