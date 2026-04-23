import { Module } from '@nestjs/common';
import { ScheduleModule } from '@nestjs/schedule';
import { BridgeMetricsReporter } from './bridge-metrics.reporter';
import { StackStatusController } from './stack-status.controller';
import { StackStatusService } from './stack-status.service';

/**
 * ObservabilityModule — app-owned runtime observability providers.
 *
 * Hosts:
 * - `BridgeMetricsReporter` — periodic structured-log sampler over
 *   `bridge_delivery` (see docs/RUNBOOK-bridge.md §Sampler).
 * - `StackStatusService` + `StackStatusController` — dev-only GET
 *   /dev/status snapshot of pools, sync_runs, bridge state, failed jobs,
 *   cursors. Exists to debug live-stack runs against the same topology
 *   that serves production traffic (see docs/handoff-observability-
 *   extraction.md). Slated for extraction into an upstream observability
 *   subsystem once a second consumer materialises.
 *
 * Import AFTER DatabaseModule (for DRIZZLE) and AFTER BridgeModule — the
 * queries depend on `bridge_delivery` + `job_run` + `sync_runs`.
 */
@Module({
  imports: [ScheduleModule.forRoot()],
  providers: [BridgeMetricsReporter, StackStatusService],
  controllers: [StackStatusController],
  exports: [BridgeMetricsReporter, StackStatusService],
})
export class ObservabilityModule {}
