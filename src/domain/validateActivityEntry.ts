import type { ZodIssue } from 'zod';
import { ActivityEntrySchema, type ActivityEntry } from './types';

export interface EntryFormValidationError {
  field: string;
  message: string;
}

export type ValidationResult =
  | { ok: true; entry: ActivityEntry }
  | { ok: false; errors: EntryFormValidationError[] };

export const QUANTITY_RANGE_MESSAGE = 'Quantity must be a number greater than 0';

const FIELD_LABELS: Record<string, string> = {
  category: 'Category',
  quantity: 'Quantity',
  unit: 'Unit',
  reportingPeriod: 'Reporting period',
  id: 'Id',
  createdAt: 'Created at',
  updatedAt: 'Updated at',
  usageDate: 'Usage date',
  'details.sourceType': 'Energy source',
  'details.mode': 'Transport mode',
  'details.distanceKm': 'Distance (km)',
  'details.tripCount': 'Trip count',
  'details.productType': 'Product type',
  'details.wasteType': 'Waste type',
};

function labelFor(field: string): string {
  return FIELD_LABELS[field] ?? field;
}

function isMissing(value: unknown): boolean {
  return value === undefined || value === null || (typeof value === 'string' && value.trim() === '');
}

function getAt(input: unknown, path: (string | number)[]): unknown {
  let cur: unknown = input;
  for (const key of path) {
    if (cur === null || typeof cur !== 'object') return undefined;
    cur = (cur as Record<string | number, unknown>)[key];
  }
  return cur;
}

function toError(issue: ZodIssue, input: unknown): EntryFormValidationError {
  const field = issue.path.join('.') || 'entry';
  const label = labelFor(field);
  const value = getAt(input, issue.path);

  if (field === 'quantity') {
    return {
      field,
      message: isMissing(value) ? `Quantity is required. ${QUANTITY_RANGE_MESSAGE}` : QUANTITY_RANGE_MESSAGE,
    };
  }
  if (field === 'details.distanceKm') {
    return {
      field,
      message: isMissing(value) ? `${label} is required` : 'Distance must be a number greater than 0',
    };
  }
  if (field === 'details.tripCount') {
    return {
      field,
      message: isMissing(value) ? `${label} is required` : 'Trip count must be a whole number of 1 or more',
    };
  }
  if (isMissing(value)) return { field, message: `${label} is required` };
  return { field, message: `${label} is invalid` };
}

/**
 * Validates an unknown value as an ActivityEntry. Returns one error per invalid field,
 * each naming the field; quantity errors state the accepted range (Req 1.6-1.8).
 */
export function validateActivityEntry(input: unknown): ValidationResult {
  const parsed = ActivityEntrySchema.safeParse(input);
  if (parsed.success) return { ok: true, entry: parsed.data };

  const seen = new Set<string>();
  const errors: EntryFormValidationError[] = [];

  if (input === null || typeof input !== 'object' || Array.isArray(input)) {
    return { ok: false, errors: [{ field: 'entry', message: 'Entry must be an object' }] };
  }

  for (const issue of parsed.error.issues) {
    const err = toError(issue, input);
    if (seen.has(err.field)) continue;
    seen.add(err.field);
    errors.push(err);
  }
  return { ok: false, errors };
}
