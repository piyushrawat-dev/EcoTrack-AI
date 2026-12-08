/**
 * Cross-route focus requests. A navbar link on another page records what should get focus,
 * the hash change renders the dashboard, and the dashboard takes the request on mount.
 * On the dashboard itself the link calls `focusChat()` directly.
 */
export type FocusTarget = 'chat';

let pending: FocusTarget | null = null;

/** Remember a focus target for the next page that calls `takeFocusRequest()`. */
export function requestFocus(id: FocusTarget): void {
  pending = id;
}

/** The pending focus target, cleared once read. */
export function takeFocusRequest(): FocusTarget | null {
  const id = pending;
  pending = null;
  return id;
}

function prefersReducedMotion(): boolean {
  return typeof window !== 'undefined' && !!window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
}

/**
 * Scrolls the Ask EcoTrack input into view and focuses it. Returns false when the chat
 * section is not on the page.
 */
export function focusChat(): boolean {
  const input = document.querySelector<HTMLTextAreaElement>('#ask-ecotrack textarea');
  if (!input) return false;
  input.scrollIntoView?.({ block: 'center', behavior: prefersReducedMotion() ? 'auto' : 'smooth' });
  input.focus({ preventScroll: true });
  return true;
}
