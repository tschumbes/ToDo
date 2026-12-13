import { BellRing, CalendarClock, CircleCheck, Flame, ListTodo, Sun, X } from 'lucide-react';
import { useMemo, type ReactNode } from 'react';
import { useNavigate } from 'react-router-dom';
import { PageHeader } from '../../app/Shell';
import { useAuth } from '../../data/auth';
import { useData } from '../../data/store';
import { addDays, diffDays, formatDateLong, instantToZoned, startOfWeek, toISODate, todayISO, deviceTimeZone } from '../../domain/dates';
import { compareTasks, isDone, isOpen } from '../../domain/tasks';
import type { Task } from '../../domain/types';
import { cn } from '../../lib/cn';
import { Button, Card, EmptyState, ProgressRing, SectionTitle } from '../../ui/primitives';
import { useEditor } from '../editor/TaskEditor';
import { useMissedReminders } from '../reminders/useReminders';
import { useCompletion } from '../tasks/completion';
import { TaskItem } from '../tasks/TaskItem';
import { ShiftChip, useShiftsByDate } from '../shifts/ShiftChip';

function greeting(): string {
  const h = new Date().getHours();
  if (h < 5) return 'Gute Nacht';
  if (h < 11) return 'Guten Morgen';
  if (h < 18) return 'Hallo';
  return 'Guten Abend';
}

export function Dashboard() {
  const data = useData();
  const { state } = useAuth();
  const editor = useEditor();
  const navigate = useNavigate();
  const { lingering } = useCompletion();
  const today = todayISO();
  const firstName = state.status === 'signedIn' ? state.user.displayName?.split(' ')[0] : undefined;

  const s = useMemo(() => {
    const visible = data.tasks.filter((t) => isOpen(t) || (lingering.has(t.id) && !t.deletedAt));
    const sort = compareTasks('due');
    const overdue = visible.filter((t) => t.dueDate && t.dueDate < today).sort(sort);
    const dueToday = visible.filter((t) => t.dueDate === today).sort(sort);
    const upcoming = visible.filter((t) => t.dueDate && diffDays(today, t.dueDate) >= 1 && diffDays(today, t.dueDate) <= 7).sort(sort);
    const later = visible.filter((t) => t.dueDate && diffDays(today, t.dueDate) > 7).sort(sort);
    const noDate = visible.filter((t) => !t.dueDate).sort(compareTasks('priority'));
    const open = data.tasks.filter(isOpen);
    const done = data.tasks.filter(isDone);
    const doneToday = done.filter((t) => t.completedAt && toISODate(new Date(t.completedAt)) === today).length;
    const weekStart = startOfWeek(today);
    const doneWeek = done.filter((t) => t.completedAt && toISODate(new Date(t.completedAt)) >= weekStart).length;
    const openTodayCount = open.filter((t) => t.dueDate && t.dueDate <= today).length;
    return {
      overdue, dueToday, upcoming, later, noDate,
      openCount: open.length,
      overdueCount: open.filter((t) => t.dueDate && t.dueDate < today).length,
      todayCount: open.filter((t) => t.dueDate === today).length,
      upcomingCount: open.filter((t) => t.dueDate && diffDays(today, t.dueDate) >= 1 && diffDays(today, t.dueDate) <= 7).length,
      doneCount: done.length,
      doneToday,
      doneWeek,
      todayProgress: doneToday + openTodayCount === 0 ? null : doneToday / (doneToday + openTodayCount),
      openTodayCount,
    };
  }, [data.tasks, lingering, today]);

  const empty = s.openCount === 0 && lingering.size === 0;
  const shifts = useShiftsByDate();
  const shiftToday = shifts.get(today);
  const shiftTomorrow = shifts.get(addDays(today, 1));

  return (
    <div className="mx-auto max-w-6xl">
      <PageHeader title={`${greeting()}${firstName ? `, ${firstName}` : ''}`} subtitle={formatDateLong(today)} />
      <div className="grid gap-6 px-4 md:px-8 lg:grid-cols-[1fr_320px]">
        {/* Kennzahlen + Fortschritt (am PC rechts) */}
        <div className="space-y-4 lg:order-2">
          {(shiftToday || shiftTomorrow) && (
            <button type="button" onClick={() => navigate('/dienstplan')} className="block w-full rounded-2xl border border-line bg-surface p-3 text-left shadow-card hover:bg-surface-2">
              <p className="mb-1.5 text-[12px] font-semibold tracking-wide text-faint uppercase">Dienst</p>
              <div className="space-y-1.5 text-[13px]">
                {shiftToday && (
                  <p className="flex items-center gap-2">
                    <span className="w-14 shrink-0 text-muted">Heute</span>
                    <ShiftChip day={shiftToday} size="sm" />
                  </p>
                )}
                {shiftTomorrow && (
                  <p className="flex items-center gap-2">
                    <span className="w-14 shrink-0 text-muted">Morgen</span>
                    <ShiftChip day={shiftTomorrow} size="sm" />
                  </p>
                )}
              </div>
            </button>
          )}
          <div className="grid grid-cols-2 gap-3">
            <Stat icon={<ListTodo className="size-4" />} label="Offen" value={s.openCount} onClick={() => navigate('/aufgaben')} />
            <Stat icon={<Sun className="size-4" />} label="Heute" value={s.todayCount} tone="accent" onClick={() => navigate('/aufgaben?zeit=heute')} />
            <Stat icon={<Flame className="size-4" />} label="Überfällig" value={s.overdueCount} tone={s.overdueCount ? 'danger' : undefined} onClick={() => navigate('/aufgaben?zeit=ueberfaellig')} />
            <Stat icon={<CalendarClock className="size-4" />} label="Nächste 7 Tage" value={s.upcomingCount} onClick={() => navigate('/aufgaben?zeit=woche')} />
          </div>
          <Card className="flex items-center gap-4 p-4">
            <ProgressRing value={s.todayProgress ?? 1}>
              <span className="text-sm font-semibold">{s.todayProgress === null ? '–' : `${Math.round(s.todayProgress * 100)} %`}</span>
            </ProgressRing>
            <div className="min-w-0 text-sm">
              <p className="font-semibold">Dein Fortschritt heute</p>
              <p className="mt-0.5 text-muted">
                {s.todayProgress === null
                  ? 'Für heute steht nichts an.'
                  : s.openTodayCount === 0
                    ? 'Alles für heute erledigt – stark!'
                    : `${s.doneToday} erledigt, ${s.openTodayCount} noch offen`}
              </p>
              <button type="button" onClick={() => navigate('/aufgaben?status=erledigt')} className="mt-1 inline-flex items-center gap-1 text-[13px] text-muted hover:text-text">
                <CircleCheck className="size-3.5 text-success" />
                {s.doneWeek} diese Woche · {s.doneCount} insgesamt
              </button>
            </div>
          </Card>
          <MissedReminders tasks={data.tasksById} />
        </div>

        {/* Aufgabenliste */}
        <div className="min-w-0 space-y-6 lg:order-1">
          {!data.ready ? (
            <ListSkeleton />
          ) : empty ? (
            <Card>
              <EmptyState
                icon={<CircleCheck className="size-7" />}
                title={s.doneCount ? 'Alles erledigt!' : 'Noch keine Aufgaben'}
                text={s.doneCount ? 'Du hast keine offenen Aufgaben. Genieß die freie Zeit.' : 'Lege deine erste Aufgabe an – zum Beispiel „Wohnung aufräumen“.'}
                action={
                  <Button variant="primary" onClick={() => editor.openNew({ dueDate: today })}>
                    Aufgabe anlegen
                  </Button>
                }
              />
            </Card>
          ) : (
            <>
              <Section title="Überfällig" tasks={s.overdue} tone="danger" />
              <Section title="Heute" tasks={s.dueToday} emptyHint={s.overdue.length ? undefined : 'Heute ist nichts fällig.'} onAdd={() => editor.openNew({ dueDate: today })} />
              <Section title="Demnächst" tasks={s.upcoming} />
              <Section title="Später" tasks={s.later} collapsedAfter={5} />
              <Section title="Ohne Datum" tasks={s.noDate} collapsedAfter={8} />
            </>
          )}
        </div>
      </div>
    </div>
  );
}

function Stat({ icon, label, value, tone, onClick }: { icon: ReactNode; label: string; value: number; tone?: 'accent' | 'danger'; onClick: () => void }) {
  return (
    <button type="button" onClick={onClick} className="text-left">
      <Card className="p-4 transition-transform hover:-translate-y-0.5">
        <div
          className={cn(
            'mb-3 grid size-8 place-items-center rounded-lg',
            tone === 'danger' ? 'bg-danger-soft text-danger' : tone === 'accent' ? 'bg-accent-soft text-accent-text' : 'bg-surface-2 text-muted',
          )}
        >
          {icon}
        </div>
        <p className={cn('text-2xl font-semibold tabular-nums', tone === 'danger' && 'text-danger')}>{value}</p>
        <p className="text-[13px] text-muted">{label}</p>
      </Card>
    </button>
  );
}

function Section({
  title,
  tasks,
  tone,
  emptyHint,
  onAdd,
  collapsedAfter,
}: {
  title: string;
  tasks: Task[];
  tone?: 'danger';
  emptyHint?: string;
  onAdd?: () => void;
  collapsedAfter?: number;
}) {
  const navigate = useNavigate();
  if (!tasks.length && !emptyHint) return null;
  const shown = collapsedAfter ? tasks.slice(0, collapsedAfter) : tasks;
  return (
    <section>
      <SectionTitle
        count={tasks.length}
        right={
          onAdd && (
            <button type="button" onClick={onAdd} className="text-[13px] font-medium text-accent-text hover:underline">
              + Hinzufügen
            </button>
          )
        }
      >
        <span className={cn(tone === 'danger' && 'text-danger')}>{title}</span>
      </SectionTitle>
      {tasks.length === 0 ? (
        <p className="rounded-2xl border border-dashed border-line px-4 py-5 text-center text-sm text-faint">{emptyHint}</p>
      ) : (
        <div className="space-y-2">
          {shown.map((t) => (
            <TaskItem key={t.id} task={t} />
          ))}
          {shown.length < tasks.length && (
            <button type="button" onClick={() => navigate('/aufgaben')} className="w-full py-2 text-sm font-medium text-muted hover:text-text">
              {tasks.length - shown.length} weitere anzeigen
            </button>
          )}
        </div>
      )}
    </section>
  );
}

function MissedReminders({ tasks }: { tasks: Map<string, Task> }) {
  const [missed, dismiss] = useMissedReminders();
  const editor = useEditor();
  const items = missed.map((m) => ({ ...m, task: tasks.get(m.id) })).filter((m) => m.task && isOpen(m.task));
  if (!items.length) return null;
  const tz = deviceTimeZone();
  return (
    <Card className="border-[color-mix(in_srgb,var(--warn)_35%,var(--border))] p-4">
      <div className="mb-2 flex items-center justify-between">
        <p className="flex items-center gap-2 text-sm font-semibold">
          <BellRing className="size-4 text-warn" /> Erinnerungen ({items.length})
        </p>
        <button type="button" onClick={() => dismiss()} className="text-[13px] text-muted hover:text-text">
          Alle ausblenden
        </button>
      </div>
      <ul className="space-y-1">
        {items.slice(0, 6).map((m) => {
          const z = instantToZoned(m.at, tz);
          const rel = diffDays(z.date, todayISO());
          return (
            <li key={m.id} className="flex items-center gap-2">
              <button type="button" onClick={() => editor.openTask(m.id)} className="min-w-0 flex-1 truncate py-1 text-left text-sm hover:underline">
                {m.task!.title}
                <span className="ml-2 text-xs text-faint">{rel === 0 ? `heute ${z.time}` : rel === 1 ? `gestern ${z.time}` : addDays(z.date, 0).split('-').reverse().join('.')}</span>
              </button>
              <button type="button" aria-label="Ausblenden" onClick={() => dismiss(m.id)} className="p-1 text-faint hover:text-text">
                <X className="size-4" />
              </button>
            </li>
          );
        })}
      </ul>
    </Card>
  );
}

function ListSkeleton() {
  return (
    <div className="space-y-2" aria-label="Lädt">
      {[0, 1, 2, 3].map((i) => (
        <div key={i} className="h-[68px] animate-pulse rounded-2xl bg-surface-2" />
      ))}
    </div>
  );
}
