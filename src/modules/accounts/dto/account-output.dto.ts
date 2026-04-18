import { z } from 'zod';

export const AccountOutputSchema = z.object({
  id: z.string().uuid(),
  parentAccountId: z.string().uuid().nullable(),
  userId: z.string().uuid(),
  name: z.string(),
  website: z.string().nullable(),
  industry: z.string().nullable(),
  emailDomain: z.string().nullable(),
  isVisible: z.boolean(),
  createdAt: z.coerce.date(),
  updatedAt: z.coerce.date(),
  deletedAt: z.coerce.date().nullable(),
});

export type AccountOutputDto = z.infer<typeof AccountOutputSchema>;
