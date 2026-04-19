import { z } from 'zod';

export const CreateSyncRunSchema = z.object({
  integrationId: z.string().uuid().optional(),
  subscriptionId: z.string().uuid().optional(),
  provider: z.string(),
  direction: z.enum(['inbound', 'outbound']),
  action: z.enum(['poll', 'cdc', 'webhook', 'manual', 'writeback']),
  entityType: z.string().optional(),
  status: z.enum(['running', 'success', 'failed', 'no_changes']),
  recordsFound: z.number().int(),
  recordsProcessed: z.number().int(),
  cursorBefore: z.unknown().optional(),
  cursorAfter: z.unknown().optional(),
  durationMs: z.number().int().optional(),
  error: z.string().optional(),
  startedAt: z.coerce.date(),
  completedAt: z.coerce.date().optional(),
});

export type CreateSyncRunDto = z.infer<typeof CreateSyncRunSchema>;
