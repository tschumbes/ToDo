import { deviceTimeZone, isValidISODate, isValidTime } from '../domain/dates';
import { CATEGORY_COLORS, type Category, type CategoryColor, type ReminderRule, type Subtask, type Task } from '../domain/types';

/** Liest Dokumente robust ein – fehlende/fehlerhafte Felder bekommen sichere Standardwerte */
export function normalizeTask(id: string, d: Record<string, any>): Task {
  const subtasks: Record<string, Subtask> = {};
  if (d.subtasks && typeof d.subtasks === 'object') {
    for (const [k, v] of Object.entries<any>(d.subtasks)) {
      if (v && typeof v === 'object') {
        subtasks[k] = { id: k, title: String(v.title ?? ''), done: !!v.done, order: Number(v.order ?? 0) };
      }
    }
  }
  return {
    id,
    title: String(d.title ?? ''),
    notes: String(d.notes ?? ''),
    dueDate: isValidISODate(d.dueDate) ? d.dueDate : null,
    dueTime: isValidTime(d.dueTime) ? d.dueTime : null,
    tz: typeof d.tz === 'string' && d.tz ? d.tz : deviceTimeZone(),
    priority: d.priority === 'high' || d.priority === 'low' ? d.priority : 'medium',
    categoryId: typeof d.categoryId === 'string' ? d.categoryId : null,
    reminder: normalizeReminder(d.reminder),
    reminderAt: typeof d.reminderAt === 'number' ? d.reminderAt : null,
    reminderSentAt: typeof d.reminderSentAt === 'number' ? d.reminderSentAt : null,
    recurrence: d.recurrence && typeof d.recurrence === 'object' && isValidISODate(d.recurrence.anchor) ? d.recurrence : null,
    seriesId: typeof d.seriesId === 'string' ? d.seriesId : null,
    subtasks,
    status: d.status === 'done' ? 'done' : 'open',
    completedAt: typeof d.completedAt === 'number' ? d.completedAt : null,
    createdAt: typeof d.createdAt === 'number' ? d.createdAt : 0,
    updatedAt: typeof d.updatedAt === 'number' ? d.updatedAt : 0,
    deletedAt: typeof d.deletedAt === 'number' ? d.deletedAt : null,
    gcalHash: typeof d.gcalHash === 'string' ? d.gcalHash : null,
  };
}

function normalizeReminder(r: any): ReminderRule {
  if (!r || typeof r !== 'object') return { type: 'none' };
  switch (r.type) {
    case 'day':
      return { type: 'day', daysBefore: Math.max(0, Number(r.daysBefore) || 0), time: isValidTime(r.time) ? r.time : '09:00' };
    case 'before':
      return { type: 'before', minutes: Math.max(0, Number(r.minutes) || 0) };
    case 'custom':
      return isValidISODate(r.date) && isValidTime(r.time) ? { type: 'custom', date: r.date, time: r.time } : { type: 'none' };
    default:
      return { type: 'none' };
  }
}

export function normalizeCategory(id: string, d: Record<string, any>): Category {
  return {
    id,
    name: String(d.name ?? 'Kategorie'),
    color: (CATEGORY_COLORS as readonly string[]).includes(d.color) ? (d.color as CategoryColor) : 'slate',
    icon: typeof d.icon === 'string' ? d.icon : 'tag',
    order: Number(d.order ?? 0),
    createdAt: Number(d.createdAt ?? 0),
  };
}
