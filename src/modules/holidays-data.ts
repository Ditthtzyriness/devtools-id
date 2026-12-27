export type HolidayType = 'national' | 'collective';

export interface HolidayEntry {
  date: string; // YYYY-MM-DD
  name: string;
  type: HolidayType;
}

export const SOURCES: Record<number, { skb: string; url: string }> = {
  2026: {
    skb: 'SKB 3 Menteri No. 1497 Tahun 2025, No. 2 Tahun 2025, dan No. 5 Tahun 2025 (ditetapkan 19 September 2025)',
    url: 'https://www.kemenkopmk.go.id/sites/default/files/pengumuman/2025-09/SKB%20Libur%20Nasional%20dan%20Cuti%20Bersama%20Tahun%202026.pdf',
  },
  2027: {
    skb: 'SKB 3 Menteri No. 1205 Tahun 2026, No. 3 Tahun 2026, dan No. 2 Tahun 2026 (ditetapkan 15 September 2026)',
    url: 'https://www.kemenkopmk.go.id/sites/default/files/pengumuman/2026-09/SKB%20Libur%20Nasional%20dan%20Cuti%20Bersama%20Tahun%202027.pdf',
  },
};

const NATIONAL_2026: Array<[string, string]> = [
  ['2026-01-01', 'Tahun Baru 2026 Masehi'],
  ['2026-01-16', 'Isra Mikraj Nabi Muhammad S.A.W.'],
  ['2026-02-17', 'Tahun Baru Imlek 2577 Kongzili'],
  ['2026-03-19', 'Hari Suci Nyepi (Tahun Baru Saka 1948)'],
  ['2026-03-21', 'Hari Raya Idul Fitri 1447 H'],
  ['2026-03-22', 'Hari Raya Idul Fitri 1447 H'],
  ['2026-04-03', 'Wafat Yesus Kristus'],
  ['2026-04-05', 'Kebangkitan Yesus Kristus (Paskah)'],
  ['2026-05-01', 'Hari Buruh Internasional'],
  ['2026-05-14', 'Kenaikan Yesus Kristus'],
  ['2026-05-27', 'Hari Raya Idul Adha 1447 H'],
  ['2026-05-31', 'Hari Raya Waisak 2570 BE'],
  ['2026-06-01', 'Hari Lahir Pancasila'],
  ['2026-06-16', '1 Muharam Tahun Baru Islam 1448 H'],
  ['2026-08-17', 'Proklamasi Kemerdekaan Republik Indonesia'],
  ['2026-08-25', 'Maulid Nabi Muhammad S.A.W.'],
  ['2026-12-25', 'Kelahiran Yesus Kristus (Natal)'],
];

const COLLECTIVE_2026: Array<[string, string]> = [
  ['2026-02-16', 'Cuti Bersama Tahun Baru Imlek 2577 Kongzili'],
  ['2026-03-18', 'Cuti Bersama Hari Suci Nyepi'],
  ['2026-03-20', 'Cuti Bersama Idul Fitri 1447 H'],
  ['2026-03-23', 'Cuti Bersama Idul Fitri 1447 H'],
  ['2026-03-24', 'Cuti Bersama Idul Fitri 1447 H'],
  ['2026-05-15', 'Cuti Bersama Kenaikan Yesus Kristus'],
  ['2026-05-28', 'Cuti Bersama Idul Adha 1447 H'],
  ['2026-12-24', 'Cuti Bersama Kelahiran Yesus Kristus'],
];

const NATIONAL_2027: Array<[string, string]> = [
  ['2027-01-01', 'Tahun Baru 2027 Masehi'],
  ['2027-01-05', 'Isra Mikraj Nabi Muhammad S.A.W. 1448 H'],
  ['2027-02-06', 'Tahun Baru Imlek 2578 Kongzili'],
  ['2027-03-08', 'Hari Suci Nyepi (Tahun Baru Saka 1949)'],
  ['2027-03-10', 'Hari Raya Idul Fitri 1448 H'],
  ['2027-03-11', 'Hari Raya Idul Fitri 1448 H'],
  ['2027-03-26', 'Wafat Yesus Kristus'],
  ['2027-03-28', 'Kebangkitan Yesus Kristus (Paskah)'],
  ['2027-05-01', 'Hari Buruh Internasional'],
  ['2027-05-06', 'Kenaikan Yesus Kristus'],
  ['2027-05-17', 'Hari Raya Idul Adha 1448 H'],
  ['2027-05-20', 'Hari Raya Waisak 2571 BE'],
  ['2027-06-01', 'Hari Lahir Pancasila'],
  ['2027-06-06', '1 Muharam Tahun Baru Islam 1449 H'],
  ['2027-08-15', 'Maulid Nabi Muhammad S.A.W.'],
  ['2027-08-17', 'Proklamasi Kemerdekaan Republik Indonesia'],
  ['2027-12-25', 'Kelahiran Yesus Kristus (Natal)'],
  ['2027-12-26', 'Isra Mikraj Nabi Muhammad S.A.W. 1449 H'],
];

const COLLECTIVE_2027: Array<[string, string]> = [
  ['2027-02-05', 'Cuti Bersama Tahun Baru Imlek 2578 Kongzili'],
  ['2027-03-09', 'Cuti Bersama Idul Fitri 1448 H'],
  ['2027-03-12', 'Cuti Bersama Idul Fitri 1448 H'],
  ['2027-03-15', 'Cuti Bersama Idul Fitri 1448 H'],
  ['2027-03-25', 'Cuti Bersama Wafat Yesus Kristus'],
  ['2027-05-18', 'Cuti Bersama Idul Adha 1448 H'],
  ['2027-05-19', 'Cuti Bersama Waisak 2571 BE'],
  ['2027-12-24', 'Cuti Bersama Kelahiran Yesus Kristus'],
];

export const HOLIDAYS: Record<number, HolidayEntry[]> = {
  2026: [
    ...NATIONAL_2026.map(([date, name]) => ({ date, name, type: 'national' as const })),
    ...COLLECTIVE_2026.map(([date, name]) => ({ date, name, type: 'collective' as const })),
  ].sort((a, b) => a.date.localeCompare(b.date)),
  2027: [
    ...NATIONAL_2027.map(([date, name]) => ({ date, name, type: 'national' as const })),
    ...COLLECTIVE_2027.map(([date, name]) => ({ date, name, type: 'collective' as const })),
  ].sort((a, b) => a.date.localeCompare(b.date)),
};

export const DAY_NAMES_ID = ['Minggu', 'Senin', 'Selasa', 'Rabu', 'Kamis', 'Jumat', 'Sabtu'];

export function dayOfWeekForIso(iso: string): number {
  const [y, m, d] = iso.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, d)).getUTCDay();
}

export function isIsoDate(s: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(s)) return false;
  const [y, m, d] = s.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d));
  return dt.getUTCFullYear() === y && dt.getUTCMonth() === m - 1 && dt.getUTCDate() === d;
}
