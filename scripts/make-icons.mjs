// Erzeugt die PNG-App-Symbole aus public/favicon.svg (einmalig bzw. nach Änderung des Logos).
import { createRequire } from 'node:module';
const { chromium } = createRequire(import.meta.url)('playwright');
import { readFileSync, writeFileSync } from 'node:fs';

const svg = readFileSync(new URL('../public/favicon.svg', import.meta.url), 'utf8');
const browser = await chromium.launch();
const page = await browser.newPage();

async function render(file, size, { maskable = false } = {}) {
  // Maskierbare Icons brauchen eine "Sicherheitszone": Logo verkleinert auf vollflächigem Hintergrund.
  // Bei maskierbaren Icons: Hintergrund vollflächig, Symbol auf 78 % verkleinert.
  const inner = size;
  const bg = 'transparent';
  const plain = maskable
    ? svg
        .replace('rx="116"', 'rx="0"')
        .replace(/(<rect x="132"[\s\S]*<\/svg>)/, (m) =>
          `<g transform="translate(256 256) scale(0.78) translate(-256 -256)">${m.replace('</svg>', '')}</g></svg>`)
    : svg;
  await page.setViewportSize({ width: size, height: size });
  await page.setContent(`<html><body style="margin:0;background:${bg};display:grid;place-items:center;width:${size}px;height:${size}px">
    <div style="width:${inner}px;height:${inner}px">${plain.replace('<svg ', `<svg width="${inner}" height="${inner}" `)}</div></body></html>`);
  writeFileSync(new URL(`../public/${file}`, import.meta.url), await page.screenshot({ omitBackground: !maskable }));
}

await render('icon-192.png', 192);
await render('icon-512.png', 512);
await render('icon-maskable-512.png', 512, { maskable: true });
await render('apple-touch-icon.png', 180, { maskable: true });
await browser.close();
console.log('Icons erzeugt.');

// Benachrichtigungs-Symbol für Android: einfarbig weiß auf transparentem Hintergrund
// (Android färbt es selbst ein – farbige Bilder erscheinen sonst als weißes Viereck).
{
  const b = await chromium.launch();
  const p = await b.newPage();
  await p.setViewportSize({ width: 96, height: 96 });
  await p.setContent(`<html><body style="margin:0;background:transparent">
    <svg xmlns="http://www.w3.org/2000/svg" width="96" height="96" viewBox="0 0 96 96">
      <rect x="14" y="22" width="44" height="9" rx="4.5" fill="#fff"/>
      <rect x="14" y="43.5" width="32" height="9" rx="4.5" fill="#fff"/>
      <rect x="14" y="65" width="18" height="9" rx="4.5" fill="#fff"/>
      <path d="M44 66l12 12 26-30" fill="none" stroke="#fff" stroke-width="11" stroke-linecap="round" stroke-linejoin="round"/>
    </svg></body></html>`);
  writeFileSync(new URL('../public/badge-96.png', import.meta.url), await p.screenshot({ omitBackground: true }));
  await b.close();
  console.log('Benachrichtigungs-Symbol erzeugt.');
}
