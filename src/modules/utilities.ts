import { createRoute } from '@hono/zod-openapi';
import { createRouter } from '../lib/router.js';
import { z } from '../lib/z.js';
import { errorResponses } from '../lib/schemas.js';
import { formatInZone, nextCronRuns, parseCron } from '../lib/cron.js';

const router = createRouter();

function runCron(expr: string, count: number, timezone: string) {
  parseCron(expr); // validate syntax with descriptive errors
  const runs = nextCronRuns(expr, count, timezone);
  return {
    expression: expr,
    timezone,
    count: runs.length,
    next: runs.map((d) => ({ iso: d.toISOString(), local: formatInZone(d, timezone), unix: Math.floor(d.getTime() / 1000) })),
  };
}

const CronResultSchema = z.object({
  expression: z.string(),
  timezone: z.string(),
  count: z.number(),
  next: z.array(z.object({ iso: z.string(), local: z.string(), unix: z.number() })),
});

const cronPost = createRoute({
  method: 'post',
  path: '/v1/utils/cron',
  tags: ['Dev Utilities'],
  summary: 'Parse cron expression & compute next runs',
  description: 'Evaluates standard 5-field cron expressions (supports steps, ranges, lists, and JAN-DEC / SUN-SAT names) in any IANA timezone, including DST-safe conversion.',
  request: {
    body: {
      content: {
        'application/json': {
          schema: z.object({
            expression: z.string().min(5).max(100).openapi({ example: '*/15 9-17 * * MON-FRI' }),
            count: z.number().int().min(1).max(50).optional().openapi({ example: 5 }),
            timezone: z.string().min(1).max(64).optional().openapi({ example: 'Asia/Jakarta' }),
          }),
        },
      },
      required: true,
    },
  },
  responses: {
    200: { description: 'Upcoming scheduled run times', content: { 'application/json': { schema: CronResultSchema } } },
    ...errorResponses,
  },
});

router.openapi(cronPost, (c) => {
  const b = c.req.valid('json');
  try {
    return c.json(runCron(b.expression, b.count ?? 5, b.timezone ?? 'UTC'), 200);
  } catch (e) {
    return c.json({ error: { code: 'INVALID_CRON', message: e instanceof Error ? e.message : 'Invalid cron expression' } }, 400);
  }
});

const cronGet = createRoute({
  method: 'get',
  path: '/v1/utils/cron',
  tags: ['Dev Utilities'],
  summary: 'Parse cron expression (GET)',
  description: 'GET variant of the cron evaluator — paste directly into a browser address bar.',
  request: {
    query: z.object({
      expression: z.string().min(5).max(100).openapi({ example: '0 9 * * MON-FRI' }),
      count: z.string().regex(/^\d+$/).optional(),
      timezone: z.string().min(1).max(64).optional().openapi({ example: 'Asia/Jakarta' }),
    }),
  },
  responses: {
    200: { description: 'Upcoming scheduled run times', content: { 'application/json': { schema: CronResultSchema } } },
    ...errorResponses,
  },
});

router.openapi(cronGet, (c) => {
  const q = c.req.valid('query');
  try {
    const count = q.count ? Math.min(50, Math.max(1, Number(q.count))) : 5;
    return c.json(runCron(q.expression, count, q.timezone ?? 'UTC'), 200);
  } catch (e) {
    return c.json({ error: { code: 'INVALID_CRON', message: e instanceof Error ? e.message : 'Invalid cron expression' } }, 400);
  }
});

function splitWords(text: string): string[] {
  return text
    .replace(/([a-z0-9])([A-Z])/g, '$1 $2')
    .replace(/([A-Z]+)([A-Z][a-z])/g, '$1 $2')
    .replace(/[^A-Za-z0-9]+/g, ' ')
    .trim()
    .split(/\s+/)
    .filter(Boolean);
}

const CASE_TARGETS = ['camel', 'pascal', 'snake', 'kebab', 'constant', 'title', 'lower', 'upper'] as const;

function convertCase(text: string, target: (typeof CASE_TARGETS)[number]): string {
  const words = splitWords(text);
  switch (target) {
    case 'camel': return words.map((w, i) => i === 0 ? w.toLowerCase() : w.charAt(0).toUpperCase() + w.slice(1).toLowerCase()).join('');
    case 'pascal': return words.map((w) => w.charAt(0).toUpperCase() + w.slice(1).toLowerCase()).join('');
    case 'snake': return words.map((w) => w.toLowerCase()).join('_');
    case 'kebab': return words.map((w) => w.toLowerCase()).join('-');
    case 'constant': return words.map((w) => w.toUpperCase()).join('_');
    case 'title': return words.map((w) => w.charAt(0).toUpperCase() + w.slice(1).toLowerCase()).join(' ');
    case 'lower': return words.join(' ').toLowerCase();
    case 'upper': return words.join(' ').toUpperCase();
  }
}

const caseRoute = createRoute({
  method: 'post',
  path: '/v1/utils/case',
  tags: ['Dev Utilities'],
  summary: 'Convert string case styles',
  description: 'Converts identifiers or phrases between camelCase, PascalCase, snake_case, kebab-case, CONSTANT_CASE, Title Case, lower, and upper.',
  request: {
    body: {
      content: {
        'application/json': {
          schema: z.object({
            text: z.string().min(1).max(50_000).openapi({ example: 'user profile_name' }),
            targets: z.array(z.enum(CASE_TARGETS)).optional(),
          }),
        },
      },
      required: true,
    },
  },
  responses: {
    200: { description: 'Converted case variants', content: { 'application/json': { schema: z.object({ results: z.record(z.string(), z.string()) }) } } },
    ...errorResponses,
  },
});

router.openapi(caseRoute, (c) => {
  const { text, targets } = c.req.valid('json');
  const list = targets?.length ? targets : [...CASE_TARGETS];
  const results: Record<string, string> = {};
  for (const t of list) results[t] = convertCase(text, t);
  return c.json({ results }, 200);
});

function bytesToBase64(bytes: Uint8Array, urlSafe: boolean): string {
  let bin = '';
  for (let i = 0; i < bytes.length; i += 0x8000) {
    bin += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  }
  const b64 = btoa(bin);
  return urlSafe ? b64.replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '') : b64;
}

const base64Route = createRoute({
  method: 'post',
  path: '/v1/utils/base64',
  tags: ['Dev Utilities'],
  summary: 'UTF-8 safe Base64 encode / decode',
  description: 'Encodes UTF-8 strings to Base64 (standard or URL-safe base64url) or decodes Base64 back to UTF-8. Handles emoji and non-ASCII characters correctly.',
  request: {
    body: {
      content: {
        'application/json': {
          schema: z.object({
            input: z.string().max(1_000_000).openapi({ example: 'Halo dunia 🚀' }),
            action: z.enum(['encode', 'decode']).optional(),
            urlSafe: z.boolean().optional(),
          }),
        },
      },
      required: true,
    },
  },
  responses: {
    200: { description: 'Converted string', content: { 'application/json': { schema: z.object({ action: z.enum(['encode', 'decode']), urlSafe: z.boolean(), result: z.string() }) } } },
    ...errorResponses,
  },
});

router.openapi(base64Route, (c) => {
  const { input, action = 'encode', urlSafe = false } = c.req.valid('json');
  try {
    if (action === 'encode') {
      const bytes = new TextEncoder().encode(input);
      return c.json({ action, urlSafe, result: bytesToBase64(bytes, urlSafe) }, 200);
    }
    let b64 = input.trim().replace(/-/g, '+').replace(/_/g, '/');
    if (!/^[A-Za-z0-9+/]*={0,2}$/.test(b64) || b64.length % 4 === 1) {
      throw new Error('Input is not valid Base64');
    }
    b64 += '='.repeat((4 - (b64.length % 4)) % 4);
    const bin = atob(b64);
    const bytes = Uint8Array.from(bin, (ch) => ch.charCodeAt(0));
    const result = new TextDecoder('utf-8').decode(bytes);
    return c.json({ action, urlSafe, result }, 200);
  } catch (e) {
    return c.json({ error: { code: 'INVALID_BASE64', message: e instanceof Error ? e.message : 'Base64 conversion failed' } }, 400);
  }
});

const HTTP_STATUSES: Record<number, { phrase: string; description: string }> = {
  100: { phrase: 'Continue', description: 'Server received request headers; client should send body.' },
  101: { phrase: 'Switching Protocols', description: 'Server agrees to switch protocols (e.g. WebSocket upgrade).' },
  200: { phrase: 'OK', description: 'Request succeeded.' },
  201: { phrase: 'Created', description: 'Resource was successfully created.' },
  202: { phrase: 'Accepted', description: 'Request accepted for processing, but not completed yet.' },
  204: { phrase: 'No Content', description: 'Success with no response body.' },
  206: { phrase: 'Partial Content', description: 'Partial resource delivered due to Range header.' },
  301: { phrase: 'Moved Permanently', description: 'Permanent redirect to a new URL.' },
  302: { phrase: 'Found', description: 'Temporary redirect.' },
  304: { phrase: 'Not Modified', description: 'Cached version is still valid; response body omitted.' },
  307: { phrase: 'Temporary Redirect', description: 'Temporary redirect preserving HTTP method.' },
  308: { phrase: 'Permanent Redirect', description: 'Permanent redirect preserving HTTP method.' },
  400: { phrase: 'Bad Request', description: 'Malformed syntax, invalid JSON, or invalid query parameters.' },
  401: { phrase: 'Unauthorized', description: 'Authentication missing or invalid (valid credentials required).' },
  402: { phrase: 'Payment Required', description: 'Reserved for future use; often used for billing limits.' },
  403: { phrase: 'Forbidden', description: 'Authenticated/understood but server refuses to authorize.' },
  404: { phrase: 'Not Found', description: 'Resource does not exist.' },
  405: { phrase: 'Method Not Allowed', description: 'HTTP method is not supported for this endpoint.' },
  406: { phrase: 'Not Acceptable', description: 'No representation matching the Accept header is available.' },
  408: { phrase: 'Request Timeout', description: 'Client did not produce a request within server timeout.' },
  409: { phrase: 'Conflict', description: 'Request conflicts with current state (e.g. duplicate unique key).' },
  410: { phrase: 'Gone', description: 'Resource permanently deleted and no forwarding address.' },
  412: { phrase: 'Precondition Failed', description: 'Conditional request headers (e.g. If-Match) evaluated false.' },
  413: { phrase: 'Content Too Large', description: 'Payload exceeds server size limit (formerly Payload Too Large).' },
  414: { phrase: 'URI Too Long', description: 'Request URI exceeds server limit.' },
  415: { phrase: 'Unsupported Media Type', description: 'Wrong Content-Type (e.g. sending text to an endpoint expecting JSON).' },
  418: { phrase: "I'm a teapot", description: 'RFC 2324 Easter egg — teapot refuses to brew coffee.' },
  422: { phrase: 'Unprocessable Content', description: 'Syntax is valid JSON, but semantic validation failed.' },
  425: { phrase: 'Too Early', description: 'Server unwilling to process request that might be replayed.' },
  429: { phrase: 'Too Many Requests', description: 'Rate limit exceeded; back off and honor Retry-After.' },
  500: { phrase: 'Internal Server Error', description: 'Unhandled server-side error.' },
  501: { phrase: 'Not Implemented', description: 'Server does not support functionality required.' },
  502: { phrase: 'Bad Gateway', description: 'Gateway/proxy received invalid response from upstream.' },
  503: { phrase: 'Service Unavailable', description: 'Server overloaded or down for maintenance.' },
  504: { phrase: 'Gateway Timeout', description: 'Upstream did not respond in time (common on serverless timeouts).' },
  507: { phrase: 'Insufficient Storage', description: 'Server has insufficient storage to complete request.' },
  508: { phrase: 'Loop Detected', description: 'Infinite loop detected while processing request.' },
};

const statusItemSchema = z.object({ code: z.number(), phrase: z.string(), description: z.string(), category: z.string() });

const statusList = createRoute({
  method: 'get',
  path: '/v1/http/status',
  tags: ['Dev Utilities'],
  summary: 'List HTTP status codes reference',
  description: 'Returns a concise reference table of standard HTTP status codes. Supports `q` filter by code or keyword.',
  request: { query: z.object({ q: z.string().max(50).optional() }) },
  responses: {
    200: { description: 'Matching HTTP statuses', content: { 'application/json': { schema: z.object({ count: z.number(), statuses: z.array(statusItemSchema) }) } } },
    ...errorResponses,
  },
});

router.openapi(statusList, (c) => {
  c.header('Cache-Control', 'public, max-age=86400');
  const q = (c.req.valid('query').q || '').toLowerCase();
  const list = Object.entries(HTTP_STATUSES)
    .map(([code, v]) => ({ code: Number(code), ...v, category: `${code[0]}xx` }))
    .filter((s) => !q || String(s.code).includes(q) || s.phrase.toLowerCase().includes(q));
  return c.json({ count: list.length, statuses: list }, 200);
});

const statusByCode = createRoute({
  method: 'get',
  path: '/v1/http/status/{code}',
  tags: ['Dev Utilities'],
  summary: 'Look up an HTTP status code',
  description: 'Returns phrase and plain-English explanation for a specific HTTP status code.',
  request: { params: z.object({ code: z.string().regex(/^\d{3}$/).openapi({ example: '429' }) }) },
  responses: {
    200: { description: 'HTTP status info', content: { 'application/json': { schema: statusItemSchema } } },
    404: {
      description: 'Unknown status code',
      content: { 'application/json': { schema: z.object({ error: z.object({ code: z.string(), message: z.string() }) }) } },
    },
    ...errorResponses,
  },
});

router.openapi(statusByCode, (c) => {
  c.header('Cache-Control', 'public, max-age=86400');
  const code = Number(c.req.valid('param').code);
  const info = HTTP_STATUSES[code];
  if (!info) {
    return c.json({ error: { code: 'UNKNOWN_STATUS', message: `HTTP status ${code} is not in the standard reference table` } }, 404);
  }
  return c.json({ code, ...info, category: `${String(code)[0]}xx` }, 200);
});

const inspectRoute = createRoute({
  method: 'get',
  path: '/v1/request/inspect',
  tags: ['Dev Utilities'],
  summary: 'Inspect your HTTP request (IP, headers, geo)',
  description: 'Echoes request metadata as seen by the server — useful for debugging Cloudflare, Nginx reverse proxies, CORS headers, and Vercel geo headers.',
  responses: {
    200: {
      description: 'Request metadata',
      content: {
        'application/json': {
          schema: z.object({
            method: z.string(),
            url: z.string(),
            path: z.string(),
            query: z.record(z.string(), z.string()),
            ip: z.string(),
            country: z.string().nullable(),
            userAgent: z.string().nullable(),
            headers: z.record(z.string(), z.string()),
          }),
        },
      },
    },
  },
});

router.openapi(inspectRoute, (c) => {
  const reqUrl = new URL(c.req.url);
  const headers: Record<string, string> = {};
  c.req.raw.headers.forEach((v, k) => { headers[k] = v; });
  const query: Record<string, string> = {};
  for (const [k, v] of reqUrl.searchParams.entries()) query[k] = v;
  return c.json({
    method: c.req.method,
    url: c.req.url,
    path: reqUrl.pathname,
    query,
    ip: headers['x-forwarded-for']?.split(',')[0].trim() || headers['x-real-ip'] || 'local',
    country: headers['x-vercel-ip-country'] || headers['cf-ipcountry'] || null,
    userAgent: headers['user-agent'] || null,
    headers,
  }, 200);
});

export default router;
