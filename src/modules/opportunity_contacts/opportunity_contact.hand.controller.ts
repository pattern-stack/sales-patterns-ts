import {
  BadRequestException,
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Query,
} from '@nestjs/common';
import { z } from 'zod';
import {
  CreateOpportunityContactSchema,
  type CreateOpportunityContactDto,
} from './dto/create-opportunity_contact.dto';
import {
  UpdateOpportunityContactSchema,
  type UpdateOpportunityContactDto,
} from './dto/update-opportunity_contact.dto';
import { opportunityContactTypeEnum } from './opportunity_contact.entity';
import { CreateOpportunityContactUseCase } from './use-cases/create-opportunity_contact.use-case';
import { UpdateOpportunityContactUseCase } from './use-cases/update-opportunity_contact.use-case';
import { DeleteOpportunityContactUseCase } from './use-cases/delete-opportunity_contact.use-case';
import { SearchOpportunityContactsUseCase } from './use-cases/search-opportunity_contacts.use-case';
import { PaginationSchema } from '@shared/http/pagination';

const OpportunityContactFiltersSchema = z.object({
  opportunityId: z.string().uuid().optional(),
  contactId: z.string().uuid().optional(),
  type: z.enum(opportunityContactTypeEnum.enumValues).optional(),
  isCurrent: z.coerce.boolean().optional(),
}).merge(PaginationSchema);

function parseOrThrow<S extends z.ZodTypeAny>(schema: S, input: unknown): z.infer<S> {
  const result = schema.safeParse(input);
  if (!result.success) throw new BadRequestException(result.error.flatten());
  return result.data;
}

@Controller('opportunity-contacts')
export class OpportunityContactHandController {
  constructor(
    private readonly createUseCase: CreateOpportunityContactUseCase,
    private readonly updateUseCase: UpdateOpportunityContactUseCase,
    private readonly deleteUseCase: DeleteOpportunityContactUseCase,
    private readonly searchUseCase: SearchOpportunityContactsUseCase,
  ) {}

  @Get('search')
  search(@Query() query: Record<string, unknown>) {
    return this.searchUseCase.execute(parseOrThrow(OpportunityContactFiltersSchema, query));
  }

  @Post()
  create(@Body() body: unknown) {
    const parsed: CreateOpportunityContactDto = parseOrThrow(CreateOpportunityContactSchema, body);
    return this.createUseCase.execute(parsed);
  }

  @Patch(':id')
  update(@Param('id', new ParseUUIDPipe()) id: string, @Body() body: unknown) {
    const parsed: UpdateOpportunityContactDto = parseOrThrow(UpdateOpportunityContactSchema, body);
    return this.updateUseCase.execute(id, parsed);
  }

  @Delete(':id')
  @HttpCode(204)
  async delete(@Param('id', new ParseUUIDPipe()) id: string): Promise<void> {
    await this.deleteUseCase.execute(id);
  }
}
