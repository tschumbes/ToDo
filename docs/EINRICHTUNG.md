# Einrichtung (einmalig, ca. 10–15 Minuten)

Diese Anleitung verbindet die App mit deinem eigenen, **kostenlosen** Firebase-Projekt und veröffentlicht sie auf GitHub Pages.
Es wird **keine Kreditkarte** benötigt, und es können **keine Kosten** entstehen, solange du den Tarif nicht selbst auf „Blaze“ umstellst.

> ⚠️ **Wichtig:** Klicke in der Firebase-Konsole niemals auf „Upgrade“ bzw. „Blaze-Tarif“. Die App braucht ausschließlich den kostenlosen **Spark-Tarif**.

---

## 1. Firebase-Projekt anlegen

1. Öffne <https://console.firebase.google.com> und melde dich mit deinem Google-Konto an.
2. **„Projekt erstellen“** (bzw. „Projekt hinzufügen“) → Name z. B. `todo-app` → weiter.
3. **Google Analytics deaktivieren** (wird nicht gebraucht) → „Projekt erstellen“.
4. Unten links in der Seitenleiste steht jetzt **„Spark“** – das ist der kostenlose Tarif. So bleibt es.

## 2. Google-Anmeldung aktivieren

1. Seitenleiste: **Build → Authentication** → „Jetzt starten“.
2. Reiter **„Anmeldemethode“** → **Google** → **Aktivieren** → Support-E-Mail auswählen → **Speichern**.
3. Reiter **„Einstellungen“ → „Autorisierte Domains“** → **„Domain hinzufügen“** → `tschumbes.github.io` → Hinzufügen.
   (`localhost` ist bereits eingetragen – das ist für die Entwicklung.)

## 3. Datenbank (Cloud Firestore) anlegen

1. Seitenleiste: **Build → Firestore Database** → **„Datenbank erstellen“**.
2. Edition/Modus: Standard. Standort: **`eur3 (europe)`** oder **`europe-west3 (Frankfurt)`** – beides liegt in der EU.
   *(Der Standort kann später nicht geändert werden.)*
3. **„Im Produktionsmodus starten“** wählen → Erstellen.
4. Reiter **„Regeln“** öffnen, den kompletten Inhalt löschen und durch den Inhalt der Datei
   [`firestore.rules`](../firestore.rules) aus diesem Repository ersetzen → **„Veröffentlichen“**.
   Diese Regeln sorgen dafür, dass nur du deine eigenen Aufgaben lesen und ändern kannst.

## 4. Web-App registrieren und Konfiguration übernehmen

1. Zahnrad oben links → **Projekteinstellungen** → Reiter „Allgemein“ → ganz unten **„Meine Apps“** → Symbol **`</>`** (Web).
2. App-Name z. B. `Aufgaben` → **„Firebase Hosting“ NICHT ankreuzen** → „App registrieren“.
3. Es erscheint ein Code-Block mit `const firebaseConfig = { apiKey: "…", authDomain: "…", … }`.
4. Diese Werte in die Datei [`src/firebase-config.ts`](../src/firebase-config.ts) übernehmen
   (oder einfach an Claude schicken – die Werte sind **nicht geheim**, siehe unten).

> **Warum ist der `apiKey` kein Geheimnis?** Bei Firebase-Web-Apps wird diese Konfiguration immer an den Browser ausgeliefert –
> jeder kann sie im Quelltext sehen. Sie identifiziert nur das Projekt. Den Schutz deiner Daten übernehmen die
> Firestore-Sicherheitsregeln (Schritt 3.4) und die Google-Anmeldung.

## 5. GitHub Pages einschalten

1. Repository `tschumbes/ToDo` auf GitHub öffnen → **Settings → Pages**.
2. Unter **„Build and deployment“ → „Source“** die Option **„GitHub Actions“** wählen.
3. Ab jetzt wird die App bei jeder Änderung auf dem Branch `main` automatisch gebaut und unter
   **<https://tschumbes.github.io/ToDo/>** veröffentlicht (Reiter „Actions“ zeigt den Fortschritt, ca. 1–2 Minuten).

## 6. Optional: API-Schlüssel auf deine Domain beschränken

Zusätzlicher Schutz vor Missbrauch des (öffentlichen) Schlüssels durch fremde Websites:

1. <https://console.cloud.google.com> → oben dein Firebase-Projekt auswählen → **APIs & Dienste → Anmeldedaten**.
2. Den Schlüssel **„Browser key (auto created by Firebase)“** öffnen.
3. **Anwendungseinschränkungen → Websites** und diese Einträge hinzufügen:
   - `https://tschumbes.github.io/*`
   - `https://DEIN-PROJEKT.firebaseapp.com/*` (für das Google-Anmeldefenster; „DEIN-PROJEKT“ = `projectId`)
   - `http://localhost/*` (nur falls du lokal entwickelst)
4. Speichern. Wirksam nach wenigen Minuten. Funktioniert danach die Anmeldung nicht, Einschränkung wieder entfernen.

## 7. Optional: Google Kalender verbinden

Damit erscheinen Aufgaben mit Datum als Termine in einem eigenen Kalender „Aufgaben“, und Google Kalender erinnert dich auch bei geschlossener App.
Kostenlos, kein Blaze-Tarif, keine Kreditkarte.

1. **Calendar API aktivieren:** <https://console.cloud.google.com/apis/library/calendar-json.googleapis.com?project=todo-app-f3673> → **Aktivieren**.
2. **Client-ID kopieren:** Firebase-Konsole → **Authentication → Anmeldemethode → Google** (Stift) → **Web SDK-Konfiguration** → **Web-Client-ID**
   (endet auf `.apps.googleusercontent.com`). Diese ID ist öffentlich und kein Geheimnis. Sie wird in `src/firebase-config.ts` bei `googleClientId` eingetragen.
3. **Adresse der App freigeben:** <https://console.cloud.google.com/apis/credentials?project=todo-app-f3673> → unter „OAuth 2.0-Client-IDs“
   **„Web client (auto created by Google Service)“** öffnen → **Autorisierte JavaScript-Quellen → URI hinzufügen:** `https://tschumbes.github.io` → Speichern.
4. **Zustimmungsbildschirm:** Die App fragt nur die Berechtigung „eigene, von der App angelegte Kalender verwalten“ an. Solange die App nicht von Google
   geprüft ist, zeigt Google beim ersten Verbinden „Google hat diese App nicht überprüft“ → **Erweitert → Weiter zu …**. Das ist bei privaten Apps normal.
   Steht der Zustimmungsbildschirm auf „Testen“, trage dein Google-Konto unter **Google Auth Platform → Zielgruppe → Testnutzer** ein.
5. **Firestore-Regeln neu veröffentlichen:** Inhalt der Datei `firestore.rules` erneut in Firebase → Firestore → Regeln einfügen → **Veröffentlichen**
   (neue Felder für den Kalender-Abgleich).
6. In der App: **Einstellungen → Google Kalender** einschalten und auf jedem Gerät, das übertragen soll, einmal **„Mit Google verbinden“**.

So funktioniert es: Übertragen wird nur in eine Richtung (App → Kalender), solange die App geöffnet ist. Der Google-Zugriff gilt jeweils ca. 1 Stunde,
danach erscheint oben „Fortsetzen“. Änderungen im Kalender selbst werden nicht in die App zurückgeholt.

## 8. Dienstplan

1. **Firestore-Regeln neu veröffentlichen** (neuer Bereich `shifts` für die Dienstpläne): Inhalt von `firestore.rules` in Firebase → Firestore → Regeln einfügen → **Veröffentlichen**.
2. In der App **Dienstplan** öffnen und einmal eintragen, wie dein Name im Plan steht (z. B. `73 – NACHNAME Vorname`). Das wird nur in deiner Datenbank gespeichert und gilt auf allen Geräten.
3. Optional: **Donnerstags erinnern** einschalten (Uhrzeit wählbar).

**Hochladen:** In der App „Aus Galerie wählen“ (Foto/Screenshot) oder „PDF / Datei“. Auf Android geht es auch direkt aus der Galerie oder dem PDF-Reader: **Teilen → To Do's** – das funktioniert, sobald die App auf dem Startbildschirm installiert ist (nach einem Update evtl. einmal neu installieren bzw. Chrome neu starten, damit Android das Teilen-Ziel kennt).

Die Texterkennung lädt beim ersten Hochladen ca. 5 MB (Programm + deutsche Sprachdaten) von der App-Adresse und funktioniert danach auch offline.

## 9. Notizen

**Firestore-Regeln neu veröffentlichen** (neuer Bereich `notes`): Inhalt von `firestore.rules` in Firebase → Firestore → Regeln einfügen → **Veröffentlichen**. Bis dahin zeigt die Notizen-Seite einen Hinweis, der Rest der App läuft normal weiter.

Notizen haben kein Datum, erscheinen nicht im Kalender und werden nicht an Google übertragen.

---

## Fertig – Synchronisierung einrichten

Es gibt nichts weiter zu tun: Melde dich auf **jedem Gerät mit demselben Google-Konto** an.
Alle Geräte sehen danach dieselben Aufgaben, Änderungen erscheinen in der Regel innerhalb einer Sekunde auf den anderen Geräten.

Siehe auch: [Installation auf Android & PC](INSTALLATION.md) · [Dienste & Kosten](DIENSTE.md) · [Updates](UPDATES.md)
