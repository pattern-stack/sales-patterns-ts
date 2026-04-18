import { z } from 'zod';

export const ContactOutputSchema = z.object({
  id: z.string().uuid(),
  accountId: z.string().uuid().nullable(),
  userId: z.string().uuid(),
  firstName: z.string().nullable(),
  lastName: z.string(),
  email: z.string().nullable(),
  phone: z.string().nullable(),
  title: z.string().nullable(),
  createdAt: z.coerce.date(),
  updatedAt: z.coerce.date(),
  deletedAt: z.coerce.date().nullable(),
});

export type ContactOutputDto = z.infer<typeof ContactOutputSchema>;
