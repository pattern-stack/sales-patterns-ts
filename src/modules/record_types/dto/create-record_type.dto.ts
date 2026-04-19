import { z } from 'zod';

export const CreateRecordTypeSchema = z.object({
  userId: z.string().uuid(),
  entityType: z.enum(['opportunity', 'account', 'contact']),
  name: z.string(),
  externalId: z.string().optional(),
  provider: z.string().optional(),
});

export type CreateRecordTypeDto = z.infer<typeof CreateRecordTypeSchema>;
