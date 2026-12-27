import { OpenAPIHono } from '@hono/zod-openapi';
import { Scalar } from '@scalar/hono-api-reference';
import { cors } from 'hono/cors';
import { secureHeaders } from 'hono/secure-headers';
import { createRouter } from './lib/router.js';
import { bodyLimit, rateLimit } from './lib/rate-limit.js';
import schemaRouter from './modules/schema.js';
import jsonRouter from './modules/json.js';
import securityRouter from './modules/security.js';
import authRouter from './modules/auth.js';
import webhookRouter from './modules/webhook.js';
import cryptoRouter from './modules/crypto.js';
import indonesiaRouter from './modules/indonesia.js';
import utilitiesRouter from './modules/utilities.js';

const VERSION = '1.0.0';
const REPO_URL = 'https://github.com/Ditthtzyriness/devtools-id';

const app = createRouter() as OpenAPIHono;
const metaRouter = createRouter();

// Global middleware (Scalar UI friendly — no strict CSP that blocks CDN scripts)
app.use(
  '*',
  secureHeaders({
    contentSecurityPolicy: {
      defaultSrc: ["'self'"],
      scriptSrc: ["'self'", "'unsafe-inline'", 'https:'],
      styleSrc: ["'self'", "'unsafe-inline'", 'https:'],
      imgSrc: ["'self'", 'data:', 'https:'],
      workerSrc: ["'self'", 'blob:'],
      connectSrc: ["'self'", 'https:'],
    },
    crossOriginEmbedderPolicy: false,
    crossOriginResourcePolicy: false,
  }),
);
app.use('*', cors({ origin: '*', allowMethods: ['GET', 'POST', 'OPTIONS'], allowHeaders: ['Content-Type', 'Authorization', 'X-Requested-With'], exposeHeaders: ['X-RateLimit-Limit', 'X-RateLimit-Remaining', 'X-RateLimit-Reset', 'Retry-After'] }));

// Protect API endpoints (docs & metadata stay unrestricted)
app.use('/v1/*', bodyLimit());
app.use('/v1/*', rateLimit());

app.route('/', schemaRouter);
app.route('/', jsonRouter);
app.route('/', securityRouter);
app.route('/', authRouter);
app.route('/', webhookRouter);
app.route('/', cryptoRouter);
app.route('/', indonesiaRouter);
app.route('/', utilitiesRouter);

const docConfig = {
  openapi: '3.1.0' as const,
  info: {
    title: 'DevTools ID API',
    version: VERSION,
    description:
      'Open-source developer utilities API — JSON schema inference (TS/Zod/JSON Schema/Go/Pydantic/SQL), RFC 6902 diff & JMESPath, secret scanner with SARIF, webhook signature verification, JWT inspector, UUID v4/v7, Indonesian official SKB holidays & Rupiah terbilang, cron evaluator, and more. Zero payload retention. Deploy on Vercel, Docker, or VPS.',
    license: { name: 'MIT', url: `${REPO_URL}/blob/main/LICENSE` },
  },
  servers: [{ url: '/', description: 'Current host' }],
  tags: [
    { name: 'Schema & JSON', description: 'JSON schema/type generation, diff, patch, and JMESPath queries' },
    { name: 'Security', description: 'Secret scanning (SARIF-ready), JWT inspection, and webhook signature verification' },
    { name: 'Crypto & IDs', description: 'Hashes, HMAC, and UUID v4/v7 generators' },
    { name: 'Indonesia', description: 'Official SKB holidays, Rupiah terbilang, and Indonesian phone normalizer' },
    { name: 'Dev Utilities', description: 'Cron evaluator, case converter, Base64, HTTP status reference, and request inspector' },
  ],
};

app.doc('/openapi.json', docConfig);

app.get('/docs', Scalar({ url: '/openapi.json', pageTitle: 'DevTools ID — API Reference' }));

function buildLlmsTxt(): string {
  const doc = app.getOpenAPI31Document(docConfig) as {
    paths?: Record<string, Record<string, { summary?: string; description?: string }>>;
  };
  const lines: string[] = [
    '# DevTools ID API',
    '',
    '> Open-source, stateless developer utilities REST API. Public, no API key required (IP rate-limited). Interactive docs at /docs, OpenAPI 3.1 spec at /openapi.json. Source code (MIT): ' + REPO_URL,
    '',
    '## How to call',
    '- Base URL: same origin as this file (all endpoints are under `/v1/...`).',
    '- Content-Type: `application/json` for POST requests. All responses are JSON.',
    '- Rate limit: default 60 requests/min per IP on `/v1/*`. Errors use shape `{ "error": { "code", "message" } }`.',
    '',
    '## Quick examples',
    '- Convert JSON to TypeScript & Zod: `curl -X POST <BASE_URL>/v1/schema/convert -H "Content-Type: application/json" -d \'{"sample":{"id":1,"name":"Ada"},"targets":["typescript","zod"]}\'`',
    '- Scan text for leaked secrets: `curl -X POST <BASE_URL>/v1/security/scan -H "Content-Type: application/json" -d \'{"content":"api_key = \\"sk-live...\\"\\n"}\'`',
    '- Check Indonesian holiday: `curl "<BASE_URL>/v1/id/holidays?date=2026-08-17"`',
    '- Terbilang Rupiah: `curl "<BASE_URL>/v1/id/terbilang?value=125000&lang=id&currency=idr"`',
    '',
    '## Endpoints',
    '',
  ];

  for (const [path, methods] of Object.entries(doc.paths ?? {})) {
    for (const [method, op] of Object.entries(methods)) {
      lines.push(`- \`${method.toUpperCase()} ${path}\` — ${op.summary ?? op.description ?? ''}`);
    }
  }
  lines.push('', '## OpenAPI', `- [Repository](${REPO_URL}) (spec served live at /openapi.json)`, '');
  return lines.join('\n');
}

let cachedLlms: string | null = null;

metaRouter.get('/health', (c) => c.json({ status: 'ok', version: VERSION, timestamp: new Date().toISOString() }, 200));
metaRouter.get('/', (c) =>
  c.json(
    {
      name: 'devtools-id',
      version: VERSION,
      description: 'Open-source developer utilities REST API. Deploy anywhere — Vercel, Docker, or VPS.',
      docs: '/docs',
      openapi: '/openapi.json',
      llms: '/llms.txt',
      health: '/health',
      repository: REPO_URL,
      license: 'MIT',
      endpoints: [
        'POST /v1/schema/convert',
        'POST /v1/json/diff',
        'POST /v1/json/patch',
        'POST /v1/json/query',
        'GET /v1/json/query',
        'POST /v1/security/scan',
        'POST /v1/webhook/verify',
        'POST /v1/auth/jwt/inspect',
        'GET /v1/auth/jwt/inspect',
        'POST /v1/crypto/hash',
        'POST /v1/crypto/hmac',
        'GET /v1/crypto/uuid',
        'GET /v1/id/holidays',
        'GET /v1/id/terbilang',
        'POST /v1/id/terbilang',
        'GET /v1/id/phone',
        'POST /v1/id/phone',
        'POST /v1/utils/cron',
        'GET /v1/utils/cron',
        'POST /v1/utils/case',
        'POST /v1/utils/base64',
        'GET /v1/http/status',
        'GET /v1/http/status/{code}',
        'GET /v1/request/inspect',
      ],
    },
    200,
  ),
);
metaRouter.get('/llms.txt', (c) => {
  if (!cachedLlms) cachedLlms = buildLlmsTxt();
  return c.text(cachedLlms, 200, { 'Content-Type': 'text/plain; charset=utf-8' });
});

app.route('/', metaRouter);

app.notFound((c) =>
  c.json({ error: { code: 'NOT_FOUND', message: `Route ${c.req.method} ${new URL(c.req.url).pathname} not found. See /docs for all endpoints.` } }, 404),
);

app.onError((err, c) => {
  console.error('Unhandled error:', err);
  return c.json({ error: { code: 'INTERNAL_ERROR', message: 'Internal server error' } }, 500);
});

export default app;
