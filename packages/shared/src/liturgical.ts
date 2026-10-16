/**
 * The days people look up special schedules for: Holy Week, Christmas, holy days of
 * obligation, and other feasts that commonly change parish schedules.
 *
 * Canada (CCCB, canon 1246 §2): the holy days of obligation besides Sundays are
 * Jan 1 (Mary, Mother of God) and Dec 25 (Christmas). The Epiphany, the Ascension and
 * Corpus Christi are transferred to Sunday. (Source: Diocese of Peterborough, "Holy Days of
 * Obligation", citing the CCCB, checked 2026-10-15.)
 *
 * Dates follow the Gregorian calendar, which the Latin Church and the Ukrainian Catholic
 * Eparchy of Toronto use. Parishes on the Julian calendar can enter their own dates as
 * schedule changes.
 */
import type { LocalDate } from './types.js';

export type FeastOccasion = 'HOLY_WEEK' | 'TRIDUUM' | 'EASTER' | 'CHRISTMAS' | 'HOLY_DAY' | 'ASH_WEDNESDAY' | 'OTHER';

export interface Feast {
  id: string;
  name: string;
  /** First (or only) day. */
  date: LocalDate;
  /** Last day, for ranges such as Holy Week. */
  endDate: LocalDate;
  occasion: FeastOccasion;
  /** A holy day of obligation in Canada (beyond the Sunday obligation). */
  obligation: boolean;
  note: string | null;
}

function iso(y: number, m: number, d: number): LocalDate {
  return new Date(Date.UTC(y, m - 1, d)).toISOString().slice(0, 10);
}

function addDays(date: LocalDate, n: number): LocalDate {
  const [y, m, d] = date.split('-').map(Number) as [number, number, number];
  return iso(y, m, d + n);
}

/** Easter Sunday (Gregorian), by the anonymous Meeus/Jones/Butcher algorithm. */
export function easterSunday(year: number): LocalDate {
  const a = year % 19;
  const b = Math.floor(year / 100);
  const c = year % 100;
  const d = Math.floor(b / 4);
  const e = b % 4;
  const f = Math.floor((b + 8) / 25);
  const g = Math.floor((b - f + 1) / 3);
  const h = (19 * a + b - d - g + 15) % 30;
  const i = Math.floor(c / 4);
  const k = c % 4;
  const l = (32 + 2 * e + 2 * i - h - k) % 7;
  const m = Math.floor((a + 11 * h + 22 * l) / 451);
  const month = Math.floor((h + l - 7 * m + 114) / 31);
  const day = ((h + l - 7 * m + 114) % 31) + 1;
  return iso(year, month, day);
}

/** The Sunday between Jan 2 and Jan 8 (Epiphany in Canada). */
function epiphanySunday(year: number): LocalDate {
  for (let d = 2; d <= 8; d++) {
    if (new Date(Date.UTC(year, 0, d)).getUTCDay() === 0) return iso(year, 1, d);
  }
  throw new Error('unreachable');
}

function feast(id: string, name: string, date: LocalDate, occasion: FeastOccasion, opts: Partial<Feast> = {}): Feast {
  return { id, name, date, endDate: opts.endDate ?? date, occasion, obligation: opts.obligation ?? false, note: opts.note ?? null };
}

/** The year's days that commonly have special schedules (Canada), in date order. */
export function liturgicalYear(year: number): Feast[] {
  const easter = easterSunday(year);
  const e = (n: number) => addDays(easter, n);
  const list: Feast[] = [
    feast(`${year}-mary-mother-of-god`, 'Mary, Mother of God', iso(year, 1, 1), 'HOLY_DAY', { obligation: true }),
    feast(`${year}-epiphany`, 'The Epiphany of the Lord', epiphanySunday(year), 'OTHER', { note: 'Celebrated on Sunday in Canada' }),
    feast(`${year}-ash-wednesday`, 'Ash Wednesday', e(-46), 'ASH_WEDNESDAY', { note: 'Beginning of Lent. Not a holy day of obligation.' }),
    feast(`${year}-holy-week`, 'Holy Week', e(-7), 'HOLY_WEEK', { endDate: e(-1), note: 'Palm Sunday to Holy Saturday' }),
    feast(`${year}-palm-sunday`, 'Palm Sunday', e(-7), 'HOLY_WEEK'),
    feast(`${year}-holy-thursday`, 'Holy Thursday', e(-3), 'TRIDUUM', { note: 'Mass of the Lord’s Supper' }),
    feast(`${year}-good-friday`, 'Good Friday', e(-2), 'TRIDUUM', { note: 'Celebration of the Lord’s Passion. No Mass is celebrated.' }),
    feast(`${year}-easter-vigil`, 'Holy Saturday (Easter Vigil)', e(-1), 'TRIDUUM'),
    feast(`${year}-easter`, 'Easter Sunday', easter, 'EASTER'),
    feast(`${year}-ascension`, 'The Ascension of the Lord', e(42), 'OTHER', { note: 'Celebrated on Sunday in Canada' }),
    feast(`${year}-pentecost`, 'Pentecost', e(49), 'OTHER'),
    feast(`${year}-corpus-christi`, 'Corpus Christi', e(63), 'OTHER', { note: 'Celebrated on Sunday in Canada' }),
    feast(`${year}-assumption`, 'The Assumption of Mary', iso(year, 8, 15), 'OTHER', { note: 'Not a holy day of obligation in Canada' }),
    feast(`${year}-all-saints`, 'All Saints', iso(year, 11, 1), 'OTHER', { note: 'Not a holy day of obligation in Canada' }),
    feast(`${year}-all-souls`, 'All Souls', iso(year, 11, 2), 'OTHER'),
    feast(`${year}-immaculate-conception`, 'The Immaculate Conception', iso(year, 12, 8), 'OTHER', { note: 'Not a holy day of obligation in Canada' }),
    feast(`${year}-christmas-eve`, 'Christmas Eve', iso(year, 12, 24), 'CHRISTMAS', { note: 'Vigil Masses of Christmas' }),
    feast(`${year}-christmas`, 'Christmas', iso(year, 12, 25), 'CHRISTMAS', { obligation: true }),
  ];
  return list.sort((a, b) => a.date.localeCompare(b.date) || b.endDate.localeCompare(a.endDate));
}

/** Feasts that haven't ended yet, within `days` of today. */
export function upcomingFeasts(today: LocalDate, days = 180): Feast[] {
  const year = Number(today.slice(0, 4));
  const until = addDays(today, days);
  return [...liturgicalYear(year), ...liturgicalYear(year + 1)].filter((f) => f.endDate >= today && f.date <= until);
}
