import { z } from 'zod';

export const PipelineOutputSchema = z.object({
  id: z.string().uuid(),
  userId: z.string().uuid(),
  name: z.string(),
  externalId: z.string(),
  provider: z.string(),
  isDefault: z.boolean(),
  displayOrder: z.number().int(),
  createdAt: z.coerce.date(),
  updatedAt: z.coerce.date(),
  deletedAt: z.coerce.date().nullable(),
});

export type PipelineOutputDto = z.infer<typeof PipelineOutputSchema>;
