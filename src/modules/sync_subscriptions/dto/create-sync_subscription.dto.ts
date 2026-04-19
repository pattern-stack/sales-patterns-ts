import { z } from 'zod';

export const CreateSyncSubscriptionSchema = z.object({
  integrationId: z.string().uuid(),
  adapter: z.string(),
  domain: z.string(),
  externalRef: z.string().optional(),
  enabled: z.boolean().default(false),
  config: z.unknown().optional(),
  cursor: z.unknown().optional(),
  lastSyncAt: z.coerce.date().optional(),
});

export type CreateSyncSubscriptionDto = z.infer<typeof CreateSyncSubscriptionSchema>;
