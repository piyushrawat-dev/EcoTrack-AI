import { afterEach, describe, expect, it, vi } from 'vitest';
import { askEcoTrack, type AskResult } from '../../domain';
import { chatErrorKind } from './chatErrorKind';

const history = [{ role: 'user' as const, content: 'What is CO2e?' }];

const respond = (status: number, body: unknown = {}) =>
  (async () =>
    new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } })) as unknown as typeof fetch;

function messageOf(result: AskResult): string {
  if (result.ok) throw new Error('expected a failure');
  return result.message;
}

afterEach(() => {
  vi.unstubAllGlobals();
});

// Drift guard: these run the real askEcoTrack(), so changing its messages breaks this test.
describe('chatErrorKind with the real askEcoTrack()', () => {
  it('classifies a 503 as not configured', async () => {
    const result = await askEcoTrack(history, null, respond(503, { error: 'AI service not configured' }));
    expect(chatErrorKind(messageOf(result))).toBe('not-configured');
  });

  it('classifies a 429 as rate limited', async () => {
    const result = await askEcoTrack(history, null, respond(429, { error: 'Too many requests' }));
    expect(chatErrorKind(messageOf(result))).toBe('rate-limited');
  });

  it('classifies being offline as offline, without sending anything', async () => {
    vi.stubGlobal('navigator', { onLine: false });
    const fetchImpl = vi.fn(respond(200, { answer: 'never' }));
    const result = await askEcoTrack(history, null, fetchImpl as unknown as typeof fetch);
    expect(chatErrorKind(messageOf(result))).toBe('offline');
    expect(fetchImpl).not.toHaveBeenCalled();
  });

  it('treats other failures as generic', async () => {
    const result = await askEcoTrack(history, null, respond(502, { error: 'AI service unavailable' }));
    expect(chatErrorKind(messageOf(result))).toBe('generic');
    const thrown = await askEcoTrack(history, null, (async () => {
      throw new TypeError('network');
    }) as unknown as typeof fetch);
    expect(chatErrorKind(messageOf(thrown))).toBe('generic');
  });
});
