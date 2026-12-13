# Verwendete Technologien & Dienste

## Externe Dienste

| Dienst | Zweck | Kostenloser Tarif | Nutzungslimits (Stand 2026) | Kreditkarte? | Kostenrisiko |
|---|---|---|---|---|---|
| **Firebase Authentication** (Spark) | Google-Anmeldung | Spark – dauerhaft kostenlos | Google-Anmeldung ohne praktisches Limit für Privatnutzung (nur SMS-Login wäre kostenpflichtig – nicht verwendet) | Nein | **Keins** |
| **Cloud Firestore** (Spark) | Speicherung & Echtzeit-Synchronisierung | Spark – dauerhaft kostenlos | 1 GiB Speicher · 50.000 Lesevorgänge/Tag · 20.000 Schreibvorgänge/Tag · 20.000 Löschvorgänge/Tag · 10 GiB Datenübertragung/Monat | Nein | **Keins.** Im Spark-Tarif wird bei Erreichen eines Limits bis zum Tageswechsel (Pazifikzeit, ca. 9 Uhr MEZ) gesperrt, nicht abgerechnet. Die App zeigt dann „Tageslimit erreicht“ und arbeitet lokal weiter. |
| **Google Calendar API** (optional) | Aufgaben als Termine im Kalender „Aufgaben“ | Kostenlos (keine Abrechnung für diese API) | 1.000.000 Anfragen/Tag pro Projekt, Rate-Limits pro Minute; Berechtigung nur `calendar.app.created` (nur der eigene App-Kalender) | Nein | **Keins.** Bei Überschreitung lehnt Google kurzzeitig ab, die App versucht es nach 5 Minuten erneut. |
| **GitHub Pages** | Auslieferung der App (Hosting) | Kostenlos für öffentliche Repositories | 1 GB Website-Größe · ca. 100 GB Übertragung/Monat (weiches Limit) | Nein | **Keins** (bei privatem Repo wäre Pages kostenpflichtig – deshalb ist `tschumbes/todo` öffentlich; es enthält keine persönlichen Daten) |
| **GitHub Actions** | Automatisches Bauen & Veröffentlichen | Kostenlos für öffentliche Repositories | keine Minutenbegrenzung für öffentliche Repos | Nein | **Keins** |

**Dienstplan-Erkennung:** läuft vollständig im Browser (Tesseract.js). Es wird kein Bild an einen Server oder KI-Dienst gesendet und nichts gespeichert außer den bestätigten Zeiten – daher keine Kosten und kein Limit.

**Nicht verwendet** (weil kostenpflichtig oder Blaze-Tarif nötig): kostenpflichtige OCR-/KI-APIs, Cloud Functions, Cloud Scheduler, Cloud Storage, Firebase Hosting mit eigener Domain-Abrechnung, SMS-Anmeldung, kostenpflichtige Push-Dienste.

### Wie weit reichen die Limits?

- Ein Gerät, das die App frisch startet, liest jede Aufgabe einmal. Danach werden nur noch Änderungen übertragen.
- Beispiel: 1.000 Aufgaben × 10 Kaltstarts am Tag = 10.000 Lesevorgänge → **20 %** des Tageslimits.
- Speicher: Eine Aufgabe belegt ca. 1 KB → 1 GiB reicht für rund eine Million Aufgaben.
- Gelöschte Aufgaben werden nach 30 Tagen aus dem Papierkorb entfernt.

## Software (alle Open Source, kostenlos)

| Bibliothek | Zweck | Lizenz |
|---|---|---|
| React 19 | Benutzeroberfläche | MIT |
| TypeScript | Typsicherheit | Apache-2.0 |
| Vite + vite-plugin-pwa + Workbox | Build, Service Worker, Offline-Cache, Updates | MIT |
| Tailwind CSS 4 | Gestaltung | MIT |
| Radix UI | barrierearme Dialoge & Menüs | MIT |
| lucide-react | Symbole | ISC |
| Recharts | Diagramme | MIT |
| date-fns / @date-fns/tz | Datum, Zeitzonen, Sommerzeit | MIT |
| Firebase JS SDK | Anmeldung, Datenbank, Offline-Speicher | Apache-2.0 |
| Tesseract.js + deutsche Sprachdaten (tessdata „best_int“) | Dienstplan-Texterkennung **direkt auf dem Gerät** – mit der App ausgeliefert, kein externer Dienst | Apache-2.0 |
| pdf.js (pdfjs-dist) | Dienstplan als PDF lesen | Apache-2.0 |
| Inter (über @fontsource) | Schrift – mit der App ausgeliefert, keine Anfrage an Google Fonts | OFL-1.1 |
| Vitest, Playwright, Firebase-Emulator | Tests | MIT / Apache-2.0 |

## Gespeicherte Daten (Datensparsamkeit)

Pro Benutzer unter `users/{uid}`: Aufgaben, Kategorien und drei Einstellungen (Design, Standard-Erinnerung).
Name, E-Mail und Profilbild kommen nur aus der Google-Anmeldung und werden **nicht** in der Datenbank gespeichert.
Gerätespezifisches (Benachrichtigungen an/aus, Sortierung, Kalenderansicht) liegt nur lokal im Browser.
