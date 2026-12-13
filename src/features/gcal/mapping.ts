/**
 * Umwandlung einer Aufgabe in einen Google-Kalender-Termin (reine Logik, gut testbar).
 */
import { addDays, zonedInstant } from '../../domain/dates';
import { sortedSubtasks } from '../../domain/tasks';
import type { Task } from '../../domain/types';
import { endsNextDay, type ShiftDay } from '../../domain/shifts';

/**
 * Farben nach Wichtigkeit (feste IDs der Google-Kalender-Farbpalette):
 * 11 Tomate (rot) · 6 Mandarine (orange) · 7 Pfau (blau) · 8 Graphit (grau, erledigt)
 */
export const EVENT_COLOR = { high: '11', medium: '6', low: '7', done: '8' } as const;

export interface GcalEvent {
  summary: string;
  description: string;
  start: { date?: string; dateTime?: string; timeZone?: string };
  end: { date?: string; dateTime?: string; timeZone?: string };
  reminders: { useDefault: false; overrides: { method: 'popup'; minutes: number }[] };
  /** Google-Kalender-Farbe (1–11) */
  colorId: string;
  transparency: 'transparent' | 'opaque';
  status: 'confirmed';
  source?: { title: string; url: string };
}

const MAX_REMINDER_MIN = 40320; // 4 Wochen – Grenze der Google-Kalender-API

const pad = (n: number) => String(n).padStart(2, '0');

function addMinutes(date: string, time: string, minutes: number): { date: string; time: string } {
  const [h, m] = time.split(':').map(Number);
  const total = h * 60 + m + minutes;
  const dayShift = Math.floor(total / 1440);
  const rest = ((total % 1440) + 1440) % 1440;
  return { date: addDays(date, dayShift), time: `${pad(Math.floor(rest / 60))}:${pad(rest % 60)}` };
}

/** Termin-ID aus der Aufgaben-ID: Google erlaubt nur 0-9 und a-v → Hex-Kodierung (deterministisch, keine Duplikate) */
export function eventIdFor(taskId: string): string {
  return 'td' + Array.from(new TextEncoder().encode(taskId), (b) => b.toString(16).padStart(2, '0')).join('');
}

/** Gewünschter Termin oder null (kein Termin: ohne Datum oder gelöscht) */
export function taskToEvent(t: Task, appUrl: string): GcalEvent | null {
  if (t.deletedAt || !t.dueDate) return null;
  const done = t.status === 'done';
  const subs = sortedSubtasks(t);
  const description = [
    t.notes,
    subs.length ? subs.map((s) => `${s.done ? '☑' : '☐'} ${s.title}`).join('\n') : '',
    done ? 'Erledigt ✓' : '',
    `Bearbeiten in der App „To Do's“: ${appUrl}#/?task=${encodeURIComponent(t.id)}`,
  ]
    .filter(Boolean)
    .join('\n\n');

  const overrides: { method: 'popup'; minutes: number }[] = [];
  let start: GcalEvent['start'];
  let end: GcalEvent['end'];

  if (t.dueTime) {
    const s = zonedInstant(t.dueDate, t.dueTime, t.tz);
    const e = addMinutes(t.dueDate, t.dueTime, 30);
    start = { dateTime: `${t.dueDate}T${t.dueTime}:00`, timeZone: t.tz };
    end = { dateTime: `${e.date}T${e.time}:00`, timeZone: t.tz };
    if (!done && t.reminderAt !== null) {
      const min = Math.round((s - t.reminderAt) / 60_000);
      if (min >= 0 && min <= MAX_REMINDER_MIN) overrides.push({ method: 'popup', minutes: min });
    }
  } else {
    const dayStart = zonedInstant(t.dueDate, '00:00', t.tz);
    const min = t.reminderAt !== null ? Math.round((dayStart - t.reminderAt) / 60_000) : null;
    if (!done && min !== null && min < 0 && t.reminderAt! < zonedInstant(addDays(t.dueDate, 1), '00:00', t.tz)) {
      // Erinnerung am Fälligkeitstag selbst (z. B. 09:00): ganztägige Termine können das in der API nicht abbilden
      // → kurzer Termin zur Erinnerungszeit mit Erinnerung „zum Beginn“.
      const startMs = t.reminderAt!;
      start = { dateTime: new Date(startMs).toISOString(), timeZone: t.tz };
      end = { dateTime: new Date(startMs + 15 * 60_000).toISOString(), timeZone: t.tz };
      overrides.push({ method: 'popup', minutes: 0 });
    } else {
      start = { date: t.dueDate };
      end = { date: addDays(t.dueDate, 1) };
      if (!done && min !== null && min >= 0 && min <= MAX_REMINDER_MIN) overrides.push({ method: 'popup', minutes: min });
    }
  }

  return {
    summary: done ? `✓ ${t.title}` : t.title,
    description,
    start,
    end,
    reminders: { useDefault: false, overrides },
    colorId: t.status === 'done' ? EVENT_COLOR.done : EVENT_COLOR[t.priority],
    transparency: 'transparent',
    status: 'confirmed',
    source: { title: "To Do's", url: appUrl },
  };
}

/** Kurze Prüfsumme (cyrb53) – erkennt, ob sich der Termin seit dem letzten Abgleich geändert hat */
export function hashOf(value: unknown): string {
  const str = JSON.stringify(value);
  let h1 = 0xdeadbeef;
  let h2 = 0x41c6ce57;
  for (let i = 0; i < str.length; i++) {
    const ch = str.charCodeAt(i);
    h1 = Math.imul(h1 ^ ch, 2654435761);
    h2 = Math.imul(h2 ^ ch, 1597334677);
  }
  h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909);
  h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ Math.imul(h1 ^ (h1 >>> 13), 3266489909);
  return (4294967296 * (2097151 & h2) + (h1 >>> 0)).toString(36);
}

/** Soll-Zustand inkl. Kalender-ID: ändert sich der Kalender, wird alles neu übertragen */
export function desiredHash(t: Task, calendarId: string, appUrl: string): string {
  const ev = taskToEvent(t, appUrl);
  return ev ? hashOf([calendarId, ev]) : `none:${hashOf(calendarId)}`;
}

// ---------- Dienstplan ----------

/** Dienste: 9 Heidelbeere (blau) · 2 Salbei (grün) · 3 Weintraube (lila) – klar unterscheidbar von Aufgaben */
export const SHIFT_COLOR = { work: '9', off: '2', other: '3' } as const;

export const shiftEventId = (date: string) => eventIdFor(`shift_${date}`);

export function shiftToEvent(date: string, d: ShiftDay | undefined, tz: string, appUrl: string): GcalEvent | null {
  if (!d) return null;
  const description = [d.note, `Aus dem Dienstplan der App „To Do's“: ${appUrl}#/dienstplan`].filter(Boolean).join('\n\n');
  const base = {
    description,
    reminders: { useDefault: false as const, overrides: [] },
    colorId: SHIFT_COLOR[d.kind],
    status: 'confirmed' as const,
    source: { title: "To Do's – Dienstplan", url: `${appUrl}#/dienstplan` },
  };
  if (d.kind === 'work' && d.start && d.end) {
    return {
      ...base,
      summary: 'Arbeit',
      start: { dateTime: `${date}T${d.start}:00`, timeZone: tz },
      end: { dateTime: `${endsNextDay(d) ? addDays(date, 1) : date}T${d.end}:00`, timeZone: tz },
      transparency: 'opaque',
    };
  }
  return {
    ...base,
    summary: d.kind === 'off' ? (d.label ? `Frei (${d.label})` : 'Frei') : d.label || 'Dienst',
    start: { date },
    end: { date: addDays(date, 1) },
    transparency: 'transparent',
  };
}

export function shiftDesiredHash(date: string, d: ShiftDay | undefined, tz: string, calendarId: string, appUrl: string): string | null {
  const ev = shiftToEvent(date, d, tz, appUrl);
  return ev ? hashOf([calendarId, ev]) : null;
}
