/**
 * Zero-dependency fetch client for a DevTools ID API instance.
 * Works in Node.js 20+, browsers, Bun, and Deno.
 */
export interface ClientOptions {
  baseUrl: string;
  fetch?: typeof globalThis.fetch;
}

export function createClient(options: ClientOptions) {
  const base = options.baseUrl.replace(/\/$/, '');
  const fetchImpl = options.fetch ?? globalThis.fetch;

  async function post<T = Record<string, unknown>>(path: string, body: unknown): Promise<T> {
    const res = await fetchImpl(`${base}${path}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    });
    const data = await res.json();
    if (!res.ok) throw new Error((data as any)?.error?.message || `HTTP ${res.status}`);
    return data as T;
  }

  async function get<T = Record<string, unknown>>(path: string, query?: Record<string, string | number>): Promise<T> {
    const url = new URL(`${base}${path}`);
    for (const [k, v] of Object.entries(query ?? {})) url.searchParams.set(k, String(v));
    const res = await fetchImpl(url);
    const data = await res.json();
    if (!res.ok) throw new Error((data as any)?.error?.message || `HTTP ${res.status}`);
    return data as T;
  }

  return {
    convertSchema: (body: { sample: unknown; rootName?: string; targets?: string[] }) =>
      post('/v1/schema/convert', body),
    scanSecrets: (content: string, format: 'json' | 'sarif' = 'json') =>
      post('/v1/security/scan', { content, format }),
    terbilang: (value: number | string, lang: 'id' | 'en' = 'id') =>
      get('/v1/id/terbilang', { value: String(value), lang, currency: 'idr' }),
    holidays: (params: { year?: number; date?: string } = {}) =>
      get('/v1/id/holidays', params as Record<string, string | number>),
    verifyWebhook: (body: Record<string, unknown>) =>
      post('/v1/webhook/verify', body),
    cron: (expression: string, timezone = 'UTC', count = 5) =>
      post('/v1/utils/cron', { expression, timezone, count }),
  };
}
