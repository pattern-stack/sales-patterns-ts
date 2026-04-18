import { z } from 'zod';

export const CreateOpportunitySchema = z.object({
  accountId: z.string().uuid().nullable(),
  userId: z.string().uuid(),
  name: z.string(),
  stageName: z.string().nullable(),
  canonicalState: z.enum(['qualifying', 'developing', 'proposing', 'negotiating', 'closed_won', 'closed_lost']).nullable(),
  amount: z.coerce.number().nullable(),
  currency: z.string().nullable(),
  closeDate: z.coerce.date().nullable(),
  closedAt: z.coerce.date().nullable(),
  isClosed: z.boolean().default(false),
  isWon: z.boolean().default(false),
  ownerExternalId: z.string().nullable(),
  isVisible: z.boolean().default(false),
});

export type CreateOpportunityDto = z.infer<typeof CreateOpportunitySchema>;
