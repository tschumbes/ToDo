/**
 * Texterkennung direkt auf dem Gerät – kostenlos, ohne Server:
 *  - Bilder (JPG/PNG): Tesseract.js (Open Source, Apache-2.0). Programm und deutsche Sprachdaten werden
 *    von der App selbst ausgeliefert (GitHub Pages) und danach offline zwischengespeichert.
 *  - PDF: pdf.js (Mozilla, Apache-2.0). Enthält das PDF echten Text, wird dieser direkt gelesen (exakt);
 *    nur eingescannte PDFs laufen durch die Texterkennung.
 * Das Bild verlässt das Gerät nicht und wird nicht gespeichert.
 */
import type { OcrWord } from './parse';

export interface OcrPass {
  name: string;
  words: OcrWord[];
}

export type Progress = (text: string, ratio: number) => void;

// Versionsordner → nach einem Update der Texterkennung nie alte und neue Teile gemischt aus dem Zwischenspeicher
const OCR_BASE = `${import.meta.env.BASE_URL}ocr/${__OCR_VERSION__}/`;

export const ACCEPTED_TYPES = ['image/jpeg', 'image/png', 'image/webp', 'application/pdf'];
export const ACCEPT_ATTR = '.jpg,.jpeg,.png,.webp,.pdf,image/jpeg,image/png,image/webp,application/pdf';
/** Öffnet auf dem Handy direkt die Galerie bzw. Fotoauswahl statt des Dateimanagers */
export const GALLERY_ACCEPT = 'image/*';

export function isSupportedFile(f: File): boolean {
  return ACCEPTED_TYPES.includes(f.type) || /\.(jpe?g|png|webp|pdf)$/i.test(f.name);
}

// ---------- Bildaufbereitung ----------

/** Graustufen + adaptiver Schwellwert: Text wird schwarz, farbige Zellhintergründe weiß */
export function adaptiveThreshold(gray: Uint8ClampedArray | Uint8Array, w: number, h: number, radius: number, k = 0.82): Uint8Array {
  const W = w + 1;
  const integral = new Float64Array(W * (h + 1));
  for (let y = 0; y < h; y++) {
    let row = 0;
    for (let x = 0; x < w; x++) {
      row += gray[y * w + x];
      integral[(y + 1) * W + x + 1] = integral[y * W + x + 1] + row;
    }
  }
  const out = new Uint8Array(w * h);
  for (let y = 0; y < h; y++) {
    const y0 = Math.max(0, y - radius);
    const y1 = Math.min(h, y + radius + 1);
    for (let x = 0; x < w; x++) {
      const x0 = Math.max(0, x - radius);
      const x1 = Math.min(w, x + radius + 1);
      const sum = integral[y1 * W + x1] - integral[y0 * W + x1] - integral[y1 * W + x0] + integral[y0 * W + x0];
      const mean = sum / ((y1 - y0) * (x1 - x0));
      out[y * w + x] = gray[y * w + x] < mean * k ? 0 : 255;
    }
  }
  return out;
}

/** Lange waagerechte/senkrechte Linien (Tabellenraster) entfernen – Text bleibt erhalten */
export function removeLines(bin: Uint8Array, w: number, h: number, minH: number, minV: number): void {
  const kill: number[] = [];
  for (let y = 0; y < h; y++) {
    let start = -1;
    for (let x = 0; x <= w; x++) {
      const black = x < w && bin[y * w + x] === 0;
      if (black && start < 0) start = x;
      if (!black && start >= 0) {
        if (x - start >= minH) for (let i = start; i < x; i++) kill.push(y * w + i);
        start = -1;
      }
    }
  }
  for (let x = 0; x < w; x++) {
    let start = -1;
    for (let y = 0; y <= h; y++) {
      const black = y < h && bin[y * w + x] === 0;
      if (black && start < 0) start = y;
      if (!black && start >= 0) {
        if (y - start >= minV) for (let i = start; i < y; i++) kill.push(i * w + x);
        start = -1;
      }
    }
  }
  for (const i of kill) bin[i] = 255;
}

/**
 * Schräglage schätzen (Foto nicht ganz gerade): Das Bild wird verkleinert in kleinen Schritten gedreht;
 * bei der richtigen Drehung sind Textzeilen und Tabellenlinien waagerecht → schärfstes Zeilenprofil.
 */
function estimateSkew(src: CanvasImageSource, w: number, h: number): number {
  const sw = 700;
  const sh = Math.max(1, Math.round((h * sw) / w));
  const c = document.createElement('canvas');
  c.width = sw;
  c.height = sh;
  const cx = c.getContext('2d', { willReadFrequently: true })!;
  let best = 0;
  let bestScore = -1;
  for (let a = -6; a <= 6.001; a += 0.25) {
    cx.setTransform(1, 0, 0, 1, 0, 0);
    cx.fillStyle = '#fff';
    cx.fillRect(0, 0, sw, sh);
    cx.translate(sw / 2, sh / 2);
    cx.rotate((a * Math.PI) / 180);
    cx.drawImage(src, -sw / 2, -sh / 2, sw, sh);
    const d = cx.getImageData(0, 0, sw, sh).data;
    let prev = 0;
    let score = 0;
    for (let y = 0; y < sh; y++) {
      let n = 0;
      for (let x = 0; x < sw; x++) {
        const i = (y * sw + x) * 4;
        if (d[i] * 0.3 + d[i + 1] * 0.59 + d[i + 2] * 0.11 < 110) n++;
      }
      score += (n - prev) * (n - prev);
      prev = n;
    }
    // bei Gleichstand die kleinere Drehung bevorzugen
    if (score > bestScore * 1.002 || (Math.abs(score - bestScore) <= bestScore * 0.002 && Math.abs(a) < Math.abs(best))) {
      if (score > bestScore) bestScore = score;
      best = a;
    }
  }
  return Math.abs(best) >= 0.3 ? best : 0;
}

async function loadBitmap(src: Blob | HTMLCanvasElement): Promise<ImageBitmap | HTMLCanvasElement> {
  if (src instanceof HTMLCanvasElement) return src;
  try {
    return await createImageBitmap(src, { imageOrientation: 'from-image' });
  } catch {
    throw new Error('Das Bild konnte nicht geöffnet werden. Ist die Datei beschädigt?');
  }
}

/** Skaliert so, dass Text groß genug für die Erkennung ist, und bereitet das Bild auf */
async function prepare(src: Blob | HTMLCanvasElement): Promise<HTMLCanvasElement> {
  const bmp = await loadBitmap(src);
  const bw = bmp.width;
  const bh = bmp.height;
  let scale = Math.min(4, Math.max(1, 2600 / bw));
  if (bw * bh * scale * scale > 14_000_000) scale = Math.sqrt(14_000_000 / (bw * bh));
  const sw = Math.round(bw * scale);
  const sh = Math.round(bh * scale);
  const angle = estimateSkew(bmp, bw, bh);
  const rad = (angle * Math.PI) / 180;
  const w = Math.round(sw * Math.abs(Math.cos(rad)) + sh * Math.abs(Math.sin(rad)));
  const h = Math.round(sw * Math.abs(Math.sin(rad)) + sh * Math.abs(Math.cos(rad)));
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d', { willReadFrequently: true })!;
  ctx.imageSmoothingQuality = 'high';
  ctx.fillStyle = '#fff';
  ctx.fillRect(0, 0, w, h);
  ctx.translate(w / 2, h / 2);
  ctx.rotate(rad);
  ctx.drawImage(bmp, -sw / 2, -sh / 2, sw, sh);
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  if ('close' in bmp) bmp.close();
  const img = ctx.getImageData(0, 0, w, h);
  const gray = new Uint8ClampedArray(w * h);
  for (let i = 0, j = 0; j < gray.length; i += 4, j++) gray[j] = (img.data[i] * 299 + img.data[i + 1] * 587 + img.data[i + 2] * 114) / 1000;
  const bin = adaptiveThreshold(gray, w, h, Math.max(12, Math.round(Math.max(w, h) / 100)));
  removeLines(bin, w, h, Math.max(60, Math.round(w / 25)), Math.max(60, Math.round(h / 15)));
  for (let i = 0, j = 0; j < bin.length; i += 4, j++) {
    img.data[i] = img.data[i + 1] = img.data[i + 2] = bin[j];
    img.data[i + 3] = 255;
  }
  // weißer Rand: Text direkt am Bildrand wird sonst leicht übersehen
  const pad = 40;
  const out = document.createElement('canvas');
  out.width = w + 2 * pad;
  out.height = h + 2 * pad;
  const octx = out.getContext('2d')!;
  octx.fillStyle = '#fff';
  octx.fillRect(0, 0, out.width, out.height);
  ctx.putImageData(img, 0, 0);
  octx.drawImage(canvas, pad, pad);
  return out;
}

// ---------- Tesseract ----------

/** Entscheidet nach den ersten beiden Leseversuchen, ob ein dritter (Einzelwort-Suche) nötig ist */
export type WantMore = (passes: OcrPass[]) => boolean;

async function recognizeImage(src: Blob | HTMLCanvasElement, progress: Progress, wantMore?: WantMore): Promise<OcrPass[]> {
  progress('Bild wird aufbereitet …', 0.05);
  const canvas = await prepare(src);
  if (import.meta.env.VITE_USE_EMULATOR) (window as unknown as { __ocrCanvas: string }).__ocrCanvas = canvas.toDataURL('image/png');
  progress('Texterkennung wird geladen …', 0.15);
  const { createWorker, OEM, PSM } = await import('tesseract.js');
  let phase = 0;
  const worker = await createWorker('deu', OEM.LSTM_ONLY, {
    workerPath: `${OCR_BASE}worker.min.js`,
    corePath: OCR_BASE,
    langPath: OCR_BASE,
    gzip: true,
    workerBlobURL: false,
    logger: (m: { status: string; progress: number }) => {
      if (m.status !== 'recognizing text') return;
      if (phase < 2) progress(phase === 0 ? 'Dienstplan wird gelesen (1/2) …' : 'Zweiter Leseversuch zur Kontrolle (2/2) …', 0.3 + phase * 0.35 + m.progress * 0.35);
      else progress('Name nicht gefunden – zusätzlicher Leseversuch …', 0.5 + m.progress * 0.5);
    },
  }).catch(() => {
    throw new Error('Die Texterkennung konnte nicht geladen werden. Beim ersten Mal ist eine Internetverbindung nötig.');
  });
  try {
    const passes: OcrPass[] = [];
    const run = async (name: string, psm: (typeof PSM)[keyof typeof PSM]) => {
      await worker.setParameters({ tessedit_pageseg_mode: psm, preserve_interword_spaces: '1' });
      const r = await worker.recognize(canvas, {}, { blocks: true });
      const words: OcrWord[] = [];
      for (const b of r.data.blocks ?? [])
        for (const p of b.paragraphs)
          for (const l of p.lines) for (const wd of l.words) words.push({ text: wd.text, conf: Math.round(wd.confidence), ...wd.bbox });
      passes.push({ name, words });
      phase++;
    };
    await run('Block', PSM.SINGLE_BLOCK);
    await run('Spalten', PSM.SINGLE_COLUMN);
    // Bei Fotos überspringt die Zeilenerkennung manchmal einzelne Zeilen – dann Wörter einzeln suchen
    if (wantMore?.(passes)) await run('Einzelwörter', PSM.SPARSE_TEXT);
    return passes;
  } finally {
    void worker.terminate();
  }
}

// ---------- PDF ----------

async function readPdf(file: File, progress: Progress, wantMore?: WantMore): Promise<OcrPass[]> {
  progress('PDF wird geöffnet …', 0.05);
  const pdfjs = await import('pdfjs-dist');
  const workerUrl = (await import('pdfjs-dist/build/pdf.worker.min.mjs?url')).default;
  pdfjs.GlobalWorkerOptions.workerSrc = workerUrl;
  const task = pdfjs.getDocument({ data: new Uint8Array(await file.arrayBuffer()) });
  const doc = await task.promise.catch(() => {
    throw new Error('Das PDF konnte nicht geöffnet werden (beschädigt oder passwortgeschützt?).');
  });
  try {
    const page = await doc.getPage(1);
    const viewport = page.getViewport({ scale: 3 });
    const content = await page.getTextContent();
    const words: OcrWord[] = [];
    for (const item of content.items) {
      if (!('str' in item) || !item.str.trim()) continue;
      const [a, b, , d, e, f] = pdfjs.Util.transform(viewport.transform, item.transform) as number[];
      const fontH = Math.hypot(b, d) || Math.abs(d);
      const totalW = item.width * viewport.scale;
      const x0 = e;
      const yBase = f;
      // in Wörter aufteilen (Breite proportional zur Zeichenanzahl)
      const parts = item.str.split(/(\s+)/);
      let offset = 0;
      for (const part of parts) {
        const pw = (part.length / item.str.length) * totalW;
        if (part.trim()) words.push({ text: part, conf: 99, x0: x0 + offset, y0: yBase - fontH, x1: x0 + offset + pw, y1: yBase });
        offset += pw;
      }
      void a;
    }
    if (words.length > 20) {
      words.sort((p, q) => (Math.abs(p.y0 - q.y0) < (p.y1 - p.y0) * 0.5 ? p.x0 - q.x0 : p.y0 - q.y0));
      return [{ name: 'PDF-Text', words }];
    }
    // eingescanntes PDF → Seite als Bild rendern und erkennen
    progress('PDF ist ein Scan – Texterkennung startet …', 0.1);
    const canvas = document.createElement('canvas');
    const vp = page.getViewport({ scale: Math.min(4, 2600 / page.getViewport({ scale: 1 }).width) });
    canvas.width = Math.round(vp.width);
    canvas.height = Math.round(vp.height);
    await page.render({ canvas, canvasContext: canvas.getContext('2d')!, viewport: vp }).promise;
    return recognizeImage(canvas, progress, wantMore);
  } finally {
    void task.destroy();
  }
}

export async function readSchedule(file: File, progress: Progress, wantMore?: WantMore): Promise<OcrPass[]> {
  if (!isSupportedFile(file)) throw new Error('Dieses Dateiformat wird nicht unterstützt. Erlaubt sind JPG, PNG, WebP und PDF.');
  if (file.size > 25 * 1024 * 1024) throw new Error('Die Datei ist größer als 25 MB.');
  const isPdf = file.type === 'application/pdf' || /\.pdf$/i.test(file.name);
  const passes = isPdf ? await readPdf(file, progress, wantMore) : await recognizeImage(file, progress, wantMore);
  progress('Fertig', 1);
  // nur für automatische Tests gegen die lokalen Emulatoren
  if (import.meta.env.VITE_USE_EMULATOR) (window as unknown as { __ocrPasses: OcrPass[] }).__ocrPasses = passes;
  return passes;
}
