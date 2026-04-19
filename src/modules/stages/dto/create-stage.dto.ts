import { z } from 'zod';

export const CreateStageSchema = z.object({
  userId: z.string().uuid(),
  pipelineId: z.string().uuid(),
  name: z.string(),
  externalId: z.string().optional(),
  canonicalState: z.enum(['qualifying', 'developing', 'proposing', 'negotiating', 'closed_won', 'closed_lost']).optional(),
  displayOrder: z.number().int(),
  isClosed: z.boolean().default(false),
  isWon: z.boolean().default(false),
  probability: z.coerce.number().optional(),
});

export type CreateStageDto = z.infer<typeof CreateStageSchema>;
