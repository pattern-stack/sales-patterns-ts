import { z } from 'zod';

export const CreatePipelineSchema = z.object({
  userId: z.string().uuid(),
  name: z.string(),
  externalId: z.string().optional(),
  provider: z.string().optional(),
  isDefault: z.boolean().default(false),
  displayOrder: z.number().int().optional(),
});

export type CreatePipelineDto = z.infer<typeof CreatePipelineSchema>;
