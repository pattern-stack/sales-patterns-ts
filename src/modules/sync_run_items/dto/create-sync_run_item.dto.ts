import { z } from 'zod';

export const CreateSyncRunItemSchema = z.object({
  syncRunId: z.string().uuid(),
  entityType: z.string(),
  externalId: z.string(),
  localId: z.string().uuid().optional(),
  operation: z.enum(['created', 'updated', 'deleted', 'noop', 'noop_loopback']),
  status: z.enum(['success', 'failed']),
  changedFields: z.unknown(),
  title: z.string().optional(),
  error: z.string().optional(),
});

export type CreateSyncRunItemDto = z.infer<typeof CreateSyncRunItemSchema>;
