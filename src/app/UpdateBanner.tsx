import { useRegisterSW } from 'virtual:pwa-register/react';
import { Sparkles } from 'lucide-react';
import { Button } from '../ui/primitives';

/** Hinweis bei neuer App-Version – aktualisiert erst nach Bestätigung */
export function UpdateBanner() {
  const {
    needRefresh: [needRefresh, setNeedRefresh],
    updateServiceWorker,
  } = useRegisterSW({
    onRegisteredSW(_url, reg) {
      // stündlich und beim Zurückkehren in die App nach Updates suchen
      if (!reg) return;
      setInterval(() => reg.update().catch(() => {}), 60 * 60_000);
      document.addEventListener('visibilitychange', () => document.visibilityState === 'visible' && reg.update().catch(() => {}));
    },
  });
  if (!needRefresh) return null;
  return (
    <div className="anim-pop fixed inset-x-3 top-[calc(0.75rem+env(safe-area-inset-top))] z-[70] mx-auto flex max-w-md items-center gap-3 rounded-2xl border border-line bg-surface p-3 shadow-pop">
      <div className="grid size-9 place-items-center rounded-xl bg-accent-soft text-accent-text">
        <Sparkles className="size-5" />
      </div>
      <p className="flex-1 text-sm font-medium">Neue Version verfügbar</p>
      <Button size="sm" variant="ghost" onClick={() => setNeedRefresh(false)}>
        Später
      </Button>
      <Button size="sm" variant="primary" onClick={() => updateServiceWorker(true)}>
        Aktualisieren
      </Button>
    </div>
  );
}
