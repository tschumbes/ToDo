import { describe, expect, it } from 'vitest';
import { createTask } from '../../domain/tasks';
import { desiredHash, eventIdFor, taskToEvent } from './mapping';

const URL = 'https://example.org/ToDo/';

describe('Google-Kalender-Termine', () => {
  it('Termin-ID nur aus erlaubten Zeichen (0-9, a-v) und stabil', () => {
    const id = eventIdFor('abc_2026-12-13');
    expect(id).toMatch(/^[0-9a-v]{5,1024}$/);
    expect(eventIdFor('abc_2026-12-13')).toBe(id);
  });

  it('mit Uhrzeit: 30-Minuten-Termin, Erinnerung 1 Stunde vorher', () => {
    const t = createTask({ title: 'Zahnarzt', dueDate: '2026-12-10', dueTime: '18:00', tz: 'Europe/Berlin', reminder: { type: 'before', minutes: 60 } });
    const ev = taskToEvent(t, URL)!;
    expect(ev.start).toEqual({ dateTime: '2026-12-10T18:00:00', timeZone: 'Europe/Berlin' });
    expect(ev.end).toEqual({ dateTime: '2026-12-10T18:30:00', timeZone: 'Europe/Berlin' });
    expect(ev.reminders.overrides).toEqual([{ method: 'popup', minutes: 60 }]);
  });

  it('ganztägig mit Erinnerung am Vortag 09:00 (900 Minuten vor Mitternacht)', () => {
    const t = createTask({ title: 'Müll', dueDate: '2026-12-10', tz: 'Europe/Berlin', reminder: { type: 'day', daysBefore: 1, time: '09:00' } });
    const ev = taskToEvent(t, URL)!;
    expect(ev.start).toEqual({ date: '2026-12-10' });
    expect(ev.end).toEqual({ date: '2026-12-11' });
    expect(ev.reminders.overrides).toEqual([{ method: 'popup', minutes: 900 }]);
  });

  it('ganztägig mit Erinnerung am selben Tag 09:00 → kurzer Termin um 09:00', () => {
    const t = createTask({ title: 'Wäsche', dueDate: '2026-12-13', tz: 'Europe/Berlin', reminder: { type: 'day', daysBefore: 0, time: '09:00' } });
    const ev = taskToEvent(t, URL)!;
    expect(ev.start.dateTime).toBe('2026-12-13T08:00:00.000Z');
    expect(ev.reminders.overrides).toEqual([{ method: 'popup', minutes: 0 }]);
  });

  it('erledigt: Haken im Titel, keine Erinnerung; ohne Datum/gelöscht: kein Termin', () => {
    const t = createTask({ title: 'Steuer', dueDate: '2026-12-10', reminder: { type: 'day', daysBefore: 0, time: '09:00' } });
    const done = taskToEvent({ ...t, status: 'done' }, URL)!;
    expect(done.summary).toBe('✓ Steuer');
    expect(done.reminders.overrides).toEqual([]);
    expect(taskToEvent({ ...t, dueDate: null }, URL)).toBeNull();
    expect(taskToEvent({ ...t, deletedAt: 1 }, URL)).toBeNull();
  });

  it('Prüfsumme ändert sich bei Änderungen und bei anderem Kalender', () => {
    const t = createTask({ title: 'A', dueDate: '2026-12-10' });
    const h = desiredHash(t, 'cal1', URL);
    expect(desiredHash(t, 'cal1', URL)).toBe(h);
    expect(desiredHash({ ...t, title: 'B' }, 'cal1', URL)).not.toBe(h);
    expect(desiredHash(t, 'cal2', URL)).not.toBe(h);
  });

  it('Farbe nach Wichtigkeit, erledigt grau', () => {
    const base = { title: 'X', dueDate: '2026-12-10', tz: 'Europe/Berlin' };
    expect(taskToEvent(createTask({ ...base, priority: 'high' }), URL)!.colorId).toBe('11');
    expect(taskToEvent(createTask({ ...base, priority: 'medium' }), URL)!.colorId).toBe('6');
    expect(taskToEvent(createTask({ ...base, priority: 'low' }), URL)!.colorId).toBe('7');
    expect(taskToEvent({ ...createTask({ ...base, priority: 'high' }), status: 'done', completedAt: 1 }, URL)!.colorId).toBe('8');
  });
});

import { shiftToEvent } from './mapping';

describe('Dienstplan → Google Kalender', () => {
  const URL2 = 'https://example.org/ToDo/';
  it('Arbeit als Termin mit Uhrzeit, blau, ohne Benachrichtigung', () => {
    const ev = shiftToEvent('2026-12-14', { kind: 'work', start: '14:30', end: '23:00', label: null, note: null }, 'Europe/Berlin', URL2)!;
    expect(ev.summary).toBe('Arbeit');
    expect(ev.start).toEqual({ dateTime: '2026-12-14T14:30:00', timeZone: 'Europe/Berlin' });
    expect(ev.end).toEqual({ dateTime: '2026-12-14T23:00:00', timeZone: 'Europe/Berlin' });
    expect(ev.colorId).toBe('9');
    expect(ev.reminders.overrides).toEqual([]);
  });
  it('Nachtdienst endet am Folgetag', () => {
    const ev = shiftToEvent('2026-12-14', { kind: 'work', start: '22:00', end: '06:00', label: null, note: null }, 'Europe/Berlin', URL2)!;
    expect(ev.end.dateTime).toBe('2026-12-15T06:00:00');
  });
  it('Frei ganztägig, grün', () => {
    const ev = shiftToEvent('2026-12-16', { kind: 'off', start: null, end: null, label: 'Wo.R.T.', note: null }, 'Europe/Berlin', URL2)!;
    expect(ev).toMatchObject({ summary: 'Frei (Wo.R.T.)', start: { date: '2026-12-16' }, end: { date: '2026-12-17' }, colorId: '2', transparency: 'transparent' });
  });
});
