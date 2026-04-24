import { Module } from '@nestjs/common';
import { StackStatusController } from './stack-status.controller';
import { StackStatusService } from './stack-status.service';
import { ObservabilityEventsController } from './events.controller';
import { ObservabilityEventsService } from './events.service';
import { ObservabilityJobsController } from './jobs.controller';
import { ObservabilityJobsService } from './jobs.service';
import { CorrelationsController } from './correlations.controller';
import { CorrelationsService } from './correlations.service';
import { HealthController } from './health.controller';

/**
 * DevStatusModule — dealbrain-specific HTTP glue for `GET /dev/status`.
 *
 * Post-#195: the heavy lifting (protocol + backend + BridgeMetricsReporter)
 * now lives upstream in `@pattern-stack/codegen` — see
 * `ObservabilityModule.forRoot({ backend: 'drizzle', reporters: { bridgeMetrics: true } })`
 * in `app.module.ts`. This module just owns:
 *
 *   - `StackStatusController` — `/dev/status` route (NODE_ENV-gated).
 *   - `StackStatusService` — response-shape composer that calls the
 *     upstream `IObservabilityService`.
 *
 * Both are dealbrain-specific:
 *   - The route path + 404-in-prod gating is our convention.
 *   - The "last-5-per-integration" sync-run fan-out response shape is
 *     our existing consumer contract; the upstream core contract is
 *     `getRecentSyncRuns(limit, integrationId?)` and we compose the
 *     fan-out on top.
 *
 * Renamed from the old `ObservabilityModule` wrapper that also hosted
 * the BridgeMetricsReporter — that reporter moved upstream (opt-in via
 * `reporters: { bridgeMetrics: true }` on the upstream module).
 */
@Module({
  providers: [
    StackStatusService,
    ObservabilityEventsService,
    ObservabilityJobsService,
    CorrelationsService,
  ],
  controllers: [
    StackStatusController,
    ObservabilityEventsController,
    ObservabilityJobsController,
    CorrelationsController,
    HealthController,
  ],
  exports: [
    StackStatusService,
    ObservabilityEventsService,
    ObservabilityJobsService,
    CorrelationsService,
  ],
})
export class DevStatusModule {}
