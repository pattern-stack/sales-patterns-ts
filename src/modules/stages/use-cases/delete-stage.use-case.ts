import { Injectable } from '@nestjs/common';
import { StageService } from '../stage.service';

@Injectable()
export class DeleteStageUseCase {
  constructor(private readonly service: StageService) {}

  async execute(
    id: string,
    _opts?: { actor?: { tenantId?: string | null; userId?: string } },
  ): Promise<void> {
    return this.service.delete(id);
  }
}
