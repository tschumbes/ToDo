/**
 * Google-Kalender-Abgleich (Richtung App → Kalender), komplett im Browser – kein Server, keine Kosten.
 *
 * - Zugriff über Google Identity Services (OAuth-Token, gültig ca. 1 Stunde). Berechtigung:
 *   „calendar.app.created“ – die App sieht und ändert NUR den eigenen Kalender „Aufgaben“, nicht deine übrigen Termine.
 * - Termin-IDs werden aus der Aufgaben-ID abgeleitet → keine Duplikate, auch mit mehreren Geräten.
 * - In jeder Aufgabe wird eine Prüfsumme des übertragenen Stands gespeichert → nur Änderungen werden übertragen.
 */
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { useAuth } from '../../data/auth';
import { useData } from '../../data/store';
import { deviceTimeZone } from '../../domain/dates';
import type { Task } from '../../domain/types';
import { googleClientId } from '../../firebase-config';
import { readPref } from '../../lib/prefs';
import { desiredHash, eventIdFor, shiftDesiredHash, shiftEventId, shiftToEvent, taskToEvent, type GcalEvent } from './mapping';
import type { ShiftWeek } from '../../domain/shifts';

const SCOPE = 'https://www.googleapis.com/auth/calendar.app.created';
const API = 'https://www.googleapis.com/calendar/v3';
const TOKEN_KEY = 'todo.gcalToken';
const CONNECTED_KEY = 'todo.gcalConnected';

export type GcalState = 'off' | 'notConfigured' | 'needsConnect' | 'needsAuth' | 'syncing' | 'synced' | 'offline' | 'error';

interface GcalApi {
  available: boolean;
  state: GcalState;
  pending: number;
  synced: number;
  message: string | null;
  lastSyncAt: number | null;
  /** Muss aus einem Klick heraus aufgerufen werden (öffnet ggf. das Google-Fenster) */
  connect(): Promise<void>;
  disconnect(): void;
  syncNow(): void;
}

const Ctx = createContext<GcalApi | null>(null);
export const useGcal = () => {
  const c = useContext(Ctx);
  if (!c) throw new Error('useGcal außerhalb von GcalProvider');
  return c;
};

// ---------- Google Identity Services ----------

interface TokenResponse {
  access_token?: string;
  expires_in?: number;
  error?: string;
  error_description?: string;
}
interface GoogleOAuth {
  accounts: {
    oauth2: {
      initTokenClient(cfg: {
        client_id: string;
        scope: string;
        callback: (r: TokenResponse) => void;
        error_callback?: (e: { type: string; message?: string }) => void;
      }): { requestAccessToken(o?: { prompt?: string; login_hint?: string }): void };
      revoke(token: string, done?: () => void): void;
    };
  };
}
declare global {
  interface Window {
    google?: GoogleOAuth;
  }
}

let gisPromise: Promise<void> | null = null;
function loadGis(): Promise<void> {
  if (window.google?.accounts?.oauth2) return Promise.resolve();
  if (!gisPromise) {
    gisPromise = new Promise((resolve, reject) => {
      const s = document.createElement('script');
      s.src = 'https://accounts.google.com/gsi/client';
      s.async = true;
      s.onload = () => resolve();
      s.onerror = () => {
        gisPromise = null;
        reject(new Error('Google-Anmeldedienst nicht erreichbar'));
      };
      document.head.appendChild(s);
    });
  }
  return gisPromise;
}

function storedToken(): string | null {
  try {
    const t = JSON.parse(sessionStorage.getItem(TOKEN_KEY) ?? 'null') as { value: string; exp: number } | null;
    return t && t.exp > Date.now() + 60_000 ? t.value : null;
  } catch {
    return null;
  }
}

function requestToken(prompt: '' | 'consent', hint?: string): Promise<string> {
  return new Promise((resolve, reject) => {
    const client = window.google!.accounts.oauth2.initTokenClient({
      client_id: googleClientId,
      scope: SCOPE,
      callback: (r) => {
        if (!r.access_token) return reject(new Error(r.error_description || r.error || 'Kein Zugriff erteilt'));
        sessionStorage.setItem(TOKEN_KEY, JSON.stringify({ value: r.access_token, exp: Date.now() + (r.expires_in ?? 3600) * 1000 }));
        resolve(r.access_token);
      },
      error_callback: (e) => reject(new Error(e.type === 'popup_closed' ? 'Fenster geschlossen' : e.message || e.type)),
    });
    client.requestAccessToken({ prompt, login_hint: hint });
  });
}

class ApiError extends Error {
  constructor(public status: number, message: string) {
    super(message);
  }
}

async function api(token: string, method: string, path: string, body?: unknown): Promise<any> {
  const res = await fetch(API + path, {
    method,
    headers: { Authorization: `Bearer ${token}`, ...(body ? { 'Content-Type': 'application/json' } : {}) },
    body: body ? JSON.stringify(body) : undefined,
  });
  if (res.status === 204) return null;
  const data = await res.json().catch(() => null);
  if (!res.ok) throw new ApiError(res.status, data?.error?.message ?? res.statusText);
  return data;
}

// ---------- Dienstplan ----------

/** Welche Diensttage müssen in Google Kalender angelegt, geändert oder entfernt werden? */
function shiftJobs(weeks: ShiftWeek[], include: boolean, cal: string, appUrl: string): { weekId: string; date: string; hash: string | null }[] {
  const jobs: { weekId: string; date: string; hash: string | null }[] = [];
  for (const w of weeks) {
    for (const date of new Set([...Object.keys(w.days), ...Object.keys(w.gcal)])) {
      const hash = include ? shiftDesiredHash(date, w.days[date], w.tz, cal, appUrl) : null;
      if ((w.gcal[date] ?? null) !== hash) jobs.push({ weekId: w.id, date, hash });
    }
  }
  return jobs;
}

// ---------- Provider ----------

export function GcalProvider({ children }: { children: ReactNode }) {
  const data = useData();
  const { state: auth } = useAuth();
  const email = auth.status === 'signedIn' ? auth.user.email ?? undefined : undefined;
  const available = !!googleClientId;
  const enabled = available && data.settings.gcalEnabled;
  const appUrl = location.origin + import.meta.env.BASE_URL;

  const [token, setToken] = useState<string | null>(storedToken);
  const [connected, setConnected] = useState(() => readPref('gcalConnected', false));
  const [running, setRunning] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [lastSyncAt, setLastSyncAt] = useState<number | null>(null);
  const [online, setOnline] = useState(navigator.onLine);
  const [tick, setTick] = useState(0);
  const busy = useRef(false);
  const dataRef = useRef(data);
  dataRef.current = data;

  useEffect(() => {
    const on = () => setOnline(navigator.onLine);
    window.addEventListener('online', on);
    window.addEventListener('offline', on);
    return () => {
      window.removeEventListener('online', on);
      window.removeEventListener('offline', on);
    };
  }, []);

  // Token läuft nach ca. 1 Stunde ab
  useEffect(() => {
    if (!token) return;
    const id = setInterval(() => {
      if (!storedToken()) setToken(null);
    }, 60_000);
    return () => clearInterval(id);
  }, [token]);

  const calendarId = data.settings.gcalCalendarId;
  const pendingTasks = useMemo(() => {
    if (!enabled || !calendarId) return data.tasks.filter((t) => !!t.dueDate && !t.deletedAt);
    return data.tasks.filter((t) => {
      const h = desiredHash(t, calendarId, appUrl);
      if (t.gcalHash === h) return false;
      // nie übertragen und kein Termin gewünscht → nichts zu tun
      return !(t.gcalHash == null && h.startsWith('none:'));
    });
  }, [data.tasks, enabled, calendarId, appUrl]);
  const shiftGcal = data.settings.shiftGcal;
  const pendingShifts = useMemo(() => (enabled && calendarId ? shiftJobs(data.shiftWeeks, shiftGcal, calendarId, appUrl) : []), [data.shiftWeeks, shiftGcal, enabled, calendarId, appUrl]);
  const syncedCount = useMemo(
    () => (calendarId ? data.tasks.filter((t) => t.gcalHash && !t.gcalHash.startsWith('none:') && t.dueDate && !t.deletedAt).length : 0),
    [data.tasks, calendarId],
  );

  const ensureCalendar = useCallback(async (tok: string): Promise<string> => {
    const existing = dataRef.current.settings.gcalCalendarId;
    if (existing) {
      try {
        await api(tok, 'GET', `/calendars/${encodeURIComponent(existing)}`);
        return existing;
      } catch (e) {
        if (!(e instanceof ApiError) || (e.status !== 404 && e.status !== 403)) throw e;
        // Kalender wurde in Google gelöscht → neu anlegen (alle Termine werden neu übertragen)
      }
    }
    const cal = await api(tok, 'POST', '/calendars', {
      summary: 'Aufgaben',
      description: `Wird automatisch von der App „To Do's“ gepflegt: ${location.origin + import.meta.env.BASE_URL}`,
      timeZone: deviceTimeZone(),
    });
    dataRef.current.updateSettings({ gcalCalendarId: cal.id });
    return cal.id as string;
  }, []);

  const upsert = useCallback(async (tok: string, cal: string, id: string, ev: GcalEvent | null) => {
      const base = `/calendars/${encodeURIComponent(cal)}/events`;
      if (!ev) {
        try {
          await api(tok, 'DELETE', `${base}/${id}`);
        } catch (e) {
          if (!(e instanceof ApiError) || (e.status !== 404 && e.status !== 410)) throw e;
        }
      } else {
        try {
          await api(tok, 'PUT', `${base}/${id}`, ev);
        } catch (e) {
          if (!(e instanceof ApiError) || e.status !== 404) throw e;
          try {
            await api(tok, 'POST', base, { ...ev, id });
          } catch (e2) {
            // ID existiert bereits (z. B. von einem anderen Gerät angelegt) → aktualisieren
            if (!(e2 instanceof ApiError) || e2.status !== 409) throw e2;
            await api(tok, 'PUT', `${base}/${id}`, ev);
          }
        }
      }
  }, []);

  const pushTask = useCallback(
    async (tok: string, cal: string, t: Task) => {
      await upsert(tok, cal, eventIdFor(t.id), taskToEvent(t, appUrl));
      await dataRef.current.setGcalHash(t.id, desiredHash(t, cal, appUrl));
    },
    [appUrl, upsert],
  );

  const run = useCallback(
    async (tok: string) => {
      if (busy.current) return;
      busy.current = true;
      setRunning(true);
      setMessage(null);
      try {
        const cal = await ensureCalendar(tok);
        // aktuellen Stand nach evtl. Kalenderwechsel neu berechnen
        const todo = dataRef.current.tasks.filter((t) => {
          const h = desiredHash(t, cal, appUrl);
          return t.gcalHash !== h && !(t.gcalHash == null && h.startsWith('none:'));
        });
        for (const t of todo) {
          if (!navigator.onLine) break;
          await pushTask(tok, cal, t);
          await new Promise((r) => setTimeout(r, 120)); // schonend gegenüber Google-Limits
        }
        // Dienstplan (eigene Termine je Tag, getrennt von Aufgaben)
        const d = dataRef.current;
        for (const job of shiftJobs(d.shiftWeeks, d.settings.shiftGcal, cal, appUrl)) {
          if (!navigator.onLine) break;
          const w = d.shiftWeeks.find((x) => x.id === job.weekId)!;
          await upsert(tok, cal, shiftEventId(job.date), job.hash ? shiftToEvent(job.date, w.days[job.date], w.tz, appUrl) : null);
          await d.setShiftGcalHash(job.weekId, job.date, job.hash);
          await new Promise((r) => setTimeout(r, 120));
        }
        setLastSyncAt(Date.now());
      } catch (e) {
        if (e instanceof ApiError && e.status === 401) {
          sessionStorage.removeItem(TOKEN_KEY);
          setToken(null);
        } else if (e instanceof ApiError && e.status === 403) {
          setMessage(
            /disabled|has not been used/i.test(e.message)
              ? 'Die Google Calendar API ist im Projekt noch nicht aktiviert (siehe Anleitung).'
              : /rate|quota|limit/i.test(e.message)
                ? 'Google-Limit kurz erreicht – neuer Versuch in einigen Minuten.'
                : `Kein Zugriff auf Google Kalender: ${e.message}`,
          );
        } else {
          setMessage(e instanceof Error ? e.message : String(e));
        }
      } finally {
        busy.current = false;
        setRunning(false);
      }
    },
    [ensureCalendar, pushTask, upsert, appUrl],
  );

  // Automatisch abgleichen, sobald sich etwas ändert (kurz gebündelt)
  useEffect(() => {
    if (!enabled || !token || !online || !data.ready || busy.current) return;
    if (calendarId && pendingTasks.length === 0 && pendingShifts.length === 0) return;
    const id = setTimeout(() => void run(token), 1500);
    return () => clearTimeout(id);
  }, [enabled, token, online, data.ready, calendarId, pendingTasks, pendingShifts, run, tick]);

  // Bei Fehler (z. B. Limit) nach 5 Minuten erneut versuchen
  useEffect(() => {
    if (!message) return;
    const id = setTimeout(() => setTick((n) => n + 1), 5 * 60_000);
    return () => clearTimeout(id);
  }, [message]);

  const connect = useCallback(async () => {
    setMessage(null);
    try {
      await loadGis();
      const tok = await requestToken(connected ? '' : 'consent', email);
      localStorage.setItem(CONNECTED_KEY, 'true');
      setConnected(true);
      setToken(tok);
      if (!dataRef.current.settings.gcalEnabled) dataRef.current.updateSettings({ gcalEnabled: true });
    } catch (e) {
      setMessage(e instanceof Error ? e.message : String(e));
    }
  }, [connected, email]);

  const disconnect = useCallback(() => {
    const tok = storedToken();
    if (tok && window.google) window.google.accounts.oauth2.revoke(tok);
    sessionStorage.removeItem(TOKEN_KEY);
    localStorage.removeItem(CONNECTED_KEY);
    setConnected(false);
    setToken(null);
  }, []);

  const state: GcalState = !available
    ? 'notConfigured'
    : !enabled
      ? 'off'
      : !connected
        ? 'needsConnect'
        : !online
          ? 'offline'
          : !token
            ? 'needsAuth'
            : running
              ? 'syncing'
              : message
                ? 'error'
                : 'synced';

  const value = useMemo<GcalApi>(
    () => ({
      available,
      state,
      pending: enabled ? pendingTasks.length + pendingShifts.length : 0,
      synced: syncedCount,
      message,
      lastSyncAt,
      connect,
      disconnect,
      syncNow: () => (token ? void run(token) : void connect()),
    }),
    [available, state, enabled, pendingTasks.length, pendingShifts.length, syncedCount, message, lastSyncAt, connect, disconnect, token, run],
  );

  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}
