import {
  BadRequestException,
  Controller,
  Get,
  Query,
} from '@nestjs/common';
import { z } from 'zod';
import { PaginationSchema } from '@shared/http/pagination';
import { SearchAccountsUseCase } from './use-cases/search-accounts.use-case';

const AccountFiltersSchema = z.object({
  userId: z.string().uuid().optional(),
  provider: z.string().optional(),
  isVisible: z.coerce.boolean().optional(),
  search: z.string().optional(),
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
@Controller('accounts')
export class AccountSearchController {
  constructor(private readonly searchUseCase: SearchAccountsUseCase) {}

  @Get('search')
  async search(@Query() query: Record<string, unknown>) {
    return this.searchUseCase.execute(parseOrThrow(AccountFiltersSchema, query));
  }
}
