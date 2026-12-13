// QR codes Cuvo : génération (étiquettes à coller sur les bouteilles) et lecture (caméra ou photo).
// Un QR contient l'adresse de l'app suivie de #vin=<id> : l'appareil photo de l'iPhone ouvre directement la fiche.
import qrcode from "./vendor/qrcode.mjs";

export const wineUrl = (id) => `${location.origin}${location.pathname}#vin=${encodeURIComponent(id)}`;
export function wineIdFrom(text) {
  const m = String(text || "").match(/#vin=([A-Za-z0-9_-]+)/);
  return m ? decodeURIComponent(m[1]) : null;
}

export function qrSvg(text, { margin = 2 } = {}) {
  const q = qrcode(0, "M");
  q.addData(text, "Byte");
  q.make();
  const n = q.getModuleCount(), s = n + margin * 2;
  let d = "";
  for (let r = 0; r < n; r++) for (let c = 0; c < n; c++) if (q.isDark(r, c)) d += `M${c + margin},${r + margin}h1v1h-1z`;
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${s} ${s}" shape-rendering="crispEdges"><rect width="${s}" height="${s}" fill="#fff"/><path d="${d}" fill="#000"/></svg>`;
}

// Lecture : BarcodeDetector natif si présent (Chrome, Android), sinon jsQR (copie locale, chargé à la demande).
let detector = null, jsqrP = null;
function loadJsQR() {
  if (window.jsQR) return Promise.resolve(window.jsQR);
  return (jsqrP ||= new Promise((res, rej) => {
    const s = document.createElement("script");
    s.src = new URL("./vendor/jsqr.min.js", import.meta.url).href;
    s.onload = () => res(window.jsQR); s.onerror = () => { jsqrP = null; rej(new Error("lecteur QR indisponible")); };
    document.head.append(s);
  }));
}
export async function readQr(source) {
  try {
    if (!detector && "BarcodeDetector" in window && (await BarcodeDetector.getSupportedFormats()).includes("qr_code")) detector = new BarcodeDetector({ formats: ["qr_code"] });
    if (detector) { const r = await detector.detect(source); if (r.length) return r[0].rawValue; return null; }
  } catch { detector = null; }
  const jsQR = await loadJsQR();
  const w0 = source.videoWidth || source.naturalWidth || source.width, h0 = source.videoHeight || source.naturalHeight || source.height;
  if (!w0 || !h0) return null;
  const k = Math.min(1, 1000 / Math.max(w0, h0));
  const c = document.createElement("canvas"); c.width = Math.round(w0 * k); c.height = Math.round(h0 * k);
  const ctx = c.getContext("2d", { willReadFrequently: true }); ctx.drawImage(source, 0, 0, c.width, c.height);
  const r = jsQR(ctx.getImageData(0, 0, c.width, c.height).data, c.width, c.height);
  return r ? r.data : null;
}
