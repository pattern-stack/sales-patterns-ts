import { z } from 'zod';

export const CreateIntegrationSchema = z.object({
  userId: z.string().uuid(),
  provider: z.enum(['salesforce-crm', 'hubspot-crm']),
  externalAccountId: z.string().optional(),
  accessToken: z.string(),
  refreshToken: z.string().optional(),
  expiresAt: z.coerce.date().optional(),
  providerMetadata: z.unknown().optional(),
});

export type CreateIntegrationDto = z.infer<typeof CreateIntegrationSchema>;
