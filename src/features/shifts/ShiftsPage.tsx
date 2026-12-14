import { Bell, CalendarDays, ChevronLeft, ChevronRight, FileText, Images, Pencil, Plus, Trash, Upload, UserRound } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { PageHeader } from '../../app/Shell';
import { useData } from '../../data/store';
import { addDays, formatDateShort, isoWeekday, isValidTime, startOfWeek, todayISO, weekdayShort } from '../../domain/dates';
import { formatHours, summarize, weekDates, weekId, weekLabel, type ShiftWeek } from '../../domain/shifts';
import { cn } from '../../lib/cn';
import { Button, Card, ConfirmDialog, IconButton, inputClass, Toggle } from '../../ui/primitives';
import { useToast } from '../../ui/toast';
import { useGcal } from '../gcal/GcalSync';
import { ImportSheet, type ImportSource } from './ImportSheet';
import { ACCEPT_ATTR, GALLERY_ACCEPT, isSupportedFile } from './ocr';
import { parsePerson } from './parse';
import { ShiftChip } from './ShiftChip';
import { openUploadReminder, uploadReminderTask } from './uploadReminder';

export function ShiftsPage() {
  const data = useData();
  const toast = useToast();
  const today = todayISO();
  const thisMonday = startOfWeek(today);
  const [cursor, setCursor] = useState(thisMonday);
  const [source, setSource] = useState<ImportSource | null>(null);
  const [confirmDelete, setConfirmDelete] = useState<ShiftWeek | null>(null);
  const [params, setParams] = useSearchParams();
  const [highlight, setHighlight] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);
  const galleryRef = useRef<HTMLInputElement>(null);

  // aus der Donnerstags-Erinnerung geöffnet → Hochladen hervorheben
  useEffect(() => {
    if (params.get('hochladen') === '1') {
      setHighlight(true);
      setCursor(addDays(thisMonday, 7));
      params.delete('hochladen');
      setParams(params, { replace: true });
    }
  }, [params, setParams, thisMonday]);

  const byId = new Map(data.shiftWeeks.filter((w) => Object.keys(w.days).length).map((w) => [w.id, w]));
  const week = byId.get(weekId(cursor));
  const hasPerson = !!parsePerson(data.settings.shiftPerson);

  // über „Teilen“ aus der Galerie geschickt (siehe sw.ts): Datei abholen und Import starten, sobald Name & Daten bereit sind
  const [shared, setShared] = useState<File | null>(null);
  useEffect(() => {
    const flag = params.get('geteilt');
    if (!flag) return;
    params.delete('geteilt');
    setParams(params, { replace: true });
    if (flag !== '1') {
      toast({ text: 'Die geteilte Datei konnte nicht übernommen werden – bitte über „Aus Galerie wählen“ hochladen.' });
      return;
    }
    void takeSharedFile().then((f) => {
      if (f) setShared(f);
      else toast({ text: 'Keine geteilte Datei gefunden – bitte über „Aus Galerie wählen“ hochladen.' });
    });
  }, [params, setParams, toast]);
  useEffect(() => {
    if (!shared || !hasPerson || !data.ready) return;
    onFile(shared);
    setShared(null);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [shared, hasPerson, data.ready]);

  const pick = () => fileRef.current?.click();
  const pickImage = () => galleryRef.current?.click();
  const onFile = (f: File | undefined) => {
    if (!f) return;
    if (!isSupportedFile(f)) {
      toast({ text: 'Dieses Format kann nicht gelesen werden – bitte ein Foto/Screenshot (JPG, PNG) oder PDF wählen.' });
      return;
    }
    setHighlight(false);
    setSource({ type: 'file', file: f });
  };

  const relation = cursor === thisMonday ? 'Aktuelle Woche' : cursor === addDays(thisMonday, 7) ? 'Kommende Woche' : cursor < thisMonday ? 'Vergangen' : 'Zukünftig';
  const past = data.shiftWeeks.filter((w) => w.weekStart < thisMonday && Object.keys(w.days).length);
  const future = data.shiftWeeks.filter((w) => w.weekStart > addDays(thisMonday, 7) && Object.keys(w.days).length);

  return (
    <div className="mx-auto max-w-4xl">
      <PageHeader
        title="Dienstplan"
        right={
          <span className="hidden md:block">
            <Button variant="primary" onClick={pick} disabled={!hasPerson} className={cn(highlight && 'ring-4 ring-accent/30')}>
              <Upload className="size-4" /> Dienstplan hochladen
            </Button>
          </span>
        }
      />
      <input
        ref={fileRef}
        type="file"
        accept={ACCEPT_ATTR}
        className="hidden"
        aria-label="Dienstplan-Datei wählen"
        onChange={(e) => {
          onFile(e.target.files?.[0]);
          e.target.value = '';
        }}
      />
      <input
        ref={galleryRef}
        type="file"
        accept={GALLERY_ACCEPT}
        className="hidden"
        aria-label="Dienstplan-Bild aus der Galerie wählen"
        onChange={(e) => {
          onFile(e.target.files?.[0]);
          e.target.value = '';
        }}
      />
      <div className="space-y-5 px-4 md:px-8">
        {!hasPerson && <PersonSetup />}
        {shared && !hasPerson && <p className="rounded-lg bg-accent-soft px-3 py-2 text-[13px] text-accent-text">Dein geteilter Dienstplan ist da – trag oben einmal deinen Namen ein, dann geht es automatisch weiter.</p>}

        <div className={cn('grid grid-cols-[1fr_auto] gap-2 rounded-2xl md:hidden', highlight && 'ring-4 ring-accent/30')}>
          <Button variant="primary" onClick={pickImage} disabled={!hasPerson}>
            <Images className="size-4" /> Aus Galerie wählen
          </Button>
          <Button onClick={pick} disabled={!hasPerson}>
            <FileText className="size-4" /> PDF / Datei
          </Button>
        </div>
        <p className="-mt-3 text-center text-[12px] text-faint md:hidden">Foto oder Screenshot vom Dienstplan – oder das PDF</p>
        {highlight && <p className="text-center text-[13px] text-accent-text">Lade jetzt den Dienstplan für die kommende Woche hoch.</p>}

        {/* Aktuelle & kommende Woche */}
        <div className="grid gap-3 sm:grid-cols-2">
          {[thisMonday, addDays(thisMonday, 7)].map((monday, i) => (
            <WeekCard key={monday} monday={monday} title={i === 0 ? 'Diese Woche' : 'Nächste Woche'} week={byId.get(weekId(monday))} active={cursor === monday} onSelect={() => setCursor(monday)} />
          ))}
        </div>

        {/* Gewählte Woche */}
        <Card className="p-4 md:p-5">
          <div className="flex items-center gap-2">
            <IconButton label="Woche vorher" onClick={() => setCursor(addDays(cursor, -7))}>
              <ChevronLeft className="size-5" />
            </IconButton>
            <div className="min-w-0 flex-1 text-center">
              <p className="font-semibold">
                {weekLabel(cursor)} · {formatDateShort(cursor)} – {formatDateShort(addDays(cursor, 6))}
              </p>
              <p className="text-[13px] text-muted">{relation}</p>
            </div>
            <IconButton label="Woche danach" onClick={() => setCursor(addDays(cursor, 7))}>
              <ChevronRight className="size-5" />
            </IconButton>
          </div>
          {cursor !== thisMonday && (
            <div className="mt-1 text-center">
              <Button size="sm" variant="ghost" onClick={() => setCursor(thisMonday)}>
                Zur aktuellen Woche
              </Button>
            </div>
          )}

          {week ? (
            <>
              <Stats week={week} />
              <ul className="mt-4 divide-y divide-line">
                {weekDates(cursor).map((d) => (
                  <li key={d} className={cn('flex items-center gap-3 py-2.5', d === today && 'font-semibold')}>
                    <span className={cn('w-16 shrink-0 text-[14px]', d === today && 'text-accent-text')}>
                      {weekdayShort(isoWeekday(d))} {Number(d.slice(8))}.
                    </span>
                    {week.days[d] ? <ShiftChip day={week.days[d]} /> : <span className="text-[13px] text-faint">kein Eintrag</span>}
                    {week.days[d]?.note && <span className="truncate text-[12px] text-muted">{week.days[d].note}</span>}
                  </li>
                ))}
              </ul>
              <div className="mt-3 flex flex-wrap justify-end gap-2">
                <Button size="sm" variant="ghost" onClick={() => setConfirmDelete(week)}>
                  <Trash className="size-4" /> Löschen
                </Button>
                <Button size="sm" onClick={() => setSource({ type: 'edit', week })}>
                  <Pencil className="size-4" /> Bearbeiten
                </Button>
              </div>
            </>
          ) : (
            <div className="mt-4 rounded-xl border border-dashed border-line px-4 py-6 text-center">
              <p className="text-sm text-muted">Für diese Woche ist noch kein Dienstplan gespeichert.</p>
              <div className="mt-3 flex flex-wrap justify-center gap-2">
                <Button size="sm" onClick={pickImage} disabled={!hasPerson} className="md:hidden">
                  <Images className="size-4" /> Aus Galerie
                </Button>
                <Button size="sm" onClick={pick} disabled={!hasPerson} className="max-md:hidden">
                  <Upload className="size-4" /> Hochladen
                </Button>
                <Button size="sm" variant="ghost" onClick={() => setSource({ type: 'manual', weekStart: cursor })}>
                  <Plus className="size-4" /> Selbst eintragen
                </Button>
              </div>
            </div>
          )}
        </Card>

        {(past.length > 0 || future.length > 0) && (
          <Card className="p-4 md:p-5">
            <h2 className="mb-3 font-semibold">Alle Dienstpläne</h2>
            <WeekList title="Zukünftig" weeks={future} onSelect={setCursor} current={cursor} />
            <WeekList title="Vergangen" weeks={[...past].reverse()} onSelect={setCursor} current={cursor} />
          </Card>
        )}

        <ShiftSettings />
      </div>

      <ImportSheet source={source} onClose={() => setSource(null)} />
      <ConfirmDialog
        open={!!confirmDelete}
        onOpenChange={(o) => !o && setConfirmDelete(null)}
        title={`Dienstplan ${confirmDelete ? weekLabel(confirmDelete.weekStart) : ''} löschen?`}
        text="Die Dienste dieser Woche werden aus dem Kalender entfernt. Deine Aufgaben bleiben unverändert."
        confirmLabel="Löschen"
        danger
        onConfirm={() => confirmDelete && data.deleteShiftWeek(confirmDelete.id)}
      />
    </div>
  );
}

function Stats({ week }: { week: ShiftWeek }) {
  const s = summarize(week);
  return (
    <div className="mt-4 grid grid-cols-3 gap-2 text-center">
      {[
        ['Arbeitstage', String(s.workDays), 'var(--shift-work)'],
        ['Freie Tage', String(s.offDays), 'var(--shift-off)'],
        ['Stunden', formatHours(s.minutes).replace(' Std.', ''), 'var(--text)'],
      ].map(([label, value, color]) => (
        <div key={label} className="rounded-xl bg-surface-2 px-2 py-3">
          <p className="text-2xl font-semibold tabular-nums" style={{ color }}>
            {value}
          </p>
          <p className="text-[12px] text-muted">{label}</p>
        </div>
      ))}
    </div>
  );
}

function WeekCard({ monday, title, week, active, onSelect }: { monday: string; title: string; week?: ShiftWeek; active: boolean; onSelect: () => void }) {
  const s = week ? summarize(week) : null;
  return (
    <button
      type="button"
      onClick={onSelect}
      aria-pressed={active}
      className={cn('rounded-2xl border bg-surface p-4 text-left shadow-card transition-colors', active ? 'border-accent/50 ring-1 ring-accent/30' : 'border-line hover:bg-surface-2')}
    >
      <p className="text-[13px] font-medium text-muted">
        {title} · {weekLabel(monday)}
      </p>
      {s ? (
        <>
          <p className="mt-1 text-lg font-semibold">
            {s.workDays} Arbeitstage · {formatHours(s.minutes)}
          </p>
          <div className="mt-2 flex gap-1">
            {weekDates(monday).map((d) => {
              const day = week!.days[d];
              return (
                <span
                  key={d}
                  title={`${weekdayShort(isoWeekday(d))}: ${day ? (day.kind === 'work' ? `${day.start}–${day.end}` : day.kind === 'off' ? 'Frei' : day.label) : 'kein Eintrag'}`}
                  className="flex h-8 flex-1 items-center justify-center rounded-md text-[11px] font-semibold"
                  style={{
                    background: day ? `var(--shift-${day.kind}-soft)` : 'var(--surface-2)',
                    color: day ? `var(--shift-${day.kind})` : 'var(--faint)',
                  }}
                >
                  {weekdayShort(isoWeekday(d)).slice(0, 2)}
                </span>
              );
            })}
          </div>
        </>
      ) : (
        <p className="mt-1 text-[15px] text-faint">Noch kein Dienstplan</p>
      )}
    </button>
  );
}

function WeekList({ title, weeks, onSelect, current }: { title: string; weeks: ShiftWeek[]; onSelect: (m: string) => void; current: string }) {
  if (!weeks.length) return null;
  return (
    <div className="mb-3">
      <p className="mb-1.5 text-[12px] font-semibold tracking-wide text-faint uppercase">{title}</p>
      <div className="flex flex-wrap gap-2">
        {weeks.map((w) => {
          const s = summarize(w);
          return (
            <button
              key={w.id}
              type="button"
              onClick={() => onSelect(w.weekStart)}
              className={cn('rounded-xl px-3 py-2 text-left text-[13px] transition-colors', w.weekStart === current ? 'bg-accent-soft text-accent-text' : 'bg-surface-2 hover:bg-surface-3')}
            >
              <span className="font-semibold">{weekLabel(w.weekStart)}</span> · {formatHours(s.minutes)}
            </button>
          );
        })}
      </div>
    </div>
  );
}

function PersonSetup() {
  const { updateSettings } = useData();
  const [value, setValue] = useState('');
  const parsed = parsePerson(value);
  return (
    <Card className="border-accent/40 p-4 md:p-5">
      <h2 className="flex items-center gap-2 font-semibold">
        <UserRound className="size-5 text-muted" /> Wie steht dein Name im Dienstplan?
      </h2>
      <p className="mt-1 text-[13px] text-muted">
        Die App sucht im Dienstplan nur nach dieser Zeile und übernimmt ausschließlich deine Zeiten. Format: optional Personalnummer, dann Nachname und Vorname.
      </p>
      <form
        className="mt-3 flex flex-wrap gap-2"
        onSubmit={(e) => {
          e.preventDefault();
          if (parsed) updateSettings({ shiftPerson: value.trim() });
        }}
      >
        <input value={value} onChange={(e) => setValue(e.target.value)} placeholder="z. B. 73 – MUSTERMANN Max" aria-label="Dein Eintrag im Dienstplan" className={cn(inputClass, 'min-w-0 flex-1')} />
        <Button type="submit" variant="primary" disabled={!parsed}>
          Speichern
        </Button>
      </form>
    </Card>
  );
}

function ShiftSettings() {
  const data = useData();
  const gcal = useGcal();
  const reminder = openUploadReminder(data.tasks);
  const [person, setPerson] = useState(data.settings.shiftPerson);
  const [time, setTime] = useState(reminder?.dueTime ?? '18:00');
  useEffect(() => setPerson(data.settings.shiftPerson), [data.settings.shiftPerson]);
  useEffect(() => {
    if (reminder?.dueTime) setTime(reminder.dueTime);
  }, [reminder?.dueTime]);

  const toggleReminder = (on: boolean) => {
    if (on) {
      const t = uploadReminderTask(isValidTime(time) ? time : '18:00');
      if (!data.categoriesById.has('arbeit')) t.categoryId = null;
      if (!data.tasksById.has(t.id!)) data.addTask(t);
      else data.updateTask(t.id!, { status: 'open', deletedAt: null, completedAt: null });
    } else if (reminder) data.trashTask(reminder.id);
  };

  return (
    <Card className="p-4 md:p-5">
      <h2 className="mb-2 font-semibold">Einstellungen Dienstplan</h2>
      <div className="flex flex-wrap items-center gap-2 py-2">
        <label htmlFor="shift-person" className="flex min-w-0 flex-1 items-center gap-2 text-[15px]">
          <UserRound className="size-4 text-muted" /> Mein Eintrag
        </label>
        <input
          id="shift-person"
          value={person}
          onChange={(e) => setPerson(e.target.value)}
          onBlur={() => parsePerson(person) && person.trim() !== data.settings.shiftPerson && data.updateSettings({ shiftPerson: person.trim() })}
          placeholder="73 – NACHNAME Vorname"
          className={cn(inputClass, 'w-64 max-w-full')}
        />
      </div>
      <div className="flex flex-wrap items-center gap-3 py-2">
        <div className="min-w-0 flex-1">
          <p className="flex items-center gap-2 text-[15px]">
            <Bell className="size-4 text-muted" /> Donnerstags erinnern: „Neuen Dienstplan hochladen“
          </p>
          <p className="mt-0.5 text-[13px] text-muted">Hakt sich automatisch ab, sobald der Plan für die nächste Woche übernommen ist.</p>
        </div>
        {reminder && (
          <input
            type="time"
            value={time}
            aria-label="Uhrzeit der Erinnerung"
            onChange={(e) => setTime(e.target.value)}
            onBlur={() => isValidTime(time) && time !== reminder.dueTime && data.updateTask(reminder.id, { dueTime: time })}
            className={cn(inputClass, 'w-28')}
          />
        )}
        <Toggle checked={!!reminder} onChange={toggleReminder} label="Donnerstags-Erinnerung" />
      </div>
      {gcal.available && data.settings.gcalEnabled && (
        <div className="flex flex-wrap items-center gap-3 py-2">
          <div className="min-w-0 flex-1">
            <p className="flex items-center gap-2 text-[15px]">
              <CalendarDays className="size-4 text-muted" /> Dienste auch in Google Kalender
            </p>
            <p className="mt-0.5 text-[13px] text-muted">„Arbeit“ blau, „Frei“ grün – im Kalender „Aufgaben“, ohne zusätzliche Benachrichtigungen.</p>
          </div>
          <Toggle checked={data.settings.shiftGcal} onChange={(v) => data.updateSettings({ shiftGcal: v })} label="Dienste in Google Kalender" />
        </div>
      )}
      <p className="mt-2 text-[13px] text-muted">
        Die Texterkennung läuft komplett auf deinem Gerät (Tesseract.js, kostenlos). Hochgeladene Bilder werden weder gesendet noch gespeichert – nur die bestätigten
        Zeiten landen in deiner Datenbank.
      </p>
    </Card>
  );
}

/** Holt die über „Teilen“ empfangene Datei aus dem Zwischenspeicher des Service Workers (und löscht sie dort) */
async function takeSharedFile(): Promise<File | null> {
  if (!('caches' in window)) return null;
  const cache = await caches.open('dienstplan-geteilt');
  const keys = await cache.keys();
  const key = keys.find((k) => k.url.endsWith('/__geteilt'));
  if (!key) return null;
  const res = await cache.match(key);
  await cache.delete(key);
  if (!res) return null;
  const blob = await res.blob();
  const name = decodeURIComponent(res.headers.get('x-file-name') ?? 'dienstplan');
  return new File([blob], name, { type: res.headers.get('content-type') ?? blob.type });
}
