/**
 * AsyncLocalStorage that carries the current job's correlation primitives
 * (rootRunId, runId, tenantId) for the duration of `handler.run(ctx)`.
 *
 * Why: events emitted deep in the call stack (entity lifecycle, EAV
 * field_changed, downstream service calls) need rootRunId on their
 * metadata so the observability viewer can correlate them with the
 * job_run that produced them. Threading rootRunId through every service
 * signature is verbose and easy to drop. ALS makes it ambient — the
 * event-bus backends (`DrizzleEventBus`, `MemoryEventBus`, `RedisEventBus`)
 * read this on every publish and merge into `event.metadata` only when
 * the caller hasn't already supplied one.
 *
 * Set by JobWorker around `handler.run(ctx)`. Read by event-bus backends.
 * Lives entirely in the worker process — read paths in non-job contexts
 * (HTTP requests, ad-hoc scripts) get an empty store and behave as before.
 */
import { AsyncLocalStorage } from 'node:async_hooks';

export interface JobContextAlsStore {
  rootRunId: string;
  runId: string;
  tenantId: string | null;
}

export const jobContextAls = new AsyncLocalStorage<JobContextAlsStore>();

export function getCurrentJobContext(): JobContextAlsStore | undefined {
  return jobContextAls.getStore();
}
