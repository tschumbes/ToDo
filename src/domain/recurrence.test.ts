import { describe, expect, it } from 'vitest';
import { nextDueDate, occurrenceAfter } from './recurrence';
import { computeReminderAt } from './reminders';
import { addMonths, instantToZoned, zonedInstant } from './dates';
import { completeTask, createTask, matchesSearch } from './tasks';
import type { RecurrenceRule } from './types';

const rule = (r: Partial<RecurrenceRule>): RecurrenceRule => ({
  freq: 'daily', interval: 1, mode: 'schedule', anchor: '2026-12-06', ...r,
});

describe('Wiederholungen', () => {
  it('täglich und alle n Tage', () => {
    expect(occurrenceAfter(rule({}), '2026-12-06')).toBe('2026-12-07');
    expect(occurrenceAfter(rule({ interval: 3 }), '2026-12-06')).toBe('2026-12-09');
    expect(occurrenceAfter(rule({ interval: 3 }), '2026-12-10')).toBe('2026-12-12');
  });

  it('jeden Sonntag (Beispiel Wäsche waschen)', () => {
    // 2026-12-06 ist ein Sonntag
    const r = rule({ freq: 'weekly', weekdays: [7] });
    expect(occurrenceAfter(r, '2026-12-06')).toBe('2026-12-13');
    expect(nextDueDate(r, '2026-12-06', '2026-12-08')).toBe('2026-12-13');
  });

  it('verpasste Termine: springt zum nächsten Termin ab heute, keine Nachhol-Flut', () => {
    const r = rule({ freq: 'weekly', weekdays: [7] });
    // drei Wochen verpasst, heute Mittwoch 2026-12-30
    expect(nextDueDate(r, '2026-12-06', '2026-12-30')).toBe('2027-01-03');
    // heute ist selbst ein Termin
    expect(nextDueDate(r, '2026-12-06', '2026-12-27')).toBe('2026-12-27');
  });

  it('bestimmte Wochentage und 2-Wochen-Rhythmus', () => {
    const r = rule({ freq: 'weekly', weekdays: [1, 3, 5], anchor: '2026-12-07' }); // Mo
    expect(occurrenceAfter(r, '2026-12-07')).toBe('2026-12-09');
    expect(occurrenceAfter(r, '2026-12-11')).toBe('2026-12-14');
    const r2 = rule({ freq: 'weekly', interval: 2, weekdays: [1], anchor: '2026-12-07' });
    expect(occurrenceAfter(r2, '2026-12-07')).toBe('2026-12-21');
  });

  it('monatlich am 31. ohne Wandern', () => {
    const r = rule({ freq: 'monthly', anchor: '2027-01-31' });
    expect(occurrenceAfter(r, '2027-01-31')).toBe('2027-02-28');
    expect(occurrenceAfter(r, '2027-02-28')).toBe('2027-03-31');
    expect(addMonths('2028-01-31', 1)).toBe('2028-02-29');
  });

  it('jährlich am 29. Februar', () => {
    const r = rule({ freq: 'yearly', anchor: '2028-02-29' });
    expect(occurrenceAfter(r, '2028-02-29')).toBe('2029-02-28');
    expect(occurrenceAfter(r, '2031-03-01')).toBe('2032-02-29');
  });

  it('ab Erledigungsdatum', () => {
    const r = rule({ interval: 7, mode: 'completion' });
    expect(nextDueDate(r, '2026-12-01', '2026-12-08')).toBe('2026-12-15');
  });

  it('Folgeaufgabe: Historie bleibt, keine Duplikate, Unteraufgaben zurückgesetzt', () => {
    const t = createTask({
      title: 'Wäsche waschen', dueDate: '2026-12-06', tz: 'Europe/Berlin',
      recurrence: rule({ freq: 'weekly', weekdays: [7] }),
      subtasks: { a: { id: 'a', title: 'Waschen', done: true, order: 0 } },
    });
    const res = completeTask(t, new Set([t.id]), 0, '2026-12-08');
    expect(res.update.status).toBe('done');
    expect(res.next?.dueDate).toBe('2026-12-13');
    expect(res.next?.id).toBe(`${t.id}_2026-12-13`);
    expect(res.next?.subtasks.a.done).toBe(false);
    // existiert die Folgeaufgabe bereits (z. B. vom anderen Gerät), wird keine weitere erzeugt
    const again = completeTask(t, new Set([t.id, res.next!.id]), 0, '2026-12-08');
    expect(again.next).toBeNull();
  });
});

describe('Erinnerungen & Zeitzonen', () => {
  it('Sommer- und Winterzeit in Europe/Berlin', () => {
    // Winterzeit: 09:00 MEZ = 08:00 UTC
    expect(new Date(zonedInstant('2026-12-08', '09:00', 'Europe/Berlin')).toISOString()).toBe('2026-12-08T08:00:00.000Z');
    // Sommerzeit: 09:00 MESZ = 07:00 UTC
    expect(new Date(zonedInstant('2026-07-08', '09:00', 'Europe/Berlin')).toISOString()).toBe('2026-07-08T07:00:00.000Z');
    // Tag der Zeitumstellung (29.03.2026)
    expect(new Date(zonedInstant('2026-03-29', '09:00', 'Europe/Berlin')).toISOString()).toBe('2026-03-29T07:00:00.000Z');
    expect(instantToZoned(Date.UTC(2026, 9, 25, 8, 0), 'Europe/Berlin')).toEqual({ date: '2026-10-25', time: '09:00' });
  });

  it('Regeltypen', () => {
    const base = { dueDate: '2026-12-10', dueTime: '18:00', tz: 'Europe/Berlin' };
    const iso = (r: any) => new Date(computeReminderAt({ ...base, reminder: r })!).toISOString();
    expect(iso({ type: 'day', daysBefore: 0, time: '09:00' })).toBe('2026-12-10T08:00:00.000Z');
    expect(iso({ type: 'day', daysBefore: 1, time: '09:00' })).toBe('2026-12-09T08:00:00.000Z');
    expect(iso({ type: 'before', minutes: 60 })).toBe('2026-12-10T16:00:00.000Z');
    expect(iso({ type: 'custom', date: '2026-12-01', time: '12:30' })).toBe('2026-12-01T11:30:00.000Z');
    expect(computeReminderAt({ ...base, dueTime: null, reminder: { type: 'before', minutes: 60 } })).toBeNull();
  });
});

describe('Suche', () => {
  it('findet Titel, Beschreibung, Kategorie und Unteraufgaben; Umlaute egal', () => {
    const cats = new Map([['h', { id: 'h', name: 'Haushalt', color: 'teal' as const, icon: 'home', order: 0, createdAt: 0 }]]);
    const t = createTask({
      title: 'Wohnung aufräumen', notes: 'vor dem Besuch', categoryId: 'h',
      subtasks: { s: { id: 's', title: 'Müll rausbringen', done: false, order: 0 } },
    });
    expect(matchesSearch(t, 'aufraumen', cats)).toBe(true);
    expect(matchesSearch(t, 'besuch', cats)).toBe(true);
    expect(matchesSearch(t, 'haushalt', cats)).toBe(true);
    expect(matchesSearch(t, 'MÜLL wohnung', cats)).toBe(true);
    expect(matchesSearch(t, 'einkaufen', cats)).toBe(false);
  });
});
