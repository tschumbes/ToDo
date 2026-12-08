import * as Menu from '@radix-ui/react-dropdown-menu';
import { ArrowUpDown, Check, ChevronDown, Eye, EyeOff, Inbox, Search, X } from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { PageHeader } from '../../app/Shell';
import { useData } from '../../data/store';
import { diffDays, todayISO } from '../../domain/dates';
import { compareTasks, isDone, isOpen, matchesSearch, type SortKey } from '../../domain/tasks';
import type { Priority, Task } from '../../domain/types';
import { cn } from '../../lib/cn';
import { usePref } from '../../lib/prefs';
import { CategoryIcon, catStyle } from '../../ui/icons';
import { Button, Chip, EmptyState, IconButton, Segmented, SectionTitle } from '../../ui/primitives';
import { PRIORITY_COLOR, useEditor } from '../editor/TaskEditor';
import { useCompletion } from './completion';
import { TaskItem } from './TaskItem';

type TimeFilter = 'alle' | 'heute' | 'ueberfaellig' | 'woche' | 'ohne';

const TIME_FILTERS: { value: TimeFilter; label: string }[] = [
  { value: 'alle', label: 'Alle' },
  { value: 'heute', label: 'Heute' },
  { value: 'ueberfaellig', label: 'Überfällig' },
  { value: 'woche', label: '7 Tage' },
  { value: 'ohne', label: 'Ohne Datum' },
];

const SORTS: { value: SortKey; label: string }[] = [
  { value: 'due', label: 'Fälligkeit' },
  { value: 'priority', label: 'Priorität' },
  { value: 'created', label: 'Neueste zuerst' },
  { value: 'title', label: 'Titel (A–Z)' },
];

const PRIOS: { value: Priority; label: string }[] = [
  { value: 'high', label: 'Hoch' },
  { value: 'medium', label: 'Mittel' },
  { value: 'low', label: 'Niedrig' },
];

function matchesTime(t: Task, f: TimeFilter, today: string): boolean {
  switch (f) {
    case 'alle':
      return true;
    case 'heute':
      return t.dueDate === today;
    case 'ueberfaellig':
      return !!t.dueDate && t.dueDate < today;
    case 'woche':
      return !!t.dueDate && diffDays(today, t.dueDate) >= 0 && diffDays(today, t.dueDate) <= 7;
    case 'ohne':
      return !t.dueDate;
  }
}

export function TasksPage() {
  const data = useData();
  const editor = useEditor();
  const { lingering } = useCompletion();
  const [params, setParams] = useSearchParams();
  const [sort, setSort] = usePref<SortKey>('sort', 'due');
  const [showDone, setShowDone] = usePref('showCompleted', true);
  const [doneLimit, setDoneLimit] = useState(30);
  const searchRef = useRef<HTMLInputElement>(null);

  const query = params.get('q') ?? '';
  const status = params.get('status') === 'erledigt' ? 'erledigt' : 'offen';
  const time = (params.get('zeit') as TimeFilter) || 'alle';
  const categoryId = params.get('kategorie');
  const prio = params.get('prio') as Priority | null;
  const today = todayISO();

  const setParam = (key: string, value: string | null) => {
    const p = new URLSearchParams(params);
    if (value === null || value === '') p.delete(key);
    else p.set(key, value);
    setParams(p, { replace: true });
  };

  useEffect(() => {
    if (params.get('suche') === '1') {
      searchRef.current?.focus();
      setParam('suche', null);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [params]);

  const filtered = useMemo(() => {
    const pass = (t: Task) =>
      matchesTime(t, time, today) &&
      (!categoryId || t.categoryId === categoryId) &&
      (!prio || t.priority === prio) &&
      matchesSearch(t, query, data.categoriesById);
    const open = data.tasks.filter((t) => (isOpen(t) || (lingering.has(t.id) && !t.deletedAt)) && pass(t)).sort(compareTasks(sort));
    const done = data.tasks
      .filter((t) => isDone(t) && !lingering.has(t.id) && pass(t))
      .sort((a, b) => (b.completedAt ?? 0) - (a.completedAt ?? 0));
    return { open, done };
  }, [data.tasks, data.categoriesById, lingering, time, today, categoryId, prio, query, sort]);

  const activeFilters = (time !== 'alle' ? 1 : 0) + (categoryId ? 1 : 0) + (prio ? 1 : 0);
  const category = categoryId ? data.categoriesById.get(categoryId) : undefined;
  const list = status === 'offen' ? filtered.open : filtered.done;

  return (
    <div className="mx-auto max-w-4xl">
      <PageHeader
        title={category ? category.name : 'Meine Aufgaben'}
        subtitle={`${filtered.open.length} offen · ${filtered.done.length} erledigt`}
        right={<SortMenu value={sort} onChange={setSort} />}
      />

      <div className="space-y-3 px-4 md:px-8">
        {/* Suche */}
        <div className="relative">
          <Search className="pointer-events-none absolute top-1/2 left-3.5 size-5 -translate-y-1/2 text-faint" />
          <input
            ref={searchRef}
            type="search"
            value={query}
            onChange={(e) => setParam('q', e.target.value)}
            placeholder="Suchen in Titel, Beschreibung, Kategorie, Unteraufgaben …"
            aria-label="Aufgaben durchsuchen"
            className="h-12 w-full rounded-2xl border border-line bg-surface pr-11 pl-11 text-[15px] shadow-card outline-none placeholder:text-faint focus:border-accent [&::-webkit-search-cancel-button]:hidden"
          />
          {query && (
            <IconButton label="Suche leeren" className="absolute top-1/2 right-1 -translate-y-1/2" onClick={() => setParam('q', null)}>
              <X className="size-4" />
            </IconButton>
          )}
        </div>

        {/* Status */}
        <Segmented
          value={status}
          onChange={(v) => setParam('status', v === 'offen' ? null : v)}
          className="w-full md:w-auto"
          options={[
            { value: 'offen', label: `Offen (${filtered.open.length})` },
            { value: 'erledigt', label: `Erledigt (${filtered.done.length})` },
          ]}
        />

        {/* Filter */}
        <div className="scrollbar-thin -mx-4 flex gap-2 overflow-x-auto px-4 pb-1 md:mx-0 md:flex-wrap md:px-0">
          {TIME_FILTERS.map((f) => (
            <Chip key={f.value} active={time === f.value} onClick={() => setParam('zeit', f.value === 'alle' ? null : f.value)}>
              {f.label}
            </Chip>
          ))}
          <span className="mx-1 w-px shrink-0 bg-line" />
          {PRIOS.map((p) => (
            <Chip key={p.value} active={prio === p.value} onClick={() => setParam('prio', prio === p.value ? null : p.value)}>
              <span className="size-2 rounded-full" style={{ background: PRIORITY_COLOR[p.value] }} />
              {p.label}
            </Chip>
          ))}
        </div>
        <div className="scrollbar-thin -mx-4 flex gap-2 overflow-x-auto px-4 pb-1 md:mx-0 md:flex-wrap md:px-0">
          {data.categories.map((c) => (
            <Chip
              key={c.id}
              active={categoryId === c.id}
              onClick={() => setParam('kategorie', categoryId === c.id ? null : c.id)}
              style={categoryId === c.id ? { ...catStyle(c.color), boxShadow: `inset 0 0 0 1.5px var(--cat-${c.color})` } : undefined}
              className={categoryId === c.id ? '!border-transparent' : ''}
            >
              <CategoryIcon icon={c.icon} className="size-4" />
              {c.name}
            </Chip>
          ))}
        </div>
        {(activeFilters > 0 || query) && (
          <button
            type="button"
            className="text-[13px] font-medium text-accent-text hover:underline"
            onClick={() => setParams(status === 'erledigt' ? { status: 'erledigt' } : {}, { replace: true })}
          >
            Filter zurücksetzen
          </button>
        )}

        {/* Liste */}
        <div className="pt-2">
          {list.length === 0 ? (
            <EmptyState
              icon={<Inbox className="size-7" />}
              title={query || activeFilters ? 'Nichts gefunden' : status === 'offen' ? 'Keine offenen Aufgaben' : 'Noch nichts erledigt'}
              text={query || activeFilters ? 'Passe Suche oder Filter an.' : undefined}
              action={
                status === 'offen' && !query ? (
                  <Button variant="primary" onClick={() => editor.openNew(categoryId ? { categoryId } : {})}>
                    Aufgabe anlegen
                  </Button>
                ) : undefined
              }
            />
          ) : (
            <div className="space-y-2">
              {(status === 'erledigt' ? list.slice(0, doneLimit) : list).map((t) => (
                <TaskItem key={t.id} task={t} />
              ))}
              {status === 'erledigt' && list.length > doneLimit && (
                <Button variant="ghost" className="w-full" onClick={() => setDoneLimit((n) => n + 50)}>
                  Weitere anzeigen
                </Button>
              )}
            </div>
          )}
        </div>

        {/* Erledigte separat (ausblendbar) */}
        {status === 'offen' && filtered.done.length > 0 && (
          <section className="pt-6">
            <SectionTitle
              count={filtered.done.length}
              right={
                <button type="button" onClick={() => setShowDone(!showDone)} className="inline-flex items-center gap-1.5 text-[13px] font-medium text-muted hover:text-text">
                  {showDone ? <EyeOff className="size-4" /> : <Eye className="size-4" />}
                  {showDone ? 'Ausblenden' : 'Anzeigen'}
                </button>
              }
            >
              Erledigt
            </SectionTitle>
            {showDone && (
              <div className="space-y-2">
                {filtered.done.slice(0, 10).map((t) => (
                  <TaskItem key={t.id} task={t} />
                ))}
                {filtered.done.length > 10 && (
                  <Button variant="ghost" className="w-full" onClick={() => setParam('status', 'erledigt')}>
                    Alle {filtered.done.length} erledigten anzeigen
                  </Button>
                )}
              </div>
            )}
          </section>
        )}
      </div>
    </div>
  );
}

function SortMenu({ value, onChange }: { value: SortKey; onChange: (v: SortKey) => void }) {
  return (
    <Menu.Root modal={false}>
      <Menu.Trigger asChild>
        <button type="button" className="inline-flex h-10 items-center gap-1.5 rounded-xl px-3 text-sm font-medium text-muted hover:bg-surface-2 hover:text-text" aria-label="Sortierung">
          <ArrowUpDown className="size-4" />
          <span className="hidden sm:inline">{SORTS.find((s) => s.value === value)?.label}</span>
          <ChevronDown className="size-4" />
        </button>
      </Menu.Trigger>
      <Menu.Portal>
        <Menu.Content align="end" sideOffset={4} className="anim-pop z-50 min-w-48 rounded-xl border border-line bg-surface p-1.5 shadow-pop">
          <Menu.Label className="px-3 py-1.5 text-xs font-semibold text-faint uppercase">Sortieren nach</Menu.Label>
          {SORTS.map((s) => (
            <Menu.Item
              key={s.value}
              onSelect={() => onChange(s.value)}
              className={cn('flex cursor-pointer items-center gap-2 rounded-lg px-3 py-2 text-sm outline-none data-[highlighted]:bg-surface-2')}
            >
              {s.label}
              {value === s.value && <Check className="ml-auto size-4 text-accent-text" />}
            </Menu.Item>
          ))}
        </Menu.Content>
      </Menu.Portal>
    </Menu.Root>
  );
}
