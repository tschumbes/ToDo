/**
 * Auswertung der Texterkennung eines Dienstplans (Tabelle: Zeilen = Mitarbeitende, Spalten = Wochentage).
 * Reine Funktionen ohne Browser-Abhängigkeit → mit Tests abgesichert.
 *
 * Grundsätze:
 *  - Es wird NUR die Zeile der gesuchten Person ausgewertet (Name + optional Personalnummer).
 *  - Was nicht sicher erkannt ist, wird als Problem gemeldet – es werden nie Zeiten erfunden.
 */
import { addDays, diffDays, isoWeekday, startOfWeek, todayISO } from '../../domain/dates';
import type { ShiftDay } from '../../domain/shifts';

export interface OcrWord {
  text: string;
  conf: number;
  x0: number;
  y0: number;
  x1: number;
  y1: number;
}

export interface PersonQuery {
  number: string | null;
  lastName: string;
  firstName: string;
}

export interface ParsedDay {
  date: string;
  /** null = nicht (sicher) erkannt → muss vom Benutzer ergänzt werden */
  day: ShiftDay | null;
  raw: string;
  issues: string[];
}

export interface RowMatch {
  /** Erkannter Name, wie gelesen */
  text: string;
  exact: boolean;
  y: number;
  days: ParsedDay[];
  issues: string[];
}

export interface ParseResult {
  weekStart: string | null;
  /** Spalten mit erkanntem Datum (0–7) */
  columnsFound: number;
  matches: RowMatch[];
  issues: string[];
}

const DOW: Record<string, number> = { mo: 1, di: 2, mi: 3, do: 4, fr: 5, sa: 6, so: 7 };
const LOW_CONF = 60;

const cx = (w: OcrWord) => (w.x0 + w.x1) / 2;
const cy = (w: OcrWord) => (w.y0 + w.y1) / 2;
const h = (w: OcrWord) => w.y1 - w.y0;
const median = (a: number[]) => {
  if (!a.length) return 0;
  const s = [...a].sort((x, y) => x - y);
  return s[Math.floor(s.length / 2)];
};

export function levenshtein(a: string, b: string): number {
  const dp = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    let prev = dp[0];
    dp[0] = i;
    for (let j = 1; j <= b.length; j++) {
      const tmp = dp[j];
      dp[j] = Math.min(dp[j] + 1, dp[j - 1] + 1, prev + (a[i - 1] === b[j - 1] ? 0 : 1));
      prev = tmp;
    }
  }
  return dp[b.length];
}

const letters = (s: string) => s.toUpperCase().replace(/[^A-ZÄÖÜß]/g, '');

/** "73 – MUSTERMANN Max" → Personalnummer, Nachname, Vorname */
export function parsePerson(s: string): PersonQuery | null {
  const m = s.trim().match(/^(?:(\d+)\s*[-–—:]?\s*)?([^\s,]+)[\s,]+(.+)$/);
  if (!m) return null;
  return { number: m[1] ?? null, lastName: m[2], firstName: m[3].trim() };
}

// ---------- Kopfzeile (Wochentage + Datum) ----------

interface Column {
  date: string;
  center: number;
  inferred: boolean;
}

function inferYear(day: number, month: number, today: string): string | null {
  const y = Number(today.slice(0, 4));
  let best: string | null = null;
  for (const year of [y - 1, y, y + 1]) {
    const iso = `${year}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
    if (Number(iso.slice(8)) !== day || month < 1 || month > 12 || day < 1 || day > 31) continue;
    const d = new Date(Date.UTC(year, month - 1, day));
    if (d.getUTCMonth() !== month - 1) continue;
    if (!best || Math.abs(diffDays(today, iso)) < Math.abs(diffDays(today, best))) best = iso;
  }
  return best;
}

function parseDateToken(s: string): { day: number; month: number; year: number | null } | null {
  const m = s.replace(/[oO]/g, '0').match(/^(\d{1,2})[.,](\d{1,2})[.,]?(\d{2,4})?$/);
  if (!m) return null;
  const year = m[3] ? Number(m[3].length === 2 ? `20${m[3]}` : m[3]) : null;
  return { day: Number(m[1]), month: Number(m[2]), year };
}

function findColumns(words: OcrWord[], today: string, issues: string[]): Column[] | null {
  type Head = { dow: number; date: { day: number; month: number; year: number | null } | null; x0: number; x1: number; y: number; h: number };
  const heads: Head[] = [];
  words.forEach((w, i) => {
    // „Mo“, „Mo.“, „Mo14.12“, auch mit Lesefehlern wie „MOo14.12“ – aber nicht „Monat“
    const m = w.text.trim().match(/^([A-Za-z]{2})[^0-9A-Za-z]?[oO]?(\d{1,2}[.,]\d{1,2}[.,]?(?:\d{2,4})?)?[.,:]?$/);
    if (!m || !(m[1].toLowerCase() in DOW)) return;
    const dow = DOW[m[1].toLowerCase()];
    let date = m[2] ? parseDateToken(m[2]) : null;
    let x1 = w.x1;
    if (!date) {
      const next = words[i + 1];
      if (next && Math.abs(cy(next) - cy(w)) < h(w) && next.x0 - w.x1 < 3 * h(w)) {
        date = parseDateToken(next.text.trim());
        if (date) x1 = next.x1;
      }
    }
    if (!date) return;
    heads.push({ dow, date, x0: w.x0, x1, y: cy(w), h: h(w) });
  });
  if (heads.length < 3) return null;

  // größte Gruppe auf derselben Zeile
  let best: Head[] = [];
  for (const a of heads) {
    const group = heads.filter((b) => Math.abs(b.y - a.y) < a.h);
    if (group.length > best.length) best = group;
  }
  if (best.length < 3) return null;
  best.sort((a, b) => a.x0 - b.x0);

  // Datum je Spaltenkopf; nur Köpfe, deren Wochentag zum Datum passt, zählen
  const cands: Column[] = [];
  let rejected = 0;
  for (const hd of best) {
    const d = hd.date!;
    let iso = d.year ? `${d.year}-${String(d.month).padStart(2, '0')}-${String(d.day).padStart(2, '0')}` : inferYear(d.day, d.month, today);
    if (iso && (Number.isNaN(Date.parse(iso)) || new Date(iso + 'T00:00:00Z').getUTCDate() !== d.day)) iso = null;
    if (!iso || isoWeekday(iso) !== hd.dow) {
      rejected++;
      continue;
    }
    cands.push({ date: iso, center: (hd.x0 + hd.x1) / 2, inferred: false });
  }
  // größte Gruppe derselben Woche, von links nach rechts aufsteigend
  const byWeek = new Map<string, Column[]>();
  for (const c of cands) byWeek.set(startOfWeek(c.date), [...(byWeek.get(startOfWeek(c.date)) ?? []), c]);
  const cols = [...byWeek.values()].sort((a, b) => b.length - a.length)[0] ?? [];
  rejected += cands.length - cols.length;
  if (cols.length < 3) {
    issues.push('Die Datumsspalten sind nicht eindeutig lesbar.');
    return null;
  }
  const first = cols[0];
  const step = median(cols.slice(1).map((c, i) => (c.center - cols[i].center) / Math.max(1, diffDays(cols[i].date, c.date))));
  if (!(step > 0) || cols.some((c, i) => i > 0 && diffDays(cols[i - 1].date, c.date) <= 0)) {
    issues.push('Die Datumsspalten sind nicht eindeutig lesbar.');
    return null;
  }
  if (rejected) issues.push(`${rejected} Spaltenkopf/-köpfe unleserlich (Datum passt nicht zum Wochentag) – betroffene Tage bitte prüfen.`);
  // Fehlende Spalten der Woche anhand des Abstands ergänzen
  const monday = startOfWeek(first.date);
  const out: Column[] = [];
  for (let i = 0; i < 7; i++) {
    const date = addDays(monday, i);
    const found = cols.find((c) => c.date === date);
    if (found) out.push(found);
    else {
      const center = first.center + diffDays(first.date, date) * step;
      out.push({ date, center, inferred: true });
    }
  }
  if (out.some((c) => c.inferred)) issues.push('Nicht alle Wochentage wurden in der Kopfzeile erkannt – betroffene Tage bitte besonders prüfen.');
  return out;
}

// ---------- Zelleninhalt ----------

export const EMPTY_CELL = 'Feld ist leer – bitte bestätigen, dass an diesem Tag nichts eingetragen ist.';

/**
 * Kürzel für freie Tage im Dienstplan. Lange Kürzel dürfen um einen Buchstaben falsch gelesen sein,
 * kurze (U.T., ZA) müssen als eigenes Wort genau stimmen.
 * Die Stunden unter „EZ FT Tg“ (z. B. „08:00“) sind nur eine Gutschrift.
 */
const OFF_CODES: { code: string; label: string; short?: boolean }[] = [
  { code: 'wort', label: 'Wo.R.T.' },
  { code: 'ezfttg', label: 'Ersatz-Feiertag' },
  { code: 'erztg', label: 'Ersatzruhetag' },
  { code: 'ut', label: 'Urlaub', short: true },
  { code: 'za', label: 'Zeitausgleich', short: true },
];
export const OFF_LABELS = new Set(OFF_CODES.map((c) => c.label));

function findCode(text: string): { label: string; rest: string } | null {
  const noTimes = text.replace(/\d{1,2}\s*[:.]\s*\d{2}/g, ' ').toLowerCase().replace(/[0o](?=[a-z.]*r)/g, 'o');
  const letters = noTimes.replace(/[^a-z]/g, '');
  for (const c of OFF_CODES) {
    if (c.short) {
      const tokens = noTimes.split(/\s+/).map((x) => x.replace(/[^a-z]/g, ''));
      const i = tokens.indexOf(c.code);
      if (i >= 0) return { label: c.label, rest: tokens.filter((_, j) => j !== i).join('') };
      continue;
    }
    for (let i = 0; i + c.code.length - 1 <= letters.length; i++) {
      for (const len of [c.code.length, c.code.length - 1, c.code.length + 1]) {
        const part = letters.slice(i, i + len);
        if (part[0] === c.code[0] && levenshtein(part, c.code) <= 1) return { label: c.label, rest: letters.slice(0, i) + letters.slice(i + len) };
      }
    }
  }
  return null;
}

export function parseCell(text: string): { day: ShiftDay | null; issues: string[] } {
  const raw = text.replace(/[|[\]{}]/g, ' ').replace(/\s+/g, ' ').trim();
  if (!raw) return { day: null, issues: [EMPTY_CELL] };
  // häufige Verwechslungen in Uhrzeiten
  const t = raw.replace(/(?<=\d)[oO]|[oO](?=\d)/g, '0').replace(/(?<=\d)[lI]|[lI](?=\d)/g, '1').replace(/;/g, ':');
  const times = [...t.matchAll(/(\d{1,2})\s*[:.,]\s*(\d{2})\s*[-–—~]+\s*(\d{1,2})\s*[:.,]\s*(\d{2})/g)];
  if (times.length > 1) return { day: null, issues: [`Mehrere Zeiten in einem Feld („${raw}“) – bitte eintragen.`] };
  if (times.length === 1) {
    let [, h1, m1, h2, m2] = times[0].map(Number) as unknown as number[];
    const issues: string[] = [];
    // „1“ wird in fetter Schrift oft als „4“ gelesen (43:00 statt 13:00): als Vorschlag übernehmen, aber prüfen lassen
    const fix = (hh: number) => (hh >= 40 && hh <= 49 ? hh - 30 : hh);
    if ((h1 > 23 && fix(h1) <= 23) || (h2 > 24 && fix(h2) <= 24)) {
      const was = times[0][0].trim();
      h1 = h1 > 23 ? fix(h1) : h1;
      h2 = h2 > 24 ? fix(h2) : h2;
      issues.push(`Gelesen „${was}“ – vermutlich ${String(h1).padStart(2, '0')}:${String(m1).padStart(2, '0')}–${String(h2).padStart(2, '0')}:${String(m2).padStart(2, '0')}, bitte prüfen.`);
    }
    if (h1 > 23 || h2 > 24 || m1 > 59 || m2 > 59) return { day: null, issues: [`Ungültige Uhrzeit gelesen („${raw}“).`] };
    const p = (n: number) => String(n).padStart(2, '0');
    const start = `${p(h1)}:${p(m1)}`;
    const end = `${p(h2 === 24 ? 0 : h2)}:${p(m2)}`;
    // Reste von Tabellenlinien („OO“, „'“, „|“) und die Pausenminuten („30“) zählen nicht als zusätzlicher Text
    const rest = t
      .replace(times[0][0], ' ')
      .replace(/(^|\s)[^A-Za-zÄÖÜäöü\s]*\d{1,3}[^A-Za-zÄÖÜäöü\s]*(?=\s|$)/g, ' ')
      .replace(/[^A-Za-zÄÖÜäöü0-9]/g, '')
      .replace(/^[oO0Il1]{1,3}$/, '');
    if (rest) issues.push(`Zusätzlicher Text neben der Zeit: „${raw}“.`);
    if (start === end) issues.push('Beginn und Ende sind gleich.');
    return { day: { kind: 'work', start, end, label: null, note: rest ? raw : null }, issues };
  }
  const word = t.toLowerCase().replace(/[^a-zäöü0-9]/g, '');
  const code = findCode(t);
  if (code) {
    // kurze Rauschreste („nn“, „te“) ignorieren, echten Zusatztext prüfen lassen
    const issues = code.rest.length > 3 ? [`Zusätzlicher Text neben „${code.label}“: „${raw}“.`] : [];
    return { day: { kind: 'off', start: null, end: null, label: code.label, note: null }, issues };
  }
  if (/^frei$/.test(word)) return { day: { kind: 'off', start: null, end: null, label: null, note: null }, issues: [] };
  if (/\d{1,2}[:.]\d{2}/.test(t) && !/[a-z]{2}/i.test(t)) return { day: null, issues: [`Unvollständige Zeit gelesen („${raw}“).`] };
  // Unbekanntes Kürzel (z. B. „Schulung“): als Sonderdienst vorschlagen, aber immer prüfen lassen
  return {
    day: { kind: 'other', start: null, end: null, label: raw.slice(0, 60), note: null },
    issues: [`Unbekannter Eintrag „${raw}“ – bitte festlegen, ob Arbeit, Frei oder Sonstiges.`],
  };
}

// ---------- Zeile der Person ----------

/** Reste von Tabellenlinien/Rauschen: unsicher gelesene Zeichenfolgen ohne echten Inhalt */
const isJunk = (w: OcrWord) => w.conf < 60 && /^[oO0'‚`´"“„.,:;_~—–|-]{1,4}$/.test(w.text.trim());

/**
 * Reste von Trennlinien: Tesseract liest dünne Linien gern als flache Pseudo-Wörter („De“, „AA“, „1“).
 * Echte Schrift ist ungefähr so hoch wie der Name; Bindestriche sind naturgemäß flach und bleiben erhalten.
 */
const isLineResidue = (w: OcrWord, textH: number) => h(w) < textH * 0.5 && !/^[-–—~]$/.test(w.text.trim());

/** Fast sicher falsch gelesene Wörter ohne Ziffern (z. B. „RER BEER“ aus grauer Schattierung auf Fotos) */
const isNoise = (w: OcrWord) => w.conf <= 15 && !/\d/.test(w.text) && !findCode(w.text);

const isNameWord = (w: OcrWord) => /^[A-ZÄÖÜ][A-ZÄÖÜß-]{2,}$/.test(w.text.replace(/[,.]$/, ''));

export function parseSchedule(words: OcrWord[], person: PersonQuery, today = todayISO()): ParseResult {
  const issues: string[] = [];
  const clean = words.filter((w) => w.text.trim() && w.x1 > w.x0 && w.y1 > w.y0);
  const cols = findColumns(clean, today, issues);
  const last = letters(person.lastName);
  const firstN = letters(person.firstName.split(/\s+/)[0]);

  // Namen suchen: Nachname + Vorname direkt dahinter in derselben Zeile
  const hits: { w: OcrWord; next: OcrWord; exact: boolean; text: string }[] = [];
  clean.forEach((w, i) => {
    const s = letters(w.text);
    if (s.length < 3) return;
    const dl = levenshtein(s, last);
    if (dl > 1) return;
    const next = clean.slice(i + 1, i + 4).find((n) => Math.abs(cy(n) - cy(w)) < h(w) * 0.8 && n.x0 > w.x1 && n.x0 - w.x1 < 4 * h(w));
    if (!next) return;
    const df = levenshtein(letters(next.text), firstN);
    if (df > 1) return;
    const exact = dl === 0 && df === 0 && w.conf >= LOW_CONF && next.conf >= LOW_CONF;
    let text = `${w.text} ${next.text}`;
    // Personalnummer direkt davor (falls vorhanden) muss passen
    const before = clean.slice(Math.max(0, i - 3), i).reverse().find((b) => Math.abs(cy(b) - cy(w)) < h(w) * 0.8 && b.x1 <= w.x0 + 2 && w.x0 - b.x1 < 4 * h(w));
    const num = before?.text.replace(/[^0-9]/g, '');
    if (num && before && /^\d+[-–—:]?$/.test(before.text.trim())) {
      text = `${num} – ${text}`;
      if (person.number && num !== person.number) return; // andere Personalnummer → andere Person
    }
    hits.push({ w, next, exact, text });
  });

  const exactHits = hits.filter((x) => x.exact);
  const chosen = exactHits.length ? exactHits : hits;
  if (!hits.length) issues.push(`„${person.lastName} ${person.firstName}“ wurde im Dienstplan nicht gefunden.`);
  if (exactHits.length > 1) issues.push(`„${person.lastName} ${person.firstName}“ wurde ${exactHits.length}-mal gefunden – bitte die richtige Zeile wählen.`);
  if (!exactHits.length && hits.length) issues.push('Der Name wurde nur ungefähr erkannt – bitte prüfen, ob es wirklich deine Zeile ist.');
  if (!cols) issues.push('Die Kopfzeile mit Wochentagen und Datum wurde nicht erkannt – bitte die Woche selbst wählen. Am zuverlässigsten funktionieren das PDF selbst oder ein Screenshot (Fotos vom Bildschirm sind oft zu unscharf).');

  // Zeilen der anderen Mitarbeitenden (Großbuchstaben-Nachnamen links) → Grenzen der eigenen Zeile
  const firstColLeft = cols ? cols[0].center - (cols[1].center - cols[0].center) / 2 : Infinity;
  // Zeilenanfang: Name oder – im PDF-Format – die Personalnummer direkt darüber (die Zeiten stehen auf ihrer Höhe)
  const rowTop = (name: OcrWord) => {
    const nh = h(name);
    const num = clean.find((w) => /^\d{1,5}$/.test(w.text.trim()) && Math.abs(w.x0 - name.x0) < 2 * nh && w.y1 <= name.y0 + nh * 0.3 && name.y0 - w.y1 < nh * 1.2);
    return num ? Math.min(num.y0, name.y0) : name.y0;
  };
  const matches: RowMatch[] = chosen.map((hit) => {
    const nameH = h(hit.w);
    const rowNames = clean
      .filter((w) => isNameWord(w) && Math.abs(w.x0 - hit.w.x0) < 3 * nameH && cx(w) < firstColLeft)
      .map(rowTop)
      .sort((a, b) => a - b);
    const uniqueRows = rowNames.filter((y, i) => i === 0 || y - rowNames[i - 1] > nameH);
    const rowH = median(uniqueRows.slice(1).map((y, i) => y - uniqueRows[i])) || nameH * 5;
    const myTop = rowTop(hit.w);
    const nextRow = uniqueRows.find((y) => y > hit.w.y1 + nameH * 0.5);
    const top = myTop - nameH * 0.7;
    let bottom = (nextRow ?? myTop + rowH) - nameH * 0.7;
    // PDF-Format mit „Plan“/„Ist“-Unterzeilen: nur die Plan-Zeile lesen (die gestrichelte Linie darunter erzeugt sonst Zeichensalat)
    const planLabel = clean.find((w) => /^p?[il1]?[aä]n$|^plan$|^pia$/i.test(w.text.trim()) && w.x1 < firstColLeft && cx(w) > hit.next.x1 && cy(w) > top && cy(w) < bottom);
    if (planLabel) bottom = Math.min(bottom, planLabel.y1 + h(planLabel) * 0.5);
    const rowIssues: string[] = [];

    const days: ParsedDay[] = (cols ?? []).map((col, i) => {
      const left = i === 0 ? col.center - (cols![1].center - col.center) / 2 : (cols![i - 1].center + col.center) / 2;
      const right = i === 6 ? col.center + (col.center - cols![5].center) / 2 : (col.center + cols![i + 1].center) / 2;
      const cell = clean
        .filter((w) => cx(w) > left && cx(w) < right && cy(w) > top && cy(w) < bottom && !/^[|[\]{}_]+$/.test(w.text.trim()) && !isJunk(w) && !isLineResidue(w, nameH))
        .sort((a, b) => (Math.abs(cy(a) - cy(b)) < nameH * 0.6 ? a.x0 - b.x0 : a.y0 - b.y0));
      let raw = cell.map((w) => w.text).join(' ');
      let parsed = parseCell(raw);
      // Fast sicher falsch gelesene Wörter (z. B. „RER BEER“ aus grauer Schattierung) nur weglassen, wenn das Feld dadurch eindeutig wird
      if (parsed.issues.length || parsed.day?.kind === 'other') {
        const kept = cell.filter((w) => !isNoise(w));
        const alt = kept.length && kept.length < cell.length ? parseCell(kept.map((w) => w.text).join(' ')) : null;
        if (alt?.day && alt.day.kind !== 'other' && !alt.issues.length) {
          cell.splice(0, cell.length, ...kept);
          raw = kept.map((w) => w.text).join(' ');
          parsed = alt;
        }
      }
      let day = parsed.day;
      let dayIssues = [...parsed.issues];
      // komplett unsicher gelesener Text wird nicht als „Sonstiges“ vorgeschlagen
      if (day?.kind === 'other' && cell.every((w) => w.conf < LOW_CONF)) {
        day = null;
        dayIssues = [`Nicht lesbar („${raw}“) – bitte eintragen.`];
      }
      // Sicherung gegen verrutschte Spalten (z. B. schräges Foto): Text darf nicht über die Spaltengrenze ragen
      const tol = (right - left) * 0.12;
      if (cell.some((w) => /[A-Za-z0-9]/.test(w.text) && (w.x0 < left - tol || w.x1 > right + tol))) {
        dayIssues.push('Eintrag ist nicht eindeutig dieser Spalte zuzuordnen – bitte mit dem Original vergleichen.');
      }
      // Unsichere Wörter melden – ausgenommen Linienreste und das eindeutig erkannte Kürzel „Wo.R.T.“
      const unsure = cell.some((w) => w.conf < LOW_CONF && /[A-Za-z0-9]/.test(w.text) && !/^[oO0Il1'`´.,_~-]{1,3}$/.test(w.text.trim()));
      if (day && unsure && !(day.kind === 'off' && OFF_LABELS.has(day.label ?? ''))) dayIssues.push(`Schlecht lesbar („${raw}“) – bitte prüfen.`);
      if (col.inferred) dayIssues.push('Spalte ohne erkannte Überschrift.');
      return { date: col.date, day, raw, issues: dayIssues };
    });
    if (!hit.exact) rowIssues.push(`Gelesen: „${hit.text}“`);
    if (days.filter((d) => !d.day || d.issues.length).length >= 4) {
      issues.push('Das Bild ist schwer lesbar. Am zuverlässigsten ist ein Screenshot in voller Größe (nicht verkleinert oder stark komprimiert).');
    }
    return { text: hit.text, exact: hit.exact, y: hit.w.y0, days, issues: rowIssues };
  });

  return { weekStart: cols ? startOfWeek(cols[0].date) : null, columnsFound: cols ? cols.filter((c) => !c.inferred).length : 0, matches, issues };
}

const dayKey = (d: ShiftDay | null) => (d ? `${d.kind}|${d.start}|${d.end}|${d.kind === 'other' ? d.label : ''}` : 'none');

/**
 * Zwei unabhängige Leseversuche (unterschiedliche Bildaufbereitung/Layout-Analyse) zusammenführen.
 * Weichen sie bei einem Tag voneinander ab, wird der Tag zur Prüfung markiert.
 */
export function mergeResults(a: ParseResult, b: ParseResult | null): ParseResult {
  if (!b) return a;
  // Leseversuch mit mehr erkannten Spalten bzw. gefundener Zeile als Grundlage
  const score = (r: ParseResult) => (r.matches.length ? 10 : 0) + r.columnsFound;
  const primary = score(a) >= score(b) ? a : b;
  const other = primary === a ? b : a;
  const issues = [...primary.issues];
  if (a.weekStart && b.weekStart && a.weekStart !== b.weekStart) issues.push('Die beiden Leseversuche ergeben unterschiedliche Wochen – bitte Woche prüfen.');
  const weekStart = primary.weekStart ?? other.weekStart;
  const matches = primary.matches.map((m) => {
    const twin = other.matches.find((o) => Math.abs(o.y - m.y) < 40 && o.exact === m.exact) ?? (other.matches.length === 1 && primary.matches.length === 1 ? other.matches[0] : null);
    if (!twin) return m;
    const days = m.days.map((d) => {
      const t = twin.days.find((x) => x.date === d.date);
      if (!t) return d;
      if (dayKey(d.day) === dayKey(t.day)) return { ...d, issues: d.issues.length && !t.issues.length ? t.issues : d.issues };
      if (!d.day && t.day) return { ...t, issues: [...t.issues, 'Nur in einem von zwei Leseversuchen erkannt – bitte prüfen.'] };
      if (d.day && !t.day) return { ...d, issues: [...d.issues, 'Nur in einem von zwei Leseversuchen erkannt – bitte prüfen.'] };
      return { ...d, issues: [...d.issues, `Zwei Leseversuche unterschiedlich („${d.raw}“ / „${t.raw}“) – bitte prüfen.`] };
    });
    return { ...m, days };
  });
  return { weekStart, columnsFound: Math.max(a.columnsFound, b.columnsFound), matches, issues: [...new Set(issues)] };
}
