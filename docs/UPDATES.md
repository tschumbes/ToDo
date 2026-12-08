# Updates & Weiterentwicklung

## So kommen Updates auf deine Geräte

1. Eine Änderung wird auf den Branch `main` gebracht (z. B. durch Zusammenführen eines Pull Requests).
2. GitHub Actions („Veröffentlichen“) prüft, testet, baut und veröffentlicht automatisch – ca. 1–2 Minuten.
3. Geöffnete Apps prüfen stündlich und bei jedem Zurückkehren auf neue Versionen.
   Dann erscheint oben **„Neue Version verfügbar – Aktualisieren“**. Ein Tipp darauf lädt die neue Version.
   Nichts wird ungefragt neu geladen, damit keine laufende Eingabe verloren geht.

Deine Daten sind von Updates nicht betroffen – sie liegen in Firestore bzw. im lokalen Offline-Speicher.

## Lokal entwickeln

```bash
npm install
npm run emulators      # Terminal 1: lokale Firebase-Emulatoren (Anmeldung + Datenbank, kostenlos, offline)
npm run dev:emu        # Terminal 2: App gegen die Emulatoren → http://localhost:5173/ToDo/
npm test               # Logik-Tests (Wiederholungen, Zeitzonen, Erinnerungen, Suche)
npm run build          # Produktions-Build in dist/
```

Für die Emulatoren wird Java benötigt. Im Emulator-Modus gibt es keine Verbindung zu deinem echten Firebase-Projekt.

## Sicherheitsregeln ändern

Die Regeln stehen in [`firestore.rules`](../firestore.rules). Nach einer Änderung den Inhalt in der Firebase-Konsole unter
**Firestore Database → Regeln** einfügen und veröffentlichen.

## Projektstruktur

```
src/
  domain/      reine Logik ohne Oberfläche: Datum/Zeitzone, Wiederholung, Erinnerung, Suche (mit Tests)
  data/        Firebase-Anbindung, Echtzeit-Abos, Sync-Status, Anmeldung
  features/    Seiten & Funktionen: dashboard, tasks, editor, calendar, stats, settings, reminders
  app/         App-Gerüst, Navigation, Theme, Update-Hinweis
  ui/          wiederverwendbare Bausteine (Buttons, Karten, Sheet, Toasts, Icons)
  sw.ts        Service Worker (Offline-Cache, Klick auf Benachrichtigung)
firestore.rules   Datenbank-Sicherheitsregeln
docs/             Anleitungen
```
