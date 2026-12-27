import { describe, expect, it } from 'vitest';
import app from '../src/index.js';
import { convertSchema } from '../src/lib/schema-infer.js';
import { scanSecrets } from '../src/lib/secrets.js';
import { terbilangId } from '../src/lib/terbilang.js';

const BASE = 'http://localhost';

async function post(path: string, body: unknown) {
  const res = await app.request(`${BASE}${path}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
  return { status: res.status, body: await res.json() as Record<string, any> };
}

async function get(path: string) {
  const res = await app.request(`${BASE}${path}`);
  return { status: res.status, body: await res.json() as Record<string, any>, headers: res.headers };
}

describe('meta & docs', () => {
  it('serves root info, health, OpenAPI 3.1, Scalar docs, and llms.txt', async () => {
    expect((await get('/')).body.name).toBe('devtools-id');
    expect((await get('/health')).status).toBe(200);

    const spec = await get('/openapi.json');
    expect(spec.status).toBe(200);
    expect(spec.body.openapi).toBe('3.1.0');
    expect(Object.keys(spec.body.paths).length).toBeGreaterThanOrEqual(19);
    const opCount = Object.values(spec.body.paths).reduce((acc: number, m: any) => acc + Object.keys(m).length, 0);
    expect(opCount).toBeGreaterThanOrEqual(24);

    const docs = await app.request(`${BASE}/docs`);
    expect(docs.status).toBe(200);
    expect(await docs.text()).toContain('html');

    const llms = await app.request(`${BASE}/llms.txt`);
    expect(llms.status).toBe(200);
    expect(await llms.text()).toContain('/v1/schema/convert');
  });
});

describe('schema inference', () => {
  it('merges object arrays, detects optional & nullable keys, and generates all targets', () => {
    const { outputs } = convertSchema(
      [
        { id: 1, name: 'Ada', nickname: 'ada', bio: null },
        { id: 2, name: 'Budi', age: 25, bio: 'dev' },
      ],
      { rootName: 'User', targets: ['typescript', 'zod', 'jsonschema', 'go', 'pydantic', 'sql'] },
    );
    const ts = outputs.typescript as string;
    expect(ts).toContain('export interface User');
    expect(ts).toContain('age?: number');
    expect(ts).toContain('bio: string | null');
    expect(ts).toContain('nickname?: string');
    expect(outputs.zod).toContain("import { z } from 'zod'");
    expect(outputs.go).toContain('type User struct');
    expect(outputs.pydantic).toContain('class UserModel(BaseModel)');
    expect(outputs.sql).toContain('CREATE TABLE');
    expect((outputs.jsonschema as Record<string, unknown>).type).toBe('array');
  });

  it('works via HTTP and rejects invalid targets', async () => {
    const ok = await post('/v1/schema/convert', { sample: { ok: true, createdAt: '2026-12-01T10:00:00Z' }, targets: ['zod'] });
    expect(ok.status).toBe(200);
    expect(String((ok.body.outputs as Record<string, string>).zod)).toContain('z.boolean()');

    const bad = await post('/v1/schema/convert', { sample: {}, targets: ['rust'] });
    expect(bad.status).toBe(400);
    expect(bad.body.error.code).toBe('VALIDATION_ERROR');
  });
});

describe('json diff / patch / query', () => {
  it('diffs and patches JSON documents', async () => {
    const d = await post('/v1/json/diff', { before: { a: 1, b: 2 }, after: { a: 1, b: 3, c: 4 } });
    expect(d.status).toBe(200);
    expect(d.body.opsCount).toBe(2);

    const p = await post('/v1/json/patch', { document: { a: 1, b: 2 }, patch: d.body.operations });
    expect(p.status).toBe(200);
    expect(p.body.result).toEqual({ a: 1, b: 3, c: 4 });
  });

  it('runs JMESPath queries and handles syntax errors', async () => {
    const q = await post('/v1/json/query', { data: { users: [{ name: 'Ada', age: 30 }, { name: 'Bob', age: 20 }] }, expression: 'users[?age > `25`].name' });
    expect(q.status).toBe(200);
    expect(q.body.result).toEqual(['Ada']);

    const bad = await post('/v1/json/query', { data: {}, expression: '[[[invalid' });
    expect(bad.status).toBe(400);
  });
});

describe('secret scanner', () => {
  it('detects GitHub/OpenAI/AWS keys, masks secrets, and redacts content', async () => {
    const sample = [
      'AWS_KEY=AKIA1234567890ABCDEF',
      'const gh = "ghp_1234567890abcdefghijklmnopqrstuvwxyzABCD";',
      'OPENAI=sk-proj-abcdefghijklmnopqrstuvwxyz1234567890',
    ].join('\n');
    const r = await post('/v1/security/scan', { content: sample });
    expect(r.status).toBe(200);
    expect(r.body.clean).toBe(false);
    expect(r.body.findingsCount).toBeGreaterThanOrEqual(2);
    expect(r.body.redacted).not.toContain('ghp_1234567890abcdefghijklmnopqrstuvwxyzABCD');
    expect(JSON.stringify(r.body.findings)).not.toContain('1234567890abcdefghijklmnopqrstuvwxyz');
  });

  it('ignores placeholders and supports SARIF 2.1.0 output', async () => {
    const clean = scanSecrets('api_key = "your_api_key_here_123456"\npassword = "changemeplease123"');
    expect(clean.clean).toBe(true);

    const sarif = await post('/v1/security/scan', { content: 'AKIA1234567890ABCDEF', format: 'sarif' });
    expect(sarif.status).toBe(200);
    expect(sarif.body.version).toBe('2.1.0');
    expect(sarif.body.runs[0].results.length).toBeGreaterThan(0);
  });
});

describe('webhook & JWT & crypto', () => {
  it('verifies GitHub webhook HMAC-SHA256 and rejects tampered payloads', async () => {
    const payload = '{"action":"push"}';
    const h = await post('/v1/crypto/hmac', { message: payload, secret: 'topsecret', algorithm: 'SHA-256', encoding: 'hex' });
    const sig = h.body.signature as string;

    const good = await post('/v1/webhook/verify', { provider: 'github', payload, signature: `sha256=${sig}`, secret: 'topsecret' });
    expect(good.body.valid).toBe(true);

    const bad = await post('/v1/webhook/verify', { provider: 'github', payload: payload + 'x', signature: `sha256=${sig}`, secret: 'topsecret' });
    expect(bad.body.valid).toBe(false);
  });

  it('verifies Midtrans SHA512 signature', async () => {
    const crypto = await import('node:crypto');
    const expected = crypto.createHash('sha512').update('order-12320010000.00serverkey123').digest('hex');
    const res = await post('/v1/webhook/verify', { provider: 'midtrans', secret: 'serverkey123', orderId: 'order-123', statusCode: '200', grossAmount: '10000.00', signature: expected });
    expect(res.body.valid).toBe(true);
  });

  it('inspects JWT timing and flags alg none', async () => {
    const header = Buffer.from(JSON.stringify({ alg: 'none', typ: 'JWT' })).toString('base64url');
    const payload = Buffer.from(JSON.stringify({ sub: 'u1', exp: Math.floor(Date.now() / 1000) - 60 })).toString('base64url');
    const r = await post('/v1/auth/jwt/inspect', { token: `${header}.${payload}.` });
    expect(r.status).toBe(200);
    expect(r.body.timing.isExpired).toBe(true);
    expect(r.body.warnings.join(' ')).toContain('alg: none');
  });

  it('generates valid UUID v4 and v7 and computes hashes', async () => {
    const r = await get('/v1/crypto/uuid?version=7&count=3');
    expect(r.body.uuids).toHaveLength(3);
    expect(r.body.uuids[0]).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-7[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/);

    const h = await post('/v1/crypto/hash', { text: 'abc', algorithm: 'SHA-256' });
    expect(h.body.digest).toBe('ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad');
  });
});

describe('indonesia utilities', () => {
  it('converts numbers to terbilang & Rupiah', async () => {
    expect(terbilangId(125000)).toBe('seratus dua puluh lima ribu');
    expect(terbilangId(1000)).toBe('seribu');
    expect(terbilangId(11)).toBe('sebelas');
    expect(terbilangId(2100)).toBe('dua ribu seratus');

    const { body } = await get('/v1/id/terbilang?value=125000&lang=id&currency=idr');
    expect(body.words).toBe('seratus dua puluh lima ribu rupiah');
    expect(body.formatted).toContain('125.000');
  });

  it('normalizes Indonesian phone numbers', async () => {
    const r = await get('/v1/id/phone?number=0812-3456-7890');
    expect(r.body.valid).toBe(true);
    expect(r.body.e164).toBe('+6281234567890');
    expect(r.body.operator).toBe('Telkomsel');

    const bulk = await post('/v1/id/phone', { numbers: ['+62 813 1111 2222', 'invalid'] });
    expect(bulk.body.results).toHaveLength(2);
    expect(bulk.body.results[0].operator).toBe('Telkomsel');
    expect(bulk.body.results[1].valid).toBe(false);
  });

  it('returns official 2026/2027 SKB holidays and single-day checks', async () => {
    const y2026 = await get('/v1/id/holidays?year=2026&type=national');
    expect(y2026.status).toBe(200);
    expect(y2026.body.count).toBe(17);
    expect(y2026.body.source).toContain('1497');

    const y2027 = await get('/v1/id/holidays?year=2027&type=national');
    expect(y2027.body.count).toBe(18);

    const day = await get('/v1/id/holidays?date=2026-08-17');
    expect(day.body.isNationalHoliday).toBe(true);
    expect(day.body.isOffDay).toBe(true);
    expect(day.body.day).toBe('Senin');

    const workday = await get('/v1/id/holidays?date=2026-08-18');
    expect(workday.body.isOffDay).toBe(false);
  });
});

describe('dev utilities', () => {
  it('evaluates cron schedules with timezone support', async () => {
    const r = await post('/v1/utils/cron', { expression: '0 9 * * MON-FRI', count: 3, timezone: 'Asia/Jakarta' });
    expect(r.status).toBe(200);
    expect(r.body.next[0].local).toContain('09:00:00');
    expect(r.body.next[0].iso.endsWith('Z')).toBe(true);
    // Jakarta is UTC+7 -> 09:00 Jakarta == 02:00 UTC
    expect(new Date(r.body.next[0].iso).getUTCHours()).toBe(2);

    const bad = await post('/v1/utils/cron', { expression: '99 * * * *' });
    expect(bad.status).toBe(400);
  });

  it('converts case, base64, and HTTP statuses', async () => {
    const c = await post('/v1/utils/case', { text: 'hello worldExample', targets: ['camel', 'pascal', 'snake', 'kebab', 'constant'] });
    expect(c.body.results).toEqual({
      camel: 'helloWorldExample',
      pascal: 'HelloWorldExample',
      snake: 'hello_world_example',
      kebab: 'hello-world-example',
      constant: 'HELLO_WORLD_EXAMPLE',
    });

    const b64 = await post('/v1/utils/base64', { input: 'Halo dunia 🚀', action: 'encode' });
    const dec = await post('/v1/utils/base64', { input: b64.body.result, action: 'decode' });
    expect(dec.body.result).toBe('Halo dunia 🚀');

    const st = await get('/v1/http/status/429');
    expect(st.body.phrase).toBe('Too Many Requests');
  });

  it('echoes request metadata safely and returns JSON 404', async () => {
    const r = await get('/v1/request/inspect?hello=world');
    expect(r.body.query).toEqual({ hello: 'world' });
    expect(r.body.method).toBe('GET');

    const nf = await get('/does-not-exist');
    expect(nf.status).toBe(404);
    expect(nf.body.error.code).toBe('NOT_FOUND');
  });
});
