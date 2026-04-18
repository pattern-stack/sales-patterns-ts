import { z } from 'zod';

export const CreateContactSchema = z.object({
  accountId: z.string().uuid().nullable(),
  userId: z.string().uuid(),
  firstName: z.string().nullable(),
  lastName: z.string(),
  email: z.string().nullable(),
  phone: z.string().nullable(),
  title: z.string().nullable(),
});

export type CreateContactDto = z.infer<typeof CreateContactSchema>;
