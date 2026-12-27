import { createRoute } from '@hono/zod-openapi';
import { createRouter } from '../lib/router.js';
import { z } from '../lib/z.js';
import { errorResponses } from '../lib/schemas.js';
import { formatRupiah, terbilangEn, terbilangId } from '../lib/terbilang.js';
import { DAY_NAMES_ID, HOLIDAYS, SOURCES, dayOfWeekForIso, isIsoDate } from './holidays-data.js';

const router = createRouter();

const OPERATORS: Array<{ name: string; prefixes: string[] }> = [
  { name: 'Telkomsel', prefixes: ['811', '812', '813', '821', '822', '823', '851', '852', '853'] },
  { name: 'Indosat Ooredoo Hutchison', prefixes: ['814', '815', '816', '855', '856', '857', '858'] },
  { name: 'XL Axiata', prefixes: ['817', '818', '819', '859', '877', '878', '879'] },
  { name: 'Axis', prefixes: ['831', '832', '833', '838'] },
  { name: 'Tri (3)', prefixes: ['895', '896', '897', '898', '899'] },
  { name: 'Smartfren', prefixes: ['881', '882', '883', '884', '885', '886', '887', '888', '889'] },
];

function inspectPhone(raw: string) {
  const cleaned = raw.trim().replace(/[\s\-().]/g, '');
  if (!/^\+?\d+$/.test(cleaned)) {
    return { input: raw, valid: false, type: 'unknown' as const, e164: null, local: null, nationalDigits: null, operator: null, countryCode: '62' };
  }
  let digits = cleaned.replace(/^\+/, '');
  if (digits.startsWith('62')) digits = digits.slice(2);
  else if (digits.startsWith('0')) digits = digits.slice(1);
  else if (digits.startsWith('8')) {
    // already national without trunk 0
  } else {
    return { input: raw, valid: false, type: 'unknown' as const, e164: null, local: null, nationalDigits: digits, operator: null, countryCode: '62' };
  }

  const nationalLengthOk = digits.length >= 9 && digits.length <= 13;
  const isMobile = digits.startsWith('8') && nationalLengthOk;
  const prefix3 = digits.slice(0, 3);
  const op = OPERATORS.find((o) => o.prefixes.includes(prefix3))?.name ?? null;

  return {
    input: raw,
    valid: isMobile,
    type: isMobile ? ('mobile' as const) : ('unknown' as const),
    e164: `+62${digits}`,
    local: `0${digits}`,
    nationalDigits: digits,
    operator: op,
    countryCode: '62',
  };
}

const PhoneSchema = z.object({
  input: z.string(),
  valid: z.boolean(),
  type: z.enum(['mobile', 'unknown']),
  e164: z.string().nullable(),
  local: z.string().nullable(),
  nationalDigits: z.string().nullable(),
  operator: z.string().nullable(),
  countryCode: z.string(),
});

const phoneGet = createRoute({
  method: 'get',
  path: '/v1/id/phone',
  tags: ['Indonesia'],
  summary: 'Normalize & validate Indonesian phone numbers',
  description: 'Normalizes Indonesian mobile numbers (`08...`, `8...`, `+62...`, `62...`) to E.164 and local format, and identifies the carrier from public prefix allocations. Offline logic — does not query carrier balance or personal data.',
  request: { query: z.object({ number: z.string().min(3).max(40).openapi({ example: '0812-3456-7890' }) }) },
  responses: {
    200: { description: 'Normalized phone details', content: { 'application/json': { schema: PhoneSchema } } },
    ...errorResponses,
  },
});

router.openapi(phoneGet, (c) => {
  c.header('Cache-Control', 'public, max-age=3600');
  return c.json(inspectPhone(c.req.valid('query').number), 200);
});

const phonePost = createRoute({
  method: 'post',
  path: '/v1/id/phone',
  tags: ['Indonesia'],
  summary: 'Bulk normalize Indonesian phone numbers',
  description: 'Normalizes up to 1,000 Indonesian phone numbers in one call.',
  request: { body: { content: { 'application/json': { schema: z.object({ numbers: z.array(z.string().max(40)).min(1).max(1000) }) } }, required: true } },
  responses: {
    200: { description: 'Normalized phone details', content: { 'application/json': { schema: z.object({ results: z.array(PhoneSchema) }) } } },
    ...errorResponses,
  },
});

router.openapi(phonePost, (c) => c.json({ results: c.req.valid('json').numbers.map(inspectPhone) }, 200));

function computeTerbilang(rawValue: number, lang: 'id' | 'en', currency: 'idr' | 'none') {
  if (!Number.isFinite(rawValue) || Math.abs(rawValue) > 9_999_999_999_999.99) {
    throw new Error('Value must be finite and between -9,999,999,999,999.99 and 9,999,999,999,999.99');
  }
  const negative = rawValue < 0;
  const abs = Math.abs(rawValue);
  const intPart = Math.floor(abs);
  const fracSen = Math.round((abs - intPart) * 100);
  const converter = lang === 'id' ? terbilangId : terbilangEn;

  let words = converter(intPart);
  if (intPart === 0 && fracSen > 0) words = '';
  if (currency === 'idr') {
    if (lang === 'id') {
      words = `${words ? `${words} rupiah` : ''}${fracSen ? `${words ? ' ' : ''}${converter(fracSen)} sen` : ''}`;
    } else {
      words = `${words ? `${words} rupiah` : ''}${fracSen ? `${words ? ' and ' : ''}${converter(fracSen)} sen` : ''}`;
    }
    if (!words) words = lang === 'id' ? 'nol rupiah' : 'zero rupiah';
  }
  if (negative) words = `${lang === 'id' ? 'minus' : 'negative'} ${words}`;

  return {
    input: rawValue,
    negative,
    language: lang,
    currency,
    words,
    formatted: currency === 'idr' ? formatRupiah(rawValue) : rawValue.toLocaleString('id-ID'),
  };
}

const TerbilangSchema = z.object({
  input: z.number(),
  negative: z.boolean(),
  language: z.enum(['id', 'en']),
  currency: z.enum(['idr', 'none']),
  words: z.string(),
  formatted: z.string(),
});

const terbilangGet = createRoute({
  method: 'get',
  path: '/v1/id/terbilang',
  tags: ['Indonesia'],
  summary: 'Number to Indonesian words (Terbilang) & Rupiah',
  description: 'Converts numbers to Indonesian words (terbilang) or English words, with Rupiah currency formatting and sen support. Useful for invoices, receipts, and accounting software.',
  request: {
    query: z.object({
      value: z.string().openapi({ example: '125000.50' }),
      lang: z.enum(['id', 'en']).optional(),
      currency: z.enum(['idr', 'none']).optional(),
    }),
  },
  responses: {
    200: { description: 'Converted words and formatted currency', content: { 'application/json': { schema: TerbilangSchema } } },
    ...errorResponses,
  },
});

router.openapi(terbilangGet, (c) => {
  c.header('Cache-Control', 'public, max-age=86400');
  const q = c.req.valid('query');
  const n = Number(q.value.replace(/,/g, ''));
  try {
    if (q.value.trim() === '' || !Number.isFinite(n)) throw new Error('Invalid number');
    return c.json(computeTerbilang(n, q.lang ?? 'id', q.currency ?? 'idr'), 200);
  } catch (e) {
    return c.json({ error: { code: 'INVALID_VALUE', message: e instanceof Error ? e.message : 'Invalid value' } }, 400);
  }
});

const terbilangPost = createRoute({
  method: 'post',
  path: '/v1/id/terbilang',
  tags: ['Indonesia'],
  summary: 'Batch number to Terbilang',
  description: 'Converts up to 500 numbers to terbilang in a single request.',
  request: {
    body: {
      content: {
        'application/json': {
          schema: z.object({
            values: z.array(z.number()).min(1).max(500),
            lang: z.enum(['id', 'en']).optional(),
            currency: z.enum(['idr', 'none']).optional(),
          }),
        },
      },
      required: true,
    },
  },
  responses: {
    200: { description: 'Batch conversion results', content: { 'application/json': { schema: z.object({ results: z.array(TerbilangSchema) }) } } },
    ...errorResponses,
  },
});

router.openapi(terbilangPost, (c) => {
  const b = c.req.valid('json');
  try {
    return c.json({ results: b.values.map((v) => computeTerbilang(v, b.lang ?? 'id', b.currency ?? 'idr')) }, 200);
  } catch (e) {
    return c.json({ error: { code: 'INVALID_VALUE', message: e instanceof Error ? e.message : 'Invalid value' } }, 400);
  }
});

const holidayGet = createRoute({
  method: 'get',
  path: '/v1/id/holidays',
  tags: ['Indonesia'],
  summary: 'Indonesian national holidays & cuti bersama (official SKB)',
  description: 'Official Indonesian public holidays (libur nasional) and joint leave days (cuti bersama) based on SKB 3 Menteri for 2026 and 2027. Query a whole year, filter by month/type, or check a specific `date` (`isOffDay` includes weekends, national holidays, and collective leave). Note: cuti bersama is mandatory-reducing for ASN but optional per company policy for private-sector employees, and Islamic holiday dates remain subject to Kemenag ministerial decrees.',
  request: {
    query: z.object({
      year: z.string().regex(/^20\d{2}$/).optional().openapi({ example: '2026' }),
      date: z.string().optional().openapi({ example: '2026-08-17', description: 'YYYY-MM-DD — switch to single-day check mode' }),
      month: z.string().regex(/^(0?[1-9]|1[0-2])$/).optional().openapi({ example: '8' }),
      type: z.enum(['all', 'national', 'collective']).optional(),
      includeWeekends: z.enum(['true', 'false']).optional().openapi({ description: 'Also list Saturdays & Sundays as entries (default false)' }),
    }),
  },
  responses: {
    200: {
      description: 'Holiday list or single-day holiday status',
      content: { 'application/json': { schema: z.union([
        z.object({ year: z.number(), source: z.string(), sourceUrl: z.string(), count: z.number(), holidays: z.array(z.object({ date: z.string(), day: z.string(), name: z.string(), type: z.enum(['national', 'collective', 'weekend']) })) }),
        z.object({ date: z.string(), day: z.string(), isWeekend: z.boolean(), isNationalHoliday: z.boolean(), isCollectiveLeave: z.boolean(), isPublicHoliday: z.boolean(), isOffDay: z.boolean(), names: z.array(z.string()) }),
      ]) } },
    },
    ...errorResponses,
  },
});

router.openapi(holidayGet, (c) => {
  c.header('Cache-Control', 'public, max-age=3600, stale-while-revalidate=86400');
  const q = c.req.valid('query');

  if (q.date) {
    if (!isIsoDate(q.date)) {
      return c.json({ error: { code: 'INVALID_DATE', message: 'date must be a real calendar date in YYYY-MM-DD format' } }, 400);
    }
    const dow = dayOfWeekForIso(q.date);
    const entries = HOLIDAYS[Number(q.date.slice(0, 4))]?.filter((h) => h.date === q.date) ?? [];
    const national = entries.filter((e) => e.type === 'national');
    const collective = entries.filter((e) => e.type === 'collective');
    return c.json({
      date: q.date,
      day: DAY_NAMES_ID[dow],
      isWeekend: dow === 0 || dow === 6,
      isNationalHoliday: national.length > 0,
      isCollectiveLeave: collective.length > 0,
      isPublicHoliday: entries.length > 0,
      isOffDay: dow === 0 || dow === 6 || entries.length > 0,
      names: entries.map((e) => e.name),
    }, 200);
  }

  const year = q.year ? Number(q.year) : 2026;
  if (!HOLIDAYS[year]) return c.json({ error: { code: 'UNSUPPORTED_YEAR', message: 'Supported years: 2026, 2027' } }, 400);
  const entries = HOLIDAYS[year];
  const type = q.type ?? 'all';
  const list = entries.filter((e) => {
    if (q.month && Number(e.date.slice(5, 7)) !== Number(q.month)) return false;
    if (type !== 'all' && e.type !== type) return false;
    return true;
  });

  const holidays: Array<{ date: string; day: string; name: string; type: 'national' | 'collective' | 'weekend' }> = list.map((e) => ({
    date: e.date,
    day: DAY_NAMES_ID[dayOfWeekForIso(e.date)],
    name: e.name,
    type: e.type,
  }));

  if (q.includeWeekends === 'true') {
    const y = year;
    const start = Date.UTC(y, 0, 1);
    const end = Date.UTC(y, 11, 31);
    for (let t = start; t <= end; t += 86_400_000) {
      const d = new Date(t);
      const dow = d.getUTCDay();
      if (dow !== 0 && dow !== 6) continue;
      const iso = d.toISOString().slice(0, 10);
      if (q.month && Number(iso.slice(5, 7)) !== Number(q.month)) continue;
      if (type !== 'all') continue;
      if (entries.some((e) => e.date === iso)) continue;
      holidays.push({ date: iso, day: DAY_NAMES_ID[dow], name: dow === 0 ? 'Minggu' : 'Sabtu', type: 'weekend' });
    }
    holidays.sort((a, b) => a.date.localeCompare(b.date));
  }

  const src = SOURCES[year];
  return c.json({ year, source: src.skb, sourceUrl: src.url, count: holidays.length, holidays }, 200);
});

export default router;
