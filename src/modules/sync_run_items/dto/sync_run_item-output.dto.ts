import { z } from 'zod';

export const SyncRunItemOutputSchema = z.object({
  id: z.string().uuid(),
  syncRunId: z.string().uuid(),
  entityType: z.string(),
  externalId: z.string(),
  localId: z.string().uuid(),
  operation: z.enum(['created', 'updated', 'deleted', 'noop', 'noop_loopback']),
  status: z.enum(['success', 'failed']),
  changedFields: z.unknown(),
  title: z.string(),
  error: z.string(),
  createdAt: z.coerce.date(),
});

export type SyncRunItemOutputDto = z.infer<typeof SyncRunItemOutputSchema>;
