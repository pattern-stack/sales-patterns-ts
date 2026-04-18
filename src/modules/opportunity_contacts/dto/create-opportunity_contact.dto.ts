import { z } from 'zod';
import { opportunityContactTypeEnum } from '../opportunity_contact.entity';

export const CreateOpportunityContactSchema = z.object({
  // FK endpoints (required)
  contactId: z.string().uuid(),
  opportunityId: z.string().uuid(),

  // Relationship type (required)
  type: z.enum(opportunityContactTypeEnum.enumValues),

  // Temporal fields (optional on create)
  validFrom: z.coerce.date().nullable().optional(),
  validTo: z.coerce.date().nullable().optional(),
  isCurrent: z.boolean().default(true),

  // Source tracking (optional on create)
  source: z.string().nullable().optional(),
  confidence: z.number().min(0).max(1).nullable().optional(),

  // Custom fields
  isPrimary: z.boolean().default(false),
  engagementLevel: z.enum(['active', 'passive', 'ghosting', 'unknown']).nullable(),
  sentiment: z.enum(['supportive', 'neutral', 'resistant', 'unknown']).nullable(),
  externalId: z.string().nullable(),
});

export type CreateOpportunityContactDto = z.infer<typeof CreateOpportunityContactSchema>;
