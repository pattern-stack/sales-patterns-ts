import { z } from 'zod';
import { CreateIntegrationSchema } from './create-integration.dto';

export const UpdateIntegrationSchema = CreateIntegrationSchema.partial();

export type UpdateIntegrationDto = z.infer<typeof UpdateIntegrationSchema>;
