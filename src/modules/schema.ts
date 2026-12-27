import { createRoute } from '@hono/zod-openapi';
import { createRouter } from '../lib/router.js';
import { z } from '../lib/z.js';
import { errorResponses } from '../lib/schemas.js';
import { ALL_TARGETS, convertSchema } from '../lib/schema-infer.js';

const router = createRouter();

const TargetEnum = z.enum(['typescript', 'zod', 'jsonschema', 'go', 'pydantic', 'sql']);

const BodySchema = z.object({
  sample: z.any().openapi({
    description: 'A sample JSON value (object, array of objects, or primitive). Arrays are merged so inconsistent keys become optional.',
    example: { id: 1, name: 'Ada', tags: ['admin'], profile: { active: true } },
  }),
  rootName: z.string().min(1).max(60).optional().openapi({ example: 'User', description: 'Root interface / struct / class name' }),
  targets: z.array(TargetEnum).min(1).max(6).optional().openapi({ example: ['typescript', 'zod'] }),
  tableName: z.string().min(1).max(64).optional().openapi({ example: 'users', description: 'Table name used for SQL DDL output' }),
  dialect: z.enum(['postgres', 'mysql']).optional().openapi({ example: 'postgres' }),
});

const ResponseSchema = z.object({
  targets: z.array(z.string()),
  outputs: z.record(z.string(), z.any()),
});

const route = createRoute({
  method: 'post',
  path: '/v1/schema/convert',
  tags: ['Schema & JSON'],
  summary: 'Infer types & schemas from JSON',
  description: 'Converts a JSON sample into TypeScript interfaces, Zod schemas, JSON Schema (draft 2020-12), Go structs, Python Pydantic models, and SQL DDL. Handles nested objects, mixed arrays, optional keys, and nullability. Deterministic and runs without any external AI calls.',
  request: { body: { content: { 'application/json': { schema: BodySchema } }, required: true } },
  responses: {
    200: { description: 'Generated schema outputs keyed by target', content: { 'application/json': { schema: ResponseSchema } } },
    ...errorResponses,
  },
});

router.openapi(route, (c) => {
  const body = c.req.valid('json');
  const targets = body.targets?.length ? body.targets : ALL_TARGETS;
  const { outputs } = convertSchema(body.sample, {
    rootName: body.rootName,
    targets,
    tableName: body.tableName,
    dialect: body.dialect,
  });
  return c.json({ targets, outputs }, 200);
});

export default router;
