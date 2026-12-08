import { onAuthStateChanged, signInWithPopup, signInWithRedirect, getRedirectResult, signOut, GoogleAuthProvider, type User } from 'firebase/auth';
import { clearIndexedDbPersistence, terminate } from 'firebase/firestore';
import { createContext, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import { getAuthInstance, getDb, isEmulator } from './firebase';
import { signInWithCredential } from 'firebase/auth';

type AuthState =
  | { status: 'loading' }
  | { status: 'signedOut' }
  | { status: 'signedIn'; user: User };

interface AuthApi {
  state: AuthState;
  signIn(): Promise<void>;
  signOutAndClear(): Promise<void>;
}

const AuthContext = createContext<AuthApi | null>(null);

export function useAuth(): AuthApi {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth außerhalb von AuthProvider');
  return ctx;
}

export function authErrorMessage(err: unknown): string {
  const code = (err as { code?: string })?.code ?? '';
  switch (code) {
    case 'auth/popup-closed-by-user':
    case 'auth/cancelled-popup-request':
      return 'Anmeldung abgebrochen.';
    case 'auth/network-request-failed':
      return 'Keine Internetverbindung. Für die erste Anmeldung wird Internet benötigt.';
    case 'auth/unauthorized-domain':
      return 'Diese Adresse ist in Firebase nicht freigegeben (Authentication → Einstellungen → Autorisierte Domains).';
    case 'auth/operation-not-allowed':
      return 'Google-Anmeldung ist im Firebase-Projekt noch nicht aktiviert.';
    case 'auth/too-many-requests':
      return 'Zu viele Versuche. Bitte kurz warten.';
    default:
      return `Anmeldung fehlgeschlagen${code ? ` (${code})` : ''}.`;
  }
}

export function AuthProvider({ children }: { children: ReactNode }) {
  const [state, setState] = useState<AuthState>({ status: 'loading' });

  useEffect(() => {
    const auth = getAuthInstance();
    // Ergebnis einer evtl. Redirect-Anmeldung (Fallback) abholen
    getRedirectResult(auth).catch((e) => console.warn('Redirect-Anmeldung', e));
    // Nur im lokalen Test-Emulator: Anmeldung ohne Google-Pop-up (für automatisierte Tests)
    if (isEmulator) {
      (window as unknown as { __testSignIn: (email: string) => Promise<unknown> }).__testSignIn = (email) =>
        signInWithCredential(
          auth,
          GoogleAuthProvider.credential(JSON.stringify({ sub: email, email, email_verified: true, name: email.split('@')[0] })),
        );
    }
    return onAuthStateChanged(auth, (user) => setState(user ? { status: 'signedIn', user } : { status: 'signedOut' }));
  }, []);

  const api = useMemo<AuthApi>(
    () => ({
      state,
      async signIn() {
        const auth = getAuthInstance();
        const provider = new GoogleAuthProvider();
        provider.setCustomParameters({ prompt: 'select_account' });
        try {
          await signInWithPopup(auth, provider);
        } catch (e) {
          const code = (e as { code?: string }).code;
          // Pop-ups blockiert (manche Browser/Android-Varianten) → Weiterleitung als Ersatz
          if (code === 'auth/popup-blocked' || code === 'auth/operation-not-supported-in-this-environment') {
            await signInWithRedirect(auth, provider);
            return;
          }
          throw e;
        }
      },
      async signOutAndClear() {
        await signOut(getAuthInstance());
        // Lokale Kopie der Daten von diesem Gerät entfernen (Datenschutz, z. B. bei fremden PCs)
        try {
          const db = getDb();
          await terminate(db);
          await clearIndexedDbPersistence(db);
        } catch (e) {
          console.warn('Lokaler Cache konnte nicht gelöscht werden', e);
        }
        localStorage.removeItem('todo.missedReminders');
        location.reload();
      },
    }),
    [state],
  );

  return <AuthContext.Provider value={api}>{children}</AuthContext.Provider>;
}
