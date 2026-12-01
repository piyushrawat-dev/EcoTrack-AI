import { useSyncExternalStore } from 'react';
import type { Variants } from 'framer-motion';
import { duration, easingPoints } from './tokens';

const QUERY = '(prefers-reduced-motion: reduce)';

function subscribe(onChange: () => void): () => void {
  if (typeof window === 'undefined' || !window.matchMedia) return () => undefined;
  const mql = window.matchMedia(QUERY);
  mql.addEventListener('change', onChange);
  return () => mql.removeEventListener('change', onChange);
}

function getSnapshot(): boolean {
  return typeof window !== 'undefined' && !!window.matchMedia && window.matchMedia(QUERY).matches;
}

/** True while the Reduced_Motion_Preference is active; updates live. */
export function useReducedMotion(): boolean {
  return useSyncExternalStore(subscribe, getSnapshot, () => false);
}

/** Opacity-only fade used in place of movement (Req 11.7). */
export const reducedFade: Variants = {
  hidden: { opacity: 0 },
  visible: { opacity: 1, transition: { duration: duration.reducedFade / 1000, ease: 'linear' } },
};

const seconds = (ms: number) => ms / 1000;

/** Movement presets; only transform and opacity are animated (Req 11.5). */
export const motionPresets = {
  fadeUp: {
    hidden: { opacity: 0, y: 16 },
    visible: {
      opacity: 1,
      y: 0,
      transition: { duration: seconds(duration.base), ease: easingPoints.enter },
    },
  },
  scaleIn: {
    hidden: { opacity: 0, scale: 0.96 },
    visible: {
      opacity: 1,
      scale: 1,
      transition: { duration: seconds(duration.base), ease: easingPoints.emphasized },
    },
  },
  /** Parent variant that staggers children by at most 80 ms (Req 11.3). */
  stagger: {
    hidden: {},
    visible: { transition: { staggerChildren: seconds(duration.stagger) } },
  },
} satisfies Record<string, Variants>;

export type MotionPresetName = keyof typeof motionPresets;

/** Pure selector: the preset, or the 150 ms opacity fade when reduced motion is on. */
export function selectPreset(name: MotionPresetName, reduced: boolean): Variants {
  if (!reduced) return motionPresets[name];
  // Stagger is timing-only, so it collapses to no stagger under reduced motion.
  return name === 'stagger' ? { hidden: {}, visible: {} } : reducedFade;
}

/** Hook form of `selectPreset`. */
export function useMotionPreset(name: MotionPresetName): Variants {
  return selectPreset(name, useReducedMotion());
}

/** Scroll-reveal fires once, when 15% of the element is visible. */
export const revealViewport = { once: true, amount: 0.15 } as const;

/** Props that reveal an element when scrolled into view (Req 11.3). */
export function useReveal(name: MotionPresetName = 'fadeUp') {
  return {
    variants: useMotionPreset(name),
    initial: 'hidden',
    whileInView: 'visible',
    viewport: revealViewport,
  } as const;
}

/** Transition for data changes: at most `duration.slow` (<= 600 ms, Req 11.2); 150 ms fade when reduced. */
export function dataTransition(reduced: boolean) {
  return reduced
    ? { duration: seconds(duration.reducedFade), ease: 'linear' as const }
    : { duration: seconds(duration.slow), ease: easingPoints.emphasized };
}

/** Hover/focus feedback transition, within 100 ms (Req 11.4). */
export const feedbackTransition = { duration: seconds(duration.fast), ease: easingPoints.standard };
