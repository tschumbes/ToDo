import { useState } from 'react';
import { authErrorMessage, useAuth } from '../data/auth';
import { Button } from '../ui/primitives';

export function LoginScreen() {
  const { signIn } = useAuth();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  return (
    <div className="grid min-h-full place-items-center bg-bg px-6 pt-[calc(2.5rem+env(safe-area-inset-top))] pb-10">
      <div className="anim-pop w-full max-w-sm text-center">
        <img src={`${import.meta.env.BASE_URL}icon-192.png`} alt="" className="mx-auto size-20 rounded-[1.4rem] shadow-pop" />
        <h1 className="mt-6 text-2xl font-semibold tracking-tight">Deine Aufgaben</h1>
        <p className="mt-2 text-[15px] text-muted">Alles an einem Ort – auf Handy und PC, auch offline. Melde dich an, damit deine Aufgaben auf allen Geräten gleich sind.</p>
        <Button
          variant="secondary"
          className="mt-8 h-12 w-full border border-line bg-surface text-[15px] shadow-card hover:bg-surface-2"
          disabled={busy}
          onClick={async () => {
            setBusy(true);
            setError(null);
            try {
              await signIn();
            } catch (e) {
              setError(authErrorMessage(e));
            } finally {
              setBusy(false);
            }
          }}
        >
          <svg viewBox="0 0 48 48" className="size-5" aria-hidden>
            <path fill="#FFC107" d="M43.6 20.5H42V20H24v8h11.3C33.7 32.7 29.2 36 24 36c-6.6 0-12-5.4-12-12s5.4-12 12-12c3.1 0 5.8 1.2 7.9 3.1l5.7-5.7C34 6.1 29.3 4 24 4 12.9 4 4 12.9 4 24s8.9 20 20 20 20-8.9 20-20c0-1.3-.1-2.4-.4-3.5z" />
            <path fill="#FF3D00" d="M6.3 14.7l6.6 4.8C14.7 15.1 19 12 24 12c3.1 0 5.8 1.2 7.9 3.1l5.7-5.7C34 6.1 29.3 4 24 4 16.3 4 9.7 8.3 6.3 14.7z" />
            <path fill="#4CAF50" d="M24 44c5.2 0 9.9-2 13.4-5.2l-6.2-5.2C29.2 35.1 26.7 36 24 36c-5.2 0-9.6-3.3-11.3-7.9l-6.5 5C9.5 39.6 16.2 44 24 44z" />
            <path fill="#1976D2" d="M43.6 20.5H42V20H24v8h11.3c-.8 2.2-2.2 4.2-4.1 5.6l6.2 5.2C37 39.2 44 34 44 24c0-1.3-.1-2.4-.4-3.5z" />
          </svg>
          {busy ? 'Anmeldung läuft …' : 'Mit Google anmelden'}
        </Button>
        {error && <p className="mt-4 rounded-xl bg-danger-soft px-3 py-2 text-sm text-danger">{error}</p>}
        <p className="mt-8 text-xs text-faint">Deine Daten sind nur für dich sichtbar. Es entstehen keine Kosten.</p>
      </div>
    </div>
  );
}

export function SetupScreen() {
  return (
    <div className="grid min-h-full place-items-center bg-bg px-6 py-10">
      <div className="max-w-md rounded-card border border-line bg-surface p-6 shadow-card">
        <h1 className="text-xl font-semibold">Einrichtung fehlt noch</h1>
        <p className="mt-2 text-[15px] text-muted">
          Die App ist noch nicht mit einem Firebase-Projekt verbunden. Trage die Web-Konfiguration in <code className="rounded bg-surface-2 px-1">src/firebase-config.ts</code> ein
          (Anleitung: <code className="rounded bg-surface-2 px-1">docs/EINRICHTUNG.md</code>) und veröffentliche die App erneut.
        </p>
      </div>
    </div>
  );
}
