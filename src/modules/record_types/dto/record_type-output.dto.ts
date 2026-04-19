import { z } from 'zod';

export const RecordTypeOutputSchema = z.object({
  id: z.string().uuid(),
  userId: z.string().uuid(),
  entityType: z.enum(['opportunity', 'account', 'contact']),
  name: z.string(),
  externalId: z.string(),
  provider: z.string(),
  createdAt: z.coerce.date(),
  updatedAt: z.coerce.date(),
  deletedAt: z.coerce.date().nullable(),
});

export type RecordTypeOutputDto = z.infer<typeof RecordTypeOutputSchema>;
