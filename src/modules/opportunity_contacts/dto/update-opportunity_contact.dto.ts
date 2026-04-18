import { z } from 'zod';
import { CreateOpportunityContactSchema } from './create-opportunity_contact.dto';

export const UpdateOpportunityContactSchema = CreateOpportunityContactSchema.partial();

export type UpdateOpportunityContactDto = z.infer<typeof UpdateOpportunityContactSchema>;
