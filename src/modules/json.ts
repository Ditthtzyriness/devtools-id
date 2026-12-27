import { createRoute } from '@hono/zod-openapi';
import { compare, applyPatch, type Operation } from 'fast-json-patch';
import jmespath from 'jmespath';
import { createRouter } from '../lib/router.js';
import { z } from '../lib/z.js';
import { errorResponses } from '../lib/schemas.js';

const router = createRouter();

const diffRoute = createRoute({
  method: 'post',
  path: '/v1/json/diff',
  tags: ['Schema & JSON'],
  summary: 'Compute RFC 6902 JSON Patch diff',
  description: 'Computes the minimal list of JSON Patch operations (add/remove/replace) that transforms `before` into `after`.',
  request: {
    body: {
      content: { 'application/json': { schema: z.object({ before: z.any(), after: z.any() }) } },
      required: true,
    },
  },
  responses: {
    200: {
      description: 'RFC 6902 operations',
      content: {
        'application/json': {
          schema: z.object({
            opsCount: z.number(),
            operations: z.array(z.object({ op: z.string(), path: z.string(), value: z.any().optional(), from: z.string().optional() })),
          }),
        },
      },
    },
    ...errorResponses,
  },
});

router.openapi(diffRoute, (c) => {
  const { before, after } = c.req.valid('json');
  const ops = compare(before as object, after as object) as Operation[];
  return c.json({ opsCount: ops.length, operations: ops }, 200);
});

const patchRoute = createRoute({
  method: 'post',
  path: '/v1/json/patch',
  tags: ['Schema & JSON'],
  summary: 'Apply an RFC 6902 JSON Patch',
  description: 'Applies JSON Patch operations to a document and returns the patched result without mutating your input.',
  request: {
    body: {
      content: {
        'application/json': {
          schema: z.object({
            document: z.any(),
            patch: z.array(z.object({ op: z.enum(['add', 'remove', 'replace', 'move', 'copy', 'test']), path: z.string(), value: z.any().optional(), from: z.string().optional() })),
          }),
        },
      },
      required: true,
    },
  },
  responses: {
    200: { description: 'Patched document', content: { 'application/json': { schema: z.object({ result: z.any() }) } } },
    ...errorResponses,
  },
});

router.openapi(patchRoute, (c) => {
  const { document, patch } = c.req.valid('json');
  try {
    const clone = structuredClone(document);
    const result = applyPatch(clone as object, patch as Operation[], true, false).newDocument;
    return c.json({ result }, 200);
  } catch (err) {
    return c.json({ error: { code: 'PATCH_FAILED', message: err instanceof Error ? err.message : 'Invalid patch operation' } }, 400);
  }
});

function runJmespath(data: unknown, expression: string) {
  try {
    return { ok: true as const, result: jmespath.search(data, expression) as unknown };
  } catch (err) {
    return { ok: false as const, message: err instanceof Error ? err.message : 'JMESPath evaluation failed' };
  }
}

const queryPost = createRoute({
  method: 'post',
  path: '/v1/json/query',
  tags: ['Schema & JSON'],
  summary: 'Query JSON with JMESPath',
  description: 'Executes a JMESPath query against arbitrary JSON.',
  request: {
    body: {
      content: { 'application/json': { schema: z.object({ data: z.any(), expression: z.string().min(1).max(1000) }) } },
      required: true,
    },
  },
  responses: {
    200: { description: 'Query result', content: { 'application/json': { schema: z.object({ expression: z.string(), result: z.any() }) } } },
    ...errorResponses,
  },
});

router.openapi(queryPost, (c) => {
  const { data, expression } = c.req.valid('json');
  const r = runJmespath(data, expression);
  if (!r.ok) return c.json({ error: { code: 'INVALID_JMESPATH', message: r.message } }, 400);
  return c.json({ expression, result: r.result }, 200);
});

const queryGet = createRoute({
  method: 'get',
  path: '/v1/json/query',
  tags: ['Schema & JSON'],
  summary: 'Query JSON with JMESPath (GET)',
  description: 'GET variant of JMESPath query. `data` must be a URL-encoded JSON string.',
  request: {
    query: z.object({
      data: z.string().min(2).max(500_000).openapi({ example: '{"users":[{"name":"Ada","age":30}]}' }),
      expression: z.string().min(1).max(1000).openapi({ example: 'users[0].name' }),
    }),
  },
  responses: {
    200: { description: 'Query result', content: { 'application/json': { schema: z.object({ expression: z.string(), result: z.any() }) } } },
    ...errorResponses,
  },
});

router.openapi(queryGet, (c) => {
  const { data, expression } = c.req.valid('query');
  let parsed: unknown;
  try {
    parsed = JSON.parse(data);
  } catch {
    return c.json({ error: { code: 'INVALID_JSON', message: '`data` query parameter must be valid JSON' } }, 400);
  }
  const r = runJmespath(parsed, expression);
  if (!r.ok) return c.json({ error: { code: 'INVALID_JMESPATH', message: r.message } }, 400);
  return c.json({ expression, result: r.result }, 200);
});

export default router;
