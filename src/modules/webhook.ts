import { createRoute } from '@hono/zod-openapi';
import { createRouter } from '../lib/router.js';
import { z } from '../lib/z.js';
import { errorResponses } from '../lib/schemas.js';

const router = createRouter();

function bufToHex(buf: ArrayBuffer): string {
  return [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, '0')).join('');
}

async function hmacHex(alg: 'SHA-256' | 'SHA-512', secret: string, msg: string): Promise<string> {
  const enc = new TextEncoder();
  const key = await crypto.subtle.importKey('raw', enc.encode(secret), { name: 'HMAC', hash: alg }, false, ['sign']);
  const sig = await crypto.subtle.sign('HMAC', key, enc.encode(msg));
  return bufToHex(sig);
}

async function sha512Hex(msg: string): Promise<string> {
  return bufToHex(await crypto.subtle.digest('SHA-512', new TextEncoder().encode(msg)));
}

function timingSafeEqualHex(a: string, b: string): boolean {
  const clean = (s: string) => s.trim().toLowerCase().replace(/^sha256=/, '').replace(/^sha512=/, '');
  const x = clean(a);
  const y = clean(b);
  if (x.length !== y.length || x.length === 0) return false;
  let diff = 0;
  for (let i = 0; i < x.length; i++) diff |= x.charCodeAt(i) ^ y.charCodeAt(i);
  return diff === 0;
}

const BodySchema = z.object({
  provider: z.enum(['github', 'stripe', 'midtrans', 'generic']).openapi({ example: 'github' }),
  payload: z.string().max(2_000_000).optional().openapi({ description: 'Raw request body string (exact bytes). Required for github, stripe, generic.' }),
  signature: z.string().optional().openapi({ description: 'Signature header value (e.g. X-Hub-Signature-256 or Stripe-Signature). Required except midtrans if `expected` is omitted.' }),
  secret: z.string().max(512).optional().openapi({ description: 'Webhook signing secret. Used in memory only, never stored or echoed.' }),
  orderId: z.string().optional().openapi({ description: 'Midtrans order_id (midtrans provider)' }),
  statusCode: z.string().optional().openapi({ description: 'Midtrans status_code, e.g. "200" (midtrans provider)' }),
  grossAmount: z.string().optional().openapi({ description: 'Midtrans gross_amount string, e.g. "10000.00" (midtrans provider)' }),
  expected: z.string().optional().openapi({ description: 'Expected hex digest to compare against (alternative to provider-specific signature header)' }),
  toleranceSeconds: z.number().int().min(0).max(86_400).optional().openapi({ example: 300, description: 'Stripe timestamp tolerance window in seconds (default 300)' }),
});

const route = createRoute({
  method: 'post',
  path: '/v1/webhook/verify',
  tags: ['Security'],
  summary: 'Verify webhook signatures (GitHub, Stripe, Midtrans, HMAC)',
  description: 'Verifies inbound webhook signatures using constant-time hex comparison. Supports GitHub (`sha256=...` HMAC-SHA256), Stripe (`t=...,v1=...` with timestamp tolerance), Midtrans (SHA-512 order_id + status_code + gross_amount + server_key), and generic HMAC-SHA256. Secrets are never stored or returned.',
  request: { body: { content: { 'application/json': { schema: BodySchema } }, required: true } },
  responses: {
    200: {
      description: 'Verification result',
      content: {
        'application/json': {
          schema: z.object({ valid: z.boolean(), provider: z.string(), reason: z.string().optional(), timestampValid: z.boolean().optional() }),
        },
      },
    },
    ...errorResponses,
  },
});

router.openapi(route, async (c) => {
  const b = c.req.valid('json');
  const ok = (valid: boolean, reason?: string, timestampValid?: boolean) =>
    c.json({ valid, provider: b.provider, ...(reason ? { reason } : {}), ...(timestampValid !== undefined ? { timestampValid } : {}) }, 200);

  if (b.provider === 'midtrans') {
    if (!b.secret || !b.orderId || !b.statusCode || !b.grossAmount) {
      return ok(false, 'midtrans requires secret, orderId, statusCode, and grossAmount');
    }
    const expectedSig = b.signature || b.expected;
    if (!expectedSig) return ok(false, 'Missing expected signature');
    const digest = await sha512Hex(`${b.orderId}${b.statusCode}${b.grossAmount}${b.secret}`);
    return ok(timingSafeEqualHex(digest, expectedSig));
  }

  if (!b.secret) return ok(false, 'secret is required');
  if (!b.payload) return ok(false, `payload is required for ${b.provider}`);

  if (b.provider === 'github') {
    const target = b.signature || b.expected;
    if (!target) return ok(false, 'signature (X-Hub-Signature-256) is required');
    const digest = await hmacHex('SHA-256', b.secret, b.payload);
    return ok(timingSafeEqualHex(digest, target));
  }

  if (b.provider === 'stripe') {
    const header = b.signature || b.expected;
    if (!header) return ok(false, 'signature (Stripe-Signature header) is required');
    const parts = header.split(',');
    const tPart = parts.find((p) => p.startsWith('t='));
    const v1List = parts.filter((p) => p.startsWith('v1=')).map((p) => p.slice(3));
    if (!tPart || v1List.length === 0) return ok(false, 'Malformed Stripe-Signature header');
    const ts = Number(tPart.slice(2));
    if (!Number.isFinite(ts)) return ok(false, 'Invalid timestamp in signature header');
    const tolerance = b.toleranceSeconds ?? 300;
    const timestampValid = Math.abs(Math.floor(Date.now() / 1000) - ts) <= tolerance;
    const digest = await hmacHex('SHA-256', b.secret, `${ts}.${b.payload}`);
    const sigMatch = v1List.some((v1) => timingSafeEqualHex(digest, v1));
    return ok(sigMatch && timestampValid, sigMatch ? (timestampValid ? undefined : 'Signature matched but timestamp outside tolerance window') : 'Signature mismatch', timestampValid);
  }

  // generic HMAC-SHA256
  const target = b.signature || b.expected;
  if (!target) return ok(false, 'signature (or expected hex digest) is required');
  const digest = await hmacHex('SHA-256', b.secret, b.payload);
  return ok(timingSafeEqualHex(digest, target));
});

export default router;
