// Import de tableurs (CSV / Excel) et de factures (texte OCR), export tableur complet.
import { heuristicParseLabel, regionFor, guessColor, KNOWN_APPELLATIONS } from "./data.js";

// ------------------------------------------------------------------ CSV
export function parseCsv(text) {
  text = text.replace(/^﻿/, "");
  const first = text.split(/\r?\n/)[0] || "";
  const sep = [";", "\t", ","].map((s) => [s, first.split(s).length]).sort((a, b) => b[1] - a[1])[0][0];
  const rows = []; let row = [], cell = "", q = false;
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (q) {
      if (ch === '"' && text[i + 1] === '"') { cell += '"'; i++; }
      else if (ch === '"') q = false;
      else cell += ch;
    } else if (ch === '"') q = true;
    else if (ch === sep) { row.push(cell); cell = ""; }
    else if (ch === "\n" || ch === "\r") {
      if (ch === "\r" && text[i + 1] === "\n") i++;
      row.push(cell); rows.push(row); row = []; cell = "";
    } else cell += ch;
  }
  if (cell || row.length) { row.push(cell); rows.push(row); }
  return rows.filter((r) => r.some((c) => String(c).trim()));
}

// Excel : SheetJS (copie locale), chargé seulement quand on importe un .xlsx.
let xlsxP = null;
function loadXlsx() {
  if (window.XLSX) return Promise.resolve(window.XLSX);
  return (xlsxP ||= new Promise((res, rej) => {
    const s = document.createElement("script");
    s.src = new URL("./vendor/xlsx.core.min.js", import.meta.url).href;
    s.onload = () => res(window.XLSX); s.onerror = () => { xlsxP = null; rej(new Error("module Excel indisponible")); };
    document.head.append(s);
  }));
}
export async function readSheet(file) {
  if (/\.(csv|txt|tsv)$/i.test(file.name) || file.type === "text/csv") return parseCsv(await file.text());
  const X = await loadXlsx();
  const wb = X.read(await file.arrayBuffer(), { type: "array" });
  return X.utils.sheet_to_json(wb.Sheets[wb.SheetNames[0]], { header: 1, raw: false, defval: "" });
}
export async function writeXlsx(rows, name) {
  const X = await loadXlsx();
  const wb = X.utils.book_new();
  X.utils.book_append_sheet(wb, X.utils.aoa_to_sheet(rows), "Cave");
  X.writeFile(wb, name);
}

// ------------------------------------------------------------------ correspondance des colonnes
const norm = (s) => String(s || "").normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();
const FIELDS = {
  domaine: ["domaine", "chateau", "producteur", "producer", "estate", "winery", "maison"],
  name: ["cuvee", "nom", "name", "vin", "wine", "designation", "libelle", "produit"],
  appellation: ["appellation", "aoc", "aop", "denomination"],
  region: ["region"],
  country: ["pays", "country"],
  color: ["couleur", "color", "colour", "type"],
  vintage: ["millesime", "vintage", "annee", "year"],
  grapes: ["cepage", "cepages", "grape", "grapes", "variety", "varietal"],
  quantity: ["quantite", "qte", "quantity", "qty", "stock", "nombre", "bouteilles", "nb"],
  format: ["format", "contenance", "volume", "size", "taille"],
  price: ["prix achat", "prix d achat", "prix achat unitaire", "prix", "price", "purchase price", "cout", "pu"],
  value: ["valeur", "valeur unitaire", "valeur estimee", "value", "market value", "cote"],
  location: ["emplacement", "location", "casier", "rangement", "position", "bin"],
  cellar: ["cave", "cellar"],
  drinkFrom: ["boire de", "boire a partir de", "a partir de", "drink from", "from", "debut garde"],
  drinkTo: ["boire avant", "jusqu a", "drink to", "drink by", "until", "fin garde", "apogee fin"],
  alcohol: ["alcool", "degre", "abv", "alcohol"],
  supplier: ["fournisseur", "achete chez", "caviste", "supplier", "vendor", "store"],
  purchasedAt: ["date achat", "date d achat", "purchase date", "achete le"],
  tags: ["tags", "etiquettes", "mots cles"],
  notes: ["notes", "note", "commentaire", "comments", "remarques"],
};
export const FIELD_LABELS = { domaine: "Domaine", name: "Cuvée", appellation: "Appellation", region: "Région", country: "Pays", color: "Couleur", vintage: "Millésime", grapes: "Cépages", quantity: "Quantité", format: "Format", price: "Prix d'achat", value: "Valeur", location: "Emplacement", cellar: "Cave", drinkFrom: "Boire de", drinkTo: "Boire avant", alcohol: "Alcool", supplier: "Fournisseur", purchasedAt: "Date d'achat", tags: "Tags", notes: "Notes" };

export function guessMapping(header) {
  const map = {}, used = new Set();
  // Correspondance exacte d'abord, puis partielle.
  for (const pass of [0, 1]) {
    header.forEach((h, i) => {
      if (map[i]) return;
      const n = norm(h);
      for (const [f, syn] of Object.entries(FIELDS)) {
        if (used.has(f)) continue;
        if (pass === 0 ? syn.includes(n) : syn.some((s) => s.length >= 3 && (n.startsWith(s) || n.includes(" " + s)))) { map[i] = f; used.add(f); break; }
      }
    });
  }
  return map;
}

const num = (v) => { const n = Number(String(v ?? "").replace(/[^\d,.-]/g, "").replace(",", ".")); return Number.isFinite(n) ? n : ""; };
function colorFrom(v, text) {
  const t = norm(v);
  if (/rouge|red|tinto|rosso/.test(t)) return "rouge";
  if (/rose|rosado|rosato/.test(t)) return "rose";
  if (/effervescent|petillant|mousseux|sparkling|champagne|cremant|bulle/.test(t)) return "effervescent";
  if (/liquoreux|moelleux|doux|sweet|dessert|porto|fortif/.test(t)) return "liquoreux";
  if (/blanc|white|blanco|bianco/.test(t)) return "blanc";
  return guessColor(text || "", "");
}
function formatFrom(v) {
  const t = norm(v); if (!t) return "0.75";
  if (/magnum/.test(t)) return "1.5"; if (/jeroboam|double magnum/.test(t)) return "3"; if (/demi|half|fillette/.test(t)) return "0.375"; if (/clavelin/.test(t)) return "0.62";
  let n = num(v); if (!n) return "0.75";
  if (n > 20) n = n / 100; // centilitres
  if (n > 10) n = n / 1000; // millilitres
  return String(Math.round(n * 1000) / 1000);
}
function dateFrom(v) {
  const s = String(v || "").trim(); if (!s) return "";
  let m = s.match(/^(\d{1,2})[/.-](\d{1,2})[/.-](\d{2,4})$/);
  if (m) return `${m[3].length === 2 ? "20" + m[3] : m[3]}-${m[2].padStart(2, "0")}-${m[1].padStart(2, "0")}`;
  m = s.match(/^(\d{4})-(\d{2})-(\d{2})/); return m ? m[0] : "";
}

export function rowsToWines(rows, map, headerRow = true) {
  const body = headerRow ? rows.slice(1) : rows;
  return body.map((r) => {
    const w = {};
    for (const [i, f] of Object.entries(map)) if (f) w[f] = String(r[i] ?? "").trim();
    const text = Object.values(w).join(" ");
    const out = {
      name: w.name || w.domaine || "", domaine: w.domaine || "", appellation: w.appellation || "",
      region: w.region || regionFor([w.appellation, w.name, w.domaine].join(" ")) || "", country: w.country || "",
      color: colorFrom(w.color, text), vintage: num(w.vintage) >= 1800 ? num(w.vintage) : "", grapes: w.grapes || "",
      quantity: w.quantity === undefined ? 1 : Math.max(0, Math.round(num(w.quantity) || 0)), format: formatFrom(w.format),
      price: num(w.price), value: num(w.value), location: w.location || "", cellar: w.cellar || "",
      drinkFrom: num(w.drinkFrom) >= 1800 ? num(w.drinkFrom) : "", drinkTo: num(w.drinkTo) >= 1800 ? num(w.drinkTo) : "",
      alcohol: w.alcohol ? String(num(w.alcohol)) : "", supplier: w.supplier || "", purchasedAt: dateFrom(w.purchasedAt),
      tags: w.tags || "", notes: w.notes || "",
    };
    return out;
  }).filter((w) => w.name || w.domaine);
}

// Export complet (réimportable) : mêmes intitulés que ceux reconnus à l'import.
export const EXPORT_FIELDS = ["domaine", "name", "vintage", "appellation", "region", "country", "color", "grapes", "quantity", "format", "price", "value", "cellar", "location", "drinkFrom", "drinkTo", "alcohol", "supplier", "purchasedAt", "tags", "notes"];
export function winesToRows(wines, colorLabel) {
  return [EXPORT_FIELDS.map((f) => FIELD_LABELS[f]), ...wines.map((w) => EXPORT_FIELDS.map((f) => f === "color" ? colorLabel(w.color) : w[f] ?? ""))];
}

// ------------------------------------------------------------------ facture (texte OCR)
// Garde les lignes qui ressemblent à un article de vin : millésime, appellation connue ou mot-clé,
// avec quantité et prix unitaire quand on les trouve.
export function parseInvoice(text) {
  const nAppl = KNOWN_APPELLATIONS.map((a) => [a, norm(a)]);
  const out = [];
  for (const raw of text.split(/\n/)) {
    const line = raw.replace(/[|_]/g, " ").replace(/\s+/g, " ").trim();
    if (line.length < 6 || /total|tva|sous-total|livraison|frais de port|remise|iban|siret/i.test(line)) continue;
    const n = norm(line);
    const vintage = (line.match(/\b(19[5-9]\d|20[0-4]\d)\b/) || [])[1];
    const appl = nAppl.filter(([, a]) => n.includes(a)).sort((a, b) => b[1].length - a[1].length)[0]?.[0] || "";
    const wineWord = /ch[âa]teau|domaine|clos|cuv[ée]e|champagne|cr[ée]mant|grand cru|1er cru/i.test(line);
    if (!vintage && !appl && !wineWord) continue;
    const prices = [...line.matchAll(/(\d{1,4}[.,]\d{2})\s*(?:€|eur)?/gi)].map((m) => Number(m[1].replace(",", ".")));
    const qm = line.match(/(?:^|\s)(\d{1,3})\s*(?:x|×|bt|btl|bout\w*|bouteilles?|cols?)\b/i) || line.match(/^(\d{1,3})\s+\D/) || line.match(/\bqt[eé]?\s*:?\s*(\d{1,3})/i);
    const qty = qm ? Number(qm[1]) : 1;
    let price = "";
    if (prices.length >= 2) price = Math.min(...prices); // prix unitaire < total de ligne
    else if (prices.length === 1) price = qty > 1 && prices[0] > 60 ? Math.round((prices[0] / qty) * 100) / 100 : prices[0];
    const label = heuristicParseLabel(line);
    const dom = (line.match(/\b(?:ch[âa]teau|domaine|clos|maison|mas)\s+(?:(?:de|du|des|la|le|l')\s*)*[\p{Lu}][\p{L}'-]*(?:\s+[\p{Lu}][\p{L}'-]*)*/iu) || [""])[0];
    let name = line.replace(/(\d{1,4}[.,]\d{2})\s*(?:€|eur)?/gi, "").replace(qm?.[0] || "§", " ").replace(/\s+/g, " ").trim();
    out.push({
      name: name.slice(0, 80), domaine: (appl && norm(dom).includes(norm(appl)) ? dom.slice(0, norm(dom).indexOf(norm(appl))) : dom).trim(), appellation: appl || label.appellation, region: regionFor(appl || line),
      color: label.color, vintage: vintage ? Number(vintage) : "", quantity: qty, price, format: /magnum/i.test(line) ? "1.5" : /\b37[.,]5\s?cl|demi/i.test(line) ? "0.375" : "0.75",
    });
  }
  return out;
}
