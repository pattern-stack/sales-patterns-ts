import { z } from 'zod';

export const OpportunityOutputSchema = z.object({
  id: z.string().uuid(),
  accountId: z.string().uuid().nullable(),
  userId: z.string().uuid(),
  name: z.string(),
  stageName: z.string().nullable(),
  canonicalState: z.enum(['qualifying', 'developing', 'proposing', 'negotiating', 'closed_won', 'closed_lost']).nullable(),
  amount: z.coerce.number().nullable(),
  currency: z.string().nullable(),
  closeDate: z.coerce.date().nullable(),
  closedAt: z.coerce.date().nullable(),
  isClosed: z.boolean(),
  isWon: z.boolean(),
  ownerExternalId: z.string().nullable(),
  isVisible: z.boolean(),
  createdAt: z.coerce.date(),
  updatedAt: z.coerce.date(),
  deletedAt: z.coerce.date().nullable(),
});

export type OpportunityOutputDto = z.infer<typeof OpportunityOutputSchema>;
