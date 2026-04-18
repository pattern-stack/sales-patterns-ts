import { z } from 'zod';

export const CreateFieldDefinitionSchema = z.object({
  entityType: z.enum(['opportunity', 'account', 'contact']),
  key: z.string(),
  label: z.string(),
  dataType: z.enum(['string', 'integer', 'decimal', 'boolean', 'date', 'datetime', 'json', 'reference', 'picklist', 'multipicklist']),
  fieldKind: z.string().nullable(),
  provider: z.string().nullable(),
  isCustom: z.boolean().default(false),
  isRequired: z.boolean().default(false),
  picklistValues: z.unknown().nullable(),
  userId: z.string().uuid(),
});

export type CreateFieldDefinitionDto = z.infer<typeof CreateFieldDefinitionSchema>;
