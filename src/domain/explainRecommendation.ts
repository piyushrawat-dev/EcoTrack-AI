import { CATEGORIES, type Category } from './types';

export const EXPLAIN_ENDPOINT = '/api/recommendations/explain';
export const EXPLAIN_TIMEOUT_MS = 8000;

export interface RecommendationDraft {
  title: string;
  category: string;
  estimatedSavingKgCo2e: number;
  /** Rule-based explanation already computed for this draft. Used locally as the fallback; never sent. */
  explanation?: string;
}

export interface ExplainPayload {
  draft: { title: string; category: string; estimatedSavingKgCo2e: number };
  aggregatedTotals: Record<string, number>;
}

export interface ExplainResult {
  explanation: string;
  source: 'ai' | 'rule_based';
}

export interface ExplainOptions {
  fetchImpl?: typeof fetch;
  timeoutMs?: number;
  /** Override for tests; defaults to navigator.onLine when available. */
  isOnline?: () => boolean;
}

/**
 * Builds the only data ever sent to the AI proxy: Category totals plus the draft's
 * title, category and saving. Entry ids, details, names and notes are never included,
 * even if extra properties are present on the inputs.
 */
export function buildExplainPayload(
  draft: RecommendationDraft,
  aggregatedTotals: Partial<Record<string, number>>,
): ExplainPayload {
  const totals: Record<string, number> = {};
  for (const category of CATEGORIES as readonly Category[]) {
    const v = aggregatedTotals[category];
    if (typeof v === 'number' && Number.isFinite(v)) totals[category] = v;
  }
  return {
    draft: {
      title: String(draft.title),
      category: String(draft.category),
      estimatedSavingKgCo2e: draft.estimatedSavingKgCo2e,
    },
    aggregatedTotals: totals,
  };
}

/** Deterministic rule-based explanation used when no AI text is available. */
export function ruleBasedExplanation(draft: RecommendationDraft): string {
  if (draft.explanation && draft.explanation.trim() !== '') return draft.explanation;
  const saving = (Math.round(draft.estimatedSavingKgCo2e * 10) / 10).toFixed(1);
  return `${draft.title}: this could save about ${saving} kg CO2e in your ${draft.category} emissions.`;
}

function defaultIsOnline(): boolean {
  return typeof navigator === 'undefined' || navigator.onLine !== false;
}

/**
 * Asks the server proxy for an AI-written explanation. Any failure (offline, network
 * error, timeout, non-2xx, malformed body) resolves to the rule-based text. Never throws.
 */
export async function explainRecommendation(
  draft: RecommendationDraft,
  aggregatedTotals: Partial<Record<string, number>>,
  options: ExplainOptions = {},
): Promise<ExplainResult> {
  const fallback = (): ExplainResult => ({ explanation: ruleBasedExplanation(draft), source: 'rule_based' });
  const isOnline = options.isOnline ?? defaultIsOnline;
  if (!isOnline()) return fallback();

  const doFetch = options.fetchImpl ?? (typeof fetch === 'function' ? fetch : undefined);
  if (!doFetch) return fallback();

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), options.timeoutMs ?? EXPLAIN_TIMEOUT_MS);
  try {
    const res = await doFetch(EXPLAIN_ENDPOINT, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(buildExplainPayload(draft, aggregatedTotals)),
      signal: controller.signal,
    });
    if (!res.ok) return fallback();
    const body: unknown = await res.json();
    const text =
      body && typeof body === 'object' && 'explanation' in body
        ? (body as { explanation: unknown }).explanation
        : undefined;
    if (typeof text !== 'string' || text.trim() === '') return fallback();
    return { explanation: text.trim(), source: 'ai' };
  } catch {
    return fallback();
  } finally {
    clearTimeout(timer);
  }
}
