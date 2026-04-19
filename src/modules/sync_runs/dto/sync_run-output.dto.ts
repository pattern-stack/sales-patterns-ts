import { z } from 'zod';

export const SyncRunOutputSchema = z.object({
  id: z.string().uuid(),
  integrationId: z.string().uuid(),
  subscriptionId: z.string().uuid(),
  provider: z.string(),
  direction: z.enum(['inbound', 'outbound']),
  action: z.enum(['poll', 'cdc', 'webhook', 'manual', 'writeback']),
  entityType: z.string(),
  status: z.enum(['running', 'success', 'failed', 'no_changes']),
  recordsFound: z.number().int(),
  recordsProcessed: z.number().int(),
  cursorBefore: z.unknown(),
  cursorAfter: z.unknown(),
  durationMs: z.number().int(),
  error: z.string(),
  startedAt: z.coerce.date(),
  completedAt: z.coerce.date(),
});

export type SyncRunOutputDto = z.infer<typeof SyncRunOutputSchema>;
