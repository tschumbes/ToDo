import { addDays, diffDays, isValidISODate, isValidTime, zonedInstant } from './dates';
import type { ReminderRule, Task } from './types';

type ReminderInput = Pick<Task, 'dueDate' | 'dueTime' | 'tz' | 'reminder'>;

/** Berechnet den absoluten Erinnerungszeitpunkt (ms) oder null */
export function computeReminderAt(t: ReminderInput): number | null {
  const r = t.reminder;
  switch (r.type) {
    case 'none':
      return null;
    case 'day':
      if (!isValidISODate(t.dueDate) || !isValidTime(r.time)) return null;
      return zonedInstant(addDays(t.dueDate, -Math.max(0, r.daysBefore)), r.time, t.tz);
    case 'before':
      if (!isValidISODate(t.dueDate) || !isValidTime(t.dueTime)) return null;
      return zonedInstant(t.dueDate, t.dueTime, t.tz) - r.minutes * 60_000;
    case 'custom':
      if (!isValidISODate(r.date) || !isValidTime(r.time)) return null;
      return zonedInstant(r.date, r.time, t.tz);
  }
}

/** Erinnerungsregel für die nächste Wiederholung (individuelle Zeitpunkte wandern mit) */
export function shiftReminder(rule: ReminderRule, oldDue: string | null, newDue: string): ReminderRule {
  if (rule.type === 'custom' && oldDue) {
    return { ...rule, date: addDays(rule.date, diffDays(oldDue, newDue)) };
  }
  return rule;
}

export function describeReminder(r: ReminderRule): string {
  switch (r.type) {
    case 'none':
      return 'Keine Erinnerung';
    case 'day':
      if (r.daysBefore === 0) return `Am Fälligkeitstag, ${r.time} Uhr`;
      if (r.daysBefore === 1) return `Einen Tag vorher, ${r.time} Uhr`;
      return `${r.daysBefore} Tage vorher, ${r.time} Uhr`;
    case 'before':
      if (r.minutes === 0) return 'Zur Fälligkeit';
      if (r.minutes % 60 === 0) return r.minutes === 60 ? 'Eine Stunde vorher' : `${r.minutes / 60} Stunden vorher`;
      return `${r.minutes} Minuten vorher`;
    case 'custom': {
      const [y, m, d] = r.date.split('-');
      return `Am ${Number(d)}.${Number(m)}.${y}, ${r.time} Uhr`;
    }
  }
}
