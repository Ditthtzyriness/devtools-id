import { createRoute } from '@hono/zod-openapi';
import { createRouter } from '../lib/router.js';
import { z } from '../lib/z.js';
import { errorResponses } from '../lib/schemas.js';

const router = createRouter();

function toHex(buf: ArrayBuffer): string {
  return [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, '0')).join('');
}

function toBase64Url(buf: ArrayBuffer): string {
  let binary = '';
  for (const b of new Uint8Array(buf)) binary += String.fromCharCode(b);
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function uuidV7(): string {
  const bytes = new Uint8Array(16);
  crypto.getRandomValues(bytes);
  const now = Date.now();
  bytes[0] = (now >>> 40) & 0xff;
  bytes[1] = (now >>> 32) & 0xff;
  bytes[2] = (now >>> 24) & 0xff;
  bytes[3] = (now >>> 16) & 0xff;
  bytes[4] = (now >>> 8) & 0xff;
  bytes[5] = now & 0xff;
  bytes[6] = (bytes[6] & 0x0f) | 0x70; // version 7
  bytes[8] = (bytes[8] & 0x3f) | 0x80; // RFC variant
  const hex = [...bytes].map((b) => b.toString(16).padStart(2, '0')).join('');
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
}

function generateIds(version: '4' | '7', count: number): string[] {
  const out: string[] = [];
  for (let i = 0; i < count; i++) {
    out.push(version === '7' ? uuidV7() : crypto.randomUUID());
  }
  return out;
}

const uuidGet = createRoute({
  method: 'get',
  path: '/v1/crypto/uuid',
  tags: ['Crypto & IDs'],
  summary: 'Generate UUID v4 or v7',
  description: 'Generates RFC 9562 compliant UUIDs. Version 7 embeds a millisecond timestamp so IDs sort chronologically — great for database primary keys.',
  request: {
    query: z.object({
      version: z.enum(['4', '7']).optional().openapi({ example: '7' }),
      count: z.string().regex(/^\d+$/).optional().openapi({ example: '5' }),
    }),
  },
  responses: {
    200: {
      description: 'Generated UUIDs',
      content: { 'application/json': { schema: z.object({ version: z.enum(['4', '7']), count: z.number(), uuids: z.array(z.string()) }) } },
    },
    ...errorResponses,
  },
});

router.openapi(uuidGet, (c) => {
  const { version = '7', count: countStr } = c.req.valid('query');
  const count = countStr ? Math.min(100, Math.max(1, Number(countStr))) : 1;
  return c.json({ version, count, uuids: generateIds(version, count) }, 200);
});

const hashRoute = createRoute({
  method: 'post',
  path: '/v1/crypto/hash',
  tags: ['Crypto & IDs'],
  summary: 'Compute SHA-256 / SHA-384 / SHA-512 digest',
  description: 'Hashes UTF-8 text using Web Crypto (`crypto.subtle`). Supports hex and base64url output.',
  request: {
    body: {
      content: {
        'application/json': {
          schema: z.object({
            text: z.string().max(2_000_000),
            algorithm: z.enum(['SHA-256', 'SHA-384', 'SHA-512']).optional(),
            encoding: z.enum(['hex', 'base64url']).optional(),
          }),
        },
      },
      required: true,
    },
  },
  responses: {
    200: {
      description: 'Digest output',
      content: { 'application/json': { schema: z.object({ algorithm: z.string(), encoding: z.string(), digest: z.string() }) } },
    },
    ...errorResponses,
  },
});

router.openapi(hashRoute, async (c) => {
  const { text, algorithm = 'SHA-256', encoding = 'hex' } = c.req.valid('json');
  const buf = await crypto.subtle.digest(algorithm, new TextEncoder().encode(text));
  return c.json({ algorithm, encoding, digest: encoding === 'hex' ? toHex(buf) : toBase64Url(buf) }, 200);
});

const hmacRoute = createRoute({
  method: 'post',
  path: '/v1/crypto/hmac',
  tags: ['Crypto & IDs'],
  summary: 'Compute HMAC-SHA256 or HMAC-SHA512',
  description: 'Computes an HMAC signature for a message using Web Crypto. Never stores the key.',
  request: {
    body: {
      content: {
        'application/json': {
          schema: z.object({
            message: z.string().max(2_000_000),
            secret: z.string().min(1).max(1024),
            algorithm: z.enum(['SHA-256', 'SHA-512']).optional(),
            encoding: z.enum(['hex', 'base64url']).optional(),
          }),
        },
      },
      required: true,
    },
  },
  responses: {
    200: {
      description: 'HMAC signature',
      content: { 'application/json': { schema: z.object({ algorithm: z.string(), encoding: z.string(), signature: z.string() }) } },
    },
    ...errorResponses,
  },
});

router.openapi(hmacRoute, async (c) => {
  const { message, secret, algorithm = 'SHA-256', encoding = 'hex' } = c.req.valid('json');
  const enc = new TextEncoder();
  const key = await crypto.subtle.importKey('raw', enc.encode(secret), { name: 'HMAC', hash: algorithm }, false, ['sign']);
  const sig = await crypto.subtle.sign('HMAC', key, enc.encode(message));
  return c.json({ algorithm, encoding, signature: encoding === 'hex' ? toHex(sig) : toBase64Url(sig) }, 200);
});

export default router;
