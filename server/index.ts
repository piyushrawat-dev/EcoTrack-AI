import { createServer, type IncomingMessage, type ServerResponse } from 'node:http';
import { handleExplain } from './explainHandler';
import { handleQna } from './qnaHandler';
import { handleRecommend } from './recommendHandler';
import { clientKey, createRateLimiter, type RateLimiter } from './rateLimit';

const PORT = Number(process.env.PORT ?? 8787);
const HOST = process.env.HOST ?? '127.0.0.1';
const MAX_BODY_BYTES = 32 * 1024;

const MINUTE = 60_000;
const DAY = 24 * 60 * MINUTE;

interface Route {
  handle: (body: unknown) => Promise<{ status: number; body: unknown }>;
  limiter: RateLimiter;
}

const ROUTES: Record<string, Route> = {
  '/api/recommendations/explain': {
    handle: (b) => handleExplain(b),
    // A dashboard load explains up to 8 recommendations at once.
    limiter: createRateLimiter({ limit: 30, windowMs: MINUTE }, { limit: 300, windowMs: DAY }),
  },
  '/api/qna': {
    handle: (b) => handleQna(b),
    limiter: createRateLimiter({ limit: 10, windowMs: MINUTE }, { limit: 100, windowMs: DAY }),
  },
  // Exact path match, so this never catches '/api/recommendations/explain' above.
  '/api/recommendations': {
    handle: (b) => handleRecommend(b),
    // One call per changed usage profile (debounced and cached in the browser).
    limiter: createRateLimiter({ limit: 20, windowMs: MINUTE }, { limit: 200, windowMs: DAY }),
  },
};

function send(res: ServerResponse, status: number, body: unknown): void {
  res.writeHead(status, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' });
  res.end(JSON.stringify(body));
}

createServer((req: IncomingMessage, res: ServerResponse) => {
  const path = (req.url ?? '').split('?')[0]!;
  const route = ROUTES[path];
  if (!route) return send(res, 404, { error: 'Not found' });
  if (req.method !== 'POST') return send(res, 405, { error: 'Method not allowed' });
  if (!route.limiter.take(clientKey(req.headers, req.socket.remoteAddress))) {
    res.setHeader('Retry-After', '60');
    return send(res, 429, { error: 'Too many requests. Please wait a minute and try again.' });
  }

  const chunks: Buffer[] = [];
  let size = 0;
  req.on('data', (chunk: Buffer) => {
    size += chunk.length;
    if (size > MAX_BODY_BYTES) {
      send(res, 413, { error: 'Payload too large' });
      req.destroy();
      return;
    }
    chunks.push(chunk);
  });
  req.on('end', () => {
    if (res.writableEnded) return;
    let parsed: unknown;
    try {
      parsed = JSON.parse(Buffer.concat(chunks).toString('utf8'));
    } catch {
      return send(res, 400, { error: 'Invalid request' });
    }
    route.handle(parsed).then(
      (r) => send(res, r.status, r.body),
      () => send(res, 500, { error: 'Server error' }),
    );
  });
}).listen(PORT, HOST, () => {
  console.log(`EcoTrack API listening on ${HOST}:${PORT}`);
});
