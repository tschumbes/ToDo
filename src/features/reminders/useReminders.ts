import { useCallback, useEffect, useRef, useState } from 'react';
import { useData } from '../../data/store';
import { isOverdue, isDueToday, isOpen } from '../../domain/tasks';
import type { Task } from '../../domain/types';
import { readPref } from '../../lib/prefs';

/** Erinnerungen, die älter als dies sind, gelten als „verpasst“ und erscheinen gesammelt in der App */
const FRESH_MS = 30 * 60_000;
const MISSED_KEY = 'todo.missedReminders';

export interface MissedReminder {
  id: string;
  at: number;
}

export function readMissed(): MissedReminder[] {
  try {
    return JSON.parse(localStorage.getItem(MISSED_KEY) ?? '[]');
  } catch {
    return [];
  }
}

function writeMissed(list: MissedReminder[]) {
  localStorage.setItem(MISSED_KEY, JSON.stringify(list.slice(-50)));
  window.dispatchEvent(new Event('missed-reminders'));
}

export function useMissedReminders(): [MissedReminder[], (id?: string) => void] {
  const [list, setList] = useState(readMissed);
  useEffect(() => {
    const update = () => setList(readMissed());
    window.addEventListener('missed-reminders', update);
    window.addEventListener('storage', update);
    return () => {
      window.removeEventListener('missed-reminders', update);
      window.removeEventListener('storage', update);
    };
  }, []);
  const dismiss = useCallback((id?: string) => writeMissed(id ? readMissed().filter((m) => m.id !== id) : []), []);
  return [list, dismiss];
}

export function notificationsSupported(): boolean {
  return 'Notification' in window && 'serviceWorker' in navigator;
}

export function notificationsActive(): boolean {
  return notificationsSupported() && Notification.permission === 'granted' && readPref('notifications', false);
}

export async function showTaskNotification(task: Pick<Task, 'id' | 'title' | 'notes' | 'dueDate' | 'dueTime'>, body?: string) {
  const reg = await navigator.serviceWorker.getRegistration();
  const text = body ?? [task.dueDate ? `Fällig ${task.dueDate.split('-').reverse().join('.')}${task.dueTime ? `, ${task.dueTime} Uhr` : ''}` : '', task.notes].filter(Boolean).join(' · ');
  const options: NotificationOptions = {
    body: text || 'Erinnerung',
    tag: `task-${task.id}`,
    icon: `${import.meta.env.BASE_URL}icon-192.png`,
    badge: `${import.meta.env.BASE_URL}badge-96.png`,
    data: { taskId: task.id },
    requireInteraction: false,
  };
  if (reg) await reg.showNotification(task.title, options);
  else new Notification(task.title, options);
}

/**
 * Lokaler Erinnerungsdienst (Stufe A): läuft, solange die App geöffnet ist (auch als Hintergrund-Tab am PC).
 * – Zeigt fällige Erinnerungen als System-Benachrichtigung.
 * – Ältere, verpasste Erinnerungen werden in der App gesammelt angezeigt.
 * – reminderSentAt wird synchronisiert → kein zweites Gerät zeigt dieselbe Erinnerung erneut.
 */
export function useReminderEngine() {
  const { tasks, ready, sync, claimReminder } = useData();
  const inFlight = useRef(new Set<string>());
  const tasksRef = useRef(tasks);
  tasksRef.current = tasks;
  const [settled, setSettled] = useState(false);

  // Erst prüfen, wenn der Stand vom Server da ist (oder offline) – verhindert Doppelte nach langer Pause
  useEffect(() => {
    if (!ready) return;
    if (sync.state !== 'connecting') {
      setSettled(true);
      return;
    }
    const t = setTimeout(() => setSettled(true), 10_000);
    return () => clearTimeout(t);
  }, [ready, sync.state]);

  const check = useCallback(() => {
    const now = Date.now();
    for (const t of tasksRef.current) {
      if (!isOpen(t) || t.reminderAt === null || t.reminderSentAt !== null || t.reminderAt > now) continue;
      const key = `${t.id}@${t.reminderAt}`;
      if (inFlight.current.has(key)) continue;
      inFlight.current.add(key);
      const fresh = now - t.reminderAt <= FRESH_MS;
      claimReminder(t.id, t.reminderAt).then((mine) => {
        if (!mine) return;
        if (fresh && notificationsActive()) {
          showTaskNotification(t).catch((e) => console.warn('Benachrichtigung fehlgeschlagen', e));
        } else {
          const list = readMissed();
          if (!list.some((m) => m.id === t.id)) writeMissed([...list, { id: t.id, at: t.reminderAt! }]);
        }
      });
    }

    // App-Symbol-Badge: heute fällig + überfällig
    const nav = navigator as Navigator & { setAppBadge?: (n: number) => Promise<void>; clearAppBadge?: () => Promise<void> };
    const count = tasksRef.current.filter((t) => isOverdue(t) || isDueToday(t)).length;
    if (nav.setAppBadge) (count ? nav.setAppBadge(count) : nav.clearAppBadge?.())?.catch(() => {});
  }, [claimReminder]);

  useEffect(() => {
    if (!settled) return;
    check();
    // Präziser Timer bis zur nächsten Erinnerung + regelmäßige Prüfung (Browser drosseln Hintergrund-Timer)
    const upcoming = tasks
      .filter((t) => isOpen(t) && t.reminderAt !== null && t.reminderSentAt === null && t.reminderAt > Date.now())
      .map((t) => t.reminderAt!)
      .sort((a, b) => a - b)[0];
    const timeout = upcoming ? setTimeout(check, Math.min(upcoming - Date.now() + 500, 2 ** 31 - 1)) : undefined;
    const interval = setInterval(check, 30_000);
    const onVisible = () => document.visibilityState === 'visible' && check();
    document.addEventListener('visibilitychange', onVisible);
    window.addEventListener('focus', onVisible);
    return () => {
      clearTimeout(timeout);
      clearInterval(interval);
      document.removeEventListener('visibilitychange', onVisible);
      window.removeEventListener('focus', onVisible);
    };
  }, [settled, tasks, check]);
}
