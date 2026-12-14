import { describe, expect, it } from 'vitest';
import { isEmptyNote, matchesNote, noteHeading, notePreview, sortNotes, type Note } from './notes';

const n = (p: Partial<Note>): Note => ({ id: 'x', title: '', body: '', pinned: false, createdAt: 0, updatedAt: 0, ...p });

describe('Notizen', () => {
  it('Überschrift und Vorschau', () => {
    expect(noteHeading(n({ title: 'Einkauf', body: 'Milch' }))).toBe('Einkauf');
    expect(noteHeading(n({ body: '\n  Ideen für Urlaub\nStrand' }))).toBe('Ideen für Urlaub');
    expect(notePreview(n({ body: 'Ideen für Urlaub\nStrand\n\nBerge' }))).toBe('Strand · Berge');
    expect(notePreview(n({ title: 'T', body: 'a\nb' }))).toBe('a · b');
    expect(noteHeading(n({}))).toBe('Leere Notiz');
    expect(isEmptyNote(n({ title: ' ', body: '\n' }))).toBe(true);
  });

  it('Suche ohne Groß-/Kleinschreibung, Umlaute und mit mehreren Wörtern', () => {
    const note = n({ title: 'Straße', body: 'Café am Markt, Öffnungszeiten' });
    expect(matchesNote(note, 'strasse')).toBe(true);
    expect(matchesNote(note, 'cafe markt')).toBe(true);
    expect(matchesNote(note, 'öffnung')).toBe(true);
    expect(matchesNote(note, 'cafe bahnhof')).toBe(false);
    expect(matchesNote(note, '  ')).toBe(true);
  });

  it('Sortierung: angeheftet, dann neueste', () => {
    const list = sortNotes([n({ id: 'a', updatedAt: 3 }), n({ id: 'b', updatedAt: 1, pinned: true }), n({ id: 'c', updatedAt: 5 })]);
    expect(list.map((x) => x.id)).toEqual(['b', 'c', 'a']);
  });
});
