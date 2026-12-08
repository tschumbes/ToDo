/**
 * Hilfsfunktionen für Kalenderdaten im Format YYYY-MM-DD.
 * Gerechnet wird mit reinen Kalendertagen (über UTC), damit Sommer-/Winterzeit
 * niemals zu „verrutschten“ Tagen führt.
 */
import { TZDate } from '@date-fns/tz';

const pad = (n: number) => String(n).padStart(2, '0');

export function deviceTimeZone(): string {
  try {
    return Intl.DateTimeFormat().resolvedOptions().timeZone || 'Europe/Berlin';
  } catch {
    return 'Europe/Berlin';
  }
}

/** Lokales Kalenderdatum eines Zeitpunkts */
export function toISODate(d: Date): string {
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

export function todayISO(now: Date = new Date()): string {
  return toISODate(now);
}

function toUTC(s: string): number {
  const [y, m, d] = s.split('-').map(Number);
  return Date.UTC(y, m - 1, d);
}

function fromUTC(ms: number): string {
  const d = new Date(ms);
  return `${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}-${pad(d.getUTCDate())}`;
}

export function isValidISODate(s: unknown): s is string {
  if (typeof s !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(s)) return false;
  return fromUTC(toUTC(s)) === s;
}

export function isValidTime(s: unknown): s is string {
  return typeof s === 'string' && /^([01]\d|2[0-3]):[0-5]\d$/.test(s);
}

export function addDays(s: string, n: number): string {
  return fromUTC(toUTC(s) + n * 86_400_000);
}

/** Tage von a bis b (b - a) */
export function diffDays(a: string, b: string): number {
  return Math.round((toUTC(b) - toUTC(a)) / 86_400_000);
}

/** ISO-Wochentag: 1 = Montag … 7 = Sonntag */
export function isoWeekday(s: string): number {
  const wd = new Date(toUTC(s)).getUTCDay();
  return wd === 0 ? 7 : wd;
}

/** Montag der Woche */
export function startOfWeek(s: string): string {
  return addDays(s, 1 - isoWeekday(s));
}

export function daysInMonth(year: number, month1: number): number {
  return new Date(Date.UTC(year, month1, 0)).getUTCDate();
}

/** Monate addieren; der Tag wird am Monatsende begrenzt (31. → 30./28.) */
export function addMonths(s: string, n: number): string {
  const [y, m, d] = s.split('-').map(Number);
  const total = y * 12 + (m - 1) + n;
  const ny = Math.floor(total / 12);
  const nm = (total % 12) + 1;
  return `${ny}-${pad(nm)}-${pad(Math.min(d, daysInMonth(ny, nm)))}`;
}

export function startOfMonth(s: string): string {
  return s.slice(0, 8) + '01';
}

export function parseISODate(s: string): Date {
  const [y, m, d] = s.split('-').map(Number);
  return new Date(y, m - 1, d);
}

/**
 * Wandelt ein lokales Datum + Uhrzeit in einer Zeitzone in einen absoluten Zeitpunkt (ms) um.
 * Berücksichtigt Sommer-/Winterzeit der jeweiligen Zeitzone.
 */
export function zonedInstant(date: string, time: string, tz: string): number {
  const [y, m, d] = date.split('-').map(Number);
  const [hh, mm] = time.split(':').map(Number);
  try {
    return new TZDate(y, m - 1, d, hh, mm, 0, 0, tz).getTime();
  } catch {
    return new Date(y, m - 1, d, hh, mm).getTime();
  }
}

/** Zeitpunkt (ms) → lokales Datum/Uhrzeit in einer Zeitzone */
export function instantToZoned(ms: number, tz: string): { date: string; time: string } {
  const z = new TZDate(ms, tz);
  return {
    date: `${z.getFullYear()}-${pad(z.getMonth() + 1)}-${pad(z.getDate())}`,
    time: `${pad(z.getHours())}:${pad(z.getMinutes())}`,
  };
}

// ---------- Formatierung (deutsch) ----------

const WEEKDAYS_SHORT = ['Mo', 'Di', 'Mi', 'Do', 'Fr', 'Sa', 'So'];
const WEEKDAYS_LONG = ['Montag', 'Dienstag', 'Mittwoch', 'Donnerstag', 'Freitag', 'Samstag', 'Sonntag'];
const MONTHS = ['Januar', 'Februar', 'März', 'April', 'Mai', 'Juni', 'Juli', 'August', 'September', 'Oktober', 'November', 'Dezember'];
const MONTHS_SHORT = ['Jan.', 'Feb.', 'März', 'Apr.', 'Mai', 'Juni', 'Juli', 'Aug.', 'Sep.', 'Okt.', 'Nov.', 'Dez.'];

export const weekdayShort = (iso: number) => WEEKDAYS_SHORT[iso - 1];
export const weekdayLong = (iso: number) => WEEKDAYS_LONG[iso - 1];
export const monthName = (m1: number) => MONTHS[m1 - 1];

export function formatDateLong(s: string): string {
  const [y, m, d] = s.split('-').map(Number);
  return `${weekdayLong(isoWeekday(s))}, ${d}. ${MONTHS[m - 1]} ${y}`;
}

export function formatDateShort(s: string, today = todayISO()): string {
  const [y, m, d] = s.split('-').map(Number);
  const sameYear = y === Number(today.slice(0, 4));
  return `${weekdayShort(isoWeekday(s))}, ${d}. ${MONTHS_SHORT[m - 1]}${sameYear ? '' : ' ' + y}`;
}

/** „Heute“, „Morgen“, „Gestern“, „in 3 Tagen“, „vor 2 Tagen“ … */
export function relativeDayLabel(s: string, today = todayISO()): string {
  const diff = diffDays(today, s);
  if (diff === 0) return 'Heute';
  if (diff === 1) return 'Morgen';
  if (diff === -1) return 'Gestern';
  if (diff > 1 && diff < 7) return weekdayLong(isoWeekday(s));
  return formatDateShort(s, today);
}

export function formatTime(t: string): string {
  return `${t} Uhr`;
}

export function formatMonthYear(s: string): string {
  const [y, m] = s.split('-').map(Number);
  return `${MONTHS[m - 1]} ${y}`;
}
