// Synchronisation entre appareils via un Gist secret GitHub (gratuit, sans serveur à maintenir).
// Chaque appareil garde sa copie locale (hors ligne) ; à chaque synchro, copie locale et copie distante
// sont fusionnées vin par vin (le plus récemment modifié l'emporte, les suppressions sont propagées).

const CFG_KEY = "cuvo.sync";
const OLD_CFG_KEY = "caveMouille.sync"; // ancien nom de l'app : repris automatiquement
export const GIST_FILE = "cuvo.json";
const OLD_GIST_FILE = "cave-mouille.json";
const API = "https://api.github.com";
const TOMBSTONE_DAYS = 180;

// Réglages partagés entre appareils (les réglages LLM restent propres à chaque appareil).
export const SYNCED_SETTINGS = ["cellarName", "theme", "accent", "density", "thumbs", "currency", "tempUnit", "volume", "soonYears", "insuranceMargin", "cellars", "racks"];

// ------------------------------------------------------------------ configuration locale (jamais exportée ni synchronisée)
export function loadSyncCfg() {
  if (!localStorage.getItem(CFG_KEY) && localStorage.getItem(OLD_CFG_KEY)) {
    localStorage.setItem(CFG_KEY, localStorage.getItem(OLD_CFG_KEY));
    localStorage.removeItem(OLD_CFG_KEY);
  }
  try { return { token: "", gistId: "", lastSyncAt: null, ...JSON.parse(localStorage.getItem(CFG_KEY)) }; }
  catch { return { token: "", gistId: "", lastSyncAt: null }; }
}
export function saveSyncCfg(c) { localStorage.setItem(CFG_KEY, JSON.stringify(c)); }
export function clearSyncCfg() { localStorage.removeItem(CFG_KEY); }

// Code de liaison : gistId + jeton, à copier d'un appareil à l'autre (presse-papiers universel Apple, AirDrop…).
const b64u = (s) => btoa(unescape(encodeURIComponent(s))).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
const unb64u = (s) => decodeURIComponent(escape(atob(s.replace(/-/g, "+").replace(/_/g, "/"))));
export function encodeLinkCode(cfg) { return "CUVO1-" + b64u(JSON.stringify({ g: cfg.gistId, t: cfg.token })); }
export function decodeLinkCode(code) {
  const m = String(code).trim().match(/^(?:CUVO1|CAVE1)-([A-Za-z0-9_-]+)$/);
  if (!m) throw new Error("code de liaison invalide");
  const j = JSON.parse(unb64u(m[1]));
  if (!j.g || !j.t) throw new Error("code de liaison incomplet");
  return { gistId: j.g, token: j.t };
}

// ------------------------------------------------------------------ fusion (fonction pure)
const ts = (w) => w.updatedAt || w.addedAt || "";
const newer = (a, b) => ts(a) > ts(b) || (ts(a) === ts(b) && JSON.stringify(a) > JSON.stringify(b)); // départage déterministe

// Fusionne deux listes d'objets à identifiant (vins, éléments de listes) en tenant compte des suppressions.
function mergeById(localArr, remoteArr, deleted, combine) {
  const best = new Map(), other = new Map();
  for (const x of [...(localArr || []), ...(remoteArr || [])]) {
    const cur = best.get(x.id);
    if (!cur) best.set(x.id, x);
    else if (newer(x, cur)) { best.set(x.id, x); other.set(x.id, cur); }
    else other.set(x.id, x);
  }
  const out = [];
  for (const [id, x] of best) {
    if (deleted[id] && deleted[id] >= ts(x)) continue; // supprimé après sa dernière modification
    delete deleted[id];                                 // modifié (ou restauré) après la suppression
    out.push(combine && other.has(id) ? combine(x, other.get(id)) : x);
  }
  return out;
}

// Dégustations : on réunit celles des deux versions d'un même vin (ajoutées sur deux appareils hors ligne).
// Une dégustation supprimée reste marquée (deleted) pour que la suppression se propage.
function unionTastings(win, lose) {
  const a = win.tastings || [], b = lose.tastings || [];
  if (!b.length) return win;
  const m = new Map(a.map((t) => [t.id, t]));
  for (const t of b) {
    const cur = m.get(t.id);
    if (!cur) m.set(t.id, t);
    else if (t.deleted && !cur.deleted) m.set(t.id, t);
  }
  if (m.size === a.length && [...m.values()].every((t, i) => t === a[i])) return win;
  return { ...win, tastings: [...m.values()].sort((x, y) => (x.at || "").localeCompare(y.at || "") || x.id.localeCompare(y.id)) };
}

export function mergeData(local, remote) {
  if (!remote) return local;
  const deleted = { ...(local.deleted || {}) };
  for (const [id, t] of Object.entries(remote.deleted || {})) if (!deleted[id] || t > deleted[id]) deleted[id] = t;

  const wines = mergeById(local.wines, remote.wines, deleted, unionTastings);
  const lists = mergeById(local.lists, remote.lists, deleted);
  const limit = new Date(Date.now() - TOMBSTONE_DAYS * 864e5).toISOString();
  for (const [id, t] of Object.entries(deleted)) if (t < limit) delete deleted[id];

  const hist = new Map();
  for (const h of [...(local.history || []), ...(remote.history || [])]) if (!hist.has(h.id)) hist.set(h.id, h);
  const history = [...hist.values()].sort((a, b) => b.at.localeCompare(a.at) || a.id.localeCompare(b.id)).slice(0, 1000);

  const lS = local.settingsUpdatedAt || "", rS = remote.settingsUpdatedAt || "";
  const useRemote = rS > lS;
  return {
    wines, lists, history, deleted,
    settings: { ...(useRemote ? remote.settings : local.settings) },
    settingsUpdatedAt: useRemote ? rS : lS,
  };
}

// Forme canonique pour comparer deux états sans tenir compte de l'ordre.
export function sameData(a, b) {
  const canon = (d) => JSON.stringify([
    [...(d.wines || [])].sort((x, y) => x.id.localeCompare(y.id)),
    [...(d.lists || [])].sort((x, y) => x.id.localeCompare(y.id)),
    [...(d.history || [])].map((h) => h.id).sort(),
    Object.entries(d.deleted || {}).sort(),
    SYNCED_SETTINGS.map((k) => d.settings?.[k] ?? null),
    d.settingsUpdatedAt || "",
  ]);
  return canon(a) === canon(b);
}

// ------------------------------------------------------------------ API GitHub Gists
async function gh(token, path, opts = {}) {
  let r;
  try {
    r = await fetch(API + path, {
      ...opts, cache: "no-store",
      headers: { Accept: "application/vnd.github+json", Authorization: `Bearer ${token}`, "X-GitHub-Api-Version": "2022-11-28", ...(opts.body ? { "Content-Type": "application/json" } : {}) },
    });
  } catch { throw new Error("GitHub injoignable (hors ligne ?)"); }
  if (r.status === 401) throw new Error("jeton GitHub invalide ou expiré");
  if (r.status === 403 || r.status === 429) throw new Error("accès refusé ou limite GitHub atteinte (vérifiez le droit « gist » du jeton)");
  if (r.status === 404) throw new Error("Gist introuvable (ID erroné, supprimé, ou jeton sans droit « gist »)");
  if (!r.ok) throw new Error(`GitHub : HTTP ${r.status}`);
  return r.json();
}

async function readFile(file) {
  if (!file) return null;
  let txt = file.content;
  if (file.truncated) { // fichiers > 1 Mo : l'API tronque, on lit la version brute
    const r = await fetch(file.raw_url, { cache: "no-store" });
    if (!r.ok) throw new Error("lecture du fichier complet impossible");
    txt = await r.text();
  }
  const j = JSON.parse(txt);
  if (!Array.isArray(j.wines)) throw new Error("contenu du Gist non reconnu");
  return j;
}

export async function pullGist(cfg) {
  const g = await gh(cfg.token, `/gists/${encodeURIComponent(cfg.gistId)}`);
  cfg.legacyFile = !g.files?.[GIST_FILE] && !!g.files?.[OLD_GIST_FILE];
  return readFile(g.files?.[GIST_FILE] || g.files?.[OLD_GIST_FILE]);
}

export async function pushGist(cfg, payload) {
  const files = { [GIST_FILE]: { content: JSON.stringify(payload) } };
  if (cfg.legacyFile) files[OLD_GIST_FILE] = null; // migration : supprime l'ancien fichier du Gist
  await gh(cfg.token, `/gists/${encodeURIComponent(cfg.gistId)}`, { method: "PATCH", body: JSON.stringify({ files }) });
  cfg.legacyFile = false;
}

// Cherche un Gist Cuvo existant sur le compte (évite d'en créer un second par erreur).
export async function findGist(token) {
  for (let page = 1; page <= 5; page++) {
    const list = await gh(token, `/gists?per_page=100&page=${page}`);
    const hit = list.find((g) => g.files && (g.files[GIST_FILE] || g.files[OLD_GIST_FILE]));
    if (hit) return hit.id;
    if (list.length < 100) break;
  }
  return null;
}

export async function createGist(token, payload) {
  const g = await gh(token, "/gists", {
    method: "POST",
    body: JSON.stringify({ description: "Cuvo : synchronisation de la cave à vin (ne pas supprimer)", public: false, files: { [GIST_FILE]: { content: JSON.stringify(payload) } } }),
  });
  return g.id;
}
