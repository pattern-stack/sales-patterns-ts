/**
 * GET /api/observability/correlations/:rootRunId — stitched timeline
 * for a given rootRunId UUID. Non-UUID path returns 400 via Zod pipe.
 */
import { Controller, Get, Param } from '@nestjs/common';
import { z } from 'zod';
import { ZodValidationPipe } from '@shared/pipes/zod-validation.pipe';
import { CorrelationsService } from './correlations.service';
import type { CorrelationResponse } from './dto/correlation-view.dto';

const RootRunIdParam = z.string().uuid();

@Controller('api/observability/correlations')
export class CorrelationsController {
  constructor(private readonly service: CorrelationsService) {}

  @Get(':rootRunId')
  async getByRootRunId(
    @Param('rootRunId', new ZodValidationPipe(RootRunIdParam))
    rootRunId: string,
  ): Promise<CorrelationResponse> {
    return this.service.getByRootRunId(rootRunId);
  }
}
