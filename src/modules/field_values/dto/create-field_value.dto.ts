import { z } from 'zod';

export const CreateFieldValueSchema = z.object({
  fieldDefinitionId: z.string().uuid().nullable(),
  entityType: z.enum(['opportunity', 'account', 'contact']),
  entityId: z.string().uuid(),
  value: z.unknown().nullable(),
  userId: z.string().uuid(),
});

export type CreateFieldValueDto = z.infer<typeof CreateFieldValueSchema>;
