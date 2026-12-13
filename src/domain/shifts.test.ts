import { describe, expect, it } from 'vitest';
import { diffWeeks, isoWeek, shiftMinutes, summarize, weekId } from './shifts';

describe('Dienstplan-Grundlagen', () => {
  it('ISO-Kalenderwochen inkl. Jahreswechsel', () => {
    expect(weekId('2026-12-14')).toBe('2026-W51');
    expect(weekId('2026-12-20')).toBe('2026-W51');
    expect(isoWeek('2027-01-01')).toEqual({ year: 2026, week: 53 });
    expect(weekId('2025-12-29')).toBe('2026-W01');
  });
  it('Stunden, auch über Mitternacht', () => {
    expect(shiftMinutes({ kind: 'work', start: '14:30', end: '23:00', label: null, note: null })).toBe(510);
    expect(shiftMinutes({ kind: 'work', start: '22:00', end: '06:00', label: null, note: null })).toBe(480);
    const s = summarize({
      days: {
        '2026-12-14': { kind: 'work', start: '14:30', end: '23:00', label: null, note: null },
        '2026-12-15': { kind: 'off', start: null, end: null, label: null, note: null },
      },
    });
    expect(s).toEqual({ workDays: 1, offDays: 1, otherDays: 0, minutes: 510 });
  });
  it('Änderungen zwischen altem und neuem Plan', () => {
    const work = { kind: 'work' as const, start: '09:00', end: '17:30', label: null, note: null };
    expect(diffWeeks({ a: work, b: work }, { a: work, b: { ...work, end: '18:00' }, c: work })).toEqual(['b', 'c']);
  });
});
