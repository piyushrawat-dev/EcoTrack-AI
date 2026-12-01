/**
 * AI explanation proxy handler for POST /api/recommendations/explain.
 * Reads the provider key from environment variables, forwards only aggregated
 * Category totals and the recommendation draft, and returns plain text.
 * Nothing is persisted and request/response bodies are never logged.
 */

const CATEGORIES = ['electricity', 'transportation', 'products', 'waste'] as const;
const UPSTREAM_TIMEOUT_MS = 8000;
const MAX_TITLE = 200;

export interface HandlerResult {
  status: number;
  body: { explanation: string } | { error: string };
}

export interface HandlerEnv {
  AI_API_KEY?: string;
  AI_API_URL?: string;
  AI_MODEL?: string;
}

interface ValidPayload {
  draft: { title: string; category: string; estimatedSavingKgCo2e: number };
  aggregatedTotals: Record<string, number>;
}

function validate(input: unknown): ValidPayload | null {
  if (!input || typeof input !== 'object') return null;
  const { draft, aggregatedTotals } = input as Record<string, unknown>;
  if (!draft || typeof draft !== 'object' || !aggregatedTotals || typeof aggregatedTotals !== 'object') return null;
  const d = draft as Record<string, unknown>;
  if (typeof d.title !== 'string' || typeof d.category !== 'string') return null;
  if (typeof d.estimatedSavingKgCo2e !== 'number' || !Number.isFinite(d.estimatedSavingKgCo2e)) return null;
  const totals: Record<string, number> = {};
  for (const c of CATEGORIES) {
    const v = (aggregatedTotals as Record<string, unknown>)[c];
    if (v === undefined) continue;
    if (typeof v !== 'number' || !Number.isFinite(v)) return null;
    totals[c] = v;
  }
  // Rebuild from known fields only so unexpected properties are never forwarded.
  return {
    draft: {
      title: d.title.slice(0, MAX_TITLE),
      category: d.category.slice(0, 50),
      estimatedSavingKgCo2e: d.estimatedSavingKgCo2e,
    },
    aggregatedTotals: totals,
  };
}

export async function handleExplain(
  rawBody: unknown,
  env: HandlerEnv = process.env as HandlerEnv,
  fetchImpl: typeof fetch = fetch,
): Promise<HandlerResult> {
  const payload = validate(rawBody);
  if (!payload) return { status: 400, body: { error: 'Invalid request' } };

  const key = env.AI_API_KEY;
  const url = env.AI_API_URL;
  if (!key || !url) return { status: 503, body: { error: 'AI service not configured' } };

  const prompt =
    `In 2 short sentences, explain to a general reader why this action reduces their carbon footprint.\n` +
    `Action: ${payload.draft.title}\nCategory: ${payload.draft.category}\n` +
    `Estimated saving: ${payload.draft.estimatedSavingKgCo2e.toFixed(1)} kg CO2e\n` +
    `Category totals (kg CO2e): ${JSON.stringify(payload.aggregatedTotals)}`;

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), UPSTREAM_TIMEOUT_MS);
  try {
    const res = await fetchImpl(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${key}` },
      body: JSON.stringify({
        model: env.AI_MODEL ?? 'gpt-4o-mini',
        messages: [{ role: 'user', content: prompt }],
        max_tokens: 160,
      }),
      signal: controller.signal,
    });
    if (!res.ok) return { status: 502, body: { error: 'AI service error' } };
    const data = (await res.json()) as { choices?: Array<{ message?: { content?: unknown } }> };
    const text = data.choices?.[0]?.message?.content;
    if (typeof text !== 'string' || text.trim() === '') return { status: 502, body: { error: 'AI service error' } };
    return { status: 200, body: { explanation: text.trim() } };
  } catch {
    return { status: 502, body: { error: 'AI service unavailable' } };
  } finally {
    clearTimeout(timer);
  }
}
