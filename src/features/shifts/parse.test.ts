import { describe, expect, it } from 'vitest';
import fixture from './fixtures/plan-beispiel.json';
import { mergeResults, parseCell, parsePerson, parseSchedule, type OcrWord } from './parse';

// Anonymisierte Erkennungsergebnisse eines echten Dienstplans (zwei Leseversuche)
const A = fixture.psm6 as OcrWord[];
const B = fixture.psm4 as OcrWord[];
const TODAY = '2026-12-13';
const ME = parsePerson('73 – BERGER Jonas')!;
const summary = (r: ReturnType<typeof parseSchedule>, i = 0) =>
  r.matches[i].days.map((d) => (d.day ? (d.day.kind === 'work' ? `${d.day.start}-${d.day.end}` : d.day.kind === 'off' ? 'frei' : `?${d.day.label}`) : 'leer'));

describe('Dienstplan-Erkennung', () => {
  it('Personenangabe zerlegen', () => {
    expect(parsePerson('73 – MUSTERMANN Max')).toEqual({ number: '73', lastName: 'MUSTERMANN', firstName: 'Max' });
    expect(parsePerson('MEIER Laura')).toEqual({ number: null, lastName: 'MEIER', firstName: 'Laura' });
  });

  it('erkennt Woche, Datum und nur die eigene Zeile', () => {
    for (const words of [A, B]) {
      const r = parseSchedule(words, ME, TODAY);
      expect(r.weekStart).toBe('2026-12-14');
      expect(r.columnsFound).toBe(7);
      expect(r.matches).toHaveLength(1);
      expect(r.matches[0].days.map((d) => d.date)).toEqual(['2026-12-14', '2026-12-15', '2026-12-16', '2026-12-17', '2026-12-18', '2026-12-19', '2026-12-20']);
      expect(summary(r)).toEqual(['14:30-23:00', '14:30-23:00', 'frei', 'frei', '14:30-23:00', '14:30-23:00', '14:30-23:00']);
    }
  });

  it('andere Zeilen werden korrekt abgegrenzt (Zeile mit zweizeiligem Sondereintrag)', () => {
    const r = parseSchedule(A, parsePerson('KOCH Petra')!, TODAY);
    // „EZ FT Tg“ (Ersatz-Feiertag, darunter Stundengutschrift) = frei
    expect(summary(r)).toEqual(['09:30-18:00', 'frei', 'frei', '09:30-18:00', '09:30-18:00', '09:30-18:00', 'frei']);
    expect(r.matches[0].days[6].day?.label).toBe('Ersatz-Feiertag');
    const merged = mergeResults(r, parseSchedule(B, parsePerson('KOCH Petra')!, TODAY));
    // im zweiten Leseversuch fehlt das Feld → Wert bleibt, aber zur Kontrolle markiert
    expect(merged.matches[0].days[6].day).toMatchObject({ kind: 'off', label: 'Ersatz-Feiertag' });
    expect(merged.matches[0].days[6].issues.join()).toMatch(/Nur in einem von zwei/);
  });

  it('Reste der Trennlinie unter der Zeile („De“, „AA“, „1“) werden ignoriert', () => {
    const name = A.find((w) => w.text === 'BERGER')!;
    const row = A.filter((w) => /\d\d:\d\d|R\.T/.test(w.text) && Math.abs(w.y0 - name.y0) < 20);
    // flache Pseudo-Wörter auf Höhe der Linie, wie sie Tesseract bei echten Screenshots liefert
    const y = name.y1 + (name.y1 - name.y0) * 2;
    const residue: OcrWord[] = row.map((w, i) => ({ text: ['De', 'A', 'AA', '1', 'H'][i % 5], conf: 30, x0: w.x0, x1: w.x1, y0: y, y1: y + 2 }));
    const r = parseSchedule([...A, ...residue], ME, TODAY);
    expect(summary(r)).toEqual(['14:30-23:00', '14:30-23:00', 'frei', 'frei', '14:30-23:00', '14:30-23:00', '14:30-23:00']);
    expect(r.matches[0].days.flatMap((d) => d.issues)).toEqual([]);
  });

  it('beide Leseversuche zusammengeführt → keine Rückfragen bei klarem Plan', () => {
    const m = mergeResults(parseSchedule(A, ME, TODAY), parseSchedule(B, ME, TODAY));
    expect(m.matches[0].days.flatMap((d) => d.issues)).toEqual([]);
    expect(m.issues).toEqual([]);
  });

  it('Name doppelt vorhanden → Hinweis, mehrere Treffer zur Auswahl', () => {
    const dup = A.map((w) => (w.text === 'HOFMANN' ? { ...w, text: 'BERGER' } : w.text === 'Paul' ? { ...w, text: 'Jonas' } : w));
    const r = parseSchedule(dup, ME, TODAY);
    expect(r.matches).toHaveLength(2);
    expect(r.issues.join()).toMatch(/2-mal gefunden/);
  });

  it('ähnlicher Name (z. B. BERGEN statt BERGER) wird nie stillschweigend übernommen', () => {
    const near = A.map((w) => (w.text === 'BERGER' ? { ...w, text: 'BERGEN' } : w));
    const r = parseSchedule(near, ME, TODAY);
    expect(r.matches).toHaveLength(1);
    expect(r.matches[0].exact).toBe(false);
    expect(r.issues.join()).toMatch(/nur ungefähr erkannt/);
  });

  it('andere Personalnummer vor dem Namen → nicht übernommen', () => {
    const i = A.findIndex((w) => w.text === 'BERGER');
    const b = A[i];
    const withNum = [...A.slice(0, i), { text: '74', conf: 95, x0: b.x0 - 80, y0: b.y0, x1: b.x0 - 20, y1: b.y1 }, ...A.slice(i)];
    expect(parseSchedule(withNum, ME, TODAY).matches).toHaveLength(0);
    const withRight = [...A.slice(0, i), { text: '73', conf: 95, x0: b.x0 - 80, y0: b.y0, x1: b.x0 - 20, y1: b.y1 }, ...A.slice(i)];
    expect(parseSchedule(withRight, ME, TODAY).matches[0].text).toBe('73 – BERGER Jonas');
  });

  it('Person fehlt → Hinweis, keine Zeiten', () => {
    const r = parseSchedule(A, parsePerson('NIEMAND Max')!, TODAY);
    expect(r.matches).toHaveLength(0);
    expect(r.issues.join()).toMatch(/nicht gefunden/);
  });

  it('Kopfzeile fehlt → Woche muss gewählt werden, nichts wird erfunden', () => {
    const noHead = A.filter((w) => !/^(Mo|Di|Mi|Do|Fr|Sa|So)$/.test(w.text));
    const r = parseSchedule(noHead, ME, TODAY);
    expect(r.weekStart).toBeNull();
    expect(r.matches[0].days).toEqual([]);
    expect(r.issues.join()).toMatch(/Kopfzeile/);
  });

  it('einzelne Spalte unlesbar → wird ergänzt und markiert, Zelle ohne Inhalt bleibt leer', () => {
    const y = A.find((w) => w.text === 'BERGER')!.y0;
    const broken = A.filter((w) => !(w.text === 'Mi' || (w.text === '16.12')) && !(w.y0 > y - 30 && w.y0 < y + 40 && w.x0 > 1950 && w.x0 < 2180));
    const r = parseSchedule(broken, ME, TODAY);
    expect(r.columnsFound).toBe(6);
    const fri = r.matches[0].days[4];
    expect(fri.day).toBeNull();
    expect(fri.issues.join()).toMatch(/Feld ist leer/);
    expect(r.matches[0].days[2].issues.join()).toMatch(/ohne erkannte Überschrift/);
  });

  it('schlecht lesbare Wörter werden markiert', () => {
    const low = A.map((w) => (w.text === '23:00' && w.x0 > 2400 && w.y0 > 590 && w.y0 < 640 ? { ...w, conf: 30 } : w));
    const r = parseSchedule(low, ME, TODAY);
    expect(r.matches[0].days[6].issues.join()).toMatch(/Schlecht lesbar/);
  });

  it('Kopfzeile mit zusammengeklebten oder verlesenen Tagen', () => {
    const glued = A.map((w) => (w.text === 'Mo' ? { ...w, text: 'MOo14.12', x1: w.x1 + 120 } : w)).filter((w) => w.text !== '14.12');
    const r = parseSchedule(glued, ME, TODAY);
    expect(r.columnsFound).toBe(7);
    expect(summary(r)[0]).toBe('14:30-23:00');
  });

  it('Zellinhalte', () => {
    expect(parseCell('14:30 - 23:00').day).toMatchObject({ kind: 'work', start: '14:30', end: '23:00' });
    expect(parseCell('O7:0O-15:30').day).toMatchObject({ kind: 'work', start: '07:00', end: '15:30' });
    expect(parseCell('22:00 - 06:00').day).toMatchObject({ kind: 'work', start: '22:00', end: '06:00' });
    expect(parseCell('WOo.R.T.').day).toMatchObject({ kind: 'off', label: 'Wo.R.T.' });
    expect(parseCell('Wo.RT.').day?.kind).toBe('off');
    expect(parseCell('').day).toBeNull();
    expect(parseCell('27:30 - 23:00').day).toBeNull();
    expect(parseCell('14:30 -').day).toBeNull();
    for (const v of ['EZ FT Tg 08:00', 'EZFTTg', 'EZFTTQ', 'EZ FT Tg', 'EZFTTg 08:00 nn']) expect(parseCell(v).day).toMatchObject({ kind: 'off', label: 'Ersatz-Feiertag' });
    expect(parseCell('Schulung').issues.join()).toMatch(/Unbekannter Eintrag/);
  });
});

// Weitere echte Pläne (anonymisiert): PDF-Format „Mitarbeitereinsatzplan“ mit Personalnummer über dem Namen,
// Plan-/Ist-Unterzeilen und Pausenminuten neben den Zeiten, ein schräges Handyfoto und die Online-Ansicht
import plaene from './fixtures/plaene-2026.json';

describe('Dienstplan-Erkennung – echte Pläne', () => {
  const ME2 = parsePerson('MUSTERMANN Max')!;
  const P = plaene as Record<string, { name: string; words: OcrWord[] }[]>;
  const read = (key: string) => {
    const score = (r: ReturnType<typeof parseSchedule>) => (r.matches.length ? 10 : 0) + r.columnsFound;
    const rs = P[key].map((p) => parseSchedule(p.words, ME2, TODAY)).sort((a, b) => score(b) - score(a));
    return mergeResults(rs[0], rs[1] ?? null);
  };
  const flagged = (r: ReturnType<typeof parseSchedule>) => r.matches[0].days.map((d) => d.issues.length > 0);
  const A = '14:30-23:00', B = '13:00-21:30', C = '09:00-17:30', D = '06:30-15:00';

  it('PDF-Screenshot KW 49: leeres Feld als „leer“ markiert, Pausenminuten ignoriert', () => {
    const r = read('kw49pdf');
    expect(r.weekStart).toBe('2026-11-30');
    expect(summary(r)).toEqual(['leer', '13:30-22:00', C, C, 'frei', 'frei', A]);
    expect(flagged(r)).toEqual([true, false, false, false, false, false, false]);
    expect(r.matches[0].days[0].issues.join()).toMatch(/Feld ist leer/);
  });

  it('PDF KW 43: ZA (Zeitausgleich) und EZ FT Tg als frei, letzte Zeile ohne Fußtext', () => {
    const r = read('kw43pdf');
    expect(summary(r)).toEqual([D, 'frei', 'frei', D, C, 'frei', 'frei']);
    expect(r.matches[0].days.map((d) => d.day?.label ?? null)).toEqual([null, 'Wo.R.T.', 'Wo.R.T.', null, null, 'Zeitausgleich', 'Ersatz-Feiertag']);
    expect(flagged(r).some(Boolean)).toBe(false);
  });

  it('PDF KW 44: U.T. (Urlaub) als frei', () => {
    const r = read('kw44pdf');
    expect(summary(r)).toEqual([C, C, B, 'frei', 'frei', 'frei', 'leer']);
    expect(r.matches[0].days[4].day?.label).toBe('Urlaub');
    expect(flagged(r)).toEqual([false, false, false, false, false, false, true]);
  });

  it('schräges Handyfoto KW 41: Name nur im dritten Leseversuch, Werte stimmen', () => {
    expect(P.kw41foto).toHaveLength(3);
    const r = read('kw41foto');
    expect(r.weekStart).toBe('2026-10-05');
    expect(summary(r)).toEqual(['frei', B, B, 'frei', B, B, B]);
  });

  it('Online-Ansicht KW 50 (echter Screenshot mit Linienresten): alles ohne Rückfrage', () => {
    const r = read('kw50online');
    expect(summary(r)).toEqual([A, A, A, A, 'frei', 'frei', A]);
    expect(flagged(r).some(Boolean)).toBe(false);
    expect(r.issues).toEqual([]);
  });

  it('Kürzel und Pausenminuten in einzelnen Feldern', () => {
    expect(parseCell('13:00 - 21:30 30').issues).toEqual([]);
    expect(parseCell('U.T.').day).toMatchObject({ kind: 'off', label: 'Urlaub' });
    expect(parseCell('ZA').day).toMatchObject({ kind: 'off', label: 'Zeitausgleich' });
    expect(parseCell('ERZ Tg').day).toMatchObject({ kind: 'off', label: 'Ersatzruhetag' });
    expect(parseCell('Urlaubsantrag').day?.kind).toBe('other');
    // „1“ als „4“ gelesen: Vorschlag, aber immer zur Prüfung markiert
    const fx = parseCell('43:00-21:30');
    expect(fx.day).toMatchObject({ kind: 'work', start: '13:00', end: '21:30' });
    expect(fx.issues.join()).toMatch(/vermutlich 13:00/);
    expect(parseCell('').issues.join()).toMatch(/Feld ist leer/);
  });
});
