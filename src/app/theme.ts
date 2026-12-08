import { useEffect } from 'react';
import type { UserSettings } from '../domain/types';

const KEY = 'todo.theme';

/** Theme sofort beim Start anwenden (vor dem Laden der Daten) → kein Aufblitzen */
export function applyStoredTheme() {
  apply((localStorage.getItem(KEY) as UserSettings['theme']) ?? 'system');
}

function apply(theme: UserSettings['theme']) {
  const dark = theme === 'dark' || (theme === 'system' && matchMedia('(prefers-color-scheme: dark)').matches);
  document.documentElement.classList.toggle('dark', dark);
  document.querySelector('meta[name="theme-color"]')?.setAttribute('content', dark ? '#0e1016' : '#f6f7fb');
}

export function useTheme(theme: UserSettings['theme']) {
  useEffect(() => {
    localStorage.setItem(KEY, theme);
    apply(theme);
    if (theme !== 'system') return;
    const mq = matchMedia('(prefers-color-scheme: dark)');
    const on = () => apply('system');
    mq.addEventListener('change', on);
    return () => mq.removeEventListener('change', on);
  }, [theme]);
}
