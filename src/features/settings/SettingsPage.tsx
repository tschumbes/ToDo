import { Bell, ChartColumn, ChevronRight, Cloud, Download, LogOut, Monitor, Moon, Palette, Pencil, Plus, RotateCcw, Sun, Tag, Trash } from 'lucide-react';
import { useEffect, useState, type ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { PageHeader } from '../../app/Shell';
import { syncLabel, SyncBadge } from '../../app/SyncBadge';
import { useAuth } from '../../data/auth';
import { useData } from '../../data/store';
import { formatDateShort, isValidTime, toISODate } from '../../domain/dates';
import { CATEGORY_COLORS, type Category, type CategoryColor, type UserSettings } from '../../domain/types';
import { cn } from '../../lib/cn';
import { usePref } from '../../lib/prefs';
import { CATEGORY_ICONS, CategoryIcon, catStyle, COLOR_LABELS } from '../../ui/icons';
import { Button, Card, ConfirmDialog, IconButton, inputClass, Segmented, Sheet, Toggle } from '../../ui/primitives';
import { useToast } from '../../ui/toast';
import { GcalSection } from '../gcal/GcalSettings';
import { notificationsSupported, showTaskNotification } from '../reminders/useReminders';

export function SettingsPage() {
  return (
    <div className="mx-auto max-w-3xl">
      <PageHeader title="Einstellungen" />
      <div className="space-y-5 px-4 md:px-8">
        {/* Auf dem Handy ist die Statistik nicht in der unteren Leiste → hier erreichbar */}
        <Link to="/statistik" className="flex items-center gap-3 rounded-2xl border border-line bg-surface px-4 py-3.5 shadow-card md:hidden">
          <span className="grid size-9 place-items-center rounded-xl bg-accent-soft text-accent-text">
            <ChartColumn className="size-5" />
          </span>
          <span className="flex-1 font-medium">Statistik</span>
          <ChevronRight className="size-5 text-faint" />
        </Link>
        <AccountSection />
        <SyncSection />
        <AppearanceSection />
        <NotificationSection />
        <GcalSection />
        <CategorySection />
        <TrashSection />
        <InstallSection />
        <p className="pb-4 text-center text-xs text-faint">
          Version {__APP_VERSION__} · Läuft vollständig mit kostenlosen Diensten (Firebase Spark, GitHub Pages, Google Calendar API).
        </p>
      </div>
    </div>
  );
}

export function Section({ icon, title, children }: { icon: ReactNode; title: string; children: ReactNode }) {
  return (
    <Card className="p-4 md:p-5">
      <h2 className="mb-4 flex items-center gap-2 font-semibold">
        <span className="text-muted">{icon}</span>
        {title}
      </h2>
      {children}
    </Card>
  );
}

export function SettingRow({ label, hint, children }: { label: string; hint?: ReactNode; children: ReactNode }) {
  return (
    <div className="flex flex-wrap items-center justify-between gap-3 py-2">
      <div className="min-w-0 flex-1">
        <p className="text-[15px]">{label}</p>
        {hint && <p className="mt-0.5 text-[13px] text-muted">{hint}</p>}
      </div>
      {children}
    </div>
  );
}

function AccountSection() {
  const { state, signOutAndClear } = useAuth();
  const { sync } = useData();
  const [confirm, setConfirm] = useState(false);
  if (state.status !== 'signedIn') return null;
  const u = state.user;
  return (
    <Card className="flex flex-wrap items-center gap-4 p-4 md:p-5">
      {u.photoURL ? (
        <img src={u.photoURL} alt="" referrerPolicy="no-referrer" className="size-12 rounded-full" />
      ) : (
        <div className="grid size-12 place-items-center rounded-full bg-accent-soft text-lg font-semibold text-accent-text">{(u.displayName ?? u.email ?? '?')[0]}</div>
      )}
      <div className="min-w-0 flex-1">
        <p className="truncate font-semibold">{u.displayName ?? 'Google-Konto'}</p>
        <p className="truncate text-sm text-muted">{u.email}</p>
      </div>
      <Button variant="secondary" onClick={() => setConfirm(true)}>
        <LogOut className="size-4" /> Abmelden
      </Button>
      <ConfirmDialog
        open={confirm}
        onOpenChange={setConfirm}
        title="Abmelden?"
        text={
          sync.pending > 0 ? (
            <>
              <strong className="text-danger">Achtung: {sync.pending} Änderung(en) sind noch nicht synchronisiert</strong> und gehen beim Abmelden verloren. Stelle
              zuerst eine Internetverbindung her.
            </>
          ) : (
            'Die lokal gespeicherte Kopie deiner Aufgaben wird von diesem Gerät entfernt. In der Cloud bleibt alles erhalten.'
          )
        }
        confirmLabel="Abmelden"
        danger
        onConfirm={() => void signOutAndClear()}
      />
    </Card>
  );
}

function SyncSection() {
  const { sync } = useData();
  const { text } = syncLabel(sync);
  return (
    <Section icon={<Cloud className="size-5" />} title="Synchronisierung">
      <SettingRow label="Status" hint={sync.message}>
        <SyncBadge sync={sync} />
      </SettingRow>
      <SettingRow label="Zuletzt abgeglichen">
        <span className="text-sm text-muted">
          {sync.lastSyncedAt ? new Date(sync.lastSyncedAt).toLocaleTimeString('de-DE', { hour: '2-digit', minute: '2-digit' }) + ' Uhr' : text}
        </span>
      </SettingRow>
      <p className="mt-2 text-[13px] text-muted">
        Änderungen werden sofort lokal gespeichert und automatisch mit deinen anderen Geräten abgeglichen. Ohne Internet arbeitest du ganz normal weiter – sobald
        die Verbindung zurück ist, wird alles übertragen.
      </p>
    </Section>
  );
}

function AppearanceSection() {
  const { settings, updateSettings } = useData();
  return (
    <Section icon={<Palette className="size-5" />} title="Darstellung">
      <Segmented<UserSettings['theme']>
        value={settings.theme}
        onChange={(theme) => updateSettings({ theme })}
        className="w-full"
        options={[
          { value: 'light', label: <span className="inline-flex items-center gap-1.5"><Sun className="size-4" /> Hell</span> },
          { value: 'dark', label: <span className="inline-flex items-center gap-1.5"><Moon className="size-4" /> Dunkel</span> },
          { value: 'system', label: <span className="inline-flex items-center gap-1.5"><Monitor className="size-4" /> System</span> },
        ]}
      />
    </Section>
  );
}

function NotificationSection() {
  const { settings, updateSettings } = useData();
  const toast = useToast();
  const [enabled, setEnabled] = usePref('notifications', false);
  const [permission, setPermission] = useState<NotificationPermission | 'unsupported'>(() =>
    notificationsSupported() ? Notification.permission : 'unsupported',
  );
  const [time, setTime] = useState(settings.defaultReminderTime);
  useEffect(() => setTime(settings.defaultReminderTime), [settings.defaultReminderTime]);

  const toggle = async (on: boolean) => {
    if (!on) return setEnabled(false);
    if (permission === 'unsupported') return;
    const p = Notification.permission === 'granted' ? 'granted' : await Notification.requestPermission();
    setPermission(p);
    if (p === 'granted') {
      setEnabled(true);
      toast({ text: 'Benachrichtigungen aktiviert' });
    } else {
      setEnabled(false);
      toast({ text: 'Benachrichtigungen wurden im Browser blockiert' });
    }
  };

  const active = enabled && permission === 'granted';

  return (
    <Section icon={<Bell className="size-5" />} title="Erinnerungen & Benachrichtigungen">
      <SettingRow
        label="Benachrichtigungen auf diesem Gerät"
        hint={
          permission === 'unsupported'
            ? 'Dieser Browser unterstützt keine Benachrichtigungen. Erinnerungen erscheinen in der Übersicht.'
            : permission === 'denied'
              ? 'Im Browser blockiert. Erlaube Benachrichtigungen in den Website-Einstellungen (Schloss-Symbol neben der Adresse).'
              : undefined
        }
      >
        <Toggle checked={active} onChange={toggle} label="Benachrichtigungen" />
      </SettingRow>
      {active && (
        <div className="pb-2">
          <Button
            size="sm"
            variant="secondary"
            onClick={() =>
              showTaskNotification({ id: 'test', title: 'Test-Erinnerung', notes: 'So sehen deine Erinnerungen aus.', dueDate: null, dueTime: null }).catch(() =>
                toast({ text: 'Test fehlgeschlagen' }),
              )
            }
          >
            Test-Benachrichtigung senden
          </Button>
        </div>
      )}
      <div className="my-2 h-px bg-line" />
      <SettingRow label="Standard-Erinnerung für neue Aufgaben" hint="Wird vorausgewählt, sobald eine Aufgabe ein Datum hat.">
        <Segmented<UserSettings['defaultReminder']>
          value={settings.defaultReminder}
          onChange={(defaultReminder) => updateSettings({ defaultReminder })}
          options={[
            { value: 'none', label: 'Keine' },
            { value: 'dayOf', label: 'Am Tag' },
            { value: 'dayBefore', label: 'Tag vorher' },
          ]}
        />
      </SettingRow>
      <SettingRow label="Standard-Uhrzeit">
        <input
          type="time"
          value={time}
          onChange={(e) => setTime(e.target.value)}
          onBlur={() => isValidTime(time) && time !== settings.defaultReminderTime && updateSettings({ defaultReminderTime: time })}
          className={cn(inputClass, 'w-32')}
          aria-label="Standard-Uhrzeit für Erinnerungen"
        />
      </SettingRow>
      <details className="mt-3 rounded-xl bg-surface-2 p-3 text-[13px] text-muted">
        <summary className="cursor-pointer font-medium text-text">Wann kommen Erinnerungen an?</summary>
        <ul className="mt-2 list-disc space-y-1 pl-5">
          <li>
            <strong>App geöffnet</strong> (am PC auch als Hintergrund-Tab): Benachrichtigung pünktlich zur eingestellten Zeit.
          </li>
          <li>
            <strong>Android:</strong> Android friert Apps im Hintergrund nach kurzer Zeit ein. Erinnerungen kommen dann erst, wenn du die App wieder öffnest – sie
            werden unter „Erinnerungen“ in der Übersicht gesammelt.
          </li>
          <li>Jede Erinnerung wird nur einmal angezeigt – auch wenn die App auf mehreren Geräten läuft.</li>
          <li>Zeitzone und Sommer-/Winterzeit werden automatisch berücksichtigt.</li>
        </ul>
      </details>
    </Section>
  );
}

function CategorySection() {
  const { categories, tasks, saveCategory, deleteCategory } = useData();
  const [editing, setEditing] = useState<Partial<Category> | null>(null);
  const [toDelete, setToDelete] = useState<Category | null>(null);
  const count = (id: string) => tasks.filter((t) => !t.deletedAt && t.categoryId === id).length;
  return (
    <Section icon={<Tag className="size-5" />} title="Kategorien">
      <ul className="divide-y divide-line">
        {categories.map((c) => (
          <li key={c.id} className="flex items-center gap-3 py-2">
            <span className="grid size-9 place-items-center rounded-xl" style={catStyle(c.color)}>
              <CategoryIcon icon={c.icon} className="size-4" />
            </span>
            <span className="flex-1 text-[15px]">{c.name}</span>
            <span className="text-xs text-faint">{count(c.id)}</span>
            <IconButton label={`${c.name} bearbeiten`} onClick={() => setEditing(c)}>
              <Pencil className="size-4" />
            </IconButton>
            <IconButton label={`${c.name} löschen`} onClick={() => setToDelete(c)} className="hover:text-danger">
              <Trash className="size-4" />
            </IconButton>
          </li>
        ))}
      </ul>
      <Button variant="secondary" className="mt-3" onClick={() => setEditing({ name: '', color: 'indigo', icon: 'tag' })}>
        <Plus className="size-4" /> Neue Kategorie
      </Button>
      {editing && (
        <CategoryEditor
          initial={editing}
          onClose={() => setEditing(null)}
          onSave={(c) => {
            saveCategory(c);
            setEditing(null);
          }}
        />
      )}
      <ConfirmDialog
        open={!!toDelete}
        onOpenChange={(o) => !o && setToDelete(null)}
        title={`„${toDelete?.name}“ löschen?`}
        text={
          toDelete && count(toDelete.id) > 0
            ? `${count(toDelete.id)} Aufgabe(n) bleiben erhalten und werden ohne Kategorie weitergeführt.`
            : 'Die Kategorie wird entfernt.'
        }
        confirmLabel="Löschen"
        danger
        onConfirm={() => toDelete && deleteCategory(toDelete.id)}
      />
    </Section>
  );
}

function CategoryEditor({ initial, onClose, onSave }: { initial: Partial<Category>; onClose: () => void; onSave: (c: Partial<Category> & { name: string }) => void }) {
  const [name, setName] = useState(initial.name ?? '');
  const [color, setColor] = useState<CategoryColor>(initial.color ?? 'indigo');
  const [icon, setIcon] = useState(initial.icon ?? 'tag');
  const save = () => name.trim() && onSave({ ...(initial.id ? { id: initial.id } : {}), name: name.trim().slice(0, 40), color, icon });
  return (
    <Sheet
      open
      onOpenChange={(o) => !o && onClose()}
      title={initial.id ? 'Kategorie bearbeiten' : 'Neue Kategorie'}
      footer={
        <div className="flex justify-end gap-2">
          <Button variant="ghost" onClick={onClose}>
            Abbrechen
          </Button>
          <Button variant="primary" onClick={save} disabled={!name.trim()}>
            Speichern
          </Button>
        </div>
      }
    >
      <div className="space-y-5">
        <div className="flex items-center gap-3">
          <span className="grid size-11 shrink-0 place-items-center rounded-xl" style={catStyle(color)}>
            <CategoryIcon icon={icon} className="size-5" />
          </span>
          <input
            autoFocus
            data-autofocus=""
            value={name}
            maxLength={40}
            onChange={(e) => setName(e.target.value)}
            onKeyDown={(e) => e.key === 'Enter' && save()}
            placeholder="Name der Kategorie"
            aria-label="Name"
            className={inputClass}
          />
        </div>
        <div>
          <p className="mb-2 text-sm font-medium text-muted">Farbe</p>
          <div className="flex flex-wrap gap-2">
            {CATEGORY_COLORS.map((c) => (
              <button
                key={c}
                type="button"
                aria-label={COLOR_LABELS[c]}
                aria-pressed={color === c}
                onClick={() => setColor(c)}
                className={cn('size-9 rounded-full ring-offset-2 ring-offset-surface transition', color === c && 'ring-2')}
                style={{ background: `var(--cat-${c})`, ['--tw-ring-color' as string]: `var(--cat-${c})` }}
              />
            ))}
          </div>
        </div>
        <div>
          <p className="mb-2 text-sm font-medium text-muted">Symbol</p>
          <div className="grid grid-cols-8 gap-1.5">
            {Object.keys(CATEGORY_ICONS).map((key) => (
              <button
                key={key}
                type="button"
                aria-label={key}
                aria-pressed={icon === key}
                onClick={() => setIcon(key)}
                className={cn('grid aspect-square place-items-center rounded-xl transition', icon === key ? '' : 'text-muted hover:bg-surface-2')}
                style={icon === key ? catStyle(color) : undefined}
              >
                <CategoryIcon icon={key} className="size-5" />
              </button>
            ))}
          </div>
        </div>
      </div>
    </Sheet>
  );
}

function TrashSection() {
  const { tasks, restoreTask, purgeTask, emptyTrash } = useData();
  const [confirm, setConfirm] = useState(false);
  const trashed = tasks.filter((t) => t.deletedAt).sort((a, b) => b.deletedAt! - a.deletedAt!);
  return (
    <Section icon={<Trash className="size-5" />} title={`Papierkorb (${trashed.length})`}>
      {trashed.length === 0 ? (
        <p className="text-sm text-muted">Leer. Gelöschte Aufgaben bleiben hier 30 Tage, bevor sie endgültig entfernt werden.</p>
      ) : (
        <>
          <ul className="divide-y divide-line">
            {trashed.slice(0, 20).map((t) => (
              <li key={t.id} className="flex items-center gap-2 py-1.5">
                <div className="min-w-0 flex-1">
                  <p className="truncate text-[15px]">{t.title}</p>
                  <p className="text-xs text-faint">gelöscht {formatDateShort(toISODate(new Date(t.deletedAt!)))}</p>
                </div>
                <IconButton label="Wiederherstellen" onClick={() => restoreTask(t.id)}>
                  <RotateCcw className="size-4" />
                </IconButton>
                <IconButton label="Endgültig löschen" onClick={() => purgeTask(t.id)} className="hover:text-danger">
                  <Trash className="size-4" />
                </IconButton>
              </li>
            ))}
          </ul>
          <Button variant="danger" size="sm" className="mt-3" onClick={() => setConfirm(true)}>
            Papierkorb leeren
          </Button>
          <ConfirmDialog
            open={confirm}
            onOpenChange={setConfirm}
            title="Papierkorb leeren?"
            text={`${trashed.length} Aufgabe(n) werden endgültig gelöscht. Das kann nicht rückgängig gemacht werden.`}
            confirmLabel="Endgültig löschen"
            danger
            onConfirm={emptyTrash}
          />
        </>
      )}
    </Section>
  );
}

interface InstallPromptEvent extends Event {
  prompt(): Promise<void>;
  userChoice: Promise<{ outcome: string }>;
}

declare global {
  interface Window {
    __installPrompt?: InstallPromptEvent | null;
  }
}

function InstallSection() {
  const [prompt, setPrompt] = useState<InstallPromptEvent | null>(() => window.__installPrompt ?? null);
  const standalone = matchMedia('(display-mode: standalone)').matches;
  useEffect(() => {
    const on = () => setPrompt(window.__installPrompt ?? null);
    window.addEventListener('installprompt-change', on);
    return () => window.removeEventListener('installprompt-change', on);
  }, []);
  if (standalone) return null;
  return (
    <Section icon={<Download className="size-5" />} title="App installieren">
      {prompt ? (
        <Button
          variant="primary"
          onClick={async () => {
            await prompt.prompt();
            await prompt.userChoice;
            window.__installPrompt = null;
            setPrompt(null);
          }}
        >
          <Download className="size-4" /> Jetzt installieren
        </Button>
      ) : (
        <div className="space-y-1 text-sm text-muted">
          <p>
            <strong className="text-text">Android (Chrome):</strong> Menü ⋮ → „App installieren“ bzw. „Zum Startbildschirm hinzufügen“.
          </p>
          <p>
            <strong className="text-text">PC (Chrome/Edge):</strong> Installieren-Symbol rechts in der Adressleiste.
          </p>
        </div>
      )}
    </Section>
  );
}
