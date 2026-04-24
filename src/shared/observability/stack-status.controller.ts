/**
 * Dev-only stack status endpoint.
 *
 * GET /dev/status → JSON snapshot of pool depths, recent sync_runs,
 * bridge delivery state, recent failed jobs, and cursor state.
 *
 * Gated on `NODE_ENV !== 'production'` — the route returns 404 in prod so
 * the surface never leaks even if the module is imported by mistake.
 *
 * Post-#195: the SQL moved upstream into `@pattern-stack/codegen`'s
 * ObservabilityModule. This controller stays here because `/dev/status`
 * and the response shape are dealbrain-specific glue; see
 * `dev-status.module.ts`.
 */
import { Controller, Get, NotFoundException } from '@nestjs/common';
import { StackStatusService, type StackStatus } from './stack-status.service';

@Controller('dev')
export class StackStatusController {
  constructor(private readonly service: StackStatusService) {}

  @Get('status')
  async status(): Promise<StackStatus> {
    if (process.env.NODE_ENV === 'production') {
      throw new NotFoundException();
    }
    return this.service.snapshot();
  }
}
