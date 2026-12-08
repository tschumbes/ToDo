import { addDays, deviceTimeZone, diffDays, todayISO } from './dates';
import { nextDueDate, occurrenceId } from './recurrence';
import { computeReminderAt, shiftReminder } from './reminders';
import type { Category, Priority, Subtask, Task } from './types';

export function newId(): string {
  // Kurz, zufällig, URL- und Firestore-tauglich
  const bytes = crypto.getRandomValues(new Uint8Array(12));
  return Array.from(bytes, (b) => 'abcdefghijklmnopqrstuvwxyz0123456789'[b % 36]).join('');
}

export function createTask(partial: Partial<Task> & { title: string }, now = Date.now()): Task {
  const t: Task = {
    id: partial.id ?? newId(),
    title: partial.title.trim(),
    notes: partial.notes ?? '',
    dueDate: partial.dueDate ?? null,
    dueTime: partial.dueTime ?? null,
    tz: partial.tz ?? deviceTimeZone(),
    priority: partial.priority ?? 'medium',
    categoryId: partial.categoryId ?? null,
    reminder: partial.reminder ?? { type: 'none' },
    reminderAt: null,
    reminderSentAt: null,
    recurrence: partial.recurrence ?? null,
    seriesId: partial.seriesId ?? null,
    subtasks: partial.subtasks ?? {},
    status: partial.status ?? 'open',
    completedAt: partial.completedAt ?? null,
    createdAt: partial.createdAt ?? now,
    updatedAt: now,
    deletedAt: null,
  };
  if (t.recurrence && !t.seriesId) t.seriesId = t.id;
  t.reminderAt = computeReminderAt(t);
  return t;
}

export function sortedSubtasks(t: Pick<Task, 'subtasks'>): Subtask[] {
  return Object.values(t.subtasks ?? {}).sort((a, b) => a.order - b.order);
}

export function subtaskProgress(t: Pick<Task, 'subtasks'>): { done: number; total: number } {
  const list = Object.values(t.subtasks ?? {});
  return { done: list.filter((s) => s.done).length, total: list.length };
}

export const isActive = (t: Task) => !t.deletedAt;
export const isOpen = (t: Task) => !t.deletedAt && t.status === 'open';
export const isDone = (t: Task) => !t.deletedAt && t.status === 'done';

export function isOverdue(t: Task, today = todayISO()): boolean {
  return isOpen(t) && !!t.dueDate && t.dueDate < today;
}
export function isDueToday(t: Task, today = todayISO()): boolean {
  return isOpen(t) && t.dueDate === today;
}
/** in den nächsten `days` Tagen (ohne heute) fällig */
export function isUpcoming(t: Task, today = todayISO(), days = 7): boolean {
  if (!isOpen(t) || !t.dueDate) return false;
  const d = diffDays(today, t.dueDate);
  return d >= 1 && d <= days;
}

const PRIORITY_RANK: Record<Priority, number> = { high: 0, medium: 1, low: 2 };

export type SortKey = 'due' | 'priority' | 'created' | 'title';

function dueKey(t: Task): string {
  return t.dueDate ? `${t.dueDate}T${t.dueTime ?? '99:99'}` : '9999-99-99';
}

export function compareTasks(key: SortKey) {
  return (a: Task, b: Task): number => {
    let r = 0;
    switch (key) {
      case 'due':
        r = dueKey(a).localeCompare(dueKey(b)) || PRIORITY_RANK[a.priority] - PRIORITY_RANK[b.priority];
        break;
      case 'priority':
        r = PRIORITY_RANK[a.priority] - PRIORITY_RANK[b.priority] || dueKey(a).localeCompare(dueKey(b));
        break;
      case 'created':
        r = b.createdAt - a.createdAt;
        break;
      case 'title':
        r = a.title.localeCompare(b.title, 'de', { sensitivity: 'base' });
        break;
    }
    return r || a.createdAt - b.createdAt;
  };
}

/** Normalisiert Text für die Suche (Groß/klein, Umlaute/Akzente egal) */
export function normalize(s: string): string {
  return s
    .toLocaleLowerCase('de')
    .replace(/ß/g, 'ss')
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '');
}

/** Suche in Titel, Beschreibung, Kategorie und Unteraufgaben. Alle Wörter müssen vorkommen. */
export function matchesSearch(t: Task, query: string, categories: Map<string, Category>): boolean {
  const words = normalize(query).split(/\s+/).filter(Boolean);
  if (!words.length) return true;
  const hay = normalize(
    [
      t.title,
      t.notes,
      t.categoryId ? categories.get(t.categoryId)?.name ?? '' : '',
      ...Object.values(t.subtasks ?? {}).map((s) => s.title),
    ].join('\n'),
  );
  return words.every((w) => hay.includes(w));
}

export interface CompletionResult {
  /** Änderungen an der erledigten Aufgabe */
  update: Partial<Task>;
  /** neu anzulegende Folgeaufgabe (nur bei Wiederholung) */
  next: Task | null;
}

/**
 * Aufgabe erledigen. Bei wiederkehrenden Aufgaben bleibt die erledigte Aufgabe als Historie bestehen,
 * und es wird genau eine Folgeaufgabe mit deterministischer ID erzeugt.
 */
export function completeTask(t: Task, existingIds: Set<string>, now = Date.now(), today = todayISO()): CompletionResult {
  const update: Partial<Task> = { status: 'done', completedAt: now, updatedAt: now };
  if (!t.recurrence) return { update, next: null };
  const seriesId = t.seriesId ?? t.id;
  const base = t.dueDate ?? today;
  const due = nextDueDate(t.recurrence, base, today);
  const id = occurrenceId(seriesId, due);
  if (existingIds.has(id) || id === t.id) return { update, next: null };
  const subtasks: Record<string, Subtask> = {};
  for (const s of Object.values(t.subtasks ?? {})) subtasks[s.id] = { ...s, done: false };
  const next = createTask(
    {
      id,
      title: t.title,
      notes: t.notes,
      dueDate: due,
      dueTime: t.dueTime,
      tz: t.tz,
      priority: t.priority,
      categoryId: t.categoryId,
      reminder: shiftReminder(t.reminder, t.dueDate, due),
      recurrence: t.recurrence,
      seriesId,
      subtasks,
    },
    now,
  );
  return { update, next };
}

/** Schnell-Verschieben-Ziele */
export function quickDates(today = todayISO()): { label: string; date: string | null }[] {
  const wd = Number(new Date(today + 'T12:00:00').getDay()); // 0 = So
  const toSaturday = (6 - wd + 7) % 7 || 7;
  const toMonday = (8 - wd) % 7 || 7;
  return [
    { label: 'Heute', date: today },
    { label: 'Morgen', date: addDays(today, 1) },
    { label: 'Wochenende', date: addDays(today, toSaturday) },
    { label: 'Nächste Woche', date: addDays(today, toMonday) },
    { label: 'Ohne Datum', date: null },
  ];
}
