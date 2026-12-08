import type { Category } from '../domain';
import { CarProfileIcon, LightningIcon, RecycleIcon, ShoppingBagOpenIcon } from './icons';

interface CategoryIconProps {
  category: Category;
  size?: number;
}

const ICONS = {
  electricity: LightningIcon,
  transportation: CarProfileIcon,
  products: ShoppingBagOpenIcon,
  // Recycle, not Trash, so the waste icon never looks like the delete action.
  waste: RecycleIcon,
} as const;

/**
 * Decorative Category icon. It always appears next to the Category name, so it is hidden from
 * assistive technology and color is never the only cue (Req 12.6).
 */
export function CategoryIcon({ category, size = 24 }: CategoryIconProps) {
  const Icon = ICONS[category];
  return <Icon size={size} weight="regular" aria-hidden="true" focusable="false" />;
}
