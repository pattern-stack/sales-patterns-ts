import { Injectable } from '@nestjs/common';
import { IntegrationService } from '../integration.service';
import type { CreateIntegrationDto } from '../dto/create-integration.dto';
import type { Integration } from '../integration.entity';

@Injectable()
export class CreateIntegrationUseCase {
  constructor(private readonly service: IntegrationService) {}

  async execute(
    dto: CreateIntegrationDto,
    _opts?: { actor?: { tenantId?: string | null; userId?: string } },
  ): Promise<Integration> {
    return this.service.create(dto);
  }
}
