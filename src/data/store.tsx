import {
  collection,
  deleteDoc,
  deleteField,
  doc,
  onSnapshot,
  runTransaction,
  setDoc,
  updateDoc,
  writeBatch,
  type DocumentData,
  type FirestoreError,
  type QuerySnapshot,
} from 'firebase/firestore';
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { todayISO } from '../domain/dates';
import { computeReminderAt } from '../domain/reminders';
import { completeTask, createTask, newId } from '../domain/tasks';
import { DEFAULT_SETTINGS, type Category, type Subtask, type Task, type UserSettings } from '../domain/types';
import { DEFAULT_CATEGORIES } from './defaults';
import { getDb } from './firebase';
import { normalizeCategory, normalizeNote, normalizeShiftWeek, normalizeTask } from './normalize';
import { sortNotes, type Note } from '../domain/notes';
import type { ShiftDay, ShiftWeek } from '../domain/shifts';

export type SyncState = 'connecting' | 'synced' | 'syncing' | 'offline' | 'quota' | 'error';

export interface SyncInfo {
  state: SyncState;
  pending: number;
  lastSyncedAt: number | null;
  message?: string;
}

const TRASH_DAYS = 30;

interface DataApi {
  ready: boolean;
  tasks: Task[];
  tasksById: Map<string, Task>;
  categories: Category[];
  categoriesById: Map<string, Category>;
  settings: UserSettings;
  /** Dienstpläne, nach Woche aufsteigend */
  shiftWeeks: ShiftWeek[];
  /** Notizen: angeheftete zuerst, dann zuletzt geänderte */
  notes: Note[];
  /** true, solange die Firestore-Regeln den Notizen-Bereich noch nicht erlauben */
  notesDenied: boolean;
  sync: SyncInfo;
  addTask(partial: Partial<Task> & { title: string }): Task;
  updateTask(id: string, patch: Partial<Task>, subtaskOps?: { set: Subtask[]; remove: string[] }): void;
  /** Erledigen; gibt die evtl. neu angelegte Folgeaufgabe zurück */
  completeTask(id: string): Task | null;
  reopenTask(id: string): void;
  trashTask(id: string): void;
  restoreTask(id: string): void;
  purgeTask(id: string): void;
  emptyTrash(): void;
  addSubtask(taskId: string, title: string): void;
  updateSubtask(taskId: string, subId: string, patch: Partial<Subtask>): void;
  removeSubtask(taskId: string, subId: string): void;
  saveCategory(cat: Partial<Category> & { name: string }): void;
  deleteCategory(id: string): void;
  updateSettings(patch: Partial<UserSettings>): void;
  markReminderSent(id: string, at: number): void;
  /** Stand des Google-Kalender-Abgleichs vermerken (ändert updatedAt nicht) */
  setGcalHash(id: string, hash: string | null): Promise<void>;
  /** Dienstplan einer Woche speichern (ersetzt die Tage komplett; Aufgaben bleiben unberührt) */
  saveShiftWeek(week: { id: string; weekStart: string; days: Record<string, ShiftDay>; tz: string }): void;
  deleteShiftWeek(id: string): void;
  /** Legt eine Notiz an und gibt ihre ID zurück */
  createNote(init?: Partial<Pick<Note, 'title' | 'body' | 'pinned'>>): string;
  updateNote(id: string, patch: Partial<Pick<Note, 'title' | 'body' | 'pinned'>>): void;
  deleteNote(id: string): void;
  /** Gelöschte Notiz unverändert wiederherstellen (Rückgängig) */
  restoreNote(note: Note): void;
  /** Google-Kalender-Stand eines Diensttags vermerken (null = Termin entfernt) */
  setShiftGcalHash(weekId: string, date: string, hash: string | null): Promise<void>;
  /** Erinnerung atomar für dieses Gerät beanspruchen → nur ein Gerät zeigt sie an */
  claimReminder(id: string, reminderAt: number): Promise<boolean>;
}

const DataContext = createContext<DataApi | null>(null);

export function useData(): DataApi {
  const ctx = useContext(DataContext);
  if (!ctx) throw new Error('useData außerhalb von DataProvider');
  return ctx;
}

function useOnline(): boolean {
  const [online, setOnline] = useState(() => navigator.onLine);
  useEffect(() => {
    const on = () => setOnline(true);
    const off = () => setOnline(false);
    window.addEventListener('online', on);
    window.addEventListener('offline', off);
    return () => {
      window.removeEventListener('online', on);
      window.removeEventListener('offline', off);
    };
  }, []);
  return online;
}

interface SnapMeta {
  fromCache: boolean;
  pending: number;
}

/**
 * Abonniert eine Sammlung in Echtzeit. Bei Fehlern (z. B. Tageslimit erreicht) wird nach einer
 * Wartezeit automatisch neu verbunden – die App bleibt dazwischen mit lokalen Daten nutzbar.
 */
function subscribe(
  path: string,
  onData: (snap: QuerySnapshot<DocumentData>) => void,
  onError: (e: FirestoreError) => void,
): () => void {
  let unsub: (() => void) | null = null;
  let timer: ReturnType<typeof setTimeout> | null = null;
  let attempt = 0;
  let stopped = false;
  const start = () => {
    unsub = onSnapshot(
      collection(getDb(), path),
      { includeMetadataChanges: true },
      (snap) => {
        attempt = 0;
        onData(snap);
      },
      (err) => {
        onError(err);
        unsub = null;
        if (stopped) return;
        const delay = err.code === 'resource-exhausted' ? 15 * 60_000 : Math.min(5 * 60_000, 5_000 * 2 ** attempt++);
        timer = setTimeout(start, delay);
      },
    );
  };
  start();
  return () => {
    stopped = true;
    unsub?.();
    if (timer) clearTimeout(timer);
  };
}

export function DataProvider({ uid, children }: { uid: string; children: ReactNode }) {
  const [tasks, setTasks] = useState<Task[]>([]);
  const [categories, setCategories] = useState<Category[]>([]);
  const [shiftWeeks, setShiftWeeks] = useState<ShiftWeek[]>([]);
  const [notes, setNotes] = useState<Note[]>([]);
  const [notesDenied, setNotesDenied] = useState(false);
  const [settings, setSettings] = useState<UserSettings>(DEFAULT_SETTINGS);
  const [ready, setReady] = useState({ tasks: false, categories: false });
  const [meta, setMeta] = useState<Record<string, SnapMeta>>({});
  const [error, setError] = useState<{ state: SyncState; message: string } | null>(null);
  const [lastSyncedAt, setLastSyncedAt] = useState<number | null>(null);
  const online = useOnline();
  const serverChecked = useRef({ seed: false, purge: false });
  const settingsFromServer = useRef<{ exists: boolean; seeded: boolean } | null>(null);
  const categoriesFromServer = useRef<number | null>(null);

  const base = `users/${uid}`;
  const taskRef = useCallback((id: string) => doc(getDb(), `${base}/tasks/${id}`), [base]);
  const catRef = useCallback((id: string) => doc(getDb(), `${base}/categories/${id}`), [base]);
  const shiftRef = useCallback((id: string) => doc(getDb(), `${base}/shifts/${id}`), [base]);
  const noteRef = useCallback((id: string) => doc(getDb(), `${base}/notes/${id}`), [base]);
  const settingsRef = useMemo(() => doc(getDb(), `${base}/meta/settings`), [base]);

  /** Schreibfehler auswerten – Schreibvorgänge werden NICHT abgewartet (offline würden sie hängen) */
  const handleWrite = useCallback((p: Promise<unknown>) => {
    p.then(() => setError((e) => (e?.state === 'error' || e?.state === 'quota' ? null : e))).catch((err: FirestoreError) => {
      console.error('Firestore-Schreibfehler', err);
      if (err.code === 'resource-exhausted') {
        setError({ state: 'quota', message: 'Kostenloses Tageslimit erreicht. Änderungen bleiben lokal gespeichert und werden später übertragen.' });
      } else if (err.code === 'permission-denied') {
        setError({ state: 'error', message: 'Änderung wurde vom Server abgelehnt (keine Berechtigung).' });
      } else {
        setError({ state: 'error', message: `Synchronisierungsfehler: ${err.message}` });
      }
    });
  }, []);

  const onSnapError = useCallback((err: FirestoreError) => {
    console.error('Firestore-Lesefehler', err);
    setError(
      err.code === 'resource-exhausted'
        ? { state: 'quota', message: 'Kostenloses Tageslimit für heute erreicht. Die App arbeitet lokal weiter und gleicht später automatisch ab.' }
        : { state: 'error', message: `Verbindung zur Datenbank gestört (${err.code}). Neuer Versuch folgt automatisch.` },
    );
  }, []);

  const trackMeta = useCallback((key: string, snap: QuerySnapshot<DocumentData>) => {
    const pending = snap.docs.filter((d) => d.metadata.hasPendingWrites).length;
    setMeta((m) => ({ ...m, [key]: { fromCache: snap.metadata.fromCache, pending } }));
    if (!snap.metadata.fromCache && !snap.metadata.hasPendingWrites) {
      setLastSyncedAt(Date.now());
      setError((e) => (e?.state === 'quota' || e?.state === 'error' ? null : e));
    }
  }, []);

  // ---------- Echtzeit-Abos ----------
  useEffect(() => {
    const unsubTasks = subscribe(
      `${base}/tasks`,
      (snap) => {
        setTasks(snap.docs.map((d) => normalizeTask(d.id, d.data())));
        setReady((r) => (r.tasks ? r : { ...r, tasks: true }));
        trackMeta('tasks', snap);
        // Papierkorb nach 30 Tagen leeren (einmal pro Sitzung, nur mit Serverdaten)
        if (!snap.metadata.fromCache && !serverChecked.current.purge) {
          serverChecked.current.purge = true;
          const limit = Date.now() - TRASH_DAYS * 86_400_000;
          snap.docs
            .filter((d) => typeof d.data().deletedAt === 'number' && d.data().deletedAt < limit)
            .forEach((d) => handleWrite(deleteDoc(d.ref)));
        }
      },
      onSnapError,
    );
    const unsubCats = subscribe(
      `${base}/categories`,
      (snap) => {
        setCategories(snap.docs.map((d) => normalizeCategory(d.id, d.data())).sort((a, b) => a.order - b.order || a.createdAt - b.createdAt));
        setReady((r) => (r.categories ? r : { ...r, categories: true }));
        trackMeta('categories', snap);
        if (!snap.metadata.fromCache) categoriesFromServer.current = snap.size;
      },
      onSnapError,
    );
    const unsubShifts = subscribe(
      `${base}/shifts`,
      (snap) => {
        setShiftWeeks(
          snap.docs
            .map((d) => normalizeShiftWeek(d.id, d.data()))
            .filter((w): w is ShiftWeek => !!w)
            .sort((a, b) => a.weekStart.localeCompare(b.weekStart)),
        );
        trackMeta('shifts', snap);
      },
      onSnapError,
    );
    const unsubNotes = subscribe(
      `${base}/notes`,
      (snap) => {
        setNotes(sortNotes(snap.docs.map((d) => normalizeNote(d.id, d.data()))));
        setNotesDenied(false);
        trackMeta('notes', snap);
      },
      (err) => {
        // Firestore-Regeln noch ohne Notizen-Bereich → nur die Notizen sperren, nicht die ganze App als gestört melden
        if (err.code === 'permission-denied') setNotesDenied(true);
        else onSnapError(err);
      },
    );
    const unsubSettings = onSnapshot(
      settingsRef,
      (snap) => {
        const data = snap.data() as Partial<UserSettings> | undefined;
        setSettings({ ...DEFAULT_SETTINGS, ...(data ?? {}) });
        if (!snap.metadata.fromCache) settingsFromServer.current = { exists: snap.exists(), seeded: !!data?.seeded };
      },
      onSnapError,
    );
    return () => {
      unsubTasks();
      unsubCats();
      unsubShifts();
      unsubNotes();
      unsubSettings();
    };
  }, [base, settingsRef, trackMeta, onSnapError, handleWrite]);

  // ---------- Standardkategorien beim allerersten Start anlegen ----------
  useEffect(() => {
    if (serverChecked.current.seed) return;
    const s = settingsFromServer.current;
    const catCount = categoriesFromServer.current;
    if (!s || catCount === null) return;
    serverChecked.current.seed = true;
    if (s.seeded) return;
    const batch = writeBatch(getDb());
    if (catCount === 0) {
      const now = Date.now();
      DEFAULT_CATEGORIES.forEach((c, i) => batch.set(catRef(c.id), { ...c, createdAt: now + i }));
    }
    batch.set(settingsRef, { seeded: true }, { merge: true });
    handleWrite(batch.commit());
  });

  // ---------- Aktionen ----------
  const tasksById = useMemo(() => new Map(tasks.map((t) => [t.id, t])), [tasks]);
  const categoriesById = useMemo(() => new Map(categories.map((c) => [c.id, c])), [categories]);
  const tasksRef = useRef(tasksById);
  tasksRef.current = tasksById;
  const categoriesRef = useRef(categories);
  categoriesRef.current = categories;
  const shiftsRef = useRef(shiftWeeks);
  shiftsRef.current = shiftWeeks;

  const api = useMemo<Omit<DataApi, 'ready' | 'tasks' | 'tasksById' | 'categories' | 'categoriesById' | 'settings' | 'shiftWeeks' | 'notes' | 'notesDenied' | 'sync'>>(() => {
    const withReminder = (current: Task, patch: Partial<Task>): Partial<Task> => {
      if (!('dueDate' in patch || 'dueTime' in patch || 'reminder' in patch || 'tz' in patch)) return patch;
      const merged = { ...current, ...patch };
      const reminderAt = computeReminderAt(merged);
      if (reminderAt === current.reminderAt) return patch;
      return { ...patch, reminderAt, reminderSentAt: null };
    };
    return {
      addTask(partial) {
        const t = createTask(partial);
        handleWrite(setDoc(taskRef(t.id), t));
        return t;
      },
      updateTask(id, patch, subtaskOps) {
        const current = tasksRef.current.get(id);
        if (!current) return;
        // Nur geänderte Felder schreiben → gleichzeitige Änderungen anderer Felder auf anderen Geräten bleiben erhalten
        const { id: _i, subtasks: _s, ...rest } = withReminder(current, patch);
        void _i;
        void _s;
        const fields: Record<string, unknown> = { ...rest, updatedAt: Date.now() };
        subtaskOps?.set.forEach((sub) => (fields[`subtasks.${sub.id}`] = sub));
        subtaskOps?.remove.forEach((sid) => (fields[`subtasks.${sid}`] = deleteField()));
        handleWrite(updateDoc(taskRef(id), fields));
      },
      completeTask(id) {
        const t = tasksRef.current.get(id);
        if (!t || t.status === 'done') return null;
        const { update, next } = completeTask(t, new Set(tasksRef.current.keys()), Date.now(), todayISO());
        const batch = writeBatch(getDb());
        batch.update(taskRef(id), update);
        if (next) batch.set(taskRef(next.id), next);
        handleWrite(batch.commit());
        return next;
      },
      reopenTask(id) {
        handleWrite(updateDoc(taskRef(id), { status: 'open', completedAt: null, updatedAt: Date.now() }));
      },
      trashTask(id) {
        handleWrite(updateDoc(taskRef(id), { deletedAt: Date.now(), updatedAt: Date.now() }));
      },
      restoreTask(id) {
        handleWrite(updateDoc(taskRef(id), { deletedAt: null, updatedAt: Date.now() }));
      },
      purgeTask(id) {
        handleWrite(deleteDoc(taskRef(id)));
      },
      emptyTrash() {
        const batch = writeBatch(getDb());
        let n = 0;
        tasksRef.current.forEach((t) => {
          if (t.deletedAt && n < 450) {
            batch.delete(taskRef(t.id));
            n++;
          }
        });
        if (n) handleWrite(batch.commit());
      },
      addSubtask(taskId, title) {
        const t = tasksRef.current.get(taskId);
        if (!t || !title.trim()) return;
        const order = Math.max(-1, ...Object.values(t.subtasks).map((s) => s.order)) + 1;
        const sub: Subtask = { id: newId(), title: title.trim(), done: false, order };
        handleWrite(updateDoc(taskRef(taskId), { [`subtasks.${sub.id}`]: sub, updatedAt: Date.now() }));
      },
      updateSubtask(taskId, subId, patch) {
        // Feldgenaue Updates: gleichzeitige Änderungen an verschiedenen Unteraufgaben gehen nicht verloren
        const fields: Record<string, unknown> = { updatedAt: Date.now() };
        for (const [k, v] of Object.entries(patch)) if (k !== 'id') fields[`subtasks.${subId}.${k}`] = v;
        handleWrite(updateDoc(taskRef(taskId), fields));
      },
      removeSubtask(taskId, subId) {
        handleWrite(updateDoc(taskRef(taskId), { [`subtasks.${subId}`]: deleteField(), updatedAt: Date.now() }));
      },
      saveCategory(cat) {
        if (cat.id) {
          const { id, ...rest } = cat;
          handleWrite(updateDoc(catRef(id), rest));
        } else {
          const id = newId();
          const order = Math.max(-1, ...categoriesRef.current.map((c) => c.order)) + 1;
          handleWrite(setDoc(catRef(id), { color: 'slate', icon: 'tag', ...cat, id, order, createdAt: Date.now() }));
        }
      },
      deleteCategory(id) {
        // Aufgaben der Kategorie behalten – sie werden „ohne Kategorie“ geführt
        const batch = writeBatch(getDb());
        let n = 0;
        tasksRef.current.forEach((t) => {
          if (t.categoryId === id && n < 450) {
            batch.update(taskRef(t.id), { categoryId: null, updatedAt: Date.now() });
            n++;
          }
        });
        batch.delete(catRef(id));
        handleWrite(batch.commit());
      },
      updateSettings(patch) {
        handleWrite(setDoc(settingsRef, patch, { merge: true }));
      },
      setGcalHash(id, hash) {
        const p = updateDoc(taskRef(id), { gcalHash: hash });
        handleWrite(p);
        return navigator.onLine ? p.catch(() => {}) : Promise.resolve();
      },
      saveShiftWeek(week) {
        const existing = shiftsRef.current.find((w) => w.id === week.id);
        const now = Date.now();
        // Tage komplett ersetzen (entfernte Tage verschwinden), Google-Abgleichsstand behalten
        handleWrite(
          setDoc(shiftRef(week.id), {
            id: week.id,
            weekStart: week.weekStart,
            days: week.days,
            tz: week.tz,
            createdAt: existing?.createdAt || now,
            updatedAt: now,
            gcal: existing?.gcal ?? {},
          }),
        );
      },
      deleteShiftWeek(id) {
        const existing = shiftsRef.current.find((w) => w.id === id);
        // Noch Termine im Google Kalender → Tage leeren, der Abgleich entfernt die Termine und danach den Eintrag
        if (existing && Object.keys(existing.gcal).length) handleWrite(updateDoc(shiftRef(id), { days: {}, updatedAt: Date.now() }));
        else handleWrite(deleteDoc(shiftRef(id)));
      },
      createNote(init = {}) {
        const id = newId();
        const now = Date.now();
        handleWrite(setDoc(noteRef(id), { id, title: init.title ?? '', body: init.body ?? '', pinned: !!init.pinned, createdAt: now, updatedAt: now }));
        return id;
      },
      updateNote(id, patch) {
        // Anheften ändert nichts am Inhalt → „zuletzt geändert“ bleibt
        const content = 'title' in patch || 'body' in patch;
        handleWrite(updateDoc(noteRef(id), content ? { ...patch, updatedAt: Date.now() } : patch));
      },
      deleteNote(id) {
        handleWrite(deleteDoc(noteRef(id)));
      },
      restoreNote(note) {
        handleWrite(setDoc(noteRef(note.id), { ...note }));
      },
      setShiftGcalHash(weekId, date, hash) {
        const w = shiftsRef.current.find((x) => x.id === weekId);
        let p: Promise<unknown>;
        if (hash === null && w && Object.keys(w.days).length === 0 && Object.keys(w.gcal).every((k) => k === date)) p = deleteDoc(shiftRef(weekId));
        else p = updateDoc(shiftRef(weekId), { [`gcal.${date}`]: hash === null ? deleteField() : hash });
        handleWrite(p);
        return navigator.onLine ? p.then(() => {}).catch(() => {}) : Promise.resolve();
      },
      markReminderSent(id, at) {
        handleWrite(updateDoc(taskRef(id), { reminderSentAt: at }));
      },
      async claimReminder(id, reminderAt) {
        const now = Date.now();
        if (!navigator.onLine) {
          // Offline keine Absprache möglich → lieber anzeigen als verpassen
          handleWrite(updateDoc(taskRef(id), { reminderSentAt: now }));
          return true;
        }
        try {
          const claim = runTransaction(getDb(), async (tx) => {
            const snap = await tx.get(taskRef(id));
            const d = snap.data();
            if (!d || d.reminderSentAt != null || d.reminderAt !== reminderAt || d.status !== 'open' || d.deletedAt) return false;
            tx.update(taskRef(id), { reminderSentAt: now });
            return true;
          });
          const timeout = new Promise<'timeout'>((r) => setTimeout(() => r('timeout'), 8000));
          const result = await Promise.race([claim, timeout]);
          if (result === 'timeout') {
            handleWrite(updateDoc(taskRef(id), { reminderSentAt: now }));
            return true;
          }
          return result;
        } catch (e) {
          console.warn('Erinnerung konnte nicht abgestimmt werden', e);
          handleWrite(updateDoc(taskRef(id), { reminderSentAt: now }));
          return true;
        }
      },
    };
  }, [taskRef, catRef, shiftRef, noteRef, settingsRef, handleWrite]);

  // ---------- Synchronisierungsstatus ----------
  const sync = useMemo<SyncInfo>(() => {
    const pending = Object.values(meta).reduce((n, m) => n + m.pending, 0);
    const fromCache = Object.values(meta).some((m) => m.fromCache);
    let state: SyncState;
    if (error) state = error.state;
    else if (!online) state = 'offline';
    else if (pending > 0) state = 'syncing';
    else if (fromCache || Object.keys(meta).length < 2) state = 'connecting';
    else state = 'synced';
    if (!online && error?.state === 'error') state = 'offline';
    return { state, pending, lastSyncedAt, message: error?.message };
  }, [meta, error, online, lastSyncedAt]);

  const value = useMemo<DataApi>(
    () => ({
      ...api,
      ready: ready.tasks && ready.categories,
      tasks,
      tasksById,
      categories,
      categoriesById,
      settings,
      shiftWeeks,
      notes,
      notesDenied,
      sync,
    }),
    [api, ready, tasks, tasksById, categories, categoriesById, settings, shiftWeeks, notes, notesDenied, sync],
  );

  return <DataContext.Provider value={value}>{children}</DataContext.Provider>;
}
