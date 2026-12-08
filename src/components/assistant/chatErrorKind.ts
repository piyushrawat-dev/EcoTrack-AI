/**
 * Presentational classifier for Ask EcoTrack errors. askEcoTrack() (src/domain/askEcoTrack.ts) returns
 * only a message, so the chat maps its known texts to a kind for the icon, the class and the copy.
 * chatErrorKind.test.ts runs the real askEcoTrack() against fake responses, so a change to those
 * texts fails a test instead of silently showing the generic state.
 */
export type ChatErrorKind = 'not-configured' | 'rate-limited' | 'offline' | 'generic';

const KNOWN_MESSAGES: Record<string, ChatErrorKind> = {
  // HTTP 503: the server has no AI model configured.
  'The assistant is not available right now. Please try again later.': 'not-configured',
  // HTTP 429.
  'You have asked a lot of questions in a short time. Please wait a minute and try again.': 'rate-limited',
  // navigator.onLine is false.
  'You are offline. Connect to the internet to ask a question.': 'offline',
};

/** Shown instead of the 503 message, because locally and on some hosts the AI is simply not set up. */
export const NOT_CONFIGURED_TEXT = "AI answers aren't set up on this server yet. The rest of EcoTrack works as usual.";

export function chatErrorKind(message: string): ChatErrorKind {
  return KNOWN_MESSAGES[message.trim()] ?? 'generic';
}
