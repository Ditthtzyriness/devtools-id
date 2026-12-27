const idUnits = ['nol', 'satu', 'dua', 'tiga', 'empat', 'lima', 'enam', 'tujuh', 'delapan', 'sembilan', 'sepuluh', 'sebelas'];

export function terbilangId(n: number): string {
  n = Math.floor(Math.abs(n));
  if (n < 12) return idUnits[n];
  if (n < 20) return `${idUnits[n - 10]} belas`;
  if (n < 100) {
    const d = Math.floor(n / 10);
    const r = n % 10;
    return `${idUnits[d]} puluh${r ? ` ${idUnits[r]}` : ''}`.trim();
  }
  if (n < 200) return `seratus${n > 100 ? ` ${terbilangId(n - 100)}` : ''}`.trim();
  if (n < 1000) {
    const d = Math.floor(n / 100);
    return `${idUnits[d]} ratus${n % 100 ? ` ${terbilangId(n % 100)}` : ''}`.trim();
  }
  if (n < 2000) return `seribu${n > 1000 ? ` ${terbilangId(n - 1000)}` : ''}`.trim();
  const tiers: Array<[number, string]> = [
    [1_000_000_000_000, 'triliun'],
    [1_000_000_000, 'miliar'],
    [1_000_000, 'juta'],
    [1_000, 'ribu'],
  ];
  for (const [val, label] of tiers) {
    if (n >= val) {
      const head = Math.floor(n / val);
      const rem = n % val;
      const headWords = val === 1_000 && head === 1 ? 'seribu' : `${terbilangId(head)} ${label}`;
      return `${headWords}${rem ? ` ${terbilangId(rem)}` : ''}`.trim();
    }
  }
  return String(n);
}

const enUnits = ['zero', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten', 'eleven', 'twelve', 'thirteen', 'fourteen', 'fifteen', 'sixteen', 'seventeen', 'eighteen', 'nineteen'];
const enTens = ['', '', 'twenty', 'thirty', 'forty', 'fifty', 'sixty', 'seventy', 'eighty', 'ninety'];

export function terbilangEn(n: number): string {
  n = Math.floor(Math.abs(n));
  if (n < 20) return enUnits[n];
  if (n < 100) {
    const t = Math.floor(n / 10);
    const r = n % 10;
    return `${enTens[t]}${r ? `-${enUnits[r]}` : ''}`;
  }
  if (n < 1000) {
    const h = Math.floor(n / 100);
    return `${enUnits[h]} hundred${n % 100 ? ` ${terbilangEn(n % 100)}` : ''}`;
  }
  const tiers: Array<[number, string]> = [
    [1_000_000_000_000, 'trillion'],
    [1_000_000_000, 'billion'],
    [1_000_000, 'million'],
    [1_000, 'thousand'],
  ];
  for (const [val, label] of tiers) {
    if (n >= val) {
      const head = Math.floor(n / val);
      const rem = n % val;
      return `${terbilangEn(head)} ${label}${rem ? ` ${terbilangEn(rem)}` : ''}`;
    }
  }
  return String(n);
}

export function formatRupiah(value: number): string {
  const neg = value < 0;
  const abs = Math.abs(value);
  const rounded = Math.round(abs * 100) / 100;
  const intPart = Math.floor(rounded);
  const frac = Math.round((rounded - intPart) * 100);
  const formattedInt = intPart.toLocaleString('id-ID');
  return `${neg ? '-' : ''}Rp ${formattedInt}${frac ? ',' + String(frac).padStart(2, '0') : ''}`;
}
