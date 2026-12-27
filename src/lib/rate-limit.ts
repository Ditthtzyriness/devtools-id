import type { MiddlewareHandler } from 'hono';

interface Bucket {
  count: number;
  resetAt: number;
}

const buckets = new Map<string, Bucket>();
let lastSweep = Date.now();

function sweep(now: number) {
  if (now - lastSweep < 60_000) return;
  lastSweep = now;
  for (const [key, bucket] of buckets) {
    if (bucket.resetAt <= now) buckets.delete(key);
  }
}

function clientIp(headers: Headers): string {
  const forwarded = headers.get('x-forwarded-for');
  if (forwarded) return forwarded.split(',')[0].trim();
  return (
    headers.get('x-real-ip') ||
    headers.get('cf-connecting-ip') ||
    headers.get('x-vercel-forwarded-for') ||
    'local'
  );
}

async function upstashIncr(url: string, token: string, key: string, windowMs: number) {
  const res = await fetch(`${url.replace(/\/$/, '')}/pipeline`, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${token}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify([
      ['INCR', key],
      ['PEXPIRE', key, String(windowMs), 'NX'],
    ]),
  });
  if (!res.ok) throw new Error(`Upstash HTTP ${res.status}`);
  const data = (await res.json()) as Array<{ result?: number }>;
  return Number(data?.[0]?.result ?? 1);
}

export function rateLimit(): MiddlewareHandler {
  return async (c, next) => {
    const max = Number(process.env.RATE_LIMIT_MAX || 60);
    const windowMs = Number(process.env.RATE_LIMIT_WINDOW_MS || 60_000);
    const now = Date.now();
    const ip = clientIp(c.req.raw.headers);
    const windowKey = Math.floor(now / windowMs);
    const key = `rl:devtools-id:${ip}:${windowKey}`;

    let count: number;
    let resetAt: number;

    const url = process.env.UPSTASH_REDIS_REST_URL;
    const token = process.env.UPSTASH_REDIS_REST_TOKEN;

    if (url && token) {
      try {
        count = await upstashIncr(url, token, key, windowMs);
        resetAt = (windowKey + 1) * windowMs;
      } catch {
        // Fail open so a Redis hiccup never takes down the API.
        sweep(now);
        const localKey = `upstash-fallback:${key}`;
        const b = buckets.get(localKey);
        if (!b || b.resetAt <= now) {
          count = 1;
          buckets.set(localKey, { count, resetAt: now + windowMs });
        } else {
          b.count += 1;
          count = b.count;
        }
        resetAt = now + windowMs;
      }
    } else {
      sweep(now);
      const b = buckets.get(key);
      if (!b || b.resetAt <= now) {
        count = 1;
        resetAt = now + windowMs;
        buckets.set(key, { count, resetAt });
      } else {
        b.count += 1;
        count = b.count;
        resetAt = b.resetAt;
      }
    }

    const remaining = Math.max(0, max - count);
    const retryAfterSec = Math.max(1, Math.ceil((resetAt - now) / 1000));

    c.header('X-RateLimit-Limit', String(max));
    c.header('X-RateLimit-Remaining', String(remaining));
    c.header('X-RateLimit-Reset', String(Math.ceil(resetAt / 1000)));

    if (count > max) {
      c.header('Retry-After', String(retryAfterSec));
      return c.json(
        {
          error: {
            code: 'RATE_LIMIT_EXCEEDED',
            message: `Too many requests. Retry in ${retryAfterSec}s.`,
          },
        },
        429,
      );
    }

    return next();
  };
}

export function bodyLimit(): MiddlewareHandler {
  return async (c, next) => {
    const maxBytes = Number(process.env.MAX_BODY_BYTES || 2 * 1024 * 1024);
    const len = Number(c.req.header('content-length') || 0);
    if (len > maxBytes) {
      return c.json(
        {
          error: {
            code: 'PAYLOAD_TOO_LARGE',
            message: `Request body exceeds ${maxBytes} bytes limit.`,
          },
        },
        413,
      );
    }
    return next();
  };
}
