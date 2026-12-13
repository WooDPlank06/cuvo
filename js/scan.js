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

// Agrandit, passe en niveaux de gris et étire le contraste : nettement meilleur OCR sur les étiquettes.
export function preprocess(source, maxW = 1600) {
  const w0 = source.videoWidth || source.naturalWidth || source.width;
  const h0 = source.videoHeight || source.naturalHeight || source.height;
  const scale = Math.min(1, maxW / w0) * (w0 < 900 ? 1.6 : 1);
  const c = document.createElement("canvas");
  c.width = Math.round(w0 * scale); c.height = Math.round(h0 * scale);
  const ctx = c.getContext("2d", { willReadFrequently: true });
  ctx.drawImage(source, 0, 0, c.width, c.height);
  const img = ctx.getImageData(0, 0, c.width, c.height);
  const d = img.data;
  let min = 255, max = 0;
  for (let i = 0; i < d.length; i += 4) {
    const g = 0.299 * d[i] + 0.587 * d[i + 1] + 0.114 * d[i + 2];
    d[i] = g; if (g < min) min = g; if (g > max) max = g;
  }
  const span = Math.max(1, max - min);
  for (let i = 0; i < d.length; i += 4) {
    const v = ((d[i] - min) / span) * 255;
    d[i] = d[i + 1] = d[i + 2] = v;
  }
  ctx.putImageData(img, 0, 0);
  return c;
}

export async function ocr(source, onProgress) {
  const w = await getWorker(onProgress);
  const canvas = preprocess(source);
  const { data } = await w.recognize(canvas);
  return { text: data.text || "", confidence: data.confidence || 0, thumb: thumbnail(source) };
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
