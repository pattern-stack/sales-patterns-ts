import { Injectable } from '@nestjs/common';
import { IntegrationService } from '../integration.service';
import type { UpdateIntegrationDto } from '../dto/update-integration.dto';
import type { Integration } from '../integration.entity';

@Injectable()
export class UpdateIntegrationUseCase {
  constructor(private readonly service: IntegrationService) {}

  async execute(
    id: string,
    dto: UpdateIntegrationDto,
    _opts?: { actor?: { tenantId?: string | null; userId?: string } },
  ): Promise<Integration | null> {
    return this.service.update(id, dto);
  }
}
