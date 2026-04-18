import { z } from 'zod';

export const FieldDefinitionOutputSchema = z.object({
  id: z.string().uuid(),
  entityType: z.enum(['opportunity', 'account', 'contact']),
  key: z.string(),
  label: z.string(),
  dataType: z.enum(['string', 'integer', 'decimal', 'boolean', 'date', 'datetime', 'json', 'reference', 'picklist', 'multipicklist']),
  fieldKind: z.string().nullable(),
  provider: z.string().nullable(),
  isCustom: z.boolean(),
  isRequired: z.boolean(),
  picklistValues: z.unknown().nullable(),
  userId: z.string().uuid(),
  createdAt: z.coerce.date(),
  updatedAt: z.coerce.date(),
  deletedAt: z.coerce.date().nullable(),
});

export type FieldDefinitionOutputDto = z.infer<typeof FieldDefinitionOutputSchema>;
