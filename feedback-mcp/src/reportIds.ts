import * as z from 'zod';

export const MAX_ID = 2 ** 31 - 1; // the app's id type
const MAX_REPORTS = 20;

/** Some report ids, each once. */
export const reportIdsSchema = z
  .array(z.number().int().min(1).max(MAX_ID))
  .min(1)
  .max(MAX_REPORTS)
  .refine((ids) => new Set(ids).size === ids.length, 'lists a report twice');
