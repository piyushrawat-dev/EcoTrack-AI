/**
 * Best-effort fixed-window rate limiter, in memory per server instance.
 * The AI routes are public and every call is billed, so this caps how fast one client can spend.
 * Each compute instance keeps its own counts, so the real limit is per instance, not global.
 */
export interface RateLimit {
  /** Max requests per window. */
  limit: number;
  windowMs: number;
}

export interface RateLimiter {
  /** True if the request is allowed (and counts it); false if the client is over the limit. */
  take(key: string, now?: number): boolean;
}

const MAX_TRACKED_KEYS = 10_000;

export function createRateLimiter(...limits: RateLimit[]): RateLimiter {
  // One map per limit: key -> [windowStart, count]
  const windows = limits.map(() => new Map<string, [number, number]>());
  return {
    take(key, now = Date.now()) {
      for (let i = 0; i < limits.length; i++) {
        const { limit, windowMs } = limits[i]!;
        const w = windows[i]!.get(key);
        if (w && now - w[0] < windowMs && w[1] >= limit) return false;
      }
      for (let i = 0; i < limits.length; i++) {
        const { windowMs } = limits[i]!;
        const map = windows[i]!;
        const w = map.get(key);
        if (w && now - w[0] < windowMs) w[1] += 1;
        else {
          if (map.size >= MAX_TRACKED_KEYS) map.clear();
          map.set(key, [now, 1]);
        }
      }
      return true;
    },
  };
}

/** Client IP: the first X-Forwarded-For hop (set by the CDN in front of the app), else the socket. */
export function clientKey(headers: Record<string, string | string[] | undefined>, remote?: string): string {
  const xff = headers['x-forwarded-for'];
  const first = (Array.isArray(xff) ? xff[0] : xff)?.split(',')[0]?.trim();
  return first || remote || 'unknown';
}
