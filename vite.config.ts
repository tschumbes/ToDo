/// <reference types="vitest/config" />
import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';
import { VitePWA } from 'vite-plugin-pwa';
import { readFileSync } from 'node:fs';

const pkg = JSON.parse(readFileSync(new URL('./package.json', import.meta.url), 'utf8'));
const ocrVersion = JSON.parse(readFileSync(new URL('./node_modules/tesseract.js/package.json', import.meta.url), 'utf8')).version;

// Pfad, unter dem die App auf GitHub Pages liegt: https://tschumbes.github.io/ToDo/
const base = process.env.BASE_PATH ?? '/ToDo/';

export default defineConfig({
  base,
  define: {
    __OCR_VERSION__: JSON.stringify(ocrVersion),
    __APP_VERSION__: JSON.stringify(`${pkg.version} (${new Date().toISOString().slice(0, 10)})`),
  },
  plugins: [
    react(),
    tailwindcss(),
    VitePWA({
      strategies: 'injectManifest',
      srcDir: 'src',
      filename: 'sw.ts',
      registerType: 'prompt',
      injectRegister: false,
      includeAssets: ['favicon.svg', 'apple-touch-icon.png'],
      injectManifest: {
        globPatterns: ['**/*.{js,css,html,svg,png,woff2,webmanifest}'],
        // nur lateinische Schriftschnitte vorab speichern (Deutsch); andere werden bei Bedarf geladen
        globIgnores: ['**/*cyrillic*', '**/*greek*', '**/*vietnamese*', 'ocr/**', '**/pdf.worker*', '**/pdf-*.js'],
        maximumFileSizeToCacheInBytes: 4 * 1024 * 1024,
      },
      manifest: {
        id: base,
        name: "To Do's",
        short_name: "To Do's",
        description: 'Deine persönlichen Aufgaben – auf Handy und PC, auch offline.',
        lang: 'de',
        start_url: base,
        scope: base,
        display: 'standalone',
        orientation: 'any',
        background_color: '#F6F7FB',
        theme_color: '#5B5BD6',
        categories: ['productivity'],
        icons: [
          { src: 'icon-192.png', sizes: '192x192', type: 'image/png', purpose: 'any' },
          { src: 'icon-512.png', sizes: '512x512', type: 'image/png', purpose: 'any' },
          { src: 'icon-maskable-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
        ],
        // Android: Dienstplan aus der Galerie/einer App über „Teilen“ direkt an die App schicken
        share_target: {
          action: `${base}teilen`,
          method: 'POST',
          enctype: 'multipart/form-data',
          params: { files: [{ name: 'plan', accept: ['image/*', 'application/pdf', '.jpg', '.jpeg', '.png', '.webp', '.pdf'] }] },
        },
        shortcuts: [
          { name: 'Neue Aufgabe', short_name: 'Neu', url: `${base}#/aufgaben?neu=1` },
          { name: 'Kalender', url: `${base}#/kalender` },
        ],
      },
      devOptions: { enabled: false },
    }),
  ],
  test: {
    environment: 'node',
    include: ['src/**/*.test.ts'],
  },
});
