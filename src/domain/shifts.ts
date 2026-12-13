/**
 * Dienstplan: pro Kalenderwoche genau ein Eintrag (ID z. B. „2026-W51“) → keine Duplikate.
 * Dienste sind bewusst KEINE Aufgaben: Sie werden getrennt gespeichert und können Aufgaben nie überschreiben.
 */
import { addDays, diffDays, isoWeekday, isValidISODate, isValidTime, startOfWeek } from './dates';

export type ShiftKind = 'work' | 'off' | 'other';

export interface ShiftDay {
  kind: ShiftKind;
  /** HH:MM – nur bei „work“ */
  start: string | null;
  end: string | null;
  /** Kürzel/Beschriftung, z. B. „Wo.R.T.“ oder „EZ FT Tg“ */
  label: string | null;
  note: string | null;
}

export interface ShiftWeek {
  id: string;
  /** Montag der Woche, YYYY-MM-DD */
  weekStart: string;
  /** Schlüssel = Datum YYYY-MM-DD (Mo–So). Fehlende Tage = nicht eingetragen */
  days: Record<string, ShiftDay>;
  tz: string;
  createdAt: number;
  updatedAt: number;
  /** Prüfsummen des Google-Kalender-Abgleichs je Datum */
  gcal: Record<string, string>;
}

/** ISO-8601-Kalenderwoche (Woche mit dem ersten Donnerstag = KW 1) */
export function isoWeek(date: string): { year: number; week: number } {
  const thursday = addDays(startOfWeek(date), 3);
  const year = Number(thursday.slice(0, 4));
  const week = Math.floor(diffDays(`${year}-01-01`, thursday) / 7) + 1;
  return { year, week };
}

export function weekId(date: string): string {
  const { year, week } = isoWeek(date);
  return `${year}-W${String(week).padStart(2, '0')}`;
}

export function weekLabel(date: string): string {
  return `KW ${isoWeek(date).week}`;
}

export function weekDates(monday: string): string[] {
  return Array.from({ length: 7 }, (_, i) => addDays(monday, i));
}

export function minutesOf(t: string): number {
  const [h, m] = t.split(':').map(Number);
  return h * 60 + m;
}

/** Dauer in Minuten; Ende vor Beginn = Nachtdienst bis zum Folgetag */
export function shiftMinutes(d: ShiftDay): number {
  if (d.kind !== 'work' || !isValidTime(d.start) || !isValidTime(d.end)) return 0;
  const diff = minutesOf(d.end) - minutesOf(d.start);
  return diff > 0 ? diff : diff + 24 * 60;
}

export function endsNextDay(d: ShiftDay): boolean {
  return d.kind === 'work' && !!d.start && !!d.end && minutesOf(d.end) <= minutesOf(d.start);
}

export function formatHours(min: number): string {
  const h = Math.floor(min / 60);
  const m = min % 60;
  return m ? `${h}:${String(m).padStart(2, '0')} Std.` : `${h} Std.`;
}

export function describeShift(d: ShiftDay): string {
  if (d.kind === 'work') return `Arbeit ${d.start}–${d.end}${endsNextDay(d) ? ' (+1)' : ''}`;
  if (d.kind === 'off') return d.label && d.label !== 'Wo.R.T.' ? `Frei (${d.label})` : 'Frei';
  return d.label || 'Sonstiges';
}

export function shiftTitle(d: ShiftDay): string {
  return d.kind === 'work' ? 'Arbeit' : d.kind === 'off' ? 'Frei' : d.label || 'Dienst';
}

export interface WeekSummary {
  workDays: number;
  offDays: number;
  otherDays: number;
  minutes: number;
}

export function summarize(w: Pick<ShiftWeek, 'days'>): WeekSummary {
  const s: WeekSummary = { workDays: 0, offDays: 0, otherDays: 0, minutes: 0 };
  for (const d of Object.values(w.days)) {
    if (d.kind === 'work') {
      s.workDays++;
      s.minutes += shiftMinutes(d);
    } else if (d.kind === 'off') s.offDays++;
    else s.otherDays++;
  }
  return s;
}

/** Ein Tag ist vollständig, wenn Arbeit Beginn+Ende hat bzw. „Sonstiges“ eine Beschriftung */
export function isDayValid(d: ShiftDay): boolean {
  if (d.kind === 'work') return isValidTime(d.start) && isValidTime(d.end) && d.start !== d.end;
  if (d.kind === 'other') return !!d.label?.trim();
  return true;
}

export function sameDay(a: ShiftDay | undefined, b: ShiftDay | undefined): boolean {
  if (!a || !b) return a === b;
  return a.kind === b.kind && (a.kind !== 'work' || (a.start === b.start && a.end === b.end)) && (a.kind !== 'other' || a.label === b.label) && (a.note ?? '') === (b.note ?? '');
}

/** Änderungen zwischen gespeicherter und neuer Woche (für die Aktualisieren-Ansicht) */
export function diffWeeks(oldDays: Record<string, ShiftDay>, newDays: Record<string, ShiftDay>): string[] {
  const dates = new Set([...Object.keys(oldDays), ...Object.keys(newDays)]);
  return [...dates].filter((d) => !sameDay(oldDays[d], newDays[d])).sort();
}

export function isValidWeekId(id: string, monday: string): boolean {
  return isValidISODate(monday) && isoWeekday(monday) === 1 && weekId(monday) === id;
}
