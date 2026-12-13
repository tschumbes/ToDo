/// <reference lib="webworker" />
import { cleanupOutdatedCaches, createHandlerBoundToURL, precacheAndRoute } from 'workbox-precaching';
import { NavigationRoute, registerRoute } from 'workbox-routing';
import { CacheFirst } from 'workbox-strategies';

declare const self: ServiceWorkerGlobalScope & { __WB_MANIFEST: Array<{ url: string; revision: string | null }> };

// App-Gerüst vorab speichern → startet auch komplett offline
precacheAndRoute(self.__WB_MANIFEST);
cleanupOutdatedCaches();
registerRoute(new NavigationRoute(createHandlerBoundToURL('index.html')));

// Texterkennung & PDF-Leser (groß) erst bei Bedarf laden, danach offline aus dem Zwischenspeicher
registerRoute(
  ({ url, sameOrigin }) => sameOrigin && (url.pathname.includes('/ocr/') || /\/assets\/pdf[.-]/.test(url.pathname)),
  new CacheFirst({ cacheName: 'dienstplan-ocr' }),
);

// Update erst nach Bestätigung durch den Benutzer aktivieren (keine Unterbrechung laufender Eingaben)
self.addEventListener('message', (event) => {
  if (event.data?.type === 'SKIP_WAITING') void self.skipWaiting();
});

// Klick auf eine Erinnerung → App öffnen/fokussieren und Aufgabe anzeigen
self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  const taskId: string | undefined = event.notification.data?.taskId;
  const scope = self.registration.scope;
  const target = taskId ? `${scope}#/?task=${encodeURIComponent(taskId)}` : scope;
  event.waitUntil(
    (async () => {
      const all = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
      const client = all.find((c) => c.url.startsWith(scope)) as WindowClient | undefined;
      if (client) {
        await client.focus();
        if (taskId) client.postMessage({ type: 'open-task', taskId });
        return;
      }
      await self.clients.openWindow(target);
    })(),
  );
});
