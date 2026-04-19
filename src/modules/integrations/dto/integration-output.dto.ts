import { z } from 'zod';

export const IntegrationOutputSchema = z.object({
  id: z.string().uuid(),
  userId: z.string().uuid(),
  provider: z.enum(['salesforce-crm', 'hubspot-crm']),
  externalAccountId: z.string(),
  accessToken: z.string(),
  refreshToken: z.string(),
  expiresAt: z.coerce.date(),
  providerMetadata: z.unknown(),
  createdAt: z.coerce.date(),
  updatedAt: z.coerce.date(),
  deletedAt: z.coerce.date().nullable(),
});

export type IntegrationOutputDto = z.infer<typeof IntegrationOutputSchema>;
