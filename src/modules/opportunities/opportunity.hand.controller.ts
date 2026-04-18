import {
  BadRequestException,
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  NotFoundException,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Query,
} from '@nestjs/common';
import { z } from 'zod';
import { CreateOpportunitySchema, type CreateOpportunityDto } from './dto/create-opportunity.dto';
import { UpdateOpportunitySchema, type UpdateOpportunityDto } from './dto/update-opportunity.dto';
import { CreateOpportunityUseCase } from './use-cases/create-opportunity.use-case';
import { UpdateOpportunityUseCase } from './use-cases/update-opportunity.use-case';
import { DeleteOpportunityUseCase } from './use-cases/delete-opportunity.use-case';
import { SearchOpportunitiesUseCase } from './use-cases/search-opportunities.use-case';
import { FindOpportunityWithFieldsUseCase } from './use-cases/find-opportunity-with-fields.use-case';
import { ListOpportunitiesWithFieldsUseCase } from './use-cases/list-opportunities-with-fields.use-case';
import { PaginationSchema } from '@shared/http/pagination';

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

@Controller('opportunities')
export class OpportunityHandController {
  constructor(
    private readonly createUseCase: CreateOpportunityUseCase,
    private readonly updateUseCase: UpdateOpportunityUseCase,
    private readonly deleteUseCase: DeleteOpportunityUseCase,
    private readonly searchUseCase: SearchOpportunitiesUseCase,
    private readonly findWithFields: FindOpportunityWithFieldsUseCase,
    private readonly listWithFields: ListOpportunitiesWithFieldsUseCase,
  ) {}

  @Get('search')
  search(@Query() query: Record<string, unknown>) {
    return this.searchUseCase.execute(parseOrThrow(OpportunityFiltersSchema, query));
  }

  @Get('with-fields')
  listWithFieldsRoute(@Query() query: Record<string, unknown>) {
    return this.listWithFields.execute(parseOrThrow(OpportunityFiltersSchema, query));
  }

  @Get(':id/with-fields')
  async getWithFields(@Param('id', new ParseUUIDPipe()) id: string) {
    const result = await this.findWithFields.execute(id);
    if (!result) throw new NotFoundException(`Opportunity ${id} not found`);
    return result;
  }

  @Post()
  create(@Body() body: unknown) {
    const parsed: CreateOpportunityDto = parseOrThrow(CreateOpportunitySchema, body);
    return this.createUseCase.execute(parsed);
  }

  @Patch(':id')
  update(@Param('id', new ParseUUIDPipe()) id: string, @Body() body: unknown) {
    const parsed: UpdateOpportunityDto = parseOrThrow(UpdateOpportunitySchema, body);
    return this.updateUseCase.execute(id, parsed);
  }

  @Delete(':id')
  @HttpCode(204)
  async delete(@Param('id', new ParseUUIDPipe()) id: string): Promise<void> {
    await this.deleteUseCase.execute(id);
  }
}
