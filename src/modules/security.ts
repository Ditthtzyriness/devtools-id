import { createRoute } from '@hono/zod-openapi';
import { createRouter } from '../lib/router.js';
import { z } from '../lib/z.js';
import { errorResponses } from '../lib/schemas.js';
import { scanSecrets, toSarif } from '../lib/secrets.js';

const router = createRouter();

const BodySchema = z.object({
  content: z.string().max(2_000_000).openapi({
    description: 'Source code, git diff, environment file, or log text to scan. Never persisted.',
    example: 'api_key = "paste-your-text-to-scan"\n',
  }),
  format: z.enum(['json', 'sarif']).optional().openapi({ example: 'json', description: 'Return JSON findings or SARIF 2.1.0 (GitHub Code Scanning format)' }),
  maxFindings: z.number().int().min(1).max(1000).optional().openapi({ example: 100 }),
});

const FindingSchema = z.object({
  ruleId: z.string(),
  description: z.string(),
  severity: z.enum(['critical', 'high', 'medium']),
  line: z.number(),
  column: z.number(),
  preview: z.string(),
  secretLength: z.number(),
  fingerprint: z.string(),
});

const JsonResponseSchema = z.object({
  clean: z.boolean(),
  findingsCount: z.number(),
  bySeverity: z.object({ critical: z.number(), high: z.number(), medium: z.number() }),
  findings: z.array(FindingSchema),
  redacted: z.string(),
});

const route = createRoute({
  method: 'post',
  path: '/v1/security/scan',
  tags: ['Security'],
  summary: 'Scan text or diffs for leaked secrets',
  description: 'Detects API keys, tokens, private keys, and database credentials (AWS, GitHub, OpenAI, Anthropic, Stripe, Google, Slack, Telegram, JWT, PEM, DB URIs, generic assignments). Secrets are always masked, placeholder values are ignored, and nothing is stored. Supports SARIF 2.1.0 output for CI / GitHub Code Scanning.',
  request: { body: { content: { 'application/json': { schema: BodySchema } }, required: true } },
  responses: {
    200: {
      description: 'Scan report (JSON or SARIF 2.1.0 depending on `format`)',
      content: { 'application/json': { schema: z.union([JsonResponseSchema, z.record(z.string(), z.any())]) } },
    },
    ...errorResponses,
  },
});

router.openapi(route, (c) => {
  const { content, format, maxFindings } = c.req.valid('json');
  const result = scanSecrets(content, maxFindings ?? 200);
  if (format === 'sarif') {
    return c.json(toSarif(result), 200);
  }
  return c.json(result, 200);
});

export default router;
