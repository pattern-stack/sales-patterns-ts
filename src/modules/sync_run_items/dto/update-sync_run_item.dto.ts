import { z } from 'zod';
import { CreateSyncRunItemSchema } from './create-sync_run_item.dto';

export const UpdateSyncRunItemSchema = CreateSyncRunItemSchema.partial();

export type UpdateSyncRunItemDto = z.infer<typeof UpdateSyncRunItemSchema>;
