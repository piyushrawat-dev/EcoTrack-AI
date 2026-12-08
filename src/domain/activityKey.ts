import type { ActivityEntry } from './types';

/**
 * The activity an entry records, as `category.type` (for example `transportation.car_petrol` or
 * `electricity.grid`). It is the same key the emission calculator matches factors by, so entries with
 * equal keys share one emission factor.
 */
export function activityKeyOf(entry: ActivityEntry): string {
  switch (entry.category) {
    case 'electricity':
      return `electricity.${entry.details.sourceType}`;
    case 'transportation':
      return `transportation.${entry.details.mode}`;
    case 'products':
      return `products.${entry.details.productType}`;
    case 'waste':
      return `waste.${entry.details.wasteType}`;
  }
}
