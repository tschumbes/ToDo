import { AlertTriangle, Check, CheckCircle2, ChevronLeft, ChevronRight, FileImage, History, Loader2, Pencil } from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import { useData } from '../../data/store';
import { addDays, deviceTimeZone, formatDateShort, isoWeekday, isValidTime, startOfWeek, todayISO, weekdayShort } from '../../domain/dates';
import { describeShift, isDayValid, sameDay, weekDates, weekId, weekLabel, type ShiftDay, type ShiftKind, type ShiftWeek } from '../../domain/shifts';
import { cn } from '../../lib/cn';
import { Button, IconButton, inputClass, ProgressBar, Segmented, Sheet } from '../../ui/primitives';
import { useToast } from '../../ui/toast';
import { readSchedule } from './ocr';
import { mergeResults, parsePerson, parseSchedule, type OcrWord, type ParseResult } from './parse';
import { SHIFT_STYLE } from './ShiftChip';
import { remindersDoneBy } from './uploadReminder';

export type ImportSource = { type: 'file'; file: File } | { type: 'manual'; weekStart: string } | { type: 'edit'; week: ShiftWeek };

type DraftKind = ShiftKind | 'none';

interface Draft {
  kind: DraftKind | null;
  start: string;
  end: string;
  label: string;
  note: string;
  issues: string[];
  confirmed: boolean;
  raw: string;
}

const emptyDraft = (issues: string[] = []): Draft => ({ kind: null, start: '', end: '', label: '', note: '', issues, confirmed: false, raw: '' });

function draftFrom(d: ShiftDay | null | undefined, issues: string[] = [], raw = ''): Draft {
  if (!d) return { ...emptyDraft(issues), raw };
  return { kind: d.kind, start: d.start ?? '', end: d.end ?? '', label: d.label ?? '', note: d.note ?? '', issues, confirmed: false, raw };
}

function toDay(d: Draft): ShiftDay | null {
  if (!d.kind || d.kind === 'none') return null;
  return {
    kind: d.kind,
    start: d.kind === 'work' ? d.start : null,
    end: d.kind === 'work' ? d.end : null,
    label: d.label.trim() || null,
    note: d.note.trim() || null,
  };
}

/** Gleicher Dienst (Art, Zeiten, Bezeichnung) – Notizen und das Kürzel freier Tage zählen nicht als Änderung */
function sameShift(a: ShiftDay | null | undefined, b: ShiftDay | null | undefined): boolean {
  if (!a || !b) return !a === !b;
  return a.kind === b.kind && (a.kind !== 'work' || (a.start === b.start && a.end === b.end)) && (a.kind !== 'other' || (a.label ?? '') === (b.label ?? ''));
}

const draftValid = (d: Draft) => d.kind === 'none' || (!!d.kind && isDayValid(toDay(d)!));
const needsReview = (d: Draft) => !draftValid(d) || (d.issues.length > 0 && !d.confirmed);

export function ImportSheet({ source, onClose }: { source: ImportSource | null; onClose: () => void }) {
  return (
    <Sheet open={!!source} onOpenChange={(o) => !o && onClose()} title={source?.type === 'edit' ? 'Dienstplan bearbeiten' : 'Dienstplan übernehmen'} wide bare>
      {source && <ImportFlow key={source.type === 'file' ? source.file.name + source.file.lastModified : source.type} source={source} onClose={onClose} />}
    </Sheet>
  );
}

function ImportFlow({ source, onClose }: { source: ImportSource; onClose: () => void }) {
  const data = useData();
  const toast = useToast();
  const person = parsePerson(data.settings.shiftPerson);
  const [phase, setPhase] = useState<'reading' | 'error' | 'review'>(source.type === 'file' ? 'reading' : 'review');
  const [progress, setProgress] = useState({ text: 'Wird vorbereitet …', ratio: 0 });
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<ParseResult | null>(null);
  const [matchIdx, setMatchIdx] = useState(0);
  const [weekStart, setWeekStart] = useState(() =>
    source.type === 'edit' ? source.week.weekStart : source.type === 'manual' ? source.weekStart : addDays(startOfWeek(todayISO()), 7),
  );
  const [weekConfirmed, setWeekConfirmed] = useState(source.type !== 'file');
  const [drafts, setDrafts] = useState<Draft[]>(() =>
    source.type === 'edit' ? weekDates(source.week.weekStart).map((d) => (source.week.days[d] ? draftFrom(source.week.days[d]) : { ...emptyDraft(), kind: 'none' })) : Array.from({ length: 7 }, () => emptyDraft()),
  );
  const imageUrl = useMemo(() => (source.type === 'file' && source.file.type.startsWith('image/') ? URL.createObjectURL(source.file) : null), [source]);
  useEffect(() => () => void (imageUrl && URL.revokeObjectURL(imageUrl)), [imageUrl]);
  const started = useRef(false);

  // Erkennung starten
  useEffect(() => {
    if (source.type !== 'file' || started.current) return;
    started.current = true;
    if (!person) {
      setError('Bitte zuerst deinen Eintrag im Dienstplan angeben (z. B. „73 – NACHNAME Vorname“).');
      setPhase('error');
      return;
    }
    (async () => {
      try {
        const today = todayISO();
        const parse = (words: OcrWord[]) => parseSchedule(words, person, today);
        const passes = await readSchedule(
          source.file,
          (text, ratio) => setProgress({ text, ratio }),
          (ps) => !ps.some((p) => parse(p.words).matches.length > 0),
        );
        // die zwei ergiebigsten Leseversuche zusammenführen und gegenseitig prüfen
        const score = (r: ParseResult) => (r.matches.length ? 10 : 0) + r.columnsFound;
        const parsed = passes.map((p) => parse(p.words)).sort((a, b) => score(b) - score(a));
        const merged = mergeResults(parsed[0], parsed[1] ?? null);
        setResult(merged);
        if (merged.weekStart) {
          setWeekStart(merged.weekStart);
          setWeekConfirmed(true);
        }
        applyMatch(merged, 0);
        setPhase('review');
      } catch (e) {
        setError(e instanceof Error ? e.message : String(e));
        setPhase('error');
      }
    })();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  function applyMatch(r: ParseResult, idx: number) {
    setMatchIdx(idx);
    const m = r.matches[idx];
    if (!m || !r.weekStart) {
      setDrafts(Array.from({ length: 7 }, () => emptyDraft(m ? [] : ['Nicht erkannt – bitte eintragen.'])));
      return;
    }
    const dates = weekDates(r.weekStart);
    // Bereits gespeicherte (von dir bestätigte) Woche: Tage, die genauso gelesen wurden, gelten als geprüft
    const saved = data.shiftWeeks.find((w) => w.id === weekId(r.weekStart!) && Object.keys(w.days).length > 0);
    setDrafts(
      dates.map((date) => {
        const pd = m.days.find((d) => d.date === date);
        if (!pd) return emptyDraft(['Nicht im Dienstplan enthalten – bitte eintragen oder „Kein Eintrag“ wählen.']);
        const before = saved?.days[date];
        if (m.exact && before && pd.day && sameShift(before, pd.day)) return { ...draftFrom(before, [], pd.raw), confirmed: true };
        const issues = [...pd.issues, ...(!m.exact ? ['Name nur ungefähr erkannt.'] : [])];
        // leeres Feld: „Kein Eintrag“ vorauswählen, ein Tipp auf „Stimmt so“ genügt
        if (!pd.day && !pd.raw.trim()) return { ...emptyDraft(issues), kind: 'none' };
        return draftFrom(pd.day, issues, pd.raw);
      }),
    );
  }

  const id = weekId(weekStart);
  const existing = data.shiftWeeks.find((w) => w.id === id && Object.keys(w.days).length > 0);
  const dates = weekDates(weekStart);
  const open = drafts.filter(needsReview).length;
  const canSave = phase === 'review' && open === 0 && weekConfirmed && drafts.some((d) => d.kind && d.kind !== 'none');
  // Änderungen am Dienst (für die Übersicht) und überhaupt (inkl. Notizen, entscheidet übers Speichern)
  const changes = existing ? dates.filter((d, i) => !sameShift(existing.days[d], toDay(drafts[i]))) : [];
  const dirty = !existing || dates.some((d, i) => !sameDay(existing.days[d], toDay(drafts[i]) ?? undefined));

  const update = (i: number, patch: Partial<Draft>) => setDrafts((list) => list.map((d, j) => (j === i ? { ...d, ...patch, confirmed: true } : d)));

  const save = () => {
    if (!dirty) {
      // nichts zu speichern – trotzdem gilt der Plan dieser Woche als geprüft
      for (const t of remindersDoneBy(data.tasks, weekStart)) data.completeTask(t.id);
      toast({ text: `${weekLabel(weekStart)}: bei dir hat sich nichts geändert` });
      onClose();
      return;
    }
    const days: Record<string, ShiftDay> = {};
    drafts.forEach((d, i) => {
      const day = toDay(d);
      if (day) days[dates[i]] = day;
    });
    data.saveShiftWeek({ id, weekStart, days, tz: existing?.tz ?? deviceTimeZone() });
    // Donnerstags-Erinnerung für diese Woche ist damit erledigt
    for (const t of remindersDoneBy(data.tasks, weekStart)) data.completeTask(t.id);
    toast({
      text: !existing
        ? `Dienstplan ${weekLabel(weekStart)} übernommen`
        : changes.length
          ? `Dienstplan ${weekLabel(weekStart)} aktualisiert – ${changes.length} ${changes.length === 1 ? 'Tag' : 'Tage'} geändert`
          : `Dienstplan ${weekLabel(weekStart)} gespeichert`,
    });
    onClose();
  };

  if (phase === 'reading') {
    return (
      <div className="px-5 pt-4 pb-8" role="status" aria-live="polite">
        <div className="flex items-center gap-3">
          <Loader2 className="size-5 animate-spin text-accent" />
          <p className="font-medium">{progress.text}</p>
        </div>
        <ProgressBar value={progress.ratio} className="mt-4" />
        <p className="mt-4 text-[13px] text-muted">
          Die Erkennung läuft direkt auf diesem Gerät – das Bild wird nirgends hochgeladen oder gespeichert. Das dauert je nach Gerät etwa 5–30 Sekunden.
        </p>
        <div className="mt-6 flex justify-end">
          <Button variant="ghost" onClick={onClose}>
            Import abbrechen
          </Button>
        </div>
      </div>
    );
  }

  if (phase === 'error') {
    return (
      <div className="px-5 pt-2 pb-6">
        <div className="flex gap-3 rounded-xl bg-danger-soft p-3 text-[14px] text-danger">
          <AlertTriangle className="mt-0.5 size-5 shrink-0" />
          <p>{error}</p>
        </div>
        <div className="mt-5 flex flex-wrap justify-end gap-2">
          <Button variant="ghost" onClick={onClose}>
            Import abbrechen
          </Button>
          {person && (
            <Button
              onClick={() => {
                setError(null);
                setWeekConfirmed(false);
                setDrafts(Array.from({ length: 7 }, () => emptyDraft()));
                setPhase('review');
              }}
            >
              Stattdessen selbst eintragen
            </Button>
          )}
        </div>
      </div>
    );
  }

  const match = result?.matches[matchIdx];
  return (
    <>
      <div className="scrollbar-thin min-h-0 flex-1 space-y-4 overflow-y-auto px-5 pb-4">
        {/* Woche */}
        <div className={cn('rounded-xl border p-3', weekConfirmed ? 'border-line' : 'border-warn bg-warn-soft')}>
          <div className="flex items-center gap-2">
            <IconButton label="Woche vorher" onClick={() => { setWeekStart(addDays(weekStart, -7)); setWeekConfirmed(true); }}>
              <ChevronLeft className="size-5" />
            </IconButton>
            <div className="min-w-0 flex-1 text-center">
              <p className="font-semibold">{weekLabel(weekStart)}</p>
              <p className="text-[13px] text-muted">
                {formatDateShort(dates[0])} – {formatDateShort(dates[6])}
              </p>
            </div>
            <IconButton label="Woche danach" onClick={() => { setWeekStart(addDays(weekStart, 7)); setWeekConfirmed(true); }}>
              <ChevronRight className="size-5" />
            </IconButton>
          </div>
          {!weekConfirmed && (
            <div className="mt-2 flex flex-wrap items-center justify-between gap-2 text-[13px] text-warn">
              <span>Woche nicht erkannt – bitte wählen.</span>
              <Button size="sm" onClick={() => setWeekConfirmed(true)}>
                Diese Woche stimmt
              </Button>
            </div>
          )}
        </div>

        {/* Hinweise der Erkennung */}
        {result && (
          <div className="space-y-2">
            {match && (
              <p className="flex items-center gap-2 text-[13px] text-muted">
                <FileImage className="size-4" /> Gefundene Zeile: <strong className="text-text">{match.text}</strong>
                {result.columnsFound > 0 && <span>· {result.columnsFound} von 7 Tagesspalten erkannt</span>}
              </p>
            )}
            {result.issues.map((i) => (
              <p key={i} className="flex gap-2 rounded-lg bg-warn-soft px-3 py-2 text-[13px] text-warn">
                <AlertTriangle className="mt-0.5 size-4 shrink-0" />
                {i}
              </p>
            ))}
            {result.matches.length > 1 && (
              <fieldset className="space-y-1.5 rounded-xl border border-line p-3">
                <legend className="px-1 text-[13px] font-medium">Welche Zeile gehört zu dir?</legend>
                {result.matches.map((m, i) => (
                  <label key={i} className="flex cursor-pointer items-start gap-2 text-[13px]">
                    <input type="radio" name="match" checked={i === matchIdx} onChange={() => applyMatch(result, i)} className="mt-0.5 accent-[var(--accent)]" />
                    <span>
                      <strong>{m.text}</strong> – {m.days.map((d) => (d.day ? describeShift(d.day) : '?')).join(' · ')}
                    </span>
                  </label>
                ))}
              </fieldset>
            )}
          </div>
        )}

        {existing && (
          <ChangeSummary
            week={weekLabel(weekStart)}
            changes={changes.map((d) => ({ date: d, before: existing.days[d], after: toDay(drafts[dates.indexOf(d)]) }))}
            open={open}
          />
        )}

        {imageUrl && (
          <details className="rounded-xl border border-line">
            <summary className="cursor-pointer px-3 py-2 text-[13px] font-medium">Original zum Vergleich anzeigen</summary>
            <img src={imageUrl} alt="Hochgeladener Dienstplan" className="max-h-[60vh] w-full object-contain" />
          </details>
        )}

        {/* Tage */}
        <ul className="space-y-2">
          {drafts.map((d, i) => (
            <DayEditor
              key={dates[i]}
              date={dates[i]}
              draft={d}
              previous={existing?.days[dates[i]]}
              changed={changes.includes(dates[i])}
              onChange={(patch) => update(i, patch)}
            />
          ))}
        </ul>
      </div>
      <div className="flex flex-wrap items-center justify-end gap-2 border-t border-line px-5 pt-3 pb-[calc(0.75rem+env(safe-area-inset-bottom))]">
        {open > 0 && <span className="mr-auto text-[13px] text-warn">Noch {open} Tag(e) prüfen</span>}
        {!weekConfirmed && open === 0 && <span className="mr-auto text-[13px] text-warn">Bitte die Woche bestätigen</span>}
        <Button variant="ghost" onClick={onClose}>
          {source.type === 'edit' ? 'Abbrechen' : 'Import abbrechen'}
        </Button>
        <Button variant="primary" disabled={!canSave} onClick={save}>
          <Check className="size-4" />{' '}
          {!dirty ? 'Alles gleich – fertig' : source.type === 'edit' ? 'Änderungen speichern' : existing ? 'Änderungen übernehmen' : 'Dienstplan bestätigen und übernehmen'}
        </Button>
      </div>
    </>
  );
}

const KIND_OPTIONS: { value: DraftKind; label: string }[] = [
  { value: 'work', label: 'Arbeit' },
  { value: 'off', label: 'Frei' },
  { value: 'other', label: 'Sonstiges' },
  { value: 'none', label: 'Kein Eintrag' },
];

function ChangeSummary({ week, changes, open }: { week: string; changes: { date: string; before?: ShiftDay; after: ShiftDay | null }[]; open: number }) {
  const label = (d: ShiftDay | null | undefined) => (d ? describeShift(d) : 'kein Eintrag');
  if (!changes.length) {
    return (
      <div className="flex gap-2 rounded-xl px-3 py-2.5 text-[14px]" style={{ background: 'var(--shift-off-soft)' }}>
        <CheckCircle2 className="mt-0.5 size-5 shrink-0" style={{ color: 'var(--shift-off)' }} />
        <div>
          <p className="font-semibold">Bei dir hat sich nichts geändert.</p>
          <p className="text-[13px] text-muted">
            Der Plan für {week} stimmt mit deinem gespeicherten Plan überein{open ? ' – nur noch die markierten Tage bestätigen' : ''}.
          </p>
        </div>
      </div>
    );
  }
  return (
    <div className="rounded-xl border border-accent bg-accent-soft px-3 py-2.5 text-[14px]">
      <p className="font-semibold text-accent-text">
        {changes.length === 1 ? '1 Änderung' : `${changes.length} Änderungen`} gegenüber deinem gespeicherten Plan für {week}:
      </p>
      <ul className="mt-1.5 space-y-1">
        {changes.map((c) => (
          <li key={c.date} className="text-[13px]">
            <strong>{formatDateShort(c.date)}:</strong>{' '}
            <span className="text-muted line-through">{label(c.before)}</span> → <strong>{label(c.after)}</strong>
          </li>
        ))}
      </ul>
      <p className="mt-1.5 text-[12px] text-muted">Alle anderen Tage sind gleich geblieben. Aufgaben bleiben unverändert.</p>
    </div>
  );
}

function DayEditor({ date, draft, previous, changed, onChange }: { date: string; draft: Draft; previous?: ShiftDay; changed: boolean; onChange: (p: Partial<Draft>) => void }) {
  const review = needsReview(draft);
  const style = draft.kind && draft.kind !== 'none' ? SHIFT_STYLE[draft.kind] : null;
  const [expanded, setExpanded] = useState(false);
  const current = toDay(draft);
  // Klare, unveränderte Tage nur als kurze Zeile zeigen – bearbeiten bleibt mit einem Tipp möglich
  if (!review && !changed && !expanded) {
    return (
      <li
        className="flex items-center gap-3 rounded-xl border border-line px-3 py-2"
        style={style ? { boxShadow: `inset 3px 0 0 ${style.color}` } : undefined}
        aria-label={`${weekdayShort(isoWeekday(date))} ${formatDateShort(date)}`}
      >
        <p className="w-24 shrink-0 text-[14px]">
          <span className="font-semibold">{weekdayShort(isoWeekday(date))}</span> <span className="text-muted">{formatDateShort(date).replace(/^\S+,\s*/, '')}</span>
        </p>
        <p className="min-w-0 flex-1 truncate text-[14px]">
          {current ? describeShift(current) : <span className="text-muted">Kein Eintrag</span>}
          {current?.note && <span className="text-muted"> · {current.note}</span>}
        </p>
        <Button size="sm" variant="ghost" onClick={() => setExpanded(true)} aria-label={`${weekdayShort(isoWeekday(date))} ändern`}>
          <Pencil className="size-4" /> Ändern
        </Button>
      </li>
    );
  }
  const timeError = draft.kind === 'work' && ((draft.start && !isValidTime(draft.start)) || (draft.end && !isValidTime(draft.end)));
  return (
    <li
      className={cn('rounded-xl border p-3', review ? 'border-warn bg-warn-soft/60' : 'border-line')}
      style={!review && style ? { boxShadow: `inset 3px 0 0 ${style.color}` } : undefined}
      aria-label={`${weekdayShort(isoWeekday(date))} ${formatDateShort(date)}`}
    >
      <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
        <div className="w-24 shrink-0">
          <p className="font-semibold">{weekdayShort(isoWeekday(date))}</p>
          <p className="text-[13px] text-muted">{formatDateShort(date)}</p>
        </div>
        <Segmented value={(draft.kind ?? '') as DraftKind} options={KIND_OPTIONS} onChange={(kind) => onChange({ kind })} className="text-[13px]" />
      </div>
      {draft.kind === 'work' && (
        <div className="mt-2 flex flex-wrap items-center gap-2">
          <label className="flex items-center gap-2 text-[13px]">
            Beginn
            <input type="time" value={draft.start} onChange={(e) => onChange({ start: e.target.value })} className={cn(inputClass, 'w-32')} aria-label="Arbeitsbeginn" />
          </label>
          <label className="flex items-center gap-2 text-[13px]">
            Ende
            <input type="time" value={draft.end} onChange={(e) => onChange({ end: e.target.value })} className={cn(inputClass, 'w-32')} aria-label="Arbeitsende" />
          </label>
          {draft.start && draft.end && draft.end <= draft.start && <span className="text-[12px] text-muted">endet am Folgetag</span>}
        </div>
      )}
      {draft.kind === 'other' && (
        <input
          value={draft.label}
          onChange={(e) => onChange({ label: e.target.value })}
          placeholder="Bezeichnung, z. B. Urlaub, Feiertag, Schulung"
          aria-label="Bezeichnung"
          className={cn(inputClass, 'mt-2')}
          maxLength={60}
        />
      )}
      {draft.kind && draft.kind !== 'none' && (
        <input
          value={draft.note}
          onChange={(e) => onChange({ note: e.target.value })}
          placeholder="Notiz (optional)"
          aria-label="Notiz"
          className={cn(inputClass, 'mt-2')}
          maxLength={200}
        />
      )}
      {draft.issues.length > 0 && !draft.confirmed && (
        <div className="mt-2 space-y-1 text-[13px] text-warn">
          {draft.issues.map((i) => (
            <p key={i} className="flex gap-1.5">
              <AlertTriangle className="mt-0.5 size-3.5 shrink-0" /> {i}
            </p>
          ))}
          <div className="flex flex-wrap gap-2 pt-1">
            {draftValid(draft) && (
              <Button size="sm" onClick={() => onChange({})}>
                <Check className="size-4" /> Stimmt so
              </Button>
            )}
            {previous && !sameShift(previous, current) && (
              <Button size="sm" onClick={() => onChange({ ...draftFrom(previous), issues: draft.issues, raw: draft.raw })}>
                <History className="size-4" /> Wie bisher: {describeShift(previous)}
              </Button>
            )}
          </div>
        </div>
      )}
      {!draft.kind && !draft.issues.length && <p className="mt-2 text-[13px] text-warn">Bitte auswählen.</p>}
      {timeError && <p className="mt-1 text-[13px] text-danger">Bitte gültige Uhrzeiten eintragen.</p>}
      {changed && (
        <p className="mt-2 text-[12px] text-accent-text">
          Geändert – bisher: {previous ? describeShift(previous) : 'kein Eintrag'}
        </p>
      )}
    </li>
  );
}
