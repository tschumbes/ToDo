export type Priority = 'low' | 'medium' | 'high';
export type TaskStatus = 'open' | 'done';

export interface Subtask {
  id: string;
  title: string;
  done: boolean;
  order: number;
}

/** Wiederholung. Alle Daten im Format YYYY-MM-DD (lokales Kalenderdatum). */
export interface RecurrenceRule {
  freq: 'daily' | 'weekly' | 'monthly' | 'yearly';
  /** alle n Tage/Wochen/Monate/Jahre (>= 1) */
  interval: number;
  /** nur bei weekly: ISO-Wochentage 1 = Montag … 7 = Sonntag */
  weekdays?: number[];
  /** schedule = nach festem Plan, completion = ab Erledigungsdatum */
  mode: 'schedule' | 'completion';
  /** Startdatum der Serie – Bezugspunkt für Intervalle (verhindert „Wandern“ bei Monatsenden) */
  anchor: string;
}

export type ReminderRule =
  | { type: 'none' }
  /** am Fälligkeitstag (daysBefore = 0) bzw. n Tage vorher zu einer festen Uhrzeit */
  | { type: 'day'; daysBefore: number; time: string }
  /** n Minuten vor der Fälligkeits-Uhrzeit (setzt eine Uhrzeit voraus) */
  | { type: 'before'; minutes: number }
  /** individueller Zeitpunkt (lokal) */
  | { type: 'custom'; date: string; time: string };

export interface Task {
  id: string;
  title: string;
  notes: string;
  /** YYYY-MM-DD oder null */
  dueDate: string | null;
  /** HH:mm oder null */
  dueTime: string | null;
  /** IANA-Zeitzone, in der Datum/Uhrzeit gemeint sind */
  tz: string;
  priority: Priority;
  categoryId: string | null;
  reminder: ReminderRule;
  /** berechneter Erinnerungszeitpunkt (UTC-Millisekunden) */
  reminderAt: number | null;
  /** Wann die Erinnerung für reminderAt bereits gezeigt wurde (verhindert Doppelte) */
  reminderSentAt: number | null;
  recurrence: RecurrenceRule | null;
  seriesId: string | null;
  subtasks: Record<string, Subtask>;
  status: TaskStatus;
  completedAt: number | null;
  createdAt: number;
  updatedAt: number;
  /** Papierkorb: gesetzt = gelöscht (wird nach 30 Tagen endgültig entfernt) */
  deletedAt: number | null;
  /** Prüfsumme des zuletzt in Google Kalender übertragenen Stands (verhindert unnötige Übertragungen) */
  gcalHash?: string | null;
}

export interface Category {
  id: string;
  name: string;
  color: CategoryColor;
  icon: string;
  order: number;
  createdAt: number;
}

export const CATEGORY_COLORS = [
  'violet', 'teal', 'blue', 'orange', 'green', 'pink', 'slate', 'amber', 'red', 'cyan', 'lime', 'indigo',
] as const;
export type CategoryColor = (typeof CATEGORY_COLORS)[number];

export interface UserSettings {
  theme: 'system' | 'light' | 'dark';
  /** Standard-Erinnerungszeit HH:mm */
  defaultReminderTime: string;
  /** Standard-Erinnerung für neue Aufgaben mit Datum */
  defaultReminder: 'none' | 'dayOf' | 'dayBefore';
  seeded: boolean;
  /** Aufgaben in Google Kalender eintragen */
  gcalEnabled: boolean;
  /** ID des von der App angelegten Kalenders „Aufgaben“ */
  gcalCalendarId: string | null;
  /** Eigener Eintrag im Dienstplan, z. B. „73 – MUSTERMANN Max“ (nur in der eigenen Datenbank gespeichert) */
  shiftPerson: string;
  /** Dienste zusätzlich in Google Kalender eintragen */
  shiftGcal: boolean;
}

export const DEFAULT_SETTINGS: UserSettings = {
  theme: 'system',
  defaultReminderTime: '09:00',
  defaultReminder: 'none',
  seeded: false,
  gcalEnabled: false,
  gcalCalendarId: null,
  shiftPerson: '',
  shiftGcal: true,
};
