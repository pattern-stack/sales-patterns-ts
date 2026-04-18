import { z } from 'zod';

/**
 * Shared pagination querystring schema — mounted onto entity-specific filter
 * schemas via `.merge(PaginationSchema)` in each hand controller.
 */
export const PaginationSchema = z.object({
  limit: z.coerce.number().int().min(1).max(200).default(50),
  offset: z.coerce.number().int().min(0).default(0),
});

export type Pagination = z.infer<typeof PaginationSchema>;

export interface Page<T> {
  items: T[];
  total: number;
  limit: number;
  offset: number;
}
