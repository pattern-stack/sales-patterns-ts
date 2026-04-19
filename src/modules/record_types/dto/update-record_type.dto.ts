import { z } from 'zod';
import { CreateRecordTypeSchema } from './create-record_type.dto';

export const UpdateRecordTypeSchema = CreateRecordTypeSchema.partial();

export type UpdateRecordTypeDto = z.infer<typeof UpdateRecordTypeSchema>;
