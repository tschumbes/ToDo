/**
 * Wöchentliche Erinnerung „Neuen Dienstplan hochladen“ (donnerstags).
 * Umgesetzt als ganz normale wiederkehrende Aufgabe → nutzt Erinnerungen, Synchronisierung und Google Kalender.
 * Wird der Dienstplan für die folgende Woche bestätigt, hakt sich die Aufgabe selbst ab.
 */
import { addDays, isoWeekday, todayISO } from '../../domain/dates';
import type { Task } from '../../domain/types';

export const UPLOAD_SERIES = 'dienstplan-upload';
export const UPLOAD_TITLE = 'Neuen Dienstplan hochladen';
export const UPLOAD_WEEKDAY = 4; // Donnerstag

export const isUploadReminder = (t: Pick<Task, 'seriesId'>) => t.seriesId === UPLOAD_SERIES;

export function openUploadReminder(tasks: Task[]): Task | undefined {
  return tasks.find((t) => isUploadReminder(t) && t.status === 'open' && !t.deletedAt);
}

/** Nächster Donnerstag ab heute (heute, falls Donnerstag) */
export function nextUploadDate(today = todayISO()): string {
  const wd = isoWeekday(today);
  return addDays(today, (UPLOAD_WEEKDAY - wd + 7) % 7);
}

export function uploadReminderTask(time: string, today = todayISO()): Partial<Task> & { title: string } {
  const due = nextUploadDate(today);
  return {
    id: `${UPLOAD_SERIES}_${due}`,
    title: UPLOAD_TITLE,
    notes: 'Dienstplan für die kommende Woche im Bereich „Dienstplan“ hochladen. Wird nach dem Übernehmen automatisch abgehakt.',
    dueDate: due,
    dueTime: time,
    priority: 'medium',
    categoryId: 'arbeit',
    reminder: { type: 'before', minutes: 0 },
    recurrence: { freq: 'weekly', interval: 1, weekdays: [UPLOAD_WEEKDAY], mode: 'schedule', anchor: due },
    seriesId: UPLOAD_SERIES,
  };
}

/** Erinnerungen, die durch den bestätigten Dienstplan der Woche ab `weekStart` erledigt sind */
export function remindersDoneBy(tasks: Task[], weekStart: string): Task[] {
  return tasks.filter((t) => isUploadReminder(t) && t.status === 'open' && !t.deletedAt && !!t.dueDate && t.dueDate < weekStart);
}
