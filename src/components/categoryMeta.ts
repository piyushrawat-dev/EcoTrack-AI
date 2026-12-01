import type { Category } from '../domain';

export interface CategoryMeta {
  label: string;
  /** CSS custom property holding the Category color token (Req 9.2, 9.7). */
  colorVar: string;
}

/** Shared Category treatment for the Entry_Form, charts, lists and recommendations (Req 9.7). */
export const CATEGORY_META: Record<Category, CategoryMeta> = {
  electricity: { label: 'Electricity', colorVar: 'var(--color-category-electricity)' },
  transportation: { label: 'Transportation', colorVar: 'var(--color-category-transportation)' },
  products: { label: 'Products', colorVar: 'var(--color-category-products)' },
  waste: { label: 'Waste', colorVar: 'var(--color-category-waste)' },
};
