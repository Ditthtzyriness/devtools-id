const MONTH_NAMES: Record<string, number> = { JAN: 1, FEB: 2, MAR: 3, APR: 4, MAY: 5, JUN: 6, JUL: 7, AUG: 8, SEP: 9, OCT: 10, NOV: 11, DEC: 12 };
const DOW_NAMES: Record<string, number> = { SUN: 0, MON: 1, TUE: 2, WED: 3, THU: 4, FRI: 5, SAT: 6 };

interface FieldSpec {
  min: number;
  max: number;
  names?: Record<string, number>;
  wildcard: boolean;
  values: Set<number>;
}

function parseField(raw: string, min: number, max: number, names?: Record<string, number>): FieldSpec {
  const normalized = raw.trim().toUpperCase();
  const wildcard = normalized === '*' || normalized === '?';
  const values = new Set<number>();

  const resolveNum = (s: string): number => {
    if (names && s in names) return names[s];
    if (!/^\d+$/.test(s)) throw new Error(`Invalid cron value: "${s}"`);
    return Number(s);
  };

  for (const part of normalized.split(',')) {
    if (!part) throw new Error(`Empty list item in cron field "${raw}"`);
    const [rangePart, stepPart, extra] = part.split('/');
    if (extra !== undefined) throw new Error(`Too many '/' in cron part "${part}"`);
    const step = stepPart !== undefined ? resolveNum(stepPart) : 1;
    if (step < 1 || step > max) throw new Error(`Invalid step "${step}" in "${part}"`);

    let lo = min;
    let hi = max;
    if (rangePart !== '*' && rangePart !== '?') {
      if (rangePart.includes('-')) {
        const [a, b, extraDash] = rangePart.split('-');
        if (extraDash !== undefined) throw new Error(`Invalid range "${rangePart}"`);
        lo = resolveNum(a);
        hi = resolveNum(b);
      } else {
        lo = resolveNum(rangePart);
        hi = stepPart !== undefined ? max : lo;
      }
    }

    if (lo < min || hi > max || lo > hi) {
      throw new Error(`Cron range ${lo}-${hi} out of bounds (${min}-${max})`);
    }
    for (let v = lo; v <= hi; v += step) values.add(v === max + 1 ? 0 : v);
  }

  if (values.size === 0) throw new Error(`Cron field "${raw}" matched no values`);
  return { min, max, names, wildcard, values };
}

export interface ParsedCron {
  minute: FieldSpec;
  hour: FieldSpec;
  dom: FieldSpec;
  month: FieldSpec;
  dow: FieldSpec;
}

export function parseCron(expr: string): ParsedCron {
  const parts = expr.trim().split(/\s+/);
  if (parts.length !== 5) {
    throw new Error(`Expected 5 fields (minute hour day-of-month month day-of-week), got ${parts.length}`);
  }
  const dow = parseField(parts[4], 0, 7, DOW_NAMES);
  // Normalize 7 (Sunday) to 0
  if (dow.values.has(7)) {
    dow.values.delete(7);
    dow.values.add(0);
  }
  return {
    minute: parseField(parts[0], 0, 59),
    hour: parseField(parts[1], 0, 23),
    dom: parseField(parts[2], 1, 31),
    month: parseField(parts[3], 1, 12, MONTH_NAMES),
    dow,
  };
}

function tzOffsetMs(tz: string, utcDate: Date): number {
  const fmt = new Intl.DateTimeFormat('en-US', {
    timeZone: tz,
    year: 'numeric', month: '2-digit', day: '2-digit',
    hour: '2-digit', minute: '2-digit', second: '2-digit',
    hourCycle: 'h23',
  });
  const parts: Record<string, number> = {};
  for (const p of fmt.formatToParts(utcDate)) {
    if (p.type !== 'literal') parts[p.type] = Number(p.value);
  }
  const wallUtc = Date.UTC(parts.year, parts.month - 1, parts.day, parts.hour, parts.minute, parts.second);
  return wallUtc - Math.floor(utcDate.getTime() / 1000) * 1000;
}

function wallToUtc(y: number, m: number, d: number, h: number, min: number, tz: string): Date | null {
  if (tz === 'UTC' || tz === 'Etc/UTC') return new Date(Date.UTC(y, m - 1, d, h, min, 0));
  let guess = Date.UTC(y, m - 1, d, h, min, 0);
  for (let i = 0; i < 3; i++) {
    guess = Date.UTC(y, m - 1, d, h, min, 0) - tzOffsetMs(tz, new Date(guess));
  }
  const check = new Date(guess + tzOffsetMs(tz, new Date(guess)));
  if (check.getUTCFullYear() !== y || check.getUTCMonth() !== m - 1 || check.getUTCDate() !== d || check.getUTCHours() !== h || check.getUTCMinutes() !== min) {
    return null; // Nonexistent local time (DST gap)
  }
  return new Date(guess);
}

export function nextCronRuns(expr: string, count = 5, timezone = 'UTC', fromMs = Date.now()): Date[] {
  // Validate timezone early with a clear error
  new Intl.DateTimeFormat('en-US', { timeZone: timezone });
  const c = parseCron(expr);
  const hours = [...c.hour.values].sort((a, b) => a - b);
  const minutes = [...c.minute.values].sort((a, b) => a - b);

  const results: Date[] = [];
  const start = new Date(fromMs);
  // Start scanning from local calendar day of `fromMs` in target timezone
  const startWall = new Date(fromMs + tzOffsetMs(timezone, start));
  const y = startWall.getUTCFullYear();
  const m = startWall.getUTCMonth() + 1;
  const d = startWall.getUTCDate();

  const maxDays = 366 * 6;
  for (let dayOffset = 0; dayOffset < maxDays && results.length < count; dayOffset++) {
    const dayDate = new Date(Date.UTC(y, m - 1, d + dayOffset));
    const cy = dayDate.getUTCFullYear();
    const cm = dayDate.getUTCMonth() + 1;
    const cd = dayDate.getUTCDate();
    const dow = dayDate.getUTCDay();

    if (!c.month.values.has(cm)) continue;
    const domMatch = c.dom.values.has(cd);
    const dowMatch = c.dow.values.has(dow);
    const dayMatches = !c.dom.wildcard && !c.dow.wildcard ? domMatch || dowMatch : domMatch && dowMatch;
    if (!dayMatches) continue;

    for (const h of hours) {
      for (const min of minutes) {
        const candidate = wallToUtc(cy, cm, cd, h, min, timezone);
        if (!candidate) continue;
        if (candidate.getTime() <= fromMs) continue;
        if (results.length && candidate.getTime() <= results[results.length - 1].getTime()) continue;
        results.push(candidate);
        if (results.length >= count) break;
      }
      if (results.length >= count) break;
    }
  }

  if (results.length < count) {
    throw new Error('No matching run time found within the next 6 years. Check impossible dates like Feb 31.');
  }
  return results;
}

export function formatInZone(date: Date, tz: string): string {
  const parts = new Intl.DateTimeFormat('sv-SE', {
    timeZone: tz,
    year: 'numeric', month: '2-digit', day: '2-digit',
    hour: '2-digit', minute: '2-digit', second: '2-digit',
    hourCycle: 'h23',
  }).format(date);
  return parts.replace('T', ' ');
}
