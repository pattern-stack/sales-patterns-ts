import { z } from 'zod';
import { CreateSyncSubscriptionSchema } from './create-sync_subscription.dto';

export const UpdateSyncSubscriptionSchema = CreateSyncSubscriptionSchema.partial();

export type UpdateSyncSubscriptionDto = z.infer<typeof UpdateSyncSubscriptionSchema>;
