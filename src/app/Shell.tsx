import { GcalResumeBanner } from '../features/gcal/GcalSettings';
import { BriefcaseBusiness, CalendarDays, ChartColumn, LayoutDashboard, ListTodo, NotebookPen, Plus, Settings } from 'lucide-react';
import { isUploadReminder } from '../features/shifts/uploadReminder';
import { useEffect, useRef, type ReactNode } from 'react';
import { NavLink, useLocation, useNavigate, useSearchParams } from 'react-router-dom';
import { useData } from '../data/store';
import { isOpen } from '../domain/tasks';
import { cn } from '../lib/cn';
import { useEditor } from '../features/editor/TaskEditor';
import { useReminderEngine } from '../features/reminders/useReminders';
import { CategoryIcon, catColor } from '../ui/icons';
import { SyncBadge } from './SyncBadge';
import { useTheme } from './theme';

const NAV = [
  { to: '/', label: 'Übersicht', icon: LayoutDashboard },
  { to: '/aufgaben', label: 'Aufgaben', icon: ListTodo },
  { to: '/kalender', label: 'Kalender', icon: CalendarDays },
  { to: '/dienstplan', label: 'Dienstplan', icon: BriefcaseBusiness },
  { to: '/notizen', label: 'Notizen', icon: NotebookPen },
  { to: '/statistik', label: 'Statistik', icon: ChartColumn },
  { to: '/einstellungen', label: 'Einstellungen', icon: Settings },
];

export function Shell({ children }: { children: ReactNode }) {
  const data = useData();
  const editor = useEditor();
  const navigate = useNavigate();
  const location = useLocation();
  const [params, setParams] = useSearchParams();
  useTheme(data.settings.theme);
  useReminderEngine();
  const tasksRef = useRef(data.tasksById);
  tasksRef.current = data.tasksById;

  // Aufgabe aus Benachrichtigung/Link öffnen (?task=…)
  useEffect(() => {
    const id = params.get('task');
    if (id && data.ready) {
      const t = data.tasksById.get(id);
      // Donnerstags-Erinnerung → direkt zum Hochladen
      if (t && isUploadReminder(t) && t.status === 'open') {
        navigate('/dienstplan?hochladen=1', { replace: true });
        return;
      }
      if (t) editor.openTask(id);
      params.delete('task');
      setParams(params, { replace: true });
    }
    if (params.get('neu') === '1') {
      editor.openNew();
      params.delete('neu');
      setParams(params, { replace: true });
    }
  }, [params, data.ready, data.tasksById, editor, setParams, navigate]);

  useEffect(() => {
    const onMsg = (e: MessageEvent) => {
      if (e.data?.type === 'open-task' && typeof e.data.taskId === 'string') {
        const t = tasksRef.current.get(e.data.taskId);
        if (t && isUploadReminder(t) && t.status === 'open') navigate('/dienstplan?hochladen=1');
        else editor.openTask(e.data.taskId);
      }
    };
    navigator.serviceWorker?.addEventListener('message', onMsg);
    return () => navigator.serviceWorker?.removeEventListener('message', onMsg);
  }, [editor, navigate]);

  // Tastenkürzel am PC: N = neue Aufgabe, / = Suche
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const el = e.target as HTMLElement;
      if (e.ctrlKey || e.metaKey || e.altKey || el.closest('input, textarea, [contenteditable], [role="dialog"]')) return;
      if (e.key === 'n' || e.key === 'N') {
        e.preventDefault();
        editor.openNew();
      } else if (e.key === '/') {
        e.preventDefault();
        navigate('/aufgaben?suche=1');
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [editor, navigate]);

  const openCount = data.tasks.filter(isOpen).length;

  return (
    <div className="flex min-h-full">
      {/* Seitenleiste (PC/Tablet) */}
      <aside className="sticky top-0 hidden h-dvh w-64 shrink-0 flex-col border-r border-line bg-surface/70 px-3 py-5 backdrop-blur md:flex lg:w-72">
        <div className="flex items-center gap-3 px-3">
          <img src={`${import.meta.env.BASE_URL}favicon.svg`} alt="" className="size-9" />
          <div className="min-w-0">
            <p className="font-semibold leading-tight">To Do's</p>
            <SyncBadge sync={data.sync} />
          </div>
        </div>
        <button
          type="button"
          onClick={() => editor.openNew()}
          className="mx-1 mt-6 flex h-11 items-center gap-2 rounded-xl bg-accent px-4 font-medium text-white shadow-card transition hover:bg-accent-hover"
        >
          <Plus className="size-5" /> Neue Aufgabe
          <kbd className="ml-auto rounded-md bg-white/20 px-1.5 text-xs">N</kbd>
        </button>
        <nav className="mt-6 space-y-1">
          {NAV.map(({ to, label, icon: Icon }) => (
            <NavLink
              key={to}
              to={to}
              end={to === '/'}
              className={({ isActive }) =>
                cn(
                  'flex h-11 items-center gap-3 rounded-xl px-3 text-[15px] font-medium transition-colors',
                  isActive ? 'bg-accent-soft text-accent-text' : 'text-muted hover:bg-surface-2 hover:text-text',
                )
              }
            >
              <Icon className="size-5" />
              {label}
              {to === '/aufgaben' && openCount > 0 && <span className="ml-auto text-xs text-faint">{openCount}</span>}
            </NavLink>
          ))}
        </nav>
        <div className="mt-8 px-3 text-[12px] font-semibold tracking-wide text-faint uppercase">Kategorien</div>
        <div className="scrollbar-thin mt-2 flex-1 space-y-0.5 overflow-y-auto">
          {data.categories.map((c) => {
            const n = data.tasks.filter((t) => isOpen(t) && t.categoryId === c.id).length;
            const active = location.pathname === '/aufgaben' && params.get('kategorie') === c.id;
            return (
              <NavLink
                key={c.id}
                to={`/aufgaben?kategorie=${c.id}`}
                className={cn(
                  'flex h-9 items-center gap-3 rounded-lg px-3 text-sm transition-colors',
                  active ? 'bg-surface-2 text-text' : 'text-muted hover:bg-surface-2 hover:text-text',
                )}
              >
                <span style={{ color: catColor(c.color) }}>
                  <CategoryIcon icon={c.icon} className="size-4" />
                </span>
                <span className="truncate">{c.name}</span>
                {n > 0 && <span className="ml-auto text-xs text-faint">{n}</span>}
              </NavLink>
            );
          })}
        </div>
      </aside>

      <main className="min-w-0 flex-1 pb-[calc(5.5rem+env(safe-area-inset-bottom))] md:pb-10">
          <GcalResumeBanner />
          {children}
        </main>

      {/* Plus-Button (Handy) – rechts unten, gut mit dem Daumen erreichbar */}
      <button
        type="button"
        aria-label={location.pathname === '/notizen' ? 'Neue Notiz' : 'Neue Aufgabe'}
        onClick={() =>
          location.pathname === '/notizen'
            ? navigate('/notizen?notiz=neu')
            : editor.openNew(location.pathname === '/aufgaben' && params.get('kategorie') ? { categoryId: params.get('kategorie') } : {})
        }
        className="fixed right-4 bottom-[calc(5.25rem+env(safe-area-inset-bottom))] z-30 grid size-14 place-items-center rounded-2xl bg-accent text-white shadow-pop transition active:scale-95 md:hidden"
      >
        <Plus className="size-7" />
      </button>

      {/* Untere Navigationsleiste (Handy) */}
      <nav className="safe-bottom fixed inset-x-0 bottom-0 z-30 border-t border-line bg-surface/90 backdrop-blur-lg md:hidden">
        <div className="mx-auto flex h-16 max-w-lg items-stretch">
          {/* Statistik steht auf dem Handy unter „Mehr“, damit die Leiste nicht zu eng wird */}
          {NAV.filter((n) => n.to !== '/statistik').map(({ to, label, icon: Icon }) => (
            <NavLink
              key={to}
              to={to}
              end={to === '/'}
              className={({ isActive }) =>
                cn('flex flex-1 flex-col items-center justify-center gap-1 text-[11px] font-medium transition-colors', isActive ? 'text-accent-text' : 'text-faint')
              }
            >
              {({ isActive }) => (
                <>
                  <span className={cn('grid h-7 w-12 place-items-center rounded-full transition-colors', isActive && 'bg-accent-soft')}>
                    <Icon className="size-5" />
                  </span>
                  {label === 'Einstellungen' ? 'Mehr' : label}
                </>
              )}
            </NavLink>
          ))}
        </div>
      </nav>
    </div>
  );
}

/** Kopfzeile einer Seite */
export function PageHeader({ title, subtitle, right }: { title: string; subtitle?: ReactNode; right?: ReactNode }) {
  const { sync } = useData();
  return (
    <header className="px-4 pt-[calc(1.25rem+env(safe-area-inset-top))] pb-3 md:px-8 md:pt-8">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <h1 className="text-[26px] leading-tight font-semibold tracking-tight md:text-3xl">{title}</h1>
          {subtitle && <p className="mt-1 text-[15px] text-muted">{subtitle}</p>}
        </div>
        <div className="flex shrink-0 items-center gap-1">
          <span className="md:hidden">
            <SyncBadge sync={sync} compact />
          </span>
          {right}
        </div>
      </div>
    </header>
  );
}
