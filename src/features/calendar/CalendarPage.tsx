import { ChevronLeft, ChevronRight, Plus } from 'lucide-react';
import { useMemo, useState } from 'react';
import { PageHeader } from '../../app/Shell';
import { useData } from '../../data/store';
import {
  addDays, addMonths, formatDateLong, formatMonthYear, isoWeekday, startOfMonth, startOfWeek, todayISO, weekdayShort,
} from '../../domain/dates';
import { compareTasks } from '../../domain/tasks';
import type { Task } from '../../domain/types';
import { cn } from '../../lib/cn';
import { usePref } from '../../lib/prefs';
import { catColor } from '../../ui/icons';
import { Button, Card, IconButton, Segmented } from '../../ui/primitives';
import { PRIORITY_COLOR, useEditor } from '../editor/TaskEditor';
import { TaskItem } from '../tasks/TaskItem';
import { ShiftChip, SHIFT_STYLE, useShiftsByDate } from '../shifts/ShiftChip';
import { describeShift, type ShiftDay } from '../../domain/shifts';
import { Link } from 'react-router-dom';

type View = 'month' | 'week' | 'day';

export function CalendarPage() {
  const data = useData();
  const editor = useEditor();
  const [view, setView] = usePref<View>('calendarView', 'month');
  const today = todayISO();
  const [cursor, setCursor] = useState(today);
  const shifts = useShiftsByDate();

  const byDate = useMemo(() => {
    const m = new Map<string, Task[]>();
    for (const t of data.tasks) {
      if (t.deletedAt || !t.dueDate) continue;
      const list = m.get(t.dueDate) ?? [];
      list.push(t);
      m.set(t.dueDate, list);
    }
    const sort = compareTasks('due');
    m.forEach((list) => list.sort((a, b) => (a.status === b.status ? sort(a, b) : a.status === 'open' ? -1 : 1)));
    return m;
  }, [data.tasks]);

  const move = (dir: -1 | 1) => {
    if (view === 'month') setCursor(addMonths(startOfMonth(cursor), dir));
    else if (view === 'week') setCursor(addDays(cursor, 7 * dir));
    else setCursor(addDays(cursor, dir));
  };

  const title =
    view === 'month'
      ? formatMonthYear(cursor)
      : view === 'week'
        ? weekTitle(startOfWeek(cursor))
        : formatDateLong(cursor);

  return (
    <div className="mx-auto max-w-6xl">
      <PageHeader title="Kalender" />
      <div className="space-y-4 px-4 md:px-8">
        <div className="flex flex-wrap items-center gap-2">
          <Segmented
            value={view}
            onChange={setView}
            options={[
              { value: 'month', label: 'Monat' },
              { value: 'week', label: 'Woche' },
              { value: 'day', label: 'Tag' },
            ]}
          />
          <div className="ml-auto flex items-center gap-1">
            <IconButton label="Zurück" onClick={() => move(-1)}>
              <ChevronLeft className="size-5" />
            </IconButton>
            <Button size="sm" variant="secondary" onClick={() => setCursor(today)}>
              Heute
            </Button>
            <IconButton label="Weiter" onClick={() => move(1)}>
              <ChevronRight className="size-5" />
            </IconButton>
          </div>
        </div>
        <h2 className="text-lg font-semibold">{title}</h2>

        {view === 'month' && (
          <MonthView
            cursor={cursor}
            today={today}
            byDate={byDate}
            shifts={shifts}
            onSelect={setCursor}
            onOpenDay={(d) => {
              setCursor(d);
              setView('day');
            }}
          />
        )}
        {view === 'week' && <WeekView cursor={cursor} today={today} byDate={byDate} shifts={shifts} onOpenDay={(d) => { setCursor(d); setView('day'); }} />}
        {view === 'day' && <DayList date={cursor} tasks={byDate.get(cursor) ?? []} shift={shifts.get(cursor)} onAdd={() => editor.openNew({ dueDate: cursor })} />}
      </div>
    </div>
  );
}

function weekTitle(monday: string): string {
  const sunday = addDays(monday, 6);
  const [, m1, d1] = monday.split('-').map(Number);
  const [y2, m2, d2] = sunday.split('-').map(Number);
  return m1 === m2 ? `${d1}.–${d2}.${m2}.${y2}` : `${d1}.${m1}. – ${d2}.${m2}.${y2}`;
}

function MonthView({
  cursor,
  today,
  byDate,
  shifts,
  onSelect,
  onOpenDay,
}: {
  cursor: string;
  today: string;
  byDate: Map<string, Task[]>;
  shifts: Map<string, ShiftDay>;
  onSelect: (d: string) => void;
  onOpenDay: (d: string) => void;
}) {
  const editor = useEditor();
  const { categoriesById } = useData();
  const first = startOfMonth(cursor);
  const gridStart = startOfWeek(first);
  const month = cursor.slice(0, 7);
  const days = Array.from({ length: 42 }, (_, i) => addDays(gridStart, i));
  // Letzte Zeile weglassen, wenn sie komplett im Folgemonat liegt
  const visible = days[35].slice(0, 7) !== month ? days.slice(0, 35) : days;
  const selected = byDate.get(cursor) ?? [];

  return (
    <div className="grid gap-5 lg:grid-cols-[1fr_340px]">
      <Card className="overflow-hidden p-2 md:p-3">
        <div className="grid grid-cols-7 pb-1">
          {[1, 2, 3, 4, 5, 6, 7].map((d) => (
            <div key={d} className="py-1 text-center text-xs font-semibold text-faint">
              {weekdayShort(d)}
            </div>
          ))}
        </div>
        <div className="grid grid-cols-7 gap-1">
          {visible.map((d) => {
            const tasks = byDate.get(d) ?? [];
            const open = tasks.filter((t) => t.status === 'open');
            const inMonth = d.slice(0, 7) === month;
            const isSel = d === cursor;
            const overdue = d < today && open.length > 0;
            const shift = shifts.get(d);
            return (
              <button
                key={d}
                type="button"
                onClick={() => onSelect(d)}
                onDoubleClick={() => onOpenDay(d)}
                aria-label={`${formatDateLong(d)}, ${shift ? describeShift(shift) + ', ' : ''}${open.length} offene Aufgaben`}
                aria-pressed={isSel}
                className={cn(
                  'flex min-h-14 flex-col rounded-xl p-1 text-left transition-colors md:min-h-24 md:p-1.5',
                  isSel ? 'bg-accent-soft ring-1 ring-accent/40' : 'hover:bg-surface-2',
                  !inMonth && 'opacity-40',
                )}
              >
                <span
                  className={cn(
                    'mx-auto grid size-7 place-items-center rounded-full text-sm tabular-nums md:mx-0',
                    d === today && 'bg-accent font-semibold text-white',
                    isoWeekday(d) >= 6 && d !== today && 'text-muted',
                  )}
                >
                  {Number(d.slice(8))}
                </span>
                {/* Dienst: Handy als farbige Linie, PC als Markierung */}
                {shift && <span className="mx-auto mt-0.5 h-1 w-6 rounded-full md:hidden" style={{ background: SHIFT_STYLE[shift.kind].color }} />}
                {shift && <ShiftChip day={shift} size="xs" className="mt-1 hidden md:inline-flex" />}
                {/* Handy: Punkte */}
                <span className="mt-1 flex flex-wrap justify-center gap-0.5 md:hidden">
                  {tasks.slice(0, 4).map((t) => (
                    <span
                      key={t.id}
                      className="size-1.5 rounded-full"
                      style={{ background: t.status === 'done' ? 'var(--faint)' : overdue ? 'var(--danger)' : t.categoryId ? catColor(categoriesById.get(t.categoryId)?.color ?? 'slate') : 'var(--accent)' }}
                    />
                  ))}
                </span>
                {/* PC: Titel */}
                <span className="mt-1 hidden min-w-0 space-y-0.5 md:block">
                  {tasks.slice(0, 3).map((t) => (
                    <span
                      key={t.id}
                      role="button"
                      tabIndex={0}
                      onClick={(e) => {
                        e.stopPropagation();
                        editor.openTask(t.id);
                      }}
                      onKeyDown={(e) => e.key === 'Enter' && editor.openTask(t.id)}
                      className={cn(
                        'block truncate rounded-md px-1.5 py-0.5 text-[11px] font-medium',
                        t.status === 'done' ? 'text-faint line-through' : 'bg-surface-2 hover:bg-surface-3',
                      )}
                      style={t.status === 'open' ? { borderLeft: `3px solid ${t.priority === 'high' ? PRIORITY_COLOR.high : t.categoryId ? catColor(categoriesById.get(t.categoryId)?.color ?? 'slate') : 'var(--accent)'}` } : undefined}
                    >
                      {t.dueTime && <span className="mr-1 text-faint">{t.dueTime}</span>}
                      {t.title}
                    </span>
                  ))}
                  {tasks.length > 3 && <span className="block px-1.5 text-[11px] text-faint">+{tasks.length - 3} weitere</span>}
                </span>
              </button>
            );
          })}
        </div>
      </Card>
      <DayList date={cursor} tasks={selected} shift={shifts.get(cursor)} onAdd={() => editor.openNew({ dueDate: cursor })} compact />
    </div>
  );
}

function WeekView({
  cursor,
  today,
  byDate,
  shifts,
  onOpenDay,
}: {
  cursor: string;
  today: string;
  byDate: Map<string, Task[]>;
  shifts: Map<string, ShiftDay>;
  onOpenDay: (d: string) => void;
}) {
  const editor = useEditor();
  const monday = startOfWeek(cursor);
  const days = Array.from({ length: 7 }, (_, i) => addDays(monday, i));
  return (
    <div className="grid gap-3 lg:grid-cols-7 lg:gap-2">
      {days.map((d) => {
        const tasks = byDate.get(d) ?? [];
        return (
          <Card key={d} className={cn('flex flex-col p-3 lg:min-h-80 lg:p-2', d === today && 'ring-1 ring-accent/50')}>
            <div className="mb-2 flex items-center justify-between">
              <button type="button" onClick={() => onOpenDay(d)} className="flex items-baseline gap-1.5 text-left hover:underline">
                <span className={cn('text-xs font-semibold uppercase', d === today ? 'text-accent-text' : 'text-faint')}>{weekdayShort(isoWeekday(d))}</span>
                <span className={cn('text-lg font-semibold tabular-nums', d === today && 'text-accent-text')}>{Number(d.slice(8))}.</span>
              </button>
              <IconButton label={`Aufgabe am ${formatDateLong(d)} anlegen`} className="size-8" onClick={() => editor.openNew({ dueDate: d })}>
                <Plus className="size-4" />
              </IconButton>
            </div>
            {shifts.get(d) && <ShiftChip day={shifts.get(d)!} size="sm" className="mb-2 w-full" />}
            <div className="space-y-1.5">
              {tasks.length === 0 && <p className="text-xs text-faint lg:hidden">Keine Aufgaben</p>}
              {tasks.map((t) => (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => editor.openTask(t.id)}
                  className={cn(
                    'block w-full rounded-lg bg-surface-2 px-2.5 py-2 text-left text-[13px] font-medium hover:bg-surface-3',
                    t.status === 'done' && 'bg-transparent text-faint line-through',
                  )}
                >
                  {t.dueTime && <span className="mr-1.5 text-xs text-faint">{t.dueTime}</span>}
                  {t.title}
                </button>
              ))}
            </div>
          </Card>
        );
      })}
    </div>
  );
}

function DayList({ date, tasks, shift, onAdd, compact }: { date: string; tasks: Task[]; shift?: ShiftDay; onAdd: () => void; compact?: boolean }) {
  return (
    <section>
      {shift && (
        <Link to="/dienstplan" className="mb-3 flex items-center gap-2" aria-label={`Dienst: ${describeShift(shift)} – zum Dienstplan`}>
          <ShiftChip day={shift} className="flex-1" />
        </Link>
      )}
      <div className="mb-2 flex items-center justify-between px-1">
        <h3 className="text-sm font-semibold text-muted">{compact ? formatDateLong(date) : `${tasks.filter((t) => t.status === 'open').length} offen`}</h3>
        <Button size="sm" variant="ghost" onClick={onAdd} className="text-accent-text">
          <Plus className="size-4" /> Aufgabe
        </Button>
      </div>
      {tasks.length === 0 ? (
        <p className="rounded-2xl border border-dashed border-line px-4 py-6 text-center text-sm text-faint">Keine Aufgaben an diesem Tag.</p>
      ) : (
        <div className="space-y-2">
          {tasks.map((t) => (
            <TaskItem key={t.id} task={t} showDate={false} />
          ))}
        </div>
      )}
    </section>
  );
}
