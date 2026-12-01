import type { Category } from '../domain';

interface CategoryIconProps {
  category: Category;
  size?: number;
}

/**
 * Decorative Category icon. It always appears next to the Category name, so it is hidden from
 * assistive technology and color is never the only cue (Req 12.6).
 */
export function CategoryIcon({ category, size = 24 }: CategoryIconProps) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={2}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      focusable="false"
    >
      {category === 'electricity' && <path d="M13 2 4 14h7l-1 8 9-12h-7l1-8Z" />}
      {category === 'transportation' && (
        <>
          <path d="M5 17h14M6 17V9l2-4h8l2 4v8" />
          <path d="M6 12h12" />
          <circle cx="8.5" cy="17" r="1.5" />
          <circle cx="15.5" cy="17" r="1.5" />
        </>
      )}
      {category === 'products' && (
        <>
          <path d="M6 7h12l1 13H5L6 7Z" />
          <path d="M9 7V6a3 3 0 0 1 6 0v1" />
        </>
      )}
      {category === 'waste' && (
        <>
          <path d="M4 7h16M10 7V4h4v3" />
          <path d="M6 7l1 13h10l1-13" />
          <path d="M10 11v6M14 11v6" />
        </>
      )}
    </svg>
  );
}
