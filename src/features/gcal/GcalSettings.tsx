import { CalendarDays, RefreshCw } from 'lucide-react';
import { useState } from 'react';
import { useData } from '../../data/store';
import { Button, ConfirmDialog, Toggle } from '../../ui/primitives';
import { Section, SettingRow } from '../settings/SettingsPage';
import { useGcal, type GcalState } from './GcalSync';

const LABEL: Record<GcalState, string> = {
  off: 'Aus',
  notConfigured: 'Nicht eingerichtet',
  needsConnect: 'Auf diesem Gerät nicht verbunden',
  needsAuth: 'Pausiert – Google-Zugriff erneuern',
  syncing: 'Wird abgeglichen …',
  synced: 'Abgeglichen',
  offline: 'Offline – wird später übertragen',
  error: 'Fehler',
};

export function GcalSection() {
  const g = useGcal();
  const { settings, updateSettings } = useData();
  const [confirmOff, setConfirmOff] = useState(false);

  return (
    <Section icon={<CalendarDays className="size-5" />} title="Google Kalender">
      {!g.available ? (
        <p className="text-[13px] text-muted">
          Der Abgleich mit Google Kalender ist noch nicht eingerichtet: In <code>src/firebase-config.ts</code> fehlt die OAuth-Client-ID (siehe
          docs/EINRICHTUNG.md, Abschnitt „Google Kalender“).
        </p>
      ) : (
        <>
          <SettingRow label="Aufgaben in Google Kalender eintragen" hint="Eigener Kalender „Aufgaben“ – deine übrigen Termine bleiben unberührt.">
            <Toggle
              checked={settings.gcalEnabled}
              onChange={(v) => (v ? void g.connect() : setConfirmOff(true))}
              label="Google Kalender"
            />
          </SettingRow>
          {settings.gcalEnabled && (
            <>
              <SettingRow
                label="Status"
                hint={
                  g.message ??
                  (g.state === 'synced' || g.state === 'syncing'
                    ? `${g.synced} Termin(e) im Kalender${g.pending ? ` · ${g.pending} ausstehend` : ''}`
                    : g.pending
                      ? `${g.pending} Änderung(en) ausstehend`
                      : undefined)
                }
              >
                <span className={g.state === 'error' || g.state === 'needsAuth' ? 'text-sm text-danger' : 'text-sm text-muted'}>{LABEL[g.state]}</span>
              </SettingRow>
              <div className="mt-2 flex flex-wrap gap-2">
                {g.state === 'needsConnect' || g.state === 'needsAuth' ? (
                  <Button variant="primary" onClick={() => void g.connect()}>
                    Mit Google verbinden
                  </Button>
                ) : (
                  <Button onClick={g.syncNow} disabled={g.state === 'syncing' || g.state === 'offline'}>
                    <RefreshCw className="size-4" /> Jetzt abgleichen
                  </Button>
                )}
                {(g.state === 'synced' || g.state === 'error' || g.state === 'syncing') && (
                  <Button variant="ghost" onClick={g.disconnect}>
                    Dieses Gerät trennen
                  </Button>
                )}
              </div>
              <p className="mt-3 text-[13px] text-muted">
                Aufgaben mit Fälligkeitsdatum erscheinen als Termine, Erinnerungen werden als Kalender-Benachrichtigung übernommen – die kommen auch, wenn die App
                geschlossen ist. Übertragen wird nur in eine Richtung (App → Kalender), solange die App geöffnet ist. Der Google-Zugriff gilt jeweils ca. 1 Stunde; danach
                erscheint oben „Fortsetzen“ – ein Tipp genügt (meist ohne erneute Passworteingabe).
                <br />
                Farben nach Wichtigkeit: rot = hoch, orange = mittel, blau = niedrig, grau = erledigt.
                <br />
                Tipp: Wenn du doppelte Hinweise bekommst, schalte die App-Benachrichtigungen oder die Benachrichtigungen des Kalenders „Aufgaben“ in Google Kalender
                aus.
              </p>
            </>
          )}
          <ConfirmDialog
            open={confirmOff}
            onOpenChange={setConfirmOff}
            title="Google-Kalender-Abgleich ausschalten?"
            text="Es werden keine Änderungen mehr übertragen. Der Kalender „Aufgaben“ bleibt in Google Kalender bestehen – du kannst ihn dort selbst löschen oder ausblenden."
            confirmLabel="Ausschalten"
            onConfirm={() => {
              updateSettings({ gcalEnabled: false });
              g.disconnect();
            }}
          />
        </>
      )}
    </Section>
  );
}

/** Kleiner Hinweis oben, wenn Änderungen warten, aber der Google-Zugriff abgelaufen ist */
export function GcalResumeBanner() {
  const g = useGcal();
  if (g.state !== 'needsAuth' || g.pending === 0) return null;
  return (
    <div className="mx-4 mt-3 flex items-center gap-3 rounded-xl bg-surface-2 px-3 py-2 text-sm md:mx-8">
      <CalendarDays className="size-4 shrink-0 text-muted" />
      <span className="min-w-0 flex-1">Kalender-Abgleich pausiert ({g.pending} ausstehend)</span>
      <Button size="sm" variant="primary" onClick={() => void g.connect()}>
        Fortsetzen
      </Button>
    </div>
  );
}
