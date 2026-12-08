import type { ContributorRanking } from './contributorRanking';
import type { Footprint } from './emissionCalculator';
import type { Recommendation } from './recommendationEngine';
import type { ReportingPeriod } from './types';

export const QNA_ENDPOINT = '/api/qna';
export const QNA_TIMEOUT_MS = 20000;
export const MAX_QUESTION_CHARS = 500;
/** Turns sent per request (the server accepts up to 10); older ones are dropped. */
export const MAX_SENT_TURNS = 8;

export interface ChatTurn {
  role: 'user' | 'assistant';
  content: string;
}

export interface QnaContext {
  reportingPeriod: ReportingPeriod;
  totalKgCo2e: number;
  categorySubtotals: Footprint['categorySubtotals'];
  topContributors: Array<{ label: string; kgCo2e: number; percentOfTotal: number }>;
  recommendations: Array<{ title: string; category: string; estimatedSavingKgCo2e: number }>;
}

export type AskResult = { ok: true; answer: string } | { ok: false; message: string };

/**
 * The only footprint data sent to the Q&A service: totals, the top activity types with their
 * share, and recommendation titles. Entry ids, quantities and account details are never included.
 * Returns null when the user has nothing logged.
 */
export function buildQnaContext(
  footprint: Footprint,
  ranking: ContributorRanking,
  recommendations: Recommendation[],
): QnaContext | null {
  if (!(footprint.totalKgCo2e > 0)) return null;
  return {
    reportingPeriod: footprint.reportingPeriod,
    totalKgCo2e: footprint.totalKgCo2e,
    categorySubtotals: { ...footprint.categorySubtotals },
    topContributors: ranking.topEntries.slice(0, 5).map((c) => ({
      label: c.label,
      kgCo2e: c.kgCo2e,
      percentOfTotal: c.percentOfTotal,
    })),
    recommendations: recommendations.slice(0, 8).map((r) => ({
      title: r.title,
      category: r.category,
      estimatedSavingKgCo2e: Math.round(r.estimatedSavingKgCo2e * 10) / 10,
    })),
  };
}

const ERROR_TEXT: Record<number, string> = {
  429: 'You have asked a lot of questions in a short time. Please wait a minute and try again.',
  503: 'The assistant is not available right now. Please try again later.',
};

/** Sends the conversation to the Q&A proxy. Never throws. */
export async function askEcoTrack(
  history: ChatTurn[],
  context: QnaContext | null,
  fetchImpl: typeof fetch = fetch,
  timeoutMs: number = QNA_TIMEOUT_MS,
): Promise<AskResult> {
  if (typeof navigator !== 'undefined' && navigator.onLine === false) {
    return { ok: false, message: 'You are offline. Connect to the internet to ask a question.' };
  }
  let messages = history.slice(-MAX_SENT_TURNS);
  // The server expects the conversation to start with the user.
  while (messages.length > 0 && messages[0]!.role !== 'user') messages = messages.slice(1);

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetchImpl(QNA_ENDPOINT, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(context ? { messages, context } : { messages }),
      signal: controller.signal,
    });
    if (!res.ok) {
      return { ok: false, message: ERROR_TEXT[res.status] ?? 'Something went wrong getting an answer. Please try again.' };
    }
    const body: unknown = await res.json();
    const answer = body && typeof body === 'object' && 'answer' in body ? (body as { answer: unknown }).answer : undefined;
    if (typeof answer !== 'string' || answer.trim() === '') {
      return { ok: false, message: 'Something went wrong getting an answer. Please try again.' };
    }
    return { ok: true, answer: answer.trim() };
  } catch {
    return { ok: false, message: 'The answer took too long or the connection failed. Please try again.' };
  } finally {
    clearTimeout(timer);
  }
}
