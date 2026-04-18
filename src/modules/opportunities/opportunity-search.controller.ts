import {
  BadRequestException,
  Controller,
  Get,
  Query,
} from '@nestjs/common';
import { z } from 'zod';
import { PaginationSchema } from '@shared/http/pagination';
import { SearchOpportunitiesUseCase } from './use-cases/search-opportunities.use-case';

const OpportunityFiltersSchema = z.object({
  userId: z.string().uuid().optional(),
  accountId: z.string().uuid().optional(),
  canonicalState: z.enum(['qualifying', 'developing', 'proposing', 'negotiating', 'closed_won', 'closed_lost']).optional(),
  isClosed: z.coerce.boolean().optional(),
  isWon: z.coerce.boolean().optional(),
  provider: z.string().optional(),
}).merge(PaginationSchema);

function parseOrThrow<S extends z.ZodTypeAny>(schema: S, input: unknown): z.infer<S> {
  const result = schema.safeParse(input);
  if (!result.success) throw new BadRequestException(result.error.flatten());
  return result.data;
}

/**
 * Filter-aware search route not covered by codegen today.
 * Follow-up: extend YAML `queries:` with filtered variants and regen
 * (team-lead task #16). When that lands, delete this file.
 */
@Controller('opportunities')
export class OpportunitySearchController {
  constructor(private readonly searchUseCase: SearchOpportunitiesUseCase) {}

  @Get('search')
  async search(@Query() query: Record<string, unknown>) {
    return this.searchUseCase.execute(parseOrThrow(OpportunityFiltersSchema, query));
  }
}
