import { z } from 'zod';
import { CreateSyncRunSchema } from './create-sync_run.dto';

export const UpdateSyncRunSchema = CreateSyncRunSchema.partial();

export type UpdateSyncRunDto = z.infer<typeof UpdateSyncRunSchema>;
