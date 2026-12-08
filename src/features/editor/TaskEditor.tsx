import { Bell, CalendarDays, Check, Clock, Flag, GripVertical, Plus, Repeat, RotateCcw, Trash, X } from 'lucide-react';
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { formatDateShort, instantToZoned, isValidISODate, isValidTime, todayISO, weekdayShort } from '../../domain/dates';
import { describeRecurrence } from '../../domain/recurrence';
import { computeReminderAt } from '../../domain/reminders';
import { newId, quickDates, sortedSubtasks } from '../../domain/tasks';
import type { Priority, RecurrenceRule, ReminderRule, Subtask, Task } from '../../domain/types';
import { useData } from '../../data/store';
import { cn } from '../../lib/cn';
import { CategoryIcon, catStyle } from '../../ui/icons';
import { Button, CheckButton, Chip, ConfirmDialog, IconButton, inputClass, Segmented, Sheet } from '../../ui/primitives';
import { useToast } from '../../ui/toast';

// ---------- Steuerung (global erreichbar) ----------

interface EditorApi {
  openNew(defaults?: Partial<Task>): void;
  openTask(id: string): void;
}
const EditorContext = createContext<EditorApi>({ openNew() {}, openTask() {} });
export const useEditor = () => useContext(EditorContext);

type EditorTarget = { mode: 'new'; defaults: Partial<Task> } | { mode: 'edit'; id: string } | null;

export function EditorProvider({ children }: { children: ReactNode }) {
  const [target, setTarget] = useState<EditorTarget>(null);
  const api = useMemo<EditorApi>(
    () => ({
      openNew: (defaults = {}) => setTarget({ mode: 'new', defaults }),
      openTask: (id) => setTarget({ mode: 'edit', id }),
    }),
    [],
  );
  return (
    <EditorContext.Provider value={api}>
      {children}
      {target && <TaskEditor key={target.mode === 'edit' ? target.id : 'new'} target={target} onClose={() => setTarget(null)} />}
    </EditorContext.Provider>
  );
}

// ---------- Entwurf ----------

interface Draft {
  title: string;
  notes: string;
  dueDate: string | null;
  dueTime: string | null;
  priority: Priority;
  categoryId: string | null;
  reminder: ReminderRule;
  recurrence: RecurrenceRule | null;
  subtasks: Subtask[];
}

function draftFrom(t: Partial<Task>): Draft {
  return {
    title: t.title ?? '',
    notes: t.notes ?? '',
    dueDate: t.dueDate ?? null,
    dueTime: t.dueTime ?? null,
    priority: t.priority ?? 'medium',
    categoryId: t.categoryId ?? null,
    reminder: t.reminder ?? { type: 'none' },
    recurrence: t.recurrence ?? null,
    subtasks: t.subtasks ? sortedSubtasks({ subtasks: t.subtasks }) : [],
  };
}

const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);

const PRIORITIES: { value: Priority; label: string }[] = [
  { value: 'low', label: 'Niedrig' },
  { value: 'medium', label: 'Mittel' },
  { value: 'high', label: 'Hoch' },
];

export const PRIORITY_COLOR: Record<Priority, string> = {
  high: 'var(--prio-high)',
  medium: 'var(--prio-medium)',
  low: 'var(--prio-low)',
};

function TaskEditor({ target, onClose }: { target: NonNullable<EditorTarget>; onClose: () => void }) {
  const data = useData();
  const toast = useToast();
  const existing = target.mode === 'edit' ? data.tasksById.get(target.id) : undefined;

  const initial = useMemo<Draft>(() => {
    if (existing) return draftFrom(existing);
    const d = draftFrom(target.mode === 'new' ? target.defaults : {});
    if (d.dueDate && d.reminder.type === 'none' && data.settings.defaultReminder !== 'none') {
      d.reminder = { type: 'day', daysBefore: data.settings.defaultReminder === 'dayBefore' ? 1 : 0, time: data.settings.defaultReminderTime };
    }
    return d;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  const baseline = useRef<Draft>(initial);
  const [draft, setDraft] = useState<Draft>(initial);
  const [confirmDiscard, setConfirmDiscard] = useState(false);
  const [titleError, setTitleError] = useState(false);
  const set = useCallback((patch: Partial<Draft>) => setDraft((d) => ({ ...d, ...patch })), []);

  // Aufgabe wurde (z. B. auf einem anderen Gerät) gelöscht
  useEffect(() => {
    if (target.mode === 'edit' && data.ready && !existing) onClose();
  }, [target, existing, data.ready, onClose]);

  const dirty = !same(draft, baseline.current);

  const requestClose = () => {
    if (dirty && (draft.title.trim() || target.mode === 'edit')) setConfirmDiscard(true);
    else onClose();
  };

  const save = () => {
    const title = draft.title.trim();
    if (!title) {
      setTitleError(true);
      return;
    }
    let dueDate = draft.dueDate;
    // Wiederholungen brauchen ein Startdatum
    if (draft.recurrence && !dueDate) dueDate = todayISO();
    const recurrence = draft.recurrence ? { ...draft.recurrence, anchor: dueDate! } : null;
    const keepAnchor =
      existing?.recurrence && recurrence && existing.recurrence.freq === recurrence.freq && same(existing.recurrence.weekdays, recurrence.weekdays) && existing.recurrence.interval === recurrence.interval && existing.dueDate === dueDate;
    const finalRecurrence = keepAnchor ? { ...recurrence!, anchor: existing!.recurrence!.anchor } : recurrence;
    const subtasks: Record<string, Subtask> = {};
    draft.subtasks.forEach((s, i) => (subtasks[s.id] = { ...s, order: i }));

    if (!existing) {
      data.addTask({
        title,
        notes: draft.notes.trim(),
        dueDate,
        dueTime: dueDate ? draft.dueTime : null,
        priority: draft.priority,
        categoryId: draft.categoryId,
        reminder: draft.reminder,
        recurrence: finalRecurrence,
        subtasks,
      });
      toast({ text: 'Aufgabe angelegt' });
    } else {
      const patch: Partial<Task> = {};
      const b = baseline.current;
      if (title !== b.title) patch.title = title;
      if (draft.notes.trim() !== b.notes) patch.notes = draft.notes.trim();
      if (dueDate !== b.dueDate) patch.dueDate = dueDate;
      const dueTime = dueDate ? draft.dueTime : null;
      if (dueTime !== b.dueTime) patch.dueTime = dueTime;
      if (draft.priority !== b.priority) patch.priority = draft.priority;
      if (draft.categoryId !== b.categoryId) patch.categoryId = draft.categoryId;
      if (!same(draft.reminder, b.reminder)) patch.reminder = draft.reminder;
      if (!same(finalRecurrence, existing.recurrence)) {
        patch.recurrence = finalRecurrence;
        if (finalRecurrence && !existing.seriesId) patch.seriesId = existing.id;
      }
      // Unteraufgaben: nur neue/geänderte schreiben (feldgenau)
      const before = new Map(b.subtasks.map((s, i) => [s.id, { ...s, order: i }]));
      const setOps = Object.values(subtasks).filter((s) => {
        const old = before.get(s.id);
        return !old || old.title !== s.title || old.order !== s.order;
      });
      const removeOps = [...before.keys()].filter((id) => !subtasks[id]);
      data.updateTask(existing.id, patch, { set: setOps, remove: removeOps });
    }
    onClose();
  };

  const toggleSubtask = (s: Subtask) => {
    const done = !s.done;
    set({ subtasks: draft.subtasks.map((x) => (x.id === s.id ? { ...x, done } : x)) });
    // Bei bestehenden Aufgaben sofort speichern (wie in der Liste)
    if (existing && existing.subtasks[s.id]) {
      data.updateSubtask(existing.id, s.id, { done });
      baseline.current = { ...baseline.current, subtasks: baseline.current.subtasks.map((x) => (x.id === s.id ? { ...x, done } : x)) };
    }
  };

  const reminderPreview = useMemo(() => {
    const at = computeReminderAt({ dueDate: draft.dueDate, dueTime: draft.dueTime, tz: existing?.tz ?? Intl.DateTimeFormat().resolvedOptions().timeZone, reminder: draft.reminder });
    if (at === null) return null;
    const z = instantToZoned(at, Intl.DateTimeFormat().resolvedOptions().timeZone);
    return { past: at < Date.now(), text: `${formatDateShort(z.date)}, ${z.time} Uhr` };
  }, [draft.dueDate, draft.dueTime, draft.reminder, existing?.tz]);

  const done = existing?.status === 'done';

  return (
    <>
      <Sheet
        open
        onOpenChange={(o) => !o && requestClose()}
        title={existing ? 'Aufgabe bearbeiten' : 'Neue Aufgabe'}
        wide
        footer={
          <div className="flex items-center gap-2">
            {existing && (
              <>
                <IconButton
                  label="In den Papierkorb"
                  className="text-danger hover:bg-danger-soft hover:text-danger"
                  onClick={() => {
                    data.trashTask(existing.id);
                    toast({ text: 'In den Papierkorb verschoben', action: { label: 'Rückgängig', run: () => data.restoreTask(existing.id) } });
                    onClose();
                  }}
                >
                  <Trash className="size-5" />
                </IconButton>
                <Button
                  variant="ghost"
                  onClick={() => {
                    if (done) data.reopenTask(existing.id);
                    else data.completeTask(existing.id);
                    if (dirty) save();
                    else onClose();
                  }}
                >
                  {done ? <RotateCcw className="size-4" /> : <Check className="size-4" />}
                  <span className="hidden sm:inline">{done ? 'Wieder öffnen' : 'Erledigt'}</span>
                </Button>
              </>
            )}
            <div className="flex-1" />
            <Button variant="ghost" onClick={requestClose}>
              Abbrechen
            </Button>
            <Button variant="primary" onClick={save}>
              Speichern
            </Button>
          </div>
        }
      >
        <div className="space-y-5">
          {/* Titel & Beschreibung */}
          <div className="space-y-2">
            <input
              autoFocus={!existing}
              data-autofocus={!existing ? '' : undefined}
              value={draft.title}
              maxLength={300}
              onChange={(e) => {
                set({ title: e.target.value });
                setTitleError(false);
              }}
              onKeyDown={(e) => e.key === 'Enter' && save()}
              placeholder="Was ist zu tun?"
              aria-label="Titel"
              className={cn(inputClass, 'text-[17px] font-medium', titleError && 'border-danger')}
            />
            {titleError && <p className="text-sm text-danger">Bitte gib einen Titel ein.</p>}
            <textarea
              value={draft.notes}
              maxLength={5000}
              onChange={(e) => set({ notes: e.target.value })}
              placeholder="Beschreibung (optional)"
              aria-label="Beschreibung"
              rows={2}
              className={cn(inputClass, 'resize-y')}
            />
          </div>

          {/* Fälligkeit */}
          <Field icon={<CalendarDays className="size-4" />} label="Fällig">
            <div className="scrollbar-thin -mx-1 flex gap-2 overflow-x-auto px-1 pb-1">
              {quickDates().map((q) => (
                <Chip key={q.label} active={draft.dueDate === q.date} onClick={() => set({ dueDate: q.date, dueTime: q.date ? draft.dueTime : null })}>
                  {q.label}
                </Chip>
              ))}
            </div>
            <div className="mt-2 grid grid-cols-2 gap-2">
              <input
                type="date"
                value={draft.dueDate ?? ''}
                onChange={(e) => set({ dueDate: isValidISODate(e.target.value) ? e.target.value : null })}
                aria-label="Fälligkeitsdatum"
                className={inputClass}
              />
              <div className="relative">
                <input
                  type="time"
                  value={draft.dueTime ?? ''}
                  disabled={!draft.dueDate}
                  onChange={(e) => set({ dueTime: isValidTime(e.target.value) ? e.target.value : null })}
                  aria-label="Uhrzeit"
                  className={cn(inputClass, 'disabled:opacity-50')}
                />
                {draft.dueTime && (
                  <button type="button" aria-label="Uhrzeit entfernen" onClick={() => set({ dueTime: null })} className="absolute top-1/2 right-9 -translate-y-1/2 p-1 text-faint hover:text-text">
                    <X className="size-4" />
                  </button>
                )}
              </div>
            </div>
          </Field>

          {/* Priorität */}
          <Field icon={<Flag className="size-4" />} label="Priorität">
            <Segmented
              value={draft.priority}
              onChange={(priority) => set({ priority })}
              className="w-full"
              options={PRIORITIES.map((p) => ({
                value: p.value,
                label: (
                  <span className="inline-flex items-center gap-1.5">
                    <span className="size-2 rounded-full" style={{ background: PRIORITY_COLOR[p.value] }} />
                    {p.label}
                  </span>
                ),
              }))}
            />
          </Field>

          {/* Kategorie */}
          <Field label="Kategorie">
            <div className="flex flex-wrap gap-2">
              <Chip active={draft.categoryId === null} onClick={() => set({ categoryId: null })}>
                Keine
              </Chip>
              {data.categories.map((c) => (
                <Chip
                  key={c.id}
                  active={draft.categoryId === c.id}
                  onClick={() => set({ categoryId: c.id })}
                  className={draft.categoryId === c.id ? '!border-transparent' : ''}
                  style={draft.categoryId === c.id ? { ...catStyle(c.color), boxShadow: `inset 0 0 0 1.5px var(--cat-${c.color})` } : undefined}
                >
                  <CategoryIcon icon={c.icon} className="size-4" />
                  {c.name}
                </Chip>
              ))}
            </div>
          </Field>

          {/* Erinnerung */}
          <Field icon={<Bell className="size-4" />} label="Erinnerung">
            <ReminderEditor
              value={draft.reminder}
              onChange={(reminder) => set({ reminder })}
              hasDate={!!draft.dueDate}
              hasTime={!!draft.dueTime}
              defaultTime={data.settings.defaultReminderTime}
              dueDate={draft.dueDate}
            />
            {reminderPreview && (
              <p className={cn('mt-2 flex items-center gap-1.5 text-sm', reminderPreview.past ? 'text-warn' : 'text-muted')}>
                <Clock className="size-3.5" />
                {reminderPreview.past ? 'Zeitpunkt liegt in der Vergangenheit: ' : 'Erinnerung am '}
                {reminderPreview.text}
              </p>
            )}
          </Field>

          {/* Wiederholung */}
          <Field icon={<Repeat className="size-4" />} label="Wiederholung">
            <RecurrenceEditor value={draft.recurrence} dueDate={draft.dueDate} onChange={(recurrence) => set({ recurrence })} />
          </Field>

          {/* Unteraufgaben */}
          <Field label={`Unteraufgaben${draft.subtasks.length ? ` · ${draft.subtasks.filter((s) => s.done).length} von ${draft.subtasks.length} erledigt` : ''}`}>
            <SubtaskEditor
              subtasks={draft.subtasks}
              onChange={(subtasks) => set({ subtasks })}
              onToggle={toggleSubtask}
            />
          </Field>
        </div>
      </Sheet>
      <ConfirmDialog
        open={confirmDiscard}
        onOpenChange={setConfirmDiscard}
        title="Änderungen verwerfen?"
        text="Deine Änderungen an dieser Aufgabe wurden noch nicht gespeichert."
        confirmLabel="Verwerfen"
        danger
        onConfirm={onClose}
      />
    </>
  );
}

function Field({ icon, label, children }: { icon?: ReactNode; label: string; children: ReactNode }) {
  return (
    <section>
      <div className="mb-2 flex items-center gap-1.5 text-sm font-medium text-muted">
        {icon}
        {label}
      </div>
      {children}
    </section>
  );
}

// ---------- Erinnerung ----------

type ReminderChoice = 'none' | 'dayOf' | 'dayBefore' | 'atDue' | 'min15' | 'hour1' | 'custom';

function choiceOf(r: ReminderRule): ReminderChoice {
  if (r.type === 'day') return r.daysBefore === 0 ? 'dayOf' : 'dayBefore';
  if (r.type === 'before') return r.minutes === 0 ? 'atDue' : r.minutes === 15 ? 'min15' : 'hour1';
  if (r.type === 'custom') return 'custom';
  return 'none';
}

function ReminderEditor({
  value,
  onChange,
  hasDate,
  hasTime,
  defaultTime,
  dueDate,
}: {
  value: ReminderRule;
  onChange: (r: ReminderRule) => void;
  hasDate: boolean;
  hasTime: boolean;
  defaultTime: string;
  dueDate: string | null;
}) {
  const choice = choiceOf(value);
  const time = value.type === 'day' ? value.time : defaultTime;
  const options: { value: ReminderChoice; label: string; disabled?: boolean }[] = [
    { value: 'none', label: 'Keine' },
    { value: 'dayOf', label: 'Am Fälligkeitstag', disabled: !hasDate },
    { value: 'dayBefore', label: 'Einen Tag vorher', disabled: !hasDate },
    { value: 'atDue', label: 'Zur Fälligkeit', disabled: !hasTime },
    { value: 'min15', label: '15 Minuten vorher', disabled: !hasTime },
    { value: 'hour1', label: 'Eine Stunde vorher', disabled: !hasTime },
    { value: 'custom', label: 'Individuell' },
  ];
  const pick = (c: ReminderChoice) => {
    switch (c) {
      case 'none':
        return onChange({ type: 'none' });
      case 'dayOf':
        return onChange({ type: 'day', daysBefore: 0, time });
      case 'dayBefore':
        return onChange({ type: 'day', daysBefore: 1, time });
      case 'atDue':
        return onChange({ type: 'before', minutes: 0 });
      case 'min15':
        return onChange({ type: 'before', minutes: 15 });
      case 'hour1':
        return onChange({ type: 'before', minutes: 60 });
      case 'custom':
        return onChange({ type: 'custom', date: dueDate ?? todayISO(), time });
    }
  };
  return (
    <div className="space-y-2">
      <div className="flex flex-wrap gap-2">
        {options.map((o) => (
          <Chip key={o.value} active={choice === o.value} onClick={() => !o.disabled && pick(o.value)} className={o.disabled ? 'pointer-events-none opacity-40' : ''}>
            {o.label}
          </Chip>
        ))}
      </div>
      {!hasTime && <p className="text-xs text-faint">„Zur Fälligkeit“ und „… vorher“ sind verfügbar, sobald eine Uhrzeit gesetzt ist.</p>}
      {value.type === 'day' && (
        <label className="flex items-center gap-2 text-sm text-muted">
          um
          <input
            type="time"
            value={value.time}
            onChange={(e) => isValidTime(e.target.value) && onChange({ ...value, time: e.target.value })}
            className={cn(inputClass, 'w-32')}
            aria-label="Uhrzeit der Erinnerung"
          />
          Uhr
        </label>
      )}
      {value.type === 'custom' && (
        <div className="grid grid-cols-2 gap-2">
          <input
            type="date"
            value={value.date}
            onChange={(e) => isValidISODate(e.target.value) && onChange({ ...value, date: e.target.value })}
            className={inputClass}
            aria-label="Datum der Erinnerung"
          />
          <input
            type="time"
            value={value.time}
            onChange={(e) => isValidTime(e.target.value) && onChange({ ...value, time: e.target.value })}
            className={inputClass}
            aria-label="Uhrzeit der Erinnerung"
          />
        </div>
      )}
    </div>
  );
}

// ---------- Wiederholung ----------

const FREQS: { value: RecurrenceRule['freq'] | 'none'; label: string }[] = [
  { value: 'none', label: 'Nie' },
  { value: 'daily', label: 'Täglich' },
  { value: 'weekly', label: 'Wöchentlich' },
  { value: 'monthly', label: 'Monatlich' },
  { value: 'yearly', label: 'Jährlich' },
];

const UNIT: Record<RecurrenceRule['freq'], [string, string]> = {
  daily: ['Tag', 'Tage'],
  weekly: ['Woche', 'Wochen'],
  monthly: ['Monat', 'Monate'],
  yearly: ['Jahr', 'Jahre'],
};

function RecurrenceEditor({
  value,
  dueDate,
  onChange,
}: {
  value: RecurrenceRule | null;
  dueDate: string | null;
  onChange: (r: RecurrenceRule | null) => void;
}) {
  const anchor = dueDate ?? todayISO();
  const setFreq = (f: RecurrenceRule['freq'] | 'none') => {
    if (f === 'none') return onChange(null);
    const wd = new Date(anchor + 'T12:00:00').getDay() || 7;
    onChange({
      freq: f,
      interval: value?.interval ?? 1,
      mode: value?.mode ?? 'schedule',
      anchor,
      ...(f === 'weekly' ? { weekdays: value?.weekdays?.length ? value.weekdays : [wd] } : {}),
    });
  };
  return (
    <div className="space-y-3">
      <div className="flex flex-wrap gap-2">
        {FREQS.map((f) => (
          <Chip key={f.value} active={(value?.freq ?? 'none') === f.value} onClick={() => setFreq(f.value)}>
            {f.label}
          </Chip>
        ))}
      </div>
      {value && (
        <div className="space-y-3 rounded-xl bg-surface-2 p-3">
          <label className="flex items-center gap-2 text-sm text-muted">
            Alle
            <input
              type="number"
              min={1}
              max={365}
              inputMode="numeric"
              value={value.interval}
              onChange={(e) => onChange({ ...value, interval: Math.max(1, Math.min(365, Number(e.target.value) || 1)) })}
              className={cn(inputClass, 'w-20 bg-surface text-center')}
              aria-label="Intervall"
            />
            {UNIT[value.freq][value.interval === 1 ? 0 : 1]}
          </label>
          {value.freq === 'weekly' && (
            <div className="flex flex-wrap gap-1.5" role="group" aria-label="Wochentage">
              {[1, 2, 3, 4, 5, 6, 7].map((d) => {
                const on = value.weekdays?.includes(d);
                return (
                  <button
                    key={d}
                    type="button"
                    aria-pressed={on}
                    onClick={() => {
                      const set = new Set(value.weekdays ?? []);
                      if (on) set.delete(d);
                      else set.add(d);
                      if (set.size) onChange({ ...value, weekdays: [...set].sort() });
                    }}
                    className={cn('size-10 rounded-full text-sm font-medium transition-colors', on ? 'bg-accent text-white' : 'bg-surface text-muted hover:text-text')}
                  >
                    {weekdayShort(d)}
                  </button>
                );
              })}
            </div>
          )}
          <Segmented
            value={value.mode}
            onChange={(mode) => onChange({ ...value, mode })}
            className="w-full"
            options={[
              { value: 'schedule', label: 'Nach festem Plan' },
              { value: 'completion', label: 'Ab Erledigung' },
            ]}
          />
          <p className="text-xs text-muted">
            {describeRecurrence({ ...value, anchor })}.{' '}
            {value.mode === 'schedule'
              ? 'Verpasste Termine werden übersprungen – nach dem Abhaken erscheint der nächste Termin ab heute.'
              : 'Der nächste Termin wird ab dem Tag des Abhakens berechnet.'}
            {!dueDate && ' Ohne Datum beginnt die Serie heute.'}
          </p>
        </div>
      )}
    </div>
  );
}

// ---------- Unteraufgaben ----------

function SubtaskEditor({
  subtasks,
  onChange,
  onToggle,
}: {
  subtasks: Subtask[];
  onChange: (s: Subtask[]) => void;
  onToggle: (s: Subtask) => void;
}) {
  const [text, setText] = useState('');
  const dragId = useRef<string | null>(null);
  const add = () => {
    const title = text.trim();
    if (!title) return;
    onChange([...subtasks, { id: newId(), title, done: false, order: subtasks.length }]);
    setText('');
  };
  return (
    <div className="space-y-1.5">
      {subtasks.map((s) => (
        <div
          key={s.id}
          className="group flex items-center gap-2 rounded-xl bg-surface-2 py-1 pr-1 pl-3"
          draggable
          onDragStart={() => (dragId.current = s.id)}
          onDragOver={(e) => e.preventDefault()}
          onDrop={() => {
            const from = subtasks.findIndex((x) => x.id === dragId.current);
            const to = subtasks.findIndex((x) => x.id === s.id);
            if (from < 0 || from === to) return;
            const list = [...subtasks];
            const [m] = list.splice(from, 1);
            list.splice(to, 0, m);
            onChange(list);
          }}
        >
          <GripVertical className="hidden size-4 shrink-0 cursor-grab text-faint md:block" />
          <CheckButton size="sm" checked={s.done} onToggle={() => onToggle(s)} label={`${s.title} erledigt`} />
          <input
            value={s.title}
            maxLength={300}
            onChange={(e) => onChange(subtasks.map((x) => (x.id === s.id ? { ...x, title: e.target.value } : x)))}
            onBlur={(e) => !e.target.value.trim() && onChange(subtasks.filter((x) => x.id !== s.id))}
            aria-label="Unteraufgabe"
            className={cn('min-w-0 flex-1 bg-transparent py-1.5 text-[15px] outline-none', s.done && 'text-muted line-through')}
          />
          <IconButton label="Unteraufgabe entfernen" className="size-9" onClick={() => onChange(subtasks.filter((x) => x.id !== s.id))}>
            <X className="size-4" />
          </IconButton>
        </div>
      ))}
      <div className="flex gap-2">
        <input
          value={text}
          maxLength={300}
          onChange={(e) => setText(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter') {
              e.preventDefault();
              add();
            }
          }}
          placeholder="Unteraufgabe hinzufügen"
          aria-label="Neue Unteraufgabe"
          className={inputClass}
        />
        <IconButton label="Unteraufgabe hinzufügen" onClick={add} className="size-11 bg-surface-2">
          <Plus className="size-5" />
        </IconButton>
      </div>
    </div>
  );
}
