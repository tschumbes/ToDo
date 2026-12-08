import { addDays, addMonths, diffDays, isoWeekday, startOfWeek, weekdayShort } from './dates';
import type { RecurrenceRule } from './types';

const MAX_STEPS = 5000;

function weekdaysOf(rule: RecurrenceRule): number[] {
  const wd = rule.weekdays?.filter((d) => d >= 1 && d <= 7) ?? [];
  return wd.length ? [...new Set(wd)].sort() : [isoWeekday(rule.anchor)];
}

/** Erster Termin des Plans, der strikt nach `after` liegt */
export function occurrenceAfter(rule: RecurrenceRule, after: string): string {
  const interval = Math.max(1, Math.floor(rule.interval || 1));
  const anchor = rule.anchor;
  if (diffDays(after, anchor) > 0) {
    // Serie beginnt erst nach `after`
    if (rule.freq !== 'weekly') return anchor;
  }
  switch (rule.freq) {
    case 'daily': {
      const d = diffDays(anchor, after);
      const k = d < 0 ? 0 : Math.floor(d / interval) + 1;
      return addDays(anchor, k * interval);
    }
    case 'weekly': {
      const days = weekdaysOf(rule);
      const anchorWeek = startOfWeek(anchor);
      let day = addDays(after, 1);
      if (diffDays(day, anchor) > 0) day = anchor;
      for (let i = 0; i < 7 * interval * 2 + 7; i++, day = addDays(day, 1)) {
        const weeks = Math.round(diffDays(anchorWeek, startOfWeek(day)) / 7);
        if (weeks % interval === 0 && days.includes(isoWeekday(day))) return day;
      }
      return addDays(after, 7 * interval); // sollte nie erreicht werden
    }
    case 'monthly':
    case 'yearly': {
      const step = rule.freq === 'monthly' ? interval : 12 * interval;
      const [ay, am] = anchor.split('-').map(Number);
      const [by, bm] = after.split('-').map(Number);
      const monthsBetween = (by - ay) * 12 + (bm - am);
      let k = Math.max(0, Math.floor(monthsBetween / step) - 1);
      for (let i = 0; i < MAX_STEPS; i++, k++) {
        const cand = addMonths(anchor, k * step);
        if (diffDays(after, cand) > 0) return cand;
      }
      return addMonths(after, step);
    }
  }
}

/**
 * Nächstes Fälligkeitsdatum nach dem Erledigen.
 * - schedule: nächster Termin laut Plan; verpasste Termine werden übersprungen
 *   (es entsteht genau eine Aufgabe, frühestens für heute).
 * - completion: Intervall ab dem Erledigungstag („alle 7 Tage nach dem letzten Mal“).
 */
export function nextDueDate(rule: RecurrenceRule, currentDue: string, today: string): string {
  if (rule.mode === 'completion') {
    const interval = Math.max(1, Math.floor(rule.interval || 1));
    switch (rule.freq) {
      case 'daily':
        return addDays(today, interval);
      case 'weekly': {
        if (!rule.weekdays?.length) return addDays(today, 7 * interval);
        const shifted: RecurrenceRule = { ...rule, anchor: today };
        return occurrenceAfter(shifted, addDays(today, 7 * (interval - 1)));
      }
      case 'monthly':
        return addMonths(today, interval);
      case 'yearly':
        return addMonths(today, 12 * interval);
    }
  }
  let next = occurrenceAfter(rule, currentDue);
  for (let i = 0; i < MAX_STEPS && diffDays(next, today) > 0; i++) {
    next = occurrenceAfter(rule, next);
  }
  return next;
}

export function describeRecurrence(rule: RecurrenceRule): string {
  const n = Math.max(1, rule.interval || 1);
  let s: string;
  switch (rule.freq) {
    case 'daily':
      s = n === 1 ? 'Täglich' : `Alle ${n} Tage`;
      break;
    case 'weekly': {
      const days = weekdaysOf(rule);
      const list = days.length === 7 ? 'jeden Tag' : days.map(weekdayShort).join(', ');
      s = n === 1 ? `Wöchentlich (${list})` : `Alle ${n} Wochen (${list})`;
      if (days.length === 1) s = n === 1 ? `Jeden ${weekdayLongName(days[0])}` : `Alle ${n} Wochen ${weekdayShort(days[0])}`;
      break;
    }
    case 'monthly':
      s = n === 1 ? `Monatlich am ${Number(rule.anchor.slice(8))}.` : `Alle ${n} Monate am ${Number(rule.anchor.slice(8))}.`;
      break;
    case 'yearly':
      s = n === 1 ? 'Jährlich' : `Alle ${n} Jahre`;
      break;
  }
  return rule.mode === 'completion' ? `${s} · ab Erledigung` : s;
}

function weekdayLongName(d: number): string {
  return ['Montag', 'Dienstag', 'Mittwoch', 'Donnerstag', 'Freitag', 'Samstag', 'Sonntag'][d - 1];
}

/** Deterministische ID der Folgeaufgabe – verhindert Duplikate, auch wenn zwei Geräte gleichzeitig abhaken */
export function occurrenceId(seriesId: string, date: string): string {
  return `${seriesId}_${date}`;
}
