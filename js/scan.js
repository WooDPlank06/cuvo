// Scan d'étiquette : caméra ou photo -> pré-traitement -> OCR Tesseract.js (chargé à la demande).

const TESSERACT_URL = "https://cdn.jsdelivr.net/npm/tesseract.js@7/dist/tesseract.esm.min.js";
let worker = null;

async function getWorker(onProgress) {
  if (worker) return worker;
  const mod = await import(/* @vite-ignore */ TESSERACT_URL);
  const T = mod.default || mod;
  worker = await T.createWorker(["fra", "eng"], 1, {
    logger: (m) => onProgress && m.status && onProgress(m.progress || 0, m.status),
  });
  return worker;
}

// ------------------------------------------------------------------ pré-traitement
const dims = (s) => [s.videoWidth || s.naturalWidth || s.width, s.videoHeight || s.naturalHeight || s.height];

// Découpe (rect en fractions de l'image), rotation (0/90/180/270) et mise à l'échelle :
// on vise ~2000 px sur le grand côté, pour que les petits caractères dépassent 20 px de haut.
export function prepare(source, { rect = null, rotate = 0, target = 2000 } = {}) {
  const [w0, h0] = dims(source);
  const r = rect || { x: 0, y: 0, w: 1, h: 1 };
  const sx = r.x * w0, sy = r.y * h0, sw = r.w * w0, sh = r.h * h0;
  const k = Math.min(3, target / Math.max(sw, sh));
  const cw = Math.round(sw * k), ch = Math.round(sh * k);
  const c = document.createElement("canvas");
  const side = rotate % 180 !== 0;
  c.width = side ? ch : cw; c.height = side ? cw : ch;
  const ctx = c.getContext("2d", { willReadFrequently: true });
  ctx.imageSmoothingQuality = "high";
  ctx.translate(c.width / 2, c.height / 2);
  ctx.rotate((rotate * Math.PI) / 180);
  ctx.drawImage(source, sx, sy, sw, sh, -cw / 2, -ch / 2, cw, ch);
  return c;
}

// Niveaux de gris + étirement du contraste par percentiles (ignore reflets et zones très sombres).
function grayStretch(c) {
  const ctx = c.getContext("2d", { willReadFrequently: true });
  const img = ctx.getImageData(0, 0, c.width, c.height), d = img.data;
  const g = new Uint8ClampedArray(c.width * c.height), hist = new Uint32Array(256);
  for (let i = 0, p = 0; i < d.length; i += 4, p++) { const v = (d[i] * 299 + d[i + 1] * 587 + d[i + 2] * 114) / 1000; g[p] = v; hist[g[p]]++; }
  const n = g.length; let lo = 0, hi = 255, acc = 0;
  for (let v = 0; v < 256; v++) { acc += hist[v]; if (acc > n * 0.02) { lo = v; break; } }
  acc = 0; for (let v = 255; v >= 0; v--) { acc += hist[v]; if (acc > n * 0.02) { hi = v; break; } }
  const span = Math.max(1, hi - lo);
  for (let p = 0; p < n; p++) g[p] = Math.max(0, Math.min(255, ((g[p] - lo) / span) * 255));
  return g;
}
function toCanvas(g, w, h) {
  const c = document.createElement("canvas"); c.width = w; c.height = h;
  const ctx = c.getContext("2d"), img = ctx.createImageData(w, h), d = img.data;
  for (let p = 0, i = 0; p < g.length; p++, i += 4) { d[i] = d[i + 1] = d[i + 2] = g[p]; d[i + 3] = 255; }
  ctx.putImageData(img, 0, 0);
  return c;
}
export function grayVariant(c) { return toCanvas(grayStretch(c), c.width, c.height); }

// Seuillage adaptatif (Sauvola) : sépare le texte du fond même avec un éclairage inégal,
// des dorures ou le reflet d'une bouteille arrondie.
export function binaryVariant(c) {
  const w = c.width, h = c.height, g = grayStretch(c);
  const S = new Float64Array((w + 1) * (h + 1)), Q = new Float64Array((w + 1) * (h + 1));
  for (let y = 0; y < h; y++) {
    let rs = 0, rq = 0;
    for (let x = 0; x < w; x++) {
      const v = g[y * w + x]; rs += v; rq += v * v;
      S[(y + 1) * (w + 1) + x + 1] = S[y * (w + 1) + x + 1] + rs;
      Q[(y + 1) * (w + 1) + x + 1] = Q[y * (w + 1) + x + 1] + rq;
    }
  }
  const r = Math.max(8, Math.round(Math.min(w, h) / 40)), out = new Uint8ClampedArray(w * h);
  // Texte clair sur fond sombre ? On inverse pour que Tesseract voie toujours du noir sur blanc.
  let mean = 0; for (let p = 0; p < g.length; p += 7) mean += g[p]; mean /= Math.ceil(g.length / 7);
  const inv = mean < 110;
  for (let y = 0; y < h; y++) {
    const y0 = Math.max(0, y - r), y1 = Math.min(h, y + r + 1);
    for (let x = 0; x < w; x++) {
      const x0 = Math.max(0, x - r), x1 = Math.min(w, x + r + 1), n = (y1 - y0) * (x1 - x0);
      const a = (y1 * (w + 1) + x1), b = (y0 * (w + 1) + x1), cc = (y1 * (w + 1) + x0), dd = (y0 * (w + 1) + x0);
      const m = (S[a] - S[b] - S[cc] + S[dd]) / n, sd = Math.sqrt(Math.max(0, (Q[a] - Q[b] - Q[cc] + Q[dd]) / n - m * m));
      const v = inv ? 255 - g[y * w + x] : g[y * w + x], mm = inv ? 255 - m : m;
      out[y * w + x] = v > mm * (1 + 0.2 * (sd / 128 - 1)) ? 255 : 0;
    }
  }
  return toCanvas(out, w, h);
}

// Ancien nom conservé (pré-traitement simple).
export function preprocess(source, maxW = 1600) { return grayVariant(prepare(source, { target: maxW })); }

// ------------------------------------------------------------------ OCR
// Garde les mots lus avec une confiance suffisante, ligne par ligne (élimine « 4 & ; ! ' »).
function cleanText(data) {
  const lines = [];
  for (const b of data.blocks || []) for (const p of b.paragraphs || []) for (const l of p.lines || []) {
    const ws = (l.words || []).filter((w) => w.confidence >= 45 && /[\p{L}\p{N}]/u.test(w.text) && !(w.text.length === 1 && !/\d/.test(w.text)));
    if (ws.length) lines.push(ws.map((w) => w.text).join(" "));
  }
  return lines.length ? lines.join("\n") : (data.text || "");
}
// Mise en page : chaque ligne avec la hauteur de ses lettres (relative à l'image) et sa position.
// Le plus gros texte est souvent le producteur ou l'appellation, mais ça change d'une bouteille à l'autre :
// le LLM s'en sert comme indice, pas comme règle.
function layoutOf(data, H) {
  const out = [];
  for (const b of data.blocks || []) for (const p of b.paragraphs || []) for (const l of p.lines || []) {
    const ws = (l.words || []).filter((w) => w.confidence >= 30 && /[\p{L}\p{N}]{2}/u.test(w.text));
    if (!ws.length) continue;
    const hs = ws.map((w) => w.bbox.y1 - w.bbox.y0).sort((a, b) => a - b);
    const cy = (l.bbox.y0 + l.bbox.y1) / 2 / H;
    out.push({ text: ws.map((w) => w.text).join(" "), h: hs[Math.floor(hs.length / 2)] / H, y: cy, conf: Math.round(ws.reduce((a, w) => a + w.confidence, 0) / ws.length) });
  }
  return out;
}
async function pass(w, canvas, psm) {
  await w.setParameters({ tessedit_pageseg_mode: String(psm), preserve_interword_spaces: "1" });
  const { data } = await w.recognize(canvas, {}, { text: true, blocks: true });
  return { text: cleanText(data), raw: data.text || "", confidence: data.confidence || 0, layout: layoutOf(data, canvas.height) };
}

// Texte clair sur fond sombre (étiquettes noires, bordeaux, dorures) : niveaux de gris inversés.
export function invertVariant(c) {
  const g = grayStretch(c);
  for (let p = 0; p < g.length; p++) g[p] = 255 - g[p];
  return toCanvas(g, c.width, c.height);
}
function isDark(source, rect) {
  const c = prepare(source, { rect, target: 120 }), d = c.getContext("2d").getImageData(0, 0, c.width, c.height).data;
  let m = 0; for (let i = 0; i < d.length; i += 4) m += d[i] * 0.3 + d[i + 1] * 0.59 + d[i + 2] * 0.11;
  return m / (d.length / 4) < 100;
}

// Plusieurs lectures (contraste, seuillage, recadrage central, rotations), la plus « vinicole » l'emporte.
// rect : zone du cadre de visée (fractions de l'image) ; scoreFn : note d'un texte (dictionnaires du vin).
export async function readLabel(source, onProgress, { rect = null, scoreFn = null } = {}) {
  const w = await getWorker(onProgress);
  const score = (r) => (scoreFn ? scoreFn(r.text, r.raw) : 0) + r.confidence / 40;
  const dark = isDark(source, rect);
  const plans = [
    ...(dark ? [{ label: "texte clair", rect, rotate: 0, variant: invertVariant, psm: 11 }] : []),
    { label: "contraste", rect, rotate: 0, variant: grayVariant, psm: 11 },
    { label: "seuillage", rect, rotate: 0, variant: binaryVariant, psm: 11 },
    { label: "bloc", rect, rotate: 0, variant: grayVariant, psm: 3 },
    // Très gros caractères (noms de domaine en vedette) : mieux lus sur une image plus petite.
    { label: "grands caractères", rect, rotate: 0, variant: binaryVariant, psm: 11, target: 1000 },
    { label: "centre", rect: rect ? null : { x: 0.18, y: 0.1, w: 0.64, h: 0.8 }, rotate: 0, variant: binaryVariant, psm: 11 },
    { label: "rotation 90°", rect, rotate: 90, variant: grayVariant, psm: 11 },
    { label: "rotation 270°", rect, rotate: 270, variant: grayVariant, psm: 11 },
  ];
  let best = null;
  const all = [];
  for (let i = 0; i < plans.length; i++) {
    const pl = plans[i];
    if (pl.label === "centre" && !pl.rect) continue;
    onProgress && onProgress(i / plans.length, `lecture ${i + 1}/${plans.length} (${pl.label})`);
    const r = await pass(w, pl.variant(prepare(source, pl)), pl.psm);
    r.variant = pl.label; r.score = score(r); all.push(r);
    if (!best || r.score > best.score) best = r;
    // Assez d'indices (millésime + appellation ou cépage…) : inutile de continuer.
    if (scoreFn && best.score >= 14 && i >= 1) break;
    if (i >= 4 && best.score >= 7) break; // recadrage et rotations seulement si presque rien n'a été lu
  }
  onProgress && onProgress(1, "terminé");
  // Les autres lectures servent à compléter les champs manquants (ex. millésime lu sur une seule).
  return { ...best, others: all.filter((r) => r !== best).sort((a, b) => b.score - a.score), thumb: thumbnail(source) };
}

// Lecture simple d'un document (facture) : une passe, mise en page en blocs.
export async function ocr(source, onProgress) {
  const w = await getWorker(onProgress);
  const r = await pass(w, grayVariant(prepare(source, { target: 2400 })), 3);
  return { ...r, text: r.raw || r.text, thumb: thumbnail(source) };
}

export function thumbnail(source, size = 160) {
  const w0 = source.videoWidth || source.naturalWidth || source.width;
  const h0 = source.videoHeight || source.naturalHeight || source.height;
  const s = size / Math.max(w0, h0);
  const c = document.createElement("canvas");
  c.width = Math.round(w0 * s); c.height = Math.round(h0 * s);
  c.getContext("2d").drawImage(source, 0, 0, c.width, c.height);
  return c.toDataURL("image/jpeg", 0.7);
}

export function fileToImage(file) {
  return new Promise((res, rej) => {
    const img = new Image();
    img.onload = () => res(img);
    img.onerror = rej;
    img.src = URL.createObjectURL(file);
  });
}

let stream = null;
export async function startCamera(video) {
  stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: "environment", width: { ideal: 1920 } }, audio: false });
  video.srcObject = stream;
  await video.play();
}
export function stopCamera() {
  if (stream) stream.getTracks().forEach((t) => t.stop());
  stream = null;
}
