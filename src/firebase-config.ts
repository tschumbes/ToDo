/**
 * Firebase-Web-Konfiguration (Projekt „ToDo-App“ im kostenlosen Spark-Tarif).
 *
 * Diese Werte sind KEINE Geheimnisse: Jede Firebase-Web-App liefert sie an den Browser aus.
 * Geschützt werden die Daten durch die Firestore-Sicherheitsregeln (firestore.rules),
 * die nur dem angemeldeten Besitzer Zugriff auf seine eigenen Daten erlauben.
 *
 * Einrichtung: siehe docs/EINRICHTUNG.md
 */
export const firebaseConfig = {
  apiKey: 'AIzaSyD4hYh6xtHvBYF22smSlp5Pa2hFsjXjxJs',
  authDomain: 'todo-app-f3673.firebaseapp.com',
  projectId: 'todo-app-f3673',
  storageBucket: 'todo-app-f3673.firebasestorage.app',
  messagingSenderId: '245233324213',
  appId: '1:245233324213:web:76b7e9159c6f52754daefc',
};

/**
 * OAuth-Client-ID (Web) für den Google-Kalender-Abgleich – ebenfalls kein Geheimnis.
 * Zu finden in Firebase → Authentication → Anmeldemethode → Google → „Web SDK-Konfiguration“ → Web-Client-ID.
 * Leer = Kalender-Abgleich ist nicht eingerichtet.
 */
export const googleClientId = '245233324213-5omllrf4vunmumt7hd7a5o8bcaqo8fil.apps.googleusercontent.com';
