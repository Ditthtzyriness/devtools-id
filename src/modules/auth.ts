import { createRoute } from '@hono/zod-openapi';
import { createRouter } from '../lib/router.js';
import { z } from '../lib/z.js';
import { errorResponses } from '../lib/schemas.js';

const router = createRouter();

function decodeBase64Url(part: string): string {
  const b64 = part.replace(/-/g, '+').replace(/_/g, '/');
  const padded = b64 + '='.repeat((4 - (b64.length % 4)) % 4);
  const bytes = Uint8Array.from(atob(padded), (ch) => ch.charCodeAt(0));
  return new TextDecoder('utf-8', { fatal: true }).decode(bytes);
}

function inspectJwt(token: string) {
  const trimmed = token.trim().replace(/^Bearer\s+/i, '');
  const parts = trimmed.split('.');
  if (parts.length !== 3) {
    return { ok: false as const, message: 'Expected a 3-part JWT (header.payload.signature)' };
  }
  let header: Record<string, unknown>;
  let payload: Record<string, unknown>;
  try {
    header = JSON.parse(decodeBase64Url(parts[0]));
    payload = JSON.parse(decodeBase64Url(parts[1]));
  } catch {
    return { ok: false as const, message: 'Header or payload is not valid base64url-encoded UTF-8 JSON' };
  }

  const nowSec = Math.floor(Date.now() / 1000);
  const exp = typeof payload.exp === 'number' ? payload.exp : undefined;
  const nbf = typeof payload.nbf === 'number' ? payload.nbf : undefined;
  const iat = typeof payload.iat === 'number' ? payload.iat : undefined;

  const warnings: string[] = [];
  const alg = String(header.alg ?? '').toLowerCase();
  if (!alg || alg === 'none') warnings.push('Token uses `alg: none` (or missing alg). Never trust unsigned JWTs.');
  if (alg.startsWith('hs')) warnings.push('Symmetric algorithm (HMAC). Verify issuer allowlist to prevent algorithm confusion attacks.');
  if (exp !== undefined && exp <= nowSec) warnings.push('Token is expired (exp claim is in the past).');
  if (exp === undefined) warnings.push('Token has no `exp` (expiration) claim.');
  if (nbf !== undefined && nbf > nowSec) warnings.push('Token `nbf` (not before) is in the future.');

  return {
    ok: true as const,
    result: {
      header,
      payload,
      signaturePresent: parts[2].length > 0,
      signatureVerified: false,
      note: 'Signature is NOT verified. Decode-only inspection — never use this endpoint to authenticate requests.',
      timing: {
        issuedAt: iat ? new Date(iat * 1000).toISOString() : null,
        notBefore: nbf ? new Date(nbf * 1000).toISOString() : null,
        expiresAt: exp ? new Date(exp * 1000).toISOString() : null,
        expiresInSeconds: exp !== undefined ? exp - nowSec : null,
        isExpired: exp !== undefined ? exp <= nowSec : null,
        isNotYetValid: nbf !== undefined ? nbf > nowSec : false,
      },
      warnings,
    },
  };
}

const ResponseSchema = z.object({
  header: z.record(z.string(), z.any()),
  payload: z.record(z.string(), z.any()),
  signaturePresent: z.boolean(),
  signatureVerified: z.boolean(),
  note: z.string(),
  timing: z.object({
    issuedAt: z.string().nullable(),
    notBefore: z.string().nullable(),
    expiresAt: z.string().nullable(),
    expiresInSeconds: z.number().nullable(),
    isExpired: z.boolean().nullable(),
    isNotYetValid: z.boolean(),
  }),
  warnings: z.array(z.string()),
});

const postRoute = createRoute({
  method: 'post',
  path: '/v1/auth/jwt/inspect',
  tags: ['Security'],
  summary: 'Decode & inspect a JWT',
  description: 'Decodes JWT header and claims (UTF-8 safe), checks exp/nbf/iat timing, and flags risky configurations like `alg: none`. Decode-only — signature is never verified and token is never stored.',
  request: { body: { content: { 'application/json': { schema: z.object({ token: z.string().min(10).max(16_384) }) } }, required: true } },
  responses: {
    200: { description: 'Decoded claims and diagnostics', content: { 'application/json': { schema: ResponseSchema } } },
    ...errorResponses,
  },
});

router.openapi(postRoute, (c) => {
  const r = inspectJwt(c.req.valid('json').token);
  if (!r.ok) return c.json({ error: { code: 'INVALID_JWT', message: r.message } }, 400);
  return c.json(r.result, 200);
});

const getRoute = createRoute({
  method: 'get',
  path: '/v1/auth/jwt/inspect',
  tags: ['Security'],
  summary: 'Decode & inspect a JWT (GET)',
  description: 'GET variant of JWT inspector. Pass the raw JWT or a Bearer token via `?token=...`.',
  request: { query: z.object({ token: z.string().min(10).max(16_384) }) },
  responses: {
    200: { description: 'Decoded claims and diagnostics', content: { 'application/json': { schema: ResponseSchema } } },
    ...errorResponses,
  },
});

router.openapi(getRoute, (c) => {
  const r = inspectJwt(c.req.valid('query').token);
  if (!r.ok) return c.json({ error: { code: 'INVALID_JWT', message: r.message } }, 400);
  return c.json(r.result, 200);
});

export default router;
