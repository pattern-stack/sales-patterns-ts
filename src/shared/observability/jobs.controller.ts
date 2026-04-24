/**
 * Jobs list endpoint for the observability viewer.
 *
 * GET /api/observability/jobs — paginated list of `job_runs` rows shaped
 * for `JobsTable` in the frontend. Separate from codegen-patterns'
 * generated `Job` entity (wrong entity — see jobs.service comment).
 */
import { Controller, Get, Query } from '@nestjs/common';
import { ZodValidationPipe } from '@shared/pipes/zod-validation.pipe';
import { ObservabilityJobsService } from './jobs.service';
import {
  JobsListQuerySchema,
  type JobsListQuery,
  type JobsListResponse,
} from './dto/job-run-view.dto';

@Controller('api/observability')
export class ObservabilityJobsController {
  constructor(private readonly service: ObservabilityJobsService) {}

  @Get('jobs')
  async list(
    @Query(new ZodValidationPipe(JobsListQuerySchema))
    q: JobsListQuery,
  ): Promise<JobsListResponse> {
    return this.service.list(q);
  }
}
