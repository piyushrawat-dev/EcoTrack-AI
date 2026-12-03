/**
 * AI explanation handler for POST /api/recommendations/explain.
 * Forwards only aggregated Category totals and the recommendation draft to Amazon Bedrock and
 * returns plain text. Nothing is persisted and request/response bodies are never logged.
 */
import { AiNotConfiguredError, bedrockGenerate, type Generate } from './bedrock';

const CATEGORIES = ['electricity', 'transportation', 'products', 'waste'] as const;
// Below the browser's 8 s timeout, so the client gets a clean error instead of an abort.
const UPSTREAM_TIMEOUT_MS = 7000;
const MAX_TITLE = 200;

export interface HandlerResult {
  status: number;
  body: { explanation: string } | { error: string };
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

const INSTRUCTIONS =
  'You write short, friendly explanations for a carbon footprint app called EcoTrack AI. ' +
  'Answer in exactly 2 short plain-text sentences, with no markdown, lists or headings. ' +
  'Use only the numbers you are given and do not invent new ones.';

export async function handleExplain(
  rawBody: unknown,
  generate: Generate = bedrockGenerate(),
): Promise<HandlerResult> {
  const payload = validate(rawBody);
  if (!payload) return { status: 400, body: { error: 'Invalid request' } };

  const prompt =
    `Explain to a general reader why this action reduces their carbon footprint.\n` +
    `Action: ${payload.draft.title}\nCategory: ${payload.draft.category}\n` +
    `Estimated saving: ${payload.draft.estimatedSavingKgCo2e.toFixed(1)} kg CO2e\n` +
    `Category totals (kg CO2e): ${JSON.stringify(payload.aggregatedTotals)}`;

  try {
    const text = await generate({
      instructions: INSTRUCTIONS,
      messages: [{ role: 'user', content: prompt }],
      maxOutputTokens: 160,
      timeoutMs: UPSTREAM_TIMEOUT_MS,
    });
    if (text.trim() === '') return { status: 502, body: { error: 'AI service error' } };
    return { status: 200, body: { explanation: text.trim() } };
  } catch (e) {
    if (e instanceof AiNotConfiguredError) return { status: 503, body: { error: 'AI service not configured' } };
    return { status: 502, body: { error: 'AI service unavailable' } };
  }
}
