import { Controller, Get, Post, Patch, Delete, Body, Param } from '@nestjs/common';
import { FindRecordTypeByIdUseCase } from './use-cases/find-record_type-by-id.use-case';
import { ListRecordTypesUseCase } from './use-cases/list-record_types.use-case';
import { CreateRecordTypeUseCase } from './use-cases/create-record_type.use-case';
import { UpdateRecordTypeUseCase } from './use-cases/update-record_type.use-case';
import { DeleteRecordTypeUseCase } from './use-cases/delete-record_type.use-case';
import type { CreateRecordTypeDto } from './dto/create-record_type.dto';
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
  async getById(@Param('id') id: string): Promise<RecordType | null> {
    return this.findByIdUseCase.execute(id);
  }

  @Post()
  async create(@Body() dto: CreateRecordTypeDto): Promise<RecordType> {
    return this.createUseCase.execute(dto);
  }

  @Patch(':id')
  async update(
    @Param('id') id: string,
    @Body() dto: UpdateRecordTypeDto,
  ): Promise<RecordType | null> {
    return this.updateUseCase.execute(id, dto);
  }

  @Delete(':id')
  async remove(@Param('id') id: string): Promise<void> {
    return this.deleteUseCase.execute(id);
  }

}
