import * as Menu from '@radix-ui/react-dropdown-menu';
import { Bell, CalendarClock, ChevronDown, Ellipsis, Flag, ListChecks, Pencil, Repeat, Trash } from 'lucide-react';
import { memo, useState } from 'react';
import { formatDateShort, relativeDayLabel, toISODate, todayISO } from '../../domain/dates';
import { describeRecurrence } from '../../domain/recurrence';
import { quickDates, sortedSubtasks, subtaskProgress } from '../../domain/tasks';
import type { Priority, Task } from '../../domain/types';
import { useData } from '../../data/store';
import { cn } from '../../lib/cn';
import { CategoryIcon, catStyle } from '../../ui/icons';
import { CheckButton, IconButton, ProgressBar } from '../../ui/primitives';
import { useToast } from '../../ui/toast';
import { PRIORITY_COLOR, useEditor } from '../editor/TaskEditor';
import { useCompletion } from './completion';

const PRIORITY_LABEL: Record<Priority, string> = { high: 'Hoch', medium: 'Mittel', low: 'Niedrig' };

export const TaskItem = memo(function TaskItem({ task, showDate = true }: { task: Task; showDate?: boolean }) {
  const { categoriesById } = useData();
  const editor = useEditor();
  const { toggle, lingering } = useCompletion();
  const [expanded, setExpanded] = useState(false);
  const done = task.status === 'done';
  const today = todayISO();
  const overdue = !done && !!task.dueDate && task.dueDate < today;
  const category = task.categoryId ? categoriesById.get(task.categoryId) : undefined;
  const progress = subtaskProgress(task);

  return (
    <div
      className={cn(
        'anim-item group relative overflow-hidden rounded-2xl border bg-surface transition-[opacity,background-color,border-color] duration-300',
        overdue ? 'border-[color-mix(in_srgb,var(--danger)_28%,var(--border))]' : 'border-line',
        done && 'bg-surface/60',
        lingering.has(task.id) && 'opacity-70',
      )}
    >
      {/* Prioritäts-Akzent */}
      {!done && task.priority === 'high' && (
        <span className="absolute inset-y-3 left-0 w-[3px] rounded-r-full" style={{ background: PRIORITY_COLOR[task.priority] }} aria-hidden />
      )}
      <div className="flex items-start gap-3 py-3 pr-2 pl-4">
        <div className="pt-0.5">
          <CheckButton
            checked={done}
            onToggle={() => toggle(task)}
            color={task.priority === 'high' ? PRIORITY_COLOR.high : undefined}
            label={done ? `„${task.title}“ wieder öffnen` : `„${task.title}“ als erledigt markieren`}
          />
        </div>
        <button type="button" onClick={() => editor.openTask(task.id)} className="min-w-0 flex-1 text-left">
          <span className={cn('strike text-[15px] leading-snug font-medium break-words', done && 'on text-faint')}>{task.title}</span>
          <div className="mt-1 flex flex-wrap items-center gap-x-2.5 gap-y-1 text-[13px] text-muted">
            {showDate && task.dueDate && (
              <span className={cn('inline-flex items-center gap-1', overdue && 'font-medium text-danger', !done && task.dueDate === today && 'font-medium text-accent-text')}>
                {overdue ? 'Überfällig · ' : ''}
                {relativeDayLabel(task.dueDate, today)}
                {task.dueTime && `, ${task.dueTime}`}
              </span>
            )}
            {!showDate && task.dueTime && <span>{task.dueTime} Uhr</span>}
            {category && (
              <span className="inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[12px] font-medium" style={catStyle(category.color)}>
                <CategoryIcon icon={category.icon} className="size-3" />
                {category.name}
              </span>
            )}
            {task.recurrence && (
              <span className="inline-flex items-center" title={describeRecurrence(task.recurrence)}>
                <Repeat className="size-3.5" aria-label="Wiederkehrend" />
              </span>
            )}
            {task.reminderAt && !done && (
              <span className="inline-flex items-center" title="Erinnerung eingestellt">
                <Bell className="size-3.5" aria-label="Erinnerung" />
              </span>
            )}
            {done && task.completedAt && <span>erledigt {formatDateShort(toISODate(new Date(task.completedAt)), today)}</span>}
          </div>
          {task.notes && !done && <p className="mt-1 line-clamp-1 text-[13px] text-faint">{task.notes}</p>}
        </button>
        <TaskMenu task={task} />
      </div>
      {progress.total > 0 && (
        <div className="px-4 pb-3 pl-[3.25rem]">
          <button
            type="button"
            onClick={() => setExpanded((e) => !e)}
            aria-expanded={expanded}
            className="flex w-full items-center gap-2 text-[12px] font-medium text-muted"
          >
            <ListChecks className="size-3.5" />
            {progress.done} von {progress.total}
            <ProgressBar value={progress.done / progress.total} className="max-w-28 flex-1" color={progress.done === progress.total ? 'var(--success)' : undefined} />
            <ChevronDown className={cn('size-4 transition-transform', expanded && 'rotate-180')} />
          </button>
          {expanded && <SubtaskList task={task} />}
        </div>
      )}
    </div>
  );
});

function SubtaskList({ task }: { task: Task }) {
  const { updateSubtask } = useData();
  return (
    <ul className="mt-2 space-y-0.5">
      {sortedSubtasks(task).map((s) => (
        <li key={s.id} className="flex items-center gap-2.5 py-1">
          <CheckButton size="sm" checked={s.done} onToggle={() => updateSubtask(task.id, s.id, { done: !s.done })} label={`${s.title} erledigt`} />
          <span className={cn('strike text-sm', s.done && 'on text-faint')}>{s.title}</span>
        </li>
      ))}
    </ul>
  );
}

const menuItem =
  'flex cursor-pointer items-center gap-2.5 rounded-lg px-3 py-2 text-[14px] outline-none data-[highlighted]:bg-surface-2';

function TaskMenu({ task }: { task: Task }) {
  const data = useData();
  const editor = useEditor();
  const toast = useToast();
  return (
    <Menu.Root modal={false}>
      <Menu.Trigger asChild>
        <IconButton label="Weitere Aktionen" className="opacity-70 group-hover:opacity-100">
          <Ellipsis className="size-5" />
        </IconButton>
      </Menu.Trigger>
      <Menu.Portal>
        <Menu.Content align="end" sideOffset={4} className="anim-pop z-50 min-w-52 rounded-xl border border-line bg-surface p-1.5 shadow-pop">
          <Menu.Item className={menuItem} onSelect={() => editor.openTask(task.id)}>
            <Pencil className="size-4 text-muted" /> Bearbeiten
          </Menu.Item>
          <Menu.Sub>
            <Menu.SubTrigger className={menuItem}>
              <CalendarClock className="size-4 text-muted" /> Verschieben
            </Menu.SubTrigger>
            <Menu.Portal>
              <Menu.SubContent sideOffset={6} className="anim-pop z-50 min-w-44 rounded-xl border border-line bg-surface p-1.5 shadow-pop">
                {quickDates().map((q) => (
                  <Menu.Item
                    key={q.label}
                    className={menuItem}
                    onSelect={() => {
                      data.updateTask(task.id, q.date ? { dueDate: q.date } : { dueDate: null, dueTime: null });
                      toast({ text: q.date ? `Verschoben auf ${formatDateShort(q.date)}` : 'Datum entfernt' });
                    }}
                  >
                    {q.label}
                  </Menu.Item>
                ))}
              </Menu.SubContent>
            </Menu.Portal>
          </Menu.Sub>
          <Menu.Sub>
            <Menu.SubTrigger className={menuItem}>
              <Flag className="size-4 text-muted" /> Priorität
            </Menu.SubTrigger>
            <Menu.Portal>
              <Menu.SubContent sideOffset={6} className="anim-pop z-50 min-w-36 rounded-xl border border-line bg-surface p-1.5 shadow-pop">
                {(['high', 'medium', 'low'] as Priority[]).map((p) => (
                  <Menu.Item key={p} className={menuItem} onSelect={() => data.updateTask(task.id, { priority: p })}>
                    <span className="size-2.5 rounded-full" style={{ background: PRIORITY_COLOR[p] }} />
                    {PRIORITY_LABEL[p]}
                    {task.priority === p && <span className="ml-auto text-accent-text">✓</span>}
                  </Menu.Item>
                ))}
              </Menu.SubContent>
            </Menu.Portal>
          </Menu.Sub>
          <Menu.Separator className="my-1 h-px bg-line" />
          <Menu.Item
            className={cn(menuItem, 'text-danger')}
            onSelect={() => {
              data.trashTask(task.id);
              toast({ text: 'In den Papierkorb verschoben', action: { label: 'Rückgängig', run: () => data.restoreTask(task.id) } });
            }}
          >
            <Trash className="size-4" /> Löschen
          </Menu.Item>
        </Menu.Content>
      </Menu.Portal>
    </Menu.Root>
  );
}
