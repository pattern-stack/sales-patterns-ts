import { z } from 'zod';

export const OpportunityContactOutputSchema = z.object({
  id: z.string().uuid(),

  // FK endpoints
  contactId: z.string().uuid(),
  opportunityId: z.string().uuid(),

  // Type
  type: z.string(),

  // Temporal
  validFrom: z.coerce.date().nullable(),
  validTo: z.coerce.date().nullable(),
  isCurrent: z.boolean().nullable(),

  // Source tracking
  source: z.string().nullable(),
  confidence: z.number().nullable(),

  // Custom fields
  isPrimary: z.boolean().nullable(),
  engagementLevel: z.enum(['active', 'passive', 'ghosting', 'unknown']).nullable(),
  sentiment: z.enum(['supportive', 'neutral', 'resistant', 'unknown']).nullable(),
  externalId: z.string().nullable(),

  // Timestamps
  createdAt: z.coerce.date(),
  updatedAt: z.coerce.date(),
});

export type OpportunityContactOutputDto = z.infer<typeof OpportunityContactOutputSchema>;
