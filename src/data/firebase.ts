import { initializeApp, type FirebaseApp } from 'firebase/app';
import {
  browserLocalPersistence,
  browserPopupRedirectResolver,
  connectAuthEmulator,
  indexedDBLocalPersistence,
  initializeAuth,
  type Auth,
} from 'firebase/auth';
import {
  connectFirestoreEmulator,
  initializeFirestore,
  persistentLocalCache,
  persistentMultipleTabManager,
  type Firestore,
} from 'firebase/firestore';
import { firebaseConfig } from '../firebase-config';

const useEmulator = import.meta.env.VITE_USE_EMULATOR === '1';

const config = useEmulator
  ? { apiKey: 'demo-key', authDomain: 'localhost', projectId: 'demo-todo', appId: 'demo-app' }
  : firebaseConfig;

export const isFirebaseConfigured = useEmulator || (!!config.apiKey && !!config.projectId);
export const isEmulator = useEmulator;

let app: FirebaseApp | null = null;
let auth: Auth | null = null;
let db: Firestore | null = null;

function getApp(): FirebaseApp {
  if (!app) app = initializeApp(config);
  return app;
}

export function getAuthInstance(): Auth {
  if (!auth) {
    auth = initializeAuth(getApp(), {
      // Sitzung bleibt nach Neustart erhalten (auch offline)
      persistence: [indexedDBLocalPersistence, browserLocalPersistence],
      popupRedirectResolver: browserPopupRedirectResolver,
    });
    auth.languageCode = 'de';
    if (useEmulator) connectAuthEmulator(auth, 'http://127.0.0.1:9099', { disableWarnings: true });
  }
  return auth;
}

export function getDb(): Firestore {
  if (!db) {
    db = initializeFirestore(getApp(), {
      // Offline-Speicher in IndexedDB, von mehreren Tabs gemeinsam genutzt
      localCache: persistentLocalCache({ tabManager: persistentMultipleTabManager() }),
      ignoreUndefinedProperties: true,
    });
    if (useEmulator) connectFirestoreEmulator(db, '127.0.0.1', 8080);
  }
  return db;
}
