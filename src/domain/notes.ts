/** Freie Notiz – ohne Datum, ohne Kalender- oder Google-Bezug */
export interface Note {
  id: string;
  title: string;
  body: string;
  pinned: boolean;
  createdAt: number;
  updatedAt: number;
}

export const NOTE_TITLE_MAX = 200;
export const NOTE_BODY_MAX = 20000;

export const isEmptyNote = (n: Pick<Note, 'title' | 'body'>) => !n.title.trim() && !n.body.trim();

/** Angezeigter Titel: eigener Titel, sonst die erste Textzeile */
export function noteHeading(n: Pick<Note, 'title' | 'body'>): string {
  if (n.title.trim()) return n.title.trim();
  const first = n.body.split('\n').find((l) => l.trim());
  return first ? first.trim().slice(0, 80) : 'Leere Notiz';
}

/** Vorschautext unter der Überschrift (ohne die als Überschrift verwendete erste Zeile) */
export function notePreview(n: Pick<Note, 'title' | 'body'>, max = 220): string {
  let lines = n.body.split('\n').map((l) => l.trim()).filter(Boolean);
  if (!n.title.trim()) lines = lines.slice(1);
  const text = lines.join(' · ');
  return text.length > max ? text.slice(0, max - 1) + '…' : text;
}

const fold = (s: string) => s.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/ß/g, 'ss');

/** Suche: alle Wörter müssen in Titel oder Text vorkommen (ohne Groß-/Kleinschreibung und Akzente) */
export function matchesNote(n: Pick<Note, 'title' | 'body'>, query: string): boolean {
  const words = fold(query).split(/\s+/).filter(Boolean);
  if (!words.length) return true;
  const hay = fold(`${n.title}\n${n.body}`);
  return words.every((w) => hay.includes(w));
}

/** Angeheftete zuerst, dann zuletzt geänderte zuerst */
export function sortNotes(list: Note[]): Note[] {
  return [...list].sort((a, b) => Number(b.pinned) - Number(a.pinned) || b.updatedAt - a.updatedAt);
}
