import { z } from 'zod';

export const FieldValueOutputSchema = z.object({
  id: z.string().uuid(),
  fieldDefinitionId: z.string().uuid().nullable(),
  entityType: z.enum(['opportunity', 'account', 'contact']),
  entityId: z.string().uuid(),
  value: z.unknown().nullable(),
  userId: z.string().uuid(),
  validFrom: z.coerce.date().nullable(),
  validTo: z.coerce.date().nullable(),
  createdAt: z.coerce.date(),
  updatedAt: z.coerce.date(),
});

export type FieldValueOutputDto = z.infer<typeof FieldValueOutputSchema>;
