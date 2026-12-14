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

// Über „Teilen“ geschickter Dienstplan (Web Share Target): Datei kurz zwischenspeichern und den Import öffnen.
// Die Datei verlässt dabei das Gerät nicht.
const SHARE_CACHE = 'dienstplan-geteilt';
self.addEventListener('fetch', (event) => {
  const url = new URL(event.request.url);
  if (event.request.method !== 'POST' || url.pathname !== new URL('teilen', self.registration.scope).pathname) return;
  event.respondWith(
    (async () => {
      const scope = self.registration.scope;
      try {
        const form = await event.request.formData();
        const file = form.getAll('plan').find((f): f is File => f instanceof File);
        if (file) {
          const cache = await caches.open(SHARE_CACHE);
          await cache.put(
            `${scope}__geteilt`,
            new Response(file, { headers: { 'content-type': file.type || 'application/octet-stream', 'x-file-name': encodeURIComponent(file.name || 'dienstplan') } }),
          );
          return Response.redirect(`${scope}#/dienstplan?geteilt=1`, 303);
        }
      } catch {
        // fällt unten auf den Hinweis zurück
      }
      return Response.redirect(`${scope}#/dienstplan?geteilt=fehler`, 303);
    })(),
  );
});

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
