import { z } from 'zod';

export const CreateAccountSchema = z.object({
  parentAccountId: z.string().uuid().nullable(),
  userId: z.string().uuid(),
  name: z.string(),
  website: z.string().nullable(),
  industry: z.string().nullable(),
  emailDomain: z.string().nullable(),
  isVisible: z.boolean().default(false),
});

export type CreateAccountDto = z.infer<typeof CreateAccountSchema>;
