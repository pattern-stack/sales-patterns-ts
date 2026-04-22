import { Module } from '@nestjs/common';
import { ScheduleModule } from '@nestjs/schedule';
import { BridgeMetricsReporter } from './bridge-metrics.reporter';

/**
 * ObservabilityModule — CRM-owned runtime observability providers.
 *
 * Currently hosts `BridgeMetricsReporter`. Designed to be the landing place
 * for future CRM-side observability services (e.g. sync-run health, OAuth
 * refresh stats) that consume subsystem state without editing vendored code.
 *
 * Import AFTER DatabaseModule (for DRIZZLE) and AFTER BridgeModule — the
 * reporter queries `bridge_delivery`, which BridgeModule's migration creates.
 */
@Module({
  imports: [ScheduleModule.forRoot()],
  providers: [BridgeMetricsReporter],
  exports: [BridgeMetricsReporter],
})
export class ObservabilityModule {}
