import { Controller, Get, Post, Patch, Delete, Body, Headers, NotFoundException, Param, ParseUUIDPipe } from '@nestjs/common';
import { FindRecordTypeByIdUseCase } from './use-cases/find-record_type-by-id.use-case';
import { ListRecordTypesUseCase } from './use-cases/list-record_types.use-case';
import { ZodValidationPipe } from '@shared/pipes/zod-validation.pipe';
import { CreateRecordTypeUseCase } from './use-cases/create-record_type.use-case';
import { UpdateRecordTypeUseCase } from './use-cases/update-record_type.use-case';
import { DeleteRecordTypeUseCase } from './use-cases/delete-record_type.use-case';
import { CreateRecordTypeSchema } from './dto/create-record_type.dto';
import type { CreateRecordTypeDto } from './dto/create-record_type.dto';
import { UpdateRecordTypeSchema } from './dto/update-record_type.dto';
import type { UpdateRecordTypeDto } from './dto/update-record_type.dto';
import type { RecordType } from './record_type.entity';

@Controller('record_types')
export class RecordTypeController {
  constructor(
    // All routes go through use cases (ADR-003 — no controller → service shortcuts)
    private readonly findByIdUseCase: FindRecordTypeByIdUseCase,
    private readonly listUseCase: ListRecordTypesUseCase,
    private readonly createUseCase: CreateRecordTypeUseCase,
    private readonly updateUseCase: UpdateRecordTypeUseCase,
    private readonly deleteUseCase: DeleteRecordTypeUseCase,
  ) {}

  @Get()
  async getAll(): Promise<RecordType[]> {
    return this.listUseCase.execute();
  }

  @Get(':id')
  async getById(@Param('id', ParseUUIDPipe) id: string): Promise<RecordType> {
    // Use case throws NotFoundException on null/undefined (D2)
    return this.findByIdUseCase.execute(id);
  }


  @Post()
  async create(
    @Body(new ZodValidationPipe(CreateRecordTypeSchema)) dto: CreateRecordTypeDto,
    @Headers('x-tenant-id') tenantId?: string,
    @Headers('x-user-id') userId?: string,
  ): Promise<RecordType> {
    return this.createUseCase.execute(dto, { actor: { tenantId, userId } });
  }

  @Patch(':id')
  async update(
    @Param('id', ParseUUIDPipe) id: string,
    @Body(new ZodValidationPipe(UpdateRecordTypeSchema)) dto: UpdateRecordTypeDto,
    @Headers('x-tenant-id') tenantId?: string,
    @Headers('x-user-id') userId?: string,
  ): Promise<RecordType> {
    const entity = await this.updateUseCase.execute(id, dto, { actor: { tenantId, userId } });
    if (!entity) throw new NotFoundException(`RecordType ${id} not found`);
    return entity;
  }

  @Delete(':id')
  async remove(
    @Param('id', ParseUUIDPipe) id: string,
    @Headers('x-tenant-id') tenantId?: string,
    @Headers('x-user-id') userId?: string,
  ): Promise<void> {
    return this.deleteUseCase.execute(id, { actor: { tenantId, userId } });
  }

}
