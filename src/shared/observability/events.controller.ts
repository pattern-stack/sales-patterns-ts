/**
 * Events list endpoint.
 *
 * GET /api/observability/events — lists `domain_events` filtered by
 * rootRunId / poolId / direction / since / cursor / limit.
 *
 * Not dev-gated (unlike `/dev/status`): this is operator-UI data for the
 * Jobs & Events viewer, safe to expose under normal runtime. Reuses the
 * app's existing guard stack; no bespoke auth.
 *
 * Backend global prefix is NOT set in main.ts (verified) so the literal
 * `@Controller('api/observability')` resolves to `/api/observability/...`
 * — no `/api/api/...` collision risk.
 */
import { Controller, Get, Query } from '@nestjs/common';
import { ZodValidationPipe } from '@shared/pipes/zod-validation.pipe';
import { ObservabilityEventsService } from './events.service';
import {
  EventsListQuerySchema,
  type EventsListQuery,
  type EventsListResponse,
} from './dto/event-view.dto';

@Controller('api/observability')
export class ObservabilityEventsController {
  constructor(private readonly service: ObservabilityEventsService) {}

  @Get('events')
  async list(
    @Query(new ZodValidationPipe(EventsListQuerySchema))
    q: EventsListQuery,
  ): Promise<EventsListResponse> {
    return this.service.list(q);
  }
}
