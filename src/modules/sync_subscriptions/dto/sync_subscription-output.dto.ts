import { z } from 'zod';

export const SyncSubscriptionOutputSchema = z.object({
  id: z.string().uuid(),
  integrationId: z.string().uuid(),
  adapter: z.string(),
  domain: z.string(),
  externalRef: z.string(),
  enabled: z.boolean(),
  config: z.unknown(),
  cursor: z.unknown(),
  lastSyncAt: z.coerce.date(),
  createdAt: z.coerce.date(),
  updatedAt: z.coerce.date(),
});

export type SyncSubscriptionOutputDto = z.infer<typeof SyncSubscriptionOutputSchema>;
