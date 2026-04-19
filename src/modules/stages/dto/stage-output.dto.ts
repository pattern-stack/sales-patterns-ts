import { z } from 'zod';

export const StageOutputSchema = z.object({
  id: z.string().uuid(),
  userId: z.string().uuid(),
  pipelineId: z.string().uuid(),
  name: z.string(),
  externalId: z.string(),
  canonicalState: z.enum(['qualifying', 'developing', 'proposing', 'negotiating', 'closed_won', 'closed_lost']),
  displayOrder: z.number().int(),
  isClosed: z.boolean(),
  isWon: z.boolean(),
  probability: z.coerce.string(),
  createdAt: z.coerce.date(),
  updatedAt: z.coerce.date(),
  deletedAt: z.coerce.date().nullable(),
});

export type StageOutputDto = z.infer<typeof StageOutputSchema>;
