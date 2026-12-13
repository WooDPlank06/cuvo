import { COLORS, STATUS, gardeWindow, gardeStatus, defaultGarde, rulePairing, heuristicParseLabel, labelScore, supportedBy, regionFor, KNOWN_APPELLATIONS } from "./data.js";
import { WEBLLM_MODELS, llmLabel, loadWebLLM, webllmReady, webgpuAvailable, webgpuUsable, webllmCached, resolveModel, modelName, llmParseLabel, llmPairing, llmAsk, llmParseInvoice } from "./llm.js";
import { ocr, readLabel, fileToImage, startCamera, stopCamera, thumbnail } from "./scan.js";
import { consumption, purchaseAdvice, timeline, monthlyDrinks, MOODS, moodPicks } from "./insights.js";
import { REGIONS, GRAPES, mapSvg } from "./guide.js";
import { readSheet, writeXlsx, guessMapping, rowsToWines, winesToRows, parseInvoice, FIELD_LABELS } from "./importer.js";
import { qrSvg, wineUrl, wineIdFrom, readQr } from "./qr.js";
import { SYNCED_SETTINGS, loadSyncCfg, saveSyncCfg, clearSyncCfg, encodeLinkCode, decodeLinkCode, mergeData, sameData, pullGist, pushGist, findGist, createGist } from "./sync.js";

// ------------------------------------------------------------------ état
const LS_KEY = "cuvo.v1";
const OLD_LS_KEY = "caveMouille.v1"; // ancien nom de l'app : données reprises automatiquement
const DEFAULT_SETTINGS = {
  cellarName: "Ma cave", theme: "bordeaux", accent: "#b23a48", density: "cards", thumbs: true,
  currency: "EUR", tempUnit: "C", volume: "bottles", soonYears: 1, insuranceMargin: 20,
  llmProvider: "webllm", webllmModel: "auto", llmDefaults: 2, // Qwen via WebLLM par défaut (règles si WebGPU absent)
  ollamaUrl: "http://localhost:11434", ollamaModel: "qwen2.5:1.5b",
  openaiUrl: "http://localhost:1234/v1", openaiModel: "", openaiKey: "",
  cellars: [], racks: [], // caves (noms) et casiers du plan : { id, name, cellar, rows, cols }
};
const LIST_KINDS = { acheter: "À acheter", gouter: "À goûter", offrir: "À offrir" };

let state = load();
let fileHandle = null; // File System Access API
const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => [...r.querySelectorAll(s)];
const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const uid = () => Math.random().toString(36).slice(2, 10) + Date.now().toString(36).slice(-4);
const year = () => new Date().getFullYear();

function load() {
  if (!localStorage.getItem(LS_KEY) && localStorage.getItem(OLD_LS_KEY)) {
    localStorage.setItem(LS_KEY, localStorage.getItem(OLD_LS_KEY));
    localStorage.removeItem(OLD_LS_KEY);
  }
  try {
    const raw = JSON.parse(localStorage.getItem(LS_KEY));
    if (raw?.settings?.cellarName === "Cave Mouille") { raw.settings.cellarName = "Ma cave"; raw.settingsUpdatedAt = new Date().toISOString(); localStorage.setItem(LS_KEY, JSON.stringify(raw)); } // ancien nom par défaut
    // Passage à Qwen (WebLLM) par défaut pour les caves créées avant : seulement si rien n'avait été choisi.
    if (raw?.settings && (raw.settings.llmDefaults || 1) < 2) {
      if (raw.settings.llmProvider === "rules" || !raw.settings.llmProvider) { raw.settings.llmProvider = "webllm"; raw.settings.webllmModel = "auto"; }
      raw.settings.llmDefaults = 2;
    }
    if (raw && Array.isArray(raw.wines)) return { wines: raw.wines, lists: raw.lists || [], history: raw.history || [], deleted: raw.deleted || {}, settings: { ...DEFAULT_SETTINGS, ...raw.settings }, settingsUpdatedAt: raw.settingsUpdatedAt || "", updatedAt: raw.updatedAt };
  } catch {}
  return { wines: [], lists: [], history: [], deleted: {}, settings: { ...DEFAULT_SETTINGS }, settingsUpdatedAt: "", updatedAt: null };
}

// Horodatage par vin (nécessaire à la fusion entre appareils) : on compare à l'instantané précédent,
// ce qui couvre toutes les modifications (fiche, +/−, suppression, annulation, import, remise à zéro).
let snap = new Map(), snapLists = new Map(), snapSettings = "";
const wineSig = (w) => JSON.stringify({ ...w, updatedAt: undefined });
const sharedSettings = () => Object.fromEntries(SYNCED_SETTINGS.map((k) => [k, state.settings[k]]));
function snapshot() {
  snap = new Map(state.wines.map((w) => [w.id, wineSig(w)]));
  snapLists = new Map(state.lists.map((x) => [x.id, wineSig(x)]));
  snapSettings = JSON.stringify(sharedSettings());
}
function stampArr(arr, before, now) {
  const ids = new Set();
  for (const w of arr) {
    ids.add(w.id);
    if (before.get(w.id) !== wineSig(w) || state.deleted[w.id]) { w.updatedAt = now; delete state.deleted[w.id]; }
  }
  for (const id of before.keys()) if (!ids.has(id)) state.deleted[id] = now;
}
function stamp(now) {
  stampArr(state.wines, snap, now);
  stampArr(state.lists, snapLists, now);
  if (JSON.stringify(sharedSettings()) !== snapSettings) state.settingsUpdatedAt = now;
  snapshot();
}

// ------------------------------------------------------------------ enregistrement auto
let saveTimer = null;
function commit(rerender = true) {
  state.updatedAt = new Date().toISOString();
  stamp(state.updatedAt);
  localStorage.setItem(LS_KEY, JSON.stringify(state));
  scheduleSync();
  setSaveState("dirty");
  clearTimeout(saveTimer);
  saveTimer = setTimeout(writeFile, 600);
  channel?.postMessage("updated");
  if (rerender) render();
}
async function writeFile() {
  if (!fileHandle) return setSaveState("ok");
  try {
    const w = await fileHandle.createWritable();
    await w.write(JSON.stringify(exportPayload(), null, 2));
    await w.close();
    setSaveState("ok");
  } catch (e) {
    setSaveState("err", "Écriture du fichier impossible : " + e.message);
  }
}
function setSaveState(s, msg) {
  const el = $("#saveState");
  el.className = "save-state " + (s === "ok" ? "" : s);
  el.title = msg || (s === "ok" ? `Enregistré${fileHandle ? " dans " + fileHandle.name : " dans le navigateur"}` : "Enregistrement…");
}
const exportPayload = () => ({ app: "cuvo", version: 1, exportedAt: new Date().toISOString(), wines: state.wines, lists: state.lists, history: state.history, settings: { ...state.settings, openaiKey: "" } });

// Synchronisation entre onglets ouverts (mise à jour auto).
const channel = "BroadcastChannel" in window ? new BroadcastChannel("cuvo") : null;
if (channel) channel.onmessage = () => { state = load(); snapshot(); refreshSettingInputs(); applySettings(); render(); };

// ------------------------------------------------------------------ formatage
const money = (n) => new Intl.NumberFormat("fr-FR", { style: "currency", currency: state.settings.currency, maximumFractionDigits: n >= 1000 ? 0 : 2 }).format(n || 0);
const temp = (c) => state.settings.tempUnit === "F" ? `${Math.round(c * 9 / 5 + 32)} °F` : `${c} °C`;
const unitValue = (w) => Number(w.value) || Number(w.price) || 0;
const vol = (n, liters) => state.settings.volume === "liters" ? `${liters.toLocaleString("fr-FR", { maximumFractionDigits: 1 })} L` : `${n} bouteille${n > 1 ? "s" : ""}`;
const wineTitle = (w) => [w.domaine, w.name && w.name !== w.domaine ? w.name : ""].filter(Boolean).join(" · ") || "Sans nom";
const statusOf = (w) => gardeStatus(w, year(), Number(state.settings.soonYears) || 0);
const tastingsOf = (w) => (w.tastings || []).filter((t) => !t.deleted);
const ratingOf = (w) => { const r = tastingsOf(w).filter((t) => t.rating).map((t) => t.rating); return r.length ? r.reduce((a, b) => a + b, 0) / r.length : 0; };
const starStr = (r) => r ? "★".repeat(Math.round(r)) + "☆".repeat(5 - Math.round(r)) : "";
const tagsOf = (w) => String(w.tags || "").split(",").map((t) => t.trim()).filter(Boolean);
const cellarsAll = () => [...new Set([...(state.settings.cellars || []), ...state.wines.map((w) => w.cellar).filter(Boolean)])].sort((a, b) => a.localeCompare(b, "fr"));
const slotsOf = (w) => w.slots || [];
const rackById = (id) => (state.settings.racks || []).find((r) => r.id === id);
const slotLabel = (slot) => { const [id, r, c] = slot.split(":"); const k = rackById(id); return k ? `${k.name} · R${Number(r) + 1} C${Number(c) + 1}` : ""; };
function trimSlots(w) { if (slotsOf(w).length > (w.quantity || 0)) w.slots = w.slots.slice(0, w.quantity || 0); }
const formatLabel = (f) => { const n = Number(f) || 0.75; return n >= 1 ? `${n.toLocaleString("fr-FR")} L` : `${Math.round(n * 1000) / 10} cl`; };

// Toast avec une ou plusieurs actions ({ label, fn }).
function toast(msg, ...actions) {
  actions = actions.filter(Boolean);
  const t = $("#toast");
  t.innerHTML = esc(msg) + actions.map((a, i) => `<button data-i="${i}">${esc(a.label)}</button>`).join("");
  t.hidden = false;
  t.querySelectorAll("button").forEach((b) => (b.onclick = () => { actions[b.dataset.i].fn(); t.hidden = true; }));
  clearTimeout(toast.t);
  toast.t = setTimeout(() => (t.hidden = true), actions.length ? 7000 : 2600);
}

// ------------------------------------------------------------------ opérations cave
function logMove(wine, delta, reason) {
  state.history.unshift({ id: uid(), at: new Date().toISOString(), wineId: wine.id, label: `${wineTitle(wine)} ${wine.vintage || ""}`.trim(), delta, reason });
  state.history = state.history.slice(0, 1000);
}
function changeQty(id, delta, reason = delta > 0 ? "Entrée" : "Sortie", slot = null) {
  const w = state.wines.find((x) => x.id === id);
  if (!w) return;
  const before = w.quantity || 0, slotsBefore = slotsOf(w).slice();
  w.quantity = Math.max(0, before + delta);
  if (w.quantity === before) return;
  if (slot && delta < 0) w.slots = slotsOf(w).filter((s) => s !== slot);
  trimSlots(w);
  logMove(w, w.quantity - before, reason);
  commit();
  if (delta < 0) toast(`${wineTitle(w)} : il en reste ${w.quantity}`,
    { label: "Annuler", fn: () => { const x = state.wines.find((y) => y.id === id); if (!x) return; x.slots = slotsBefore; changeQty(id, before - x.quantity, "Annulation"); } },
    { label: "Noter", fn: () => openTasting(id) });
}
function upsertWine(data, fromScan = false) {
  const existing = data.id && state.wines.find((w) => w.id === data.id);
  if (existing) {
    const diff = (data.quantity || 0) - (existing.quantity || 0);
    Object.assign(existing, data, { updatedAt: new Date().toISOString() });
    trimSlots(existing);
    if (diff) logMove(existing, diff, "Correction");
  } else {
    const w = { ...data, id: uid(), addedAt: new Date().toISOString() };
    state.wines.push(w);
    logMove(w, w.quantity || 0, fromScan ? "Entrée (scan)" : "Entrée");
  }
  commit();
}
function deleteWine(id) {
  const i = state.wines.findIndex((w) => w.id === id);
  if (i < 0) return;
  const [w] = state.wines.splice(i, 1);
  commit();
  toast(`« ${wineTitle(w)} » supprimé`, { label: "Annuler", fn: () => { state.wines.splice(i, 0, w); commit(); } });
}

// ------------------------------------------------------------------ rendu général
function render() {
  const s = state.settings;
  $("#cellarName").textContent = s.cellarName;
  document.title = s.cellarName === "Cuvo" ? "Cuvo" : `${s.cellarName} · Cuvo`;
  const live = state.wines.filter((w) => w.quantity > 0);
  const n = live.reduce((a, w) => a + w.quantity, 0);
  const liters = live.reduce((a, w) => a + w.quantity * (Number(w.format) || 0.75), 0);
  const val = live.reduce((a, w) => a + w.quantity * unitValue(w), 0);
  $("#headerStats").textContent = `${vol(n, liters)} · ${live.length} référence${live.length > 1 ? "s" : ""} · ${money(val)}`;
  renderAlert();
  renderList();
  const v = currentView();
  if (v === "garde") renderGarde();
  if (v === "valeur") renderValue();
  if (v === "historique") renderHistory();
  if (v === "plan") renderPlan();
  if (v === "achats") renderAchats();
  if (v === "guide") renderGuide();
  if (v === "reglages") { renderCellarSettings(); if (state.settings.llmProvider === "webllm") llmStatusText(); }
  if ($("#detailDialog").open && detailId) renderDetail();
}
function currentView() { return $(".tabs button[data-view].active").dataset.view; }

function renderAlert() {
  const soon = state.wines.filter((w) => w.quantity > 0 && ["soon", "past"].includes(statusOf(w)));
  const bar = $("#alertBar");
  bar.hidden = !soon.length;
  if (soon.length) bar.textContent = `⚠ ${soon.length} vin${soon.length > 1 ? "s" : ""} à boire rapidement (fin de garde proche ou dépassée). Voir →`;
}
$("#alertBar").onclick = () => { $("#fStatus").value = "soon"; showView("cave"); renderList(); };

function fillFilters() {
  const fc = $("#fColor"), fs = $("#fStatus");
  fc.innerHTML = `<option value="">Toutes couleurs</option>` + Object.entries(COLORS).map(([k, c]) => `<option value="${k}">${c.label}</option>`).join("");
  fs.innerHTML = `<option value="">Tous états</option>` + Object.entries(STATUS).map(([k, c]) => `<option value="${k}">${c.label}</option>`).join("");
  $("#wineForm [name=color]").innerHTML = `<option value="" disabled>— à préciser —</option>` + Object.entries(COLORS).map(([k, c]) => `<option value="${k}">${c.label}</option>`).join("");
  $("#wineForm [name=color]").required = true;
  $("#appList").innerHTML = KNOWN_APPELLATIONS.map((a) => `<option value="${esc(a)}">`).join("");
}
function refreshRegionFilter() {
  const opts = (vals, cur, all) => `<option value="">${all}</option>` + vals.map((r) => `<option ${r === cur ? "selected" : ""}>${esc(r)}</option>`).join("");
  const regions = [...new Set(state.wines.map((w) => w.region).filter(Boolean))].sort();
  $("#fRegion").innerHTML = opts(regions, $("#fRegion").value, "Toutes régions");
  $("#regionList").innerHTML = regions.map((r) => `<option value="${esc(r)}">`).join("");
  const cellars = cellarsAll();
  $("#fCellar").hidden = !cellars.length;
  $("#fCellar").innerHTML = opts(cellars, $("#fCellar").value, "Toutes les caves");
  $("#cellarListDl").innerHTML = cellars.map((r) => `<option value="${esc(r)}">`).join("");
  const tags = [...new Set(state.wines.flatMap(tagsOf))].sort((a, b) => a.localeCompare(b, "fr"));
  $("#fTag").innerHTML = opts(tags, $("#fTag").value, "Tous les tags");
  $("#tagList").innerHTML = tags.map((r) => `<option value="${esc(r)}">`).join("");
  $("#supplierList").innerHTML = [...new Set(state.wines.map((w) => w.supplier).filter(Boolean))].map((r) => `<option value="${esc(r)}">`).join("");
}

function renderList() {
  refreshRegionFilter();
  const q = $("#q").value.trim().toLowerCase();
  let list = filteredWines(q);
  const sorters = {
    status: (a, b) => STATUS[statusOf(a)].rank - STATUS[statusOf(b)].rank || (gardeWindow(a)?.to || 9999) - (gardeWindow(b)?.to || 9999),
    name: (a, b) => wineTitle(a).localeCompare(wineTitle(b), "fr"),
    vintage: (a, b) => (a.vintage || 0) - (b.vintage || 0),
    value: (a, b) => unitValue(b) * b.quantity - unitValue(a) * a.quantity,
    added: (a, b) => (b.addedAt || "").localeCompare(a.addedAt || ""),
    rating: (a, b) => ratingOf(b) - ratingOf(a) || wineTitle(a).localeCompare(wineTitle(b), "fr"),
  };
  list.sort(sorters[$("#sort").value]);
  shownList = list;
  const nb = list.reduce((a, w) => a + (w.quantity || 0), 0);
  $("#listCount").textContent = state.wines.length ? `${list.length} référence${list.length > 1 ? "s" : ""} · ${nb} bouteille${nb > 1 ? "s" : ""}` : "";
  const el = $("#wineList");
  el.className = "wine-list " + (state.settings.density === "compact" ? "compact" : "");
  if (!state.wines.length) {
    el.innerHTML = `<div class="empty-state card"><h2>Votre cave est vide</h2><p>Scannez une étiquette ou ajoutez un vin à la main.</p><div class="btn-row" style="justify-content:center"><button class="btn primary" data-act="scan">📷 Scanner</button></div></div>`;
    return;
  }
  if (!list.length) { el.innerHTML = `<div class="empty-state">Aucun vin ne correspond aux filtres.</div>`; return; }
  el.innerHTML = list.map(wineCard).join("");
}

let shownList = [];
function filteredWines(q = $("#q").value.trim().toLowerCase()) {
  const fc = $("#fColor").value, fs = $("#fStatus").value, fr = $("#fRegion").value, fcel = $("#fCellar").value, ft = $("#fTag").value;
  const y1 = Number($("#fYearMin").value) || 0, y2 = Number($("#fYearMax").value) || 0, pmax = Number($("#fPriceMax").value) || 0, fra = $("#fRating").value;
  const fav = $("#fFav").checked, unplaced = $("#fUnplaced").checked, showEmpty = $("#showEmpty").checked;
  const words = q.split(/\s+/).filter(Boolean);
  return state.wines.filter((w) => {
    if (!showEmpty && !(w.quantity > 0)) return false;
    if (fc && w.color !== fc) return false;
    if (fr && w.region !== fr) return false;
    if (fcel && w.cellar !== fcel) return false;
    if (ft && !tagsOf(w).includes(ft)) return false;
    if (y1 && !(Number(w.vintage) >= y1)) return false;
    if (y2 && !(Number(w.vintage) && Number(w.vintage) <= y2)) return false;
    if (pmax && unitValue(w) > pmax) return false;
    if (fra === "none" ? ratingOf(w) > 0 : fra && ratingOf(w) < Number(fra)) return false;
    if (fav && !w.favorite) return false;
    if (unplaced && slotsOf(w).length >= (w.quantity || 0)) return false;
    const st = statusOf(w);
    if (fs && !(st === fs || (fs === "soon" && st === "past"))) return false;
    if (words.length) {
      const hay = [w.name, w.domaine, w.appellation, w.region, w.country, w.vintage, w.location, w.cellar, w.grapes, w.notes, w.tags, w.supplier, w.critics, ...slotsOf(w).map(slotLabel)].join(" ").toLowerCase();
      if (!words.every((x) => hay.includes(x))) return false;
    }
    return true;
  });
}

function wineCard(w) {
  const st = statusOf(w);
  const win = gardeWindow(w);
  const c = COLORS[w.color] || COLORS.rouge;
  const thumb = state.settings.thumbs && w.photo ? `<img class="thumb" src="${w.photo}" alt="">` : "";
  return `<article class="wine ${w.quantity > 0 ? "" : "empty"}" data-id="${w.id}">
    ${thumb}
    <div class="body">
      <div>
        <div class="title" data-act="open"><span class="dot" style="background:${c.dot}"></span>${w.favorite ? `<span class="fav" title="Favori">★</span>` : ""}${esc(wineTitle(w))} ${w.vintage ? `<span class="muted">${w.vintage}</span>` : ""}</div>
        <div class="meta">${esc([w.appellation, w.region].filter(Boolean).join(" · ") || c.label)}${w.cellar ? ` · 🏠 ${esc(w.cellar)}` : ""}${w.location ? ` · 📍 ${esc(w.location)}` : ""}${slotsOf(w).length ? ` · 🗄 ${slotsOf(w).length}/${w.quantity || 0} rangée${slotsOf(w).length > 1 ? "s" : ""}` : ""}</div>
      </div>
      <div class="tags">
        <span class="tag ${STATUS[st].cls}">${STATUS[st].label}</span>
        ${win ? `<span class="tag" title="${win.estimated ? "Estimé automatiquement" : "Saisi"}">${win.from}–${win.to}${win.estimated ? " ~" : ""}</span>` : ""}
        <span class="tag">${temp(c.service[0])}–${temp(c.service[1])}</span>
        ${unitValue(w) ? `<span class="tag">${money(unitValue(w))}</span>` : ""}
        ${Number(w.format) && Number(w.format) !== 0.75 ? `<span class="tag">${formatLabel(w.format)}</span>` : ""}
        ${ratingOf(w) ? `<span class="tag stars-tag" title="Note moyenne de vos dégustations">${starStr(ratingOf(w))}</span>` : ""}
        ${tagsOf(w).map((t) => `<span class="tag tag-user">#${esc(t)}</span>`).join("")}
      </div>
      <div class="foot">
        <div class="qty">
          <button class="btn sm" data-act="dec" title="Sortir une bouteille">−</button>
          <b>${w.quantity || 0}</b>
          <button class="btn sm" data-act="inc" title="Ajouter une bouteille">+</button>
        </div>
        <div class="actions">
          <button class="icon-btn" data-act="taste" title="Noter une dégustation">✍</button>
          <button class="icon-btn" data-act="pair" title="Accords pour ce vin">🍽</button>
          <button class="icon-btn" data-act="edit" title="Modifier">✎</button>
          <button class="icon-btn" data-act="del" title="Supprimer">🗑</button>
        </div>
      </div>
    </div>
  </article>`;
}

$("#wineList").addEventListener("click", (e) => {
  const b = e.target.closest("[data-act]");
  if (!b) return;
  const id = e.target.closest("[data-id]")?.dataset.id;
  const act = b.dataset.act;
  if (act === "inc") changeQty(id, +1);
  if (act === "dec") changeQty(id, -1);
  if (act === "edit") openWineForm(state.wines.find((w) => w.id === id));
  if (act === "del") deleteWine(id);
  if (act === "scan") openScan("in");
  if (act === "open") openDetail(id);
  if (act === "taste") openTasting(id);
  if (act === "pair") {
    const w = state.wines.find((x) => x.id === id);
    showView("accords");
    $("#pairResults").innerHTML = `<div class="advice">${esc(wineTitle(w))} (${COLORS[w.color]?.label}) : ${esc(dishesFor(w))}</div>`;
  }
});
$("#wineList").addEventListener("click", (e) => {
  if (e.target.closest("button, a, input")) return;
  const card = e.target.closest(".wine[data-id]");
  if (card && !e.target.closest("[data-act]")) openDetail(card.dataset.id);
});
["#q", "#fColor", "#fStatus", "#fRegion", "#fCellar", "#fTag", "#fYearMin", "#fYearMax", "#fPriceMax", "#fRating", "#fFav", "#fUnplaced", "#sort", "#showEmpty"].forEach((s) => $(s).addEventListener("input", renderList));
$("#btnMoreFilters").onclick = () => { const m = $("#moreFilters"); m.hidden = !m.hidden; $("#btnMoreFilters").setAttribute("aria-expanded", String(!m.hidden)); };
$("#btnClearFilters").onclick = () => {
  ["#q", "#fColor", "#fStatus", "#fRegion", "#fCellar", "#fTag", "#fYearMin", "#fYearMax", "#fPriceMax", "#fRating"].forEach((s) => ($(s).value = ""));
  $("#fFav").checked = $("#fUnplaced").checked = false; renderList();
};

function dishesFor(w) {
  const hay = [w.appellation, w.region, w.grapes, w.name].join(" ");
  const ideas = {
    rouge: /bordeaux|m[ée]doc|pauillac|madiran|cahors/i.test(hay) ? "côte de bœuf, agneau, magret de canard, fromages affinés" : /bourgogne|pinot|beaujolais/i.test(hay) ? "volaille rôtie, bœuf bourguignon, œufs en meurette, charcuterie" : "viandes grillées, plats mijotés, fromages",
    blanc: /chablis|muscadet|sancerre|sauvignon|riesling/i.test(hay) ? "huîtres, poisson sauce citron, chèvre frais, sushis" : "poisson en sauce, volaille à la crème, comté",
    rose: "grillades d'été, salades, cuisine méditerranéenne",
    effervescent: "apéritif, fruits de mer, desserts aux fruits",
    liquoreux: "foie gras, roquefort, tarte aux fruits",
  };
  return `essayez avec ${ideas[w.color] || ideas.rouge}. Servir à ${temp(COLORS[w.color].service[0])}–${temp(COLORS[w.color].service[1])}.`;
}

// ------------------------------------------------------------------ navigation
function showView(v) {
  $$(".tabs button[data-view]").forEach((b) => b.classList.toggle("active", b.dataset.view === v));
  $("#tabMore").classList.toggle("sel", !!$(`.tabs button.secondary[data-view="${v}"]`));
  $$(".view").forEach((s) => s.classList.toggle("active", s.id === "view-" + v));
  render();
}
// Téléphone : barre d'onglets en bas ; « Plus » déplie les onglets secondaires au-dessus.
const setTabsOpen = (open) => { $("#tabs").classList.toggle("open", open); $("#tabMore").setAttribute("aria-expanded", String(open)); };
$("#tabs").addEventListener("click", (e) => {
  const b = e.target.closest("button"); if (!b) return;
  if (b.id === "tabMore") return setTabsOpen(!$("#tabs").classList.contains("open"));
  setTabsOpen(false);
  showView(b.dataset.view);
  if (matchMedia("(max-width: 640px)").matches) window.scrollTo({ top: 0 });
});
document.addEventListener("click", (e) => { if (!e.target.closest("#tabs")) setTabsOpen(false); });

// ------------------------------------------------------------------ fiche vin
const wineDialog = $("#wineDialog");
let editing = null;
function openWineForm(w = null, prefill = {}) {
  editing = w;
  const f = $("#wineForm");
  f.reset();
  const data = { quantity: 1, format: "0.75", color: "rouge", cellar: !w && $("#fCellar").value ? $("#fCellar").value : "", ...(w || {}), ...prefill };
  for (const el of f.elements) {
    if (!el.name || data[el.name] == null) continue;
    if (el.type === "checkbox") el.checked = !!data[el.name];
    else if (el.tagName === "SELECT" && el.name === "format" && ![...el.options].some((o) => o.value === String(data.format))) el.add(new Option(formatLabel(data.format), data.format)), (el.value = data.format);
    else el.value = data[el.name];
  }
  setFormPhoto(data.photo || "");
  $("#wineFormTitle").textContent = w ? "Modifier le vin" : "Ajouter un vin";
  updateGardeHint();
  wineDialog.showModal();
}
function formData() {
  const fd = Object.fromEntries(new FormData($("#wineForm")));
  for (const k of ["vintage", "quantity", "price", "value", "drinkFrom", "drinkTo"]) fd[k] = fd[k] === "" ? "" : Number(fd[k]);
  fd.favorite = $("#wineForm").favorite.checked;
  fd.cellar = (fd.cellar || "").trim();
  fd.tags = tagsOfStr(fd.tags);
  if (!fd.region && fd.appellation) fd.region = regionFor(fd.appellation);
  return fd;
}
const tagsOfStr = (s) => [...new Set(String(s || "").split(",").map((t) => t.trim()).filter(Boolean))].join(", ");
function setFormPhoto(src) {
  $("#wineForm").dataset.photo = src;
  $("#formPhoto").src = src || ""; $("#formPhoto").hidden = !src; $("#formPhotoDel").hidden = !src;
}
$("#formPhotoInput").onchange = async (e) => {
  const f = e.target.files[0]; if (!f) return;
  try { const img = await fileToImage(f); setFormPhoto(thumbnail(img, 320)); } catch { toast("Photo illisible"); }
  e.target.value = "";
};
$("#formPhotoDel").onclick = () => setFormPhoto("");
function updateGardeHint() {
  const fd = formData();
  const w = gardeWindow({ ...fd, drinkFrom: "", drinkTo: "" });
  const f = $("#wineForm");
  if (w) {
    f.drinkFrom.placeholder = w.from; f.drinkTo.placeholder = w.to;
    $("#gardeHint").textContent = `Garde estimée pour ce type de vin : ${w.from}–${w.to}, apogée ${w.peakFrom}–${w.peakTo}. Laissez vide pour utiliser l'estimation.`;
  } else $("#gardeHint").textContent = "Renseignez le millésime pour estimer la garde.";
}
$("#wineForm").addEventListener("input", updateGardeHint);
$("#wineForm").addEventListener("submit", (e) => {
  const fd = formData();
  if (!fd.name && !fd.domaine) { e.preventDefault(); return; }
  if (!fd.name) fd.name = fd.domaine;
  fd.photo = $("#wineForm").dataset.photo || "";
  if (editing) fd.id = editing.id;
  upsertWine(fd, !!fd.photo && !editing);
  toast(editing ? "Fiche mise à jour" : "Vin ajouté à la cave");
});
$$("[data-close]").forEach((b) => b.addEventListener("click", () => b.closest("dialog").close()));
$("#btnAdd").onclick = () => openWineForm();
$("#btnLlmFill").onclick = async () => {
  if (state.settings.llmProvider === "rules") return toast("Choisissez un LLM dans les réglages");
  const fd = formData();
  const btn = $("#btnLlmFill"); btn.disabled = true; btn.textContent = "✨ Réflexion…";
  try {
    const j = await llmParseLabel(state.settings, Object.values(fd).join(" "), fd);
    const f = $("#wineForm");
    for (const k of ["grapes", "region", "appellation", "drinkFrom", "drinkTo"]) if (j[k] && !f[k].value) f[k].value = j[k];
    updateGardeHint();
  } catch (e) { toast("LLM : " + e.message); }
  btn.disabled = false; btn.textContent = "✨ Compléter avec le LLM";
};

// ------------------------------------------------------------------ scan d'étiquettes
const scanDialog = $("#scanDialog");
let scanMode = "in";
function openScan(mode) {
  scanMode = mode;
  $$("#scanMode button").forEach((b) => b.classList.toggle("active", b.dataset.mode === mode));
  $("#scanTitle").textContent = mode === "in" ? "Scanner pour ajouter" : "Scanner pour sortir une bouteille";
  $("#scanResult").innerHTML = ""; $("#scanStatus").textContent = "Cadrez l'étiquette, bien éclairée et à plat.";
  runScan.token = (runScan.token || 0) + 1; $("#scanLlm").textContent = ""; $("#scanLlmBar").parentElement.hidden = true;
  $("#ocrDetails").hidden = true; $("#scanPreview").hidden = true; $("#scanVideo").hidden = false;
  $("#scanProgress").style.width = "0";
  scanDialog.showModal();
}
scanDialog.addEventListener("close", () => { stopCamera(); stopQrLoop(); $("#btnShot").disabled = true; });
// QR Cuvo : reconnu en direct quand la caméra tourne, ou sur la photo avant l'OCR.
let qrLoop = null;
function stopQrLoop() { clearInterval(qrLoop); qrLoop = null; }
function startQrLoop() {
  stopQrLoop();
  let busy = false;
  qrLoop = setInterval(async () => {
    const v = $("#scanVideo");
    if (busy || !v.videoWidth) return;
    busy = true;
    try { const t = await readQr(v); if (t && handleQr(t)) { stopCamera(); stopQrLoop(); } } catch {}
    busy = false;
  }, 450);
}
function handleQr(text) {
  const id = wineIdFrom(text);
  const w = id && state.wines.find((x) => x.id === id);
  if (!w) return false;
  scanDialog.close();
  if (scanMode === "out") changeQty(w.id, -1, "Sortie (QR)");
  else openDetail(w.id);
  return true;
}
$("#scanMode").addEventListener("click", (e) => { const b = e.target.closest("button"); if (b) openScan(b.dataset.mode); });
$("#btnScanIn").onclick = () => openScan("in");
$("#btnScanOut").onclick = () => openScan("out");
$("#btnCam").onclick = async () => {
  try { await startCamera($("#scanVideo")); $("#btnShot").disabled = false; $("#scanVideo").hidden = false; $("#scanPreview").hidden = true; startQrLoop(); }
  catch (e) { $("#scanStatus").textContent = "Caméra indisponible (" + e.message + "). Utilisez « Choisir une photo »."; }
};
$("#btnShot").onclick = async () => {
  const v = $("#scanVideo");
  const c = document.createElement("canvas"); c.width = v.videoWidth; c.height = v.videoHeight;
  c.getContext("2d").drawImage(v, 0, 0);
  const rect = frameRect(v);
  $("#scanPreview").src = c.toDataURL("image/jpeg", 0.9); $("#scanPreview").hidden = false; v.hidden = true;
  stopCamera(); stopQrLoop(); $("#btnShot").disabled = true;
  await runScan(c, rect);
};
$("#scanFile").onchange = async (e) => {
  const file = e.target.files[0]; if (!file) return;
  const img = await fileToImage(file);
  $("#scanPreview").src = img.src; $("#scanPreview").hidden = false; $("#scanVideo").hidden = true;
  stopCamera();
  await runScan(img);
  e.target.value = "";
};

// Zone du cadre de visée exprimée en fractions de l'image vidéo (la vidéo remplit la zone, object-fit: cover),
// avec une petite marge : l'OCR ne lit que l'étiquette, pas le décor autour.
function frameRect(v) {
  const area = $(".scan-area").getBoundingClientRect(), fr = $(".scan-frame").getBoundingClientRect();
  const vw = v.videoWidth, vh = v.videoHeight;
  if (!vw || !area.width) return null;
  const k = Math.max(area.width / vw, area.height / vh);          // échelle « cover »
  const ox = (vw * k - area.width) / 2, oy = (vh * k - area.height) / 2; // parties de la vidéo hors champ
  const m = 0.06;
  const x = Math.max(0, (fr.left - area.left + ox) / (vw * k) - m), y = Math.max(0, (fr.top - area.top + oy) / (vh * k) - m);
  const x2 = Math.min(1, (fr.right - area.left + ox) / (vw * k) + m), y2 = Math.min(1, (fr.bottom - area.top + oy) / (vh * k) + m);
  return { x, y, w: x2 - x, h: y2 - y };
}

// Combine les lectures : la meilleure d'abord, les autres complètent les champs vides.
function parseReadings(res) {
  const parsed = heuristicParseLabel(res.text, res.raw);
  for (const o of res.others || []) {
    const p = heuristicParseLabel(o.text, o.raw);
    for (const k of Object.keys(p)) if ((parsed[k] === "" || parsed[k] == null) && p[k] !== "" && p[k] != null) parsed[k] = p[k];
  }
  if (!parsed.region && parsed.appellation) parsed.region = regionFor(parsed.appellation);
  if (parsed.name === parsed.appellation && parsed.grapes) parsed.name = parsed.grapes.split(",")[0];
  delete parsed.found;
  return parsed;
}

async function runScan(source, rect = null) {
  const status = $("#scanStatus"), bar = $("#scanProgress");
  try { const t = await readQr(source); if (t && handleQr(t)) return; } catch {}
  status.textContent = "Lecture de l'étiquette (le premier scan télécharge le moteur OCR)…";
  let res;
  try {
    res = await readLabel(source, (p, s) => { bar.style.width = Math.round(p * 100) + "%"; status.textContent = `OCR : ${s}…`; }, { rect, scoreFn: labelScore });
  } catch (e) { status.textContent = "Échec de l'OCR : " + e.message; return; }
  $("#ocrText").textContent = res.text || "(rien lu)"; $("#ocrDetails").hidden = false;
  const parsed = parseReadings(res);
  bar.style.width = "100%";
  // 1) Résultat immédiat des dictionnaires…
  const token = (runScan.token = (runScan.token || 0) + 1);
  const show = (p, note) => {
    const got = [p.vintage && "millésime", p.appellation && "appellation", p.color && "couleur", p.grapes && "cépage", p.domaine && "producteur"].filter(Boolean);
    status.textContent = (got.length ? `Reconnu : ${got.join(", ")}. Vérifiez les champs avant d'enregistrer.` : "Étiquette difficile à lire : rapprochez-vous, évitez les reflets et remplissez le cadre avec l'étiquette, ou complétez la fiche à la main.") + (note ? " " + note : "");
    showScanResult(p, findMatches(p, res.text), res.thumb);
  };
  show(parsed);
  // 2) … puis affinage par le LLM (Qwen dans le navigateur par défaut), sans bloquer : on peut créer la fiche tout de suite.
  if (state.settings.llmProvider === "rules" || !(res.text.trim() || res.raw?.trim())) return;
  if (state.settings.llmProvider === "webllm" && !(await webgpuUsable())) { $("#scanLlm").textContent = "Qwen indisponible sur cet appareil (WebGPU absent) : lecture par dictionnaires uniquement."; return; }
  const llmBar = $("#scanLlmBar"), llmTxt = $("#scanLlm");
  llmBar.parentElement.hidden = false; llmBar.style.width = "0";
  llmTxt.textContent = `Affinage par ${llmLabel(state.settings)}…`;
  try {
    const { prompt, all } = llmInput(res);
    const j = await llmParseLabel(state.settings, prompt, parsed, { onProgress: (p, t) => { if (token !== runScan.token) return; llmBar.style.width = Math.round(p * 100) + "%"; llmTxt.textContent = t; } });
    if (token !== runScan.token || !scanDialog.open) return;
    show(mergeLlm(parsed, j, all), `(affiné par ${modelName(state.settings.webllmModel)})`);
    llmTxt.textContent = `✓ Affiné par ${llmLabel(state.settings)}.`;
  } catch (e) {
    if (token === runScan.token) llmTxt.textContent = `LLM indisponible, lecture par dictionnaires. (${e.message})`;
  }
  llmBar.parentElement.hidden = true;
}

// Ce qu'on donne au LLM : toutes les lectures (même les mots peu sûrs) et la mise en page de l'étiquette
// (taille et position de chaque ligne), car polices et dispositions changent d'une bouteille à l'autre.
function llmInput(res) {
  const reads = [res, ...(res.others || [])];
  const lines = new Map();
  for (const r of reads) for (const l of r.layout || []) {
    const k = l.text.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toUpperCase().replace(/[^A-Z0-9]/g, "");
    // Bruit des dessins (« Ig’ », « nm ») écarté : on garde les vrais mots, les années et les lignes sûres.
    if (k.length < 3 || !(/[A-Za-zÀ-ÿ]{4,}/.test(l.text) || /\d{2}/.test(l.text) || (l.conf >= 75 && k.length >= 3))) continue;
    const cur = lines.get(k);
    if (!cur || l.conf > cur.conf) lines.set(k, l);
  }
  const ls = [...lines.values()].sort((a, b) => a.y - b.y).slice(0, 45);
  const maxH = Math.max(0.001, ...ls.map((l) => l.h));
  const size = (h) => (h / maxH >= 0.66 ? "très gros" : h / maxH >= 0.4 ? "gros" : h / maxH >= 0.22 ? "moyen" : "petit");
  const pos = (y) => (y < 0.33 ? "haut" : y < 0.66 ? "milieu" : "bas");
  const layout = ls.map((l) => `- [${size(l.h)}, ${pos(l.y)}, confiance ${l.conf}] ${l.text}`).join("\n");
  const raws = reads.slice(0, 3).map((r, i) => `Lecture ${i + 1} (${r.variant}) :\n${(r.raw || r.text).replace(/\n{2,}/g, "\n").slice(0, 600)}`).join("\n\n");
  const all = reads.map((r) => `${r.text}\n${r.raw || ""}`).join("\n");
  return { prompt: `MISE EN PAGE (lignes de haut en bas, taille relative des lettres) :\n${layout || "(aucune)"}\n\nTEXTES BRUTS :\n${raws}`, all };
}

// Fusion : les dictionnaires donnent une base sûre ; le LLM peut la corriger (police inhabituelle, mot coupé,
// mauvaise ligne prise pour l'appellation…) seulement si sa proposition se retrouve dans ce qui a été lu.
function mergeLlm(rules, j, all = "") {
  const out = { ...rules };
  const str = (v) => (typeof v === "string" ? v.trim() : Array.isArray(v) ? v.join(", ") : v == null ? "" : String(v)).slice(0, 80);
  const ok = (v) => v && supportedBy(all, v);
  for (const k of ["domaine", "name"]) { const v = str(j[k]); if (v && (ok(v) || (!out[k] && k === "name"))) out[k] = v; }
  { const v = str(j.grapes); if (v && ok(v)) out.grapes = v; }
  { const v = str(j.region); if (v && !out.region) out.region = v; }
  if (str(j.appellation)) {
    const a = heuristicParseLabel(str(j.appellation)).appellation || str(j.appellation);
    if (!out.appellation || (a !== out.appellation && ok(a))) out.appellation = a;
  }
  const digits = all.toUpperCase().replace(/[OQD]/g, "0").replace(/[IL|]/g, "1");
  const v = Number(j.vintage); if (v >= 1900 && v <= year() && v !== out.vintage && digits.includes(String(v))) out.vintage = v; // jamais un millésime inventé
  const c = str(j.color).toLowerCase().replace("rosé", "rose");
  if (COLORS[c] && (!out.color || (c !== out.color && ok({ rose: "rosé" }[c] || c)))) out.color = c;
  const al = Number(String(j.alcohol ?? "").replace(",", ".")); if (!out.alcohol && al >= 5 && al <= 23 && digits.includes(String(Math.trunc(al)))) out.alcohol = String(al);
  for (const k of ["drinkFrom", "drinkTo"]) { const y = Number(j[k]); if (y >= 1900 && y <= 2200) out[k] = y; }
  if (!out.region && out.appellation) out.region = regionFor(out.appellation);
  if ((!out.name || out.name === out.appellation) && out.grapes) out.name = out.grapes.split(",")[0];
  return out;
}

function tokens(s) { return new Set(String(s || "").normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().split(/[^a-z0-9]+/).filter((t) => t.length > 2)); }
function findMatches(parsed, raw) {
  const t = tokens(raw + " " + Object.values(parsed).join(" "));
  return state.wines.map((w) => {
    const wt = tokens([w.name, w.domaine, w.appellation].join(" "));
    let inter = 0; for (const x of wt) if (t.has(x)) inter++;
    let score = wt.size ? inter / wt.size : 0;
    if (parsed.vintage && Number(parsed.vintage) === Number(w.vintage)) score += 0.35;
    else if (parsed.vintage && w.vintage) score -= 0.2;
    return { w, score };
  }).filter((m) => m.score > 0.35).sort((a, b) => b.score - a.score).slice(0, 3);
}

function showScanResult(parsed, matches, thumb) {
  const out = $("#scanResult");
  const fieldRow = (l, v) => `<div><span class="muted">${l}</span><b>${v ? esc(v) : `<span class="muted">inconnu</span>`}</b></div>`;
  const summary = `<div class="fields scan-fields">${fieldRow("Producteur", parsed.domaine)}${fieldRow("Appellation", parsed.appellation)}${fieldRow("Millésime", parsed.vintage)}${fieldRow("Couleur", COLORS[parsed.color]?.label)}${fieldRow("Cépage", parsed.grapes)}${fieldRow("Alcool", parsed.alcohol ? parsed.alcohol + " %" : "")}</div>`;
  const matchHtml = matches.map((m) => `<div class="match" data-id="${m.w.id}">
      <div><b>${esc(wineTitle(m.w))}</b> ${m.w.vintage || ""}<div class="muted small">${esc(m.w.appellation || "")} · ${m.w.quantity} en cave · correspondance ${Math.min(99, Math.round(m.score * 70))} %</div></div>
      <button class="btn ${scanMode === "out" ? "primary" : ""}" data-m="${scanMode === "out" ? "out" : "in"}">${scanMode === "out" ? "−1 sortir" : "+1 sur ce vin"}</button>
    </div>`).join("");
  if (scanMode === "out") {
    out.innerHTML = summary + (matches.length ? matchHtml : `<p class="muted">Aucune bouteille correspondante dans la cave. Recherchez-la à la main dans la liste.</p>`);
  } else {
    out.innerHTML = summary + (matches.length ? `<p class="muted small">Ce vin est peut-être déjà en cave :</p>${matchHtml}` : "") +
      `<div class="btn-row end"><button class="btn primary" id="scanNew">Créer une nouvelle fiche</button></div>`;
    $("#scanNew").onclick = () => { scanDialog.close(); openWineForm(null, { ...parsed, photo: thumb }); };
  }
  out.querySelectorAll("[data-m]").forEach((b) => b.onclick = () => {
    const id = b.closest("[data-id]").dataset.id;
    changeQty(id, b.dataset.m === "out" ? -1 : +1, b.dataset.m === "out" ? "Sortie (scan)" : "Entrée (scan)");
    scanDialog.close();
  });
}

// ------------------------------------------------------------------ garde
function renderGarde() {
  const wines = state.wines.filter((w) => w.quantity > 0 && w.vintage).map((w) => ({ w, win: gardeWindow(w), st: statusOf(w) }))
    .sort((a, b) => STATUS[a.st].rank - STATUS[b.st].rank || a.win.to - b.win.to);
  const el = $("#gardeChart");
  const counts = {};
  wines.forEach((x) => (counts[x.st] = (counts[x.st] || 0) + x.w.quantity));
  $("#gardeLegend").innerHTML = Object.entries(STATUS).filter(([k]) => counts[k]).map(([k, s]) => `<span class="tag ${s.cls}">${s.label} : ${counts[k]}</span>`).join("");
  if (!wines.length) { el.innerHTML = `<p class="muted">Aucun vin avec millésime.</p>`; return; }
  const y = year();
  const min = Math.min(y - 2, ...wines.map((x) => x.win.from));
  const max = Math.max(y + 5, ...wines.map((x) => x.win.to)) + 1;
  const pct = (v) => ((v - min) / (max - min)) * 100;
  const step = max - min > 40 ? 10 : 5;
  let axis = "";
  for (let t = Math.ceil(min / step) * step; t <= max; t += step) axis += `<span style="left:${pct(t)}%">${t}</span>`;
  el.innerHTML = `<div class="g-axis">${axis}</div>` + wines.map(({ w, win, st }) => `
    <div class="g-row" title="${esc(wineTitle(w))} ${w.vintage} : buvable ${win.from}–${win.to}, apogée ${win.peakFrom}–${win.peakTo}">
      <div class="g-name"><span class="tag ${STATUS[st].cls}">${w.quantity}</span> ${esc(wineTitle(w))} <span class="muted">${w.vintage}</span></div>
      <div class="g-track">
        <div class="g-win ${win.estimated ? "est" : ""}" style="left:${pct(win.from)}%;width:${pct(win.to + 1) - pct(win.from)}%"></div>
        <div class="g-peak" style="left:${pct(win.peakFrom)}%;width:${pct(win.peakTo + 1) - pct(win.peakFrom)}%"></div>
        <div class="g-now" style="left:${pct(y + (new Date().getMonth() / 12))}%"></div>
      </div>
    </div>`).join("");
}

// ------------------------------------------------------------------ accords
const EXAMPLES = ["Poisson sauce citron", "Huîtres", "Côte de bœuf", "Gigot d'agneau", "Poulet rôti", "Plateau de fromages", "Curry thaï", "Foie gras", "Tarte aux fruits", "Apéritif"];
$("#dishChips").innerHTML = EXAMPLES.map((d) => `<button class="chip" type="button">${d}</button>`).join("");
$("#dishChips").onclick = (e) => { if (e.target.matches(".chip")) { $("#dish").value = e.target.textContent; runPairing(); } };
$("#pairForm").onsubmit = (e) => { e.preventDefault(); runPairing(); };

async function runPairing() {
  const dish = $("#dish").value.trim();
  if (!dish) return;
  const out = $("#pairResults"), status = $("#pairStatus");
  const { matchedRules, results } = rulePairing(dish, state.wines, state.settings);
  results.forEach((r) => (r.statusLabel = STATUS[r.status].label));
  const pickHtml = (w, why, i, fromLlm) => {
    const st = statusOf(w);
    return `<div class="pick"><div class="rank">${i + 1}</div><div>
      <div><b>${esc(wineTitle(w))}</b> ${w.vintage || ""} ${fromLlm ? `<span class="llm-badge">LLM</span>` : ""}</div>
      <div class="muted small">${esc(w.appellation || COLORS[w.color].label)} · <span class="tag ${STATUS[st].cls}">${STATUS[st].label}</span> · ${w.quantity} en cave · servir ${temp(COLORS[w.color].service[0])}–${temp(COLORS[w.color].service[1])}${w.location ? " · 📍 " + esc(w.location) : ""}</div>
      <div class="why">${esc(why)}</div></div></div>`;
  };
  const ruleView = () => results.length
    ? results.slice(0, 3).map((r, i) => pickHtml(r.wine, r.reasons.join(" ; ") || "Bon équilibre général", i, false)).join("")
    : `<p class="muted">${matchedRules.length ? "Rien dans la cave ne correspond vraiment." : "Plat non reconnu par les règles intégrées."} ${state.settings.llmProvider === "rules" ? "Activez un LLM dans les réglages pour des suggestions plus fines." : ""}</p>`;

  out.innerHTML = ruleView();
  status.textContent = matchedRules.length ? `Règles : ${matchedRules.join(" · ")}` : "";
  if (state.settings.llmProvider === "rules") return;

  // Le LLM choisit parmi les meilleurs candidats (ou toute la cave si les règles ne trouvent rien).
  const candidates = results.length ? results : state.wines.filter((w) => w.quantity > 0).map((w) => ({ wine: w, statusLabel: STATUS[statusOf(w)].label }));
  status.textContent = `Le sommelier (${llmLabel(state.settings)}) réfléchit…`;
  try {
    const j = await llmPairing(state.settings, dish, candidates, { onProgress: (p, t) => (status.textContent = t) });
    if (!j.picks.length) throw new Error("aucune proposition valide");
    out.innerHTML = j.picks.map((p, i) => pickHtml(state.wines.find((w) => w.id === p.id), p.why, i, true)).join("") +
      (j.conseil ? `<div class="advice">🍷 ${esc(j.conseil)}</div>` : "");
    status.textContent = `Suggestions de ${llmLabel(state.settings)}, choisies dans votre cave.`;
  } catch (e) {
    status.textContent = `LLM indisponible (${e.message}) : suggestions par règles.`;
  }
}

$("#askForm").onsubmit = async (e) => {
  e.preventDefault();
  const q = $("#askQ").value.trim(); if (!q) return;
  const out = $("#askOut");
  if (state.settings.llmProvider === "rules") { out.textContent = "Activez un LLM dans Réglages › Petit LLM pour poser des questions libres."; return; }
  const summary = state.wines.filter((w) => w.quantity > 0).slice(0, 60)
    .map((w) => `${wineTitle(w)} ${w.vintage || ""} (${w.appellation || ""}, ${w.color}, ${w.quantity} bt, ${STATUS[statusOf(w)].label})`).join("; ");
  out.textContent = "…";
  try { out.textContent = (await llmAsk(state.settings, q, summary, { onProgress: (p, t) => (out.textContent = t) })).replace(/<think>[\s\S]*?<\/think>/g, "").trim(); }
  catch (err) { out.textContent = "Erreur : " + err.message; }
};

// ------------------------------------------------------------------ valeur et assurance
function renderValue() {
  const live = state.wines.filter((w) => w.quantity > 0);
  const m = 1 + (Number(state.settings.insuranceMargin) || 0) / 100;
  const n = live.reduce((a, w) => a + w.quantity, 0);
  const liters = live.reduce((a, w) => a + w.quantity * (Number(w.format) || 0.75), 0);
  const buy = live.reduce((a, w) => a + w.quantity * (Number(w.price) || 0), 0);
  const est = live.reduce((a, w) => a + w.quantity * unitValue(w), 0);
  const missing = live.filter((w) => !unitValue(w)).length;
  $("#kpis").innerHTML = [
    [vol(n, liters), "en cave"],
    [money(buy), "prix d'achat total"],
    [money(est), `valeur estimée${buy ? ` (${est >= buy ? "+" : ""}${Math.round((est / buy - 1) * 100)} %)` : ""}`],
    [money(est * m), `valeur à assurer (+${state.settings.insuranceMargin} %)`],
    [missing, "références sans prix"],
  ].map(([v, l]) => `<div class="kpi"><div class="v">${v}</div><div class="l">${l}</div></div>`).join("");

  // Regroupement : une clé (ou plusieurs, ex. cépages) par vin ; tri par valeur, ou par clé (millésimes).
  const group = (key, label = (k) => k, { byKey = false, limit = 12 } = {}) => {
    const g = {};
    live.forEach((w) => {
      const ks = [].concat(key(w) || "Autre");
      ks.forEach((k) => { g[k] = g[k] || { n: 0, v: 0 }; g[k].n += w.quantity; g[k].v += (w.quantity * unitValue(w)) / ks.length; });
    });
    const useN = Object.values(g).every((x) => !x.v);
    const max = Math.max(1, ...Object.values(g).map((x) => (useN ? x.n : x.v)));
    let rows = Object.entries(g).sort(byKey ? (a, b) => String(b[0]).localeCompare(String(a[0])) : (a, b) => b[1].v - a[1].v || b[1].n - a[1].n);
    const more = rows.length - limit;
    if (more > 0) rows = rows.slice(0, limit);
    return rows.map(([k, x]) =>
      `<div class="bar"><span title="${esc(label(k))}">${esc(label(k))}</span><div class="fill" style="width:${((useN ? x.n : x.v) / max) * 100}%"></div><span class="muted">${x.n} bt${x.v ? " · " + money(x.v) : ""}</span></div>`).join("") + (more > 0 ? `<p class="muted small">… et ${more} autre${more > 1 ? "s" : ""}</p>` : "") || `<p class="muted">—</p>`;
  };
  $("#byColor").innerHTML = group((w) => w.color, (k) => COLORS[k]?.label || k);
  $("#byRegion").innerHTML = group((w) => w.region);
  $("#byAppellation").innerHTML = group((w) => w.appellation);
  $("#byVintage").innerHTML = group((w) => (w.vintage ? String(w.vintage) : "Sans millésime"), undefined, { byKey: true, limit: 20 });
  $("#byGrape").innerHTML = group((w) => { const g = String(w.grapes || "").split(/[,/;]| et /).map((x) => x.trim().replace(/^\w/, (c) => c.toUpperCase())).filter(Boolean); return g.length ? g : "Non renseigné"; });
  $("#byFormat").innerHTML = group((w) => String(Number(w.format) || 0.75), (k) => formatLabel(k));
  $("#byStatus").innerHTML = group((w) => statusOf(w), (k) => STATUS[k]?.label || k);
  $("#byCellarCard").hidden = !cellarsAll().length;
  $("#byCellar").innerHTML = group((w) => w.cellar || "(sans cave)");
  renderTimeline();
  renderDrinks();
  renderMap(live);

  const rows = live.slice().sort((a, b) => wineTitle(a).localeCompare(wineTitle(b), "fr"));
  $("#invTable").innerHTML = `<thead><tr><th>Vin</th><th>Millésime</th><th>Appellation</th><th>Emplacement</th><th class="num">Qté</th><th class="num">Achat unit.</th><th class="num">Valeur unit.</th><th class="num">Valeur assurée</th></tr></thead>
    <tbody>${rows.map((w) => `<tr><td>${esc(wineTitle(w))}</td><td>${w.vintage || ""}</td><td>${esc(w.appellation || "")}</td><td>${esc(w.location || "")}</td><td class="num">${w.quantity}</td><td class="num">${w.price ? money(w.price) : "—"}</td><td class="num">${unitValue(w) ? money(unitValue(w)) : "—"}</td><td class="num">${money(w.quantity * unitValue(w) * m)}</td></tr>`).join("")}</tbody>
    <tfoot><tr><td colspan="4">Total au ${new Date().toLocaleDateString("fr-FR")}</td><td class="num">${n}</td><td class="num">${money(buy)}</td><td class="num">${money(est)}</td><td class="num">${money(est * m)}</td></tr></tfoot>`;
}
$("#btnPrint").onclick = () => window.print();
$("#btnCsv").onclick = () => {
  const m = 1 + (Number(state.settings.insuranceMargin) || 0) / 100;
  const head = ["Domaine", "Cuvée", "Millésime", "Appellation", "Région", "Couleur", "Format (L)", "Emplacement", "Quantité", "Prix achat unitaire", "Valeur unitaire", "Valeur totale", "Valeur assurée", "Boire de", "Boire avant"];
  const lines = state.wines.filter((w) => w.quantity > 0).map((w) => {
    const win = gardeWindow(w);
    return [w.domaine, w.name, w.vintage, w.appellation, w.region, COLORS[w.color]?.label, w.format, w.location, w.quantity, w.price, unitValue(w), (w.quantity * unitValue(w)).toFixed(2), (w.quantity * unitValue(w) * m).toFixed(2), win?.from, win?.to];
  });
  const csv = [head, ...lines].map((r) => r.map((c) => `"${String(c ?? "").replace(/"/g, '""')}"`).join(";")).join("\n");
  download(new Blob(["﻿" + csv], { type: "text/csv" }), `inventaire-cave-${new Date().toISOString().slice(0, 10)}.csv`);
};
function download(blob, name) {
  const a = document.createElement("a"); a.href = URL.createObjectURL(blob); a.download = name; a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}

// ------------------------------------------------------------------ historique
const histRow = (h) => `<div class="h-item"><span class="d">${new Date(h.at).toLocaleString("fr-FR", { dateStyle: "short", timeStyle: "short" })}</span>
    <span class="${h.delta > 0 ? "h-in" : "h-out"}">${h.delta > 0 ? "+" : ""}${h.delta}</span><span>${esc(h.label)}</span><span class="muted">${esc(h.reason)}</span></div>`;
function renderHistory() {
  const el = $("#historyList");
  if (!state.history.length) { el.innerHTML = `<p class="muted">Aucun mouvement pour l'instant.</p>`; return; }
  const q = $("#histQ").value.trim().toLowerCase(), t = $("#histType").value;
  const list = state.history.filter((h) => (!t || (t === "in" ? h.delta > 0 : h.delta < 0)) && (!q || `${h.label} ${h.reason}`.toLowerCase().includes(q)));
  el.innerHTML = list.slice(0, 300).map(histRow).join("") || `<p class="muted">Aucun mouvement ne correspond.</p>`;
}
["#histQ", "#histType"].forEach((s) => $(s).addEventListener("input", renderHistory));

// ------------------------------------------------------------------ réglages
const SETTING_INPUTS = {
  setName: "cellarName", setTheme: "theme", setAccent: "accent", setDensity: "density", setThumbs: "thumbs",
  setCurrency: "currency", setTemp: "tempUnit", setVolume: "volume", setSoon: "soonYears", setMargin: "insuranceMargin",
  setLlm: "llmProvider", setWebllmModel: "webllmModel", setOllamaUrl: "ollamaUrl", setOllamaModel: "ollamaModel",
  setOpenaiUrl: "openaiUrl", setOpenaiModel: "openaiModel", setOpenaiKey: "openaiKey",
};
function refreshSettingInputs() {
  for (const [id, key] of Object.entries(SETTING_INPUTS)) {
    const el = $("#" + id);
    if (el.type === "checkbox") el.checked = !!state.settings[key]; else el.value = state.settings[key];
  }
}
function bindSettings() {
  $("#setWebllmModel").innerHTML = WEBLLM_MODELS.map((m) => `<option value="${m.id}">${m.label}</option>`).join("");
  refreshSettingInputs();
  for (const [id, key] of Object.entries(SETTING_INPUTS)) {
    const el = $("#" + id);
    el.addEventListener("change", () => {
      state.settings[key] = el.type === "checkbox" ? el.checked : el.type === "number" ? Number(el.value) : el.value;
      applySettings();
      commit();
    });
  }
}
function applySettings() {
  const s = state.settings;
  const theme = s.theme === "auto" ? (matchMedia("(prefers-color-scheme: light)").matches ? "champagne" : "bordeaux") : s.theme;
  document.documentElement.dataset.theme = theme;
  document.documentElement.style.setProperty("--accent", s.accent);
  $$("[data-llm]").forEach((el) => (el.hidden = el.dataset.llm !== s.llmProvider));
  if (s.llmProvider === "webllm") llmStatusText();
}
async function llmStatusText() {
  const s = state.settings, el = $("#llmProgressText");
  if (!(await webgpuUsable())) { el.textContent = "⚠ WebGPU indisponible ici : les scans utilisent les dictionnaires seuls. Sur iPhone il faut iOS 26 ou plus récent ; sur ordinateur, Chrome, Edge ou Safari récents."; return; }
  const m = await resolveModel(s.webllmModel);
  if (webllmReady(s.webllmModel)) { el.textContent = `${modelName(m)} chargé ✓ (${m.includes("q4f32") ? "variante f32" : "q4f16"})`; return; }
  el.textContent = (await webllmCached(s.webllmModel)) ? `${modelName(m)} déjà téléchargé : il se charge au premier scan, même hors ligne.` : `${modelName(m)} sera téléchargé automatiquement au premier scan (une seule fois, puis gardé en cache). Vous pouvez aussi le télécharger maintenant, de préférence en Wi-Fi.`;
}
$("#btnLoadLlm").onclick = async () => {
  const bar = $("#llmProgress"), txt = $("#llmProgressText");
  try {
    await loadWebLLM(state.settings.webllmModel, (p, t) => { bar.style.width = Math.round(p * 100) + "%"; txt.textContent = t; });
    bar.style.width = "100%"; txt.textContent = "Modèle chargé ✓";
  } catch (e) { txt.textContent = "Erreur : " + e.message; }
};
$("#btnTestLlm").onclick = async () => {
  const out = $("#llmTestOut");
  if (state.settings.llmProvider === "rules") { out.textContent = "Mode règles : rien à tester."; return; }
  out.textContent = "Test en cours…";
  try {
    const r = await llmAsk(state.settings, "Donne en une phrase un vin pour un poisson sauce citron.", "(test)", { onProgress: (p, t) => (out.textContent = t) });
    out.textContent = "✓ " + r.replace(/<think>[\s\S]*?<\/think>/g, "").trim();
  } catch (e) { out.textContent = "✗ " + e.message; }
};

// Fichier cave (File System Access API) + import / export
function fileStateText() {
  $("#fileState").textContent = fileHandle ? `Fichier lié : ${fileHandle.name} (réécrit à chaque modification).` :
    ("showSaveFilePicker" in window ? "Aucun fichier lié." : "Ce navigateur ne permet pas l'écriture directe : utilisez Télécharger / Ouvrir.");
}
$("#btnLinkFile").onclick = async () => {
  if (!("showSaveFilePicker" in window)) return toast("Non supporté par ce navigateur (essayez Chrome ou Edge)");
  try {
    fileHandle = await window.showSaveFilePicker({ suggestedName: "cave.json", types: [{ description: "Fichier cave", accept: { "application/json": [".json"] } }] });
    await writeFile(); fileStateText(); toast("Fichier cave lié");
  } catch {}
};
$("#btnOpenFile").onclick = async () => {
  if ("showOpenFilePicker" in window) {
    try {
      const [h] = await window.showOpenFilePicker({ types: [{ description: "Fichier cave", accept: { "application/json": [".json"] } }] });
      importJson(await (await h.getFile()).text());
      fileHandle = h; fileStateText();
    } catch {}
  } else $("#importInput").click();
};
$("#importInput").onchange = async (e) => { const f = e.target.files[0]; if (f) importJson(await f.text()); };
function importJson(txt) {
  try {
    const j = JSON.parse(txt);
    if (!Array.isArray(j.wines)) throw new Error("format inconnu");
    state.wines = j.wines; state.lists = j.lists || []; state.history = j.history || [];
    state.settings = { ...state.settings, ...(j.settings || {}), openaiKey: state.settings.openaiKey };
    refreshSettingInputs(); applySettings(); commit(); toast(`${j.wines.length} références importées`);
  } catch (e) { toast("Import impossible : " + e.message); }
}
$("#btnExport").onclick = () => download(new Blob([JSON.stringify(exportPayload(), null, 2)], { type: "application/json" }), "cave.json");
$("#btnReset").onclick = () => {
  const backup = JSON.stringify(state);
  state.wines = []; state.lists = []; state.history = []; commit();
  toast("Cave effacée", { label: "Annuler", fn: () => { const d = state.deleted; state = JSON.parse(backup); state.deleted = d; commit(); } });
};

// ------------------------------------------------------------------ synchronisation entre appareils (Gist GitHub)
let sync = loadSyncCfg();
let syncRun = null, syncAgain = false, syncTimer = null;
const syncReady = () => !!(sync.token && sync.gistId);
const syncPayload = () => ({ app: "cuvo", version: 2, updatedAt: state.updatedAt, wines: state.wines, lists: state.lists, history: state.history, deleted: state.deleted, settings: sharedSettings(), settingsUpdatedAt: state.settingsUpdatedAt });

function scheduleSync(delay = 1500) {
  if (!syncReady()) return;
  setSyncState("dirty");
  clearTimeout(syncTimer);
  syncTimer = setTimeout(() => syncNow(), delay);
}
function applyMerged(m) {
  state.wines = m.wines; state.lists = m.lists || state.lists; state.history = m.history; state.deleted = m.deleted;
  if (m.settingsUpdatedAt !== state.settingsUpdatedAt) {
    for (const k of SYNCED_SETTINGS) if (m.settings[k] !== undefined) state.settings[k] = m.settings[k];
    state.settingsUpdatedAt = m.settingsUpdatedAt;
  }
  localStorage.setItem(LS_KEY, JSON.stringify(state));
  snapshot();
  channel?.postMessage("updated");
  refreshSettingInputs(); applySettings(); render();
}
async function syncNow({ manual = false } = {}) {
  sync = loadSyncCfg();
  if (!syncReady()) return syncUi();
  if (syncRun) { syncAgain = true; return syncRun; }
  if (!navigator.onLine) { setSyncState("off", "Hors ligne : les modifications seront envoyées à la reconnexion"); return; }
  clearTimeout(syncTimer);
  setSyncState("busy");
  syncRun = (async () => {
    try {
      const remote = await pullGist(sync);
      const local = syncPayload();
      const merged = mergeData(local, remote);
      if (!sameData(merged, local)) applyMerged(merged);
      if (!remote || sync.legacyFile || !sameData(merged, remote)) await pushGist(sync, syncPayload());
      sync.lastSyncAt = new Date().toISOString(); saveSyncCfg(sync);
      setSyncState("ok");
      if (manual) toast("Cave synchronisée");
    } catch (e) {
      setSyncState("err", "Synchro : " + e.message);
      if (manual) toast("Synchro impossible : " + e.message);
    }
  })();
  try { await syncRun; } finally {
    syncRun = null;
    if (syncAgain) { syncAgain = false; scheduleSync(300); }
    syncUi();
  }
}
function setSyncState(s, msg) {
  const el = $("#syncState");
  el.hidden = !syncReady();
  el.className = "sync-state " + s;
  const labels = { ok: "Synchronisé", dirty: "Modifications à envoyer…", busy: "Synchronisation…", off: "Hors ligne", err: "Erreur de synchro" };
  el.title = msg || labels[s] + (sync.lastSyncAt ? ` (dernière synchro ${new Date(sync.lastSyncAt).toLocaleString("fr-FR", { dateStyle: "short", timeStyle: "short" })})` : "");
  el.dataset.msg = el.title;
  const st = $("#syncStatus");
  if (st && syncReady()) st.textContent = el.title;
}
function syncUi() {
  const on = syncReady();
  $("#syncSetup").hidden = on; $("#syncOn").hidden = !on;
  $("#syncState").hidden = !on;
  if (on) { $("#syncGistLink").href = `https://gist.github.com/${sync.gistId}`; $("#syncCodeOut").value = encodeLinkCode(sync); }
  if (on && !$("#syncStatus").textContent) $("#syncStatus").textContent = $("#syncState").dataset.msg || "";
  if (!on) $("#syncStatus").textContent = "";
}
async function connectSync(token, gistId) {
  token = token.trim(); gistId = gistId.trim().replace(/^.*\//, ""); // accepte aussi l'URL complète du Gist
  if (!token) return toast("Collez d'abord votre jeton GitHub");
  const btn = $("#btnSyncConnect"); btn.disabled = true;
  try {
    if (!gistId) {
      $("#syncSetupMsg").textContent = "Recherche d'une cave déjà synchronisée sur ce compte…";
      gistId = await findGist(token);
      if (!gistId) { $("#syncSetupMsg").textContent = "Création du Gist secret…"; gistId = await createGist(token, syncPayload()); }
    } else {
      await pullGist({ token, gistId }); // vérifie l'accès avant d'enregistrer
    }
    sync = { token, gistId, lastSyncAt: null }; saveSyncCfg(sync);
    $("#syncSetupMsg").textContent = ""; $("#syncToken").value = ""; $("#syncGist").value = ""; $("#syncCode").value = "";
    syncUi();
    await syncNow({ manual: true });
  } catch (e) {
    $("#syncSetupMsg").textContent = "✗ " + e.message;
  }
  btn.disabled = false;
}
$("#btnSyncConnect").onclick = () => connectSync($("#syncToken").value, $("#syncGist").value);
$("#syncCode").addEventListener("input", (e) => {
  const v = e.target.value.trim(); if (!v) return;
  try { const c = decodeLinkCode(v); connectSync(c.token, c.gistId); }
  catch (err) { $("#syncSetupMsg").textContent = "✗ " + err.message; }
});
$("#btnSyncNow").onclick = () => syncNow({ manual: true });
$("#syncState").onclick = () => syncNow({ manual: true });
$("#btnSyncCopy").onclick = async () => {
  const code = $("#syncCodeOut").value;
  try { await navigator.clipboard.writeText(code); toast("Code copié : collez-le sur l'autre appareil"); }
  catch { $("#syncCodeOut").select(); toast("Sélectionnez et copiez le code à la main"); }
};
$("#syncCodeOut").addEventListener("focus", (e) => e.target.select());
$("#btnSyncOff").onclick = () => {
  clearSyncCfg(); sync = loadSyncCfg(); syncUi();
  toast("Synchro désactivée sur cet appareil (la cave locale est conservée)");
};

// ------------------------------------------------------------------ graphiques (évolution, consommation, carte)
function lineChart(points, fmtV) {
  if (points.length < 2) return `<p class="muted small">L'historique est encore trop court : la courbe apparaîtra au fil des mois.</p>`;
  const W = 600, H = 180, P = 28;
  const maxN = Math.max(1, ...points.map((p) => p.n)), maxV = Math.max(1, ...points.map((p) => p.v));
  const x = (i) => P + (i * (W - 2 * P)) / (points.length - 1);
  const yN = (n) => H - P - (n / maxN) * (H - 2 * P), yV = (v) => H - P - (v / maxV) * (H - 2 * P);
  const line = (f) => points.map((p, i) => `${i ? "L" : "M"}${x(i).toFixed(1)},${f(p).toFixed(1)}`).join("");
  const step = Math.ceil(points.length / 8);
  const labels = points.map((p, i) => (i % step === 0 || i === points.length - 1 ? `<text x="${x(i).toFixed(1)}" y="${H - 6}" text-anchor="middle">${esc(p.label)}</text>` : "")).join("");
  const last = points[points.length - 1];
  return `<svg viewBox="0 0 ${W} ${H}" class="chart" role="img" aria-label="Évolution de la cave">
    <path d="${line((p) => yV(p.v))}" class="l-value"/><path d="${line((p) => yN(p.n))}" class="l-count"/>${labels}
    <text x="${W - P}" y="14" text-anchor="end" class="l-value-t">${fmtV(last.v)}</text><text x="${P}" y="14" class="l-count-t">${last.n} bt</text></svg>
    <div class="legend small"><span><i class="sw sw-count"></i>Bouteilles</span><span><i class="sw sw-value"></i>Valeur</span></div>`;
}
function renderTimeline() { $("#timeline").innerHTML = lineChart(timeline(state.wines, state.history, unitValue), money); }
function renderDrinks() {
  const c = consumption(state.history);
  const data = monthlyDrinks(state.history);
  const max = Math.max(1, ...data.map((d) => d.n));
  $("#drinkSummary").textContent = c.drunk ? `${c.drunk} bouteille${c.drunk > 1 ? "s" : ""} bue${c.drunk > 1 ? "s" : ""} sur ${Math.round(c.months)} mois, soit ${c.perMonth.toLocaleString("fr-FR", { maximumFractionDigits: 1 })} par mois.` : "Aucune sortie enregistrée sur les 12 derniers mois.";
  $("#drinkChart").innerHTML = `<div class="vbars">${data.map((d) => `<div class="vbar" title="${d.label} : ${d.n}"><div style="height:${(d.n / max) * 100}%"></div><span>${d.label}</span></div>`).join("")}</div>`;
}
function renderMap(live) {
  const g = {};
  live.forEach((w) => { const r = w.region || "Autre"; g[r] = g[r] || { n: 0 }; g[r].n += w.quantity; });
  $("#map").innerHTML = mapSvg(g);
  const others = Object.entries(g).filter(([r]) => !REGIONS[r]?.ll).sort((a, b) => b[1].n - a[1].n);
  $("#mapOther").innerHTML = others.length ? `<p class="muted small">Hors carte :</p>` + others.map(([r, x]) => `<button class="chip" data-region="${esc(r)}">${esc(r)} · ${x.n}</button>`).join("") : "";
}
const goRegion = (r) => { if (!r || r === "Autre") return; $("#fRegion").value = r; showView("cave"); };
$("#map").addEventListener("click", (e) => goRegion(e.target.closest("[data-region]")?.dataset.region));
$("#mapOther").addEventListener("click", (e) => goRegion(e.target.closest("[data-region]")?.dataset.region));

// ------------------------------------------------------------------ fiche détaillée
let detailId = null;
function openDetail(id) {
  if (!state.wines.some((w) => w.id === id)) return toast("Ce vin n'est plus dans la cave");
  detailId = id;
  renderDetail();
  if (!$("#detailDialog").open) $("#detailDialog").showModal();
}
$("#detailDialog").addEventListener("close", () => { detailId = null; if (location.hash.startsWith("#vin=")) history.replaceState(null, "", location.pathname + location.search); });
function renderDetail() {
  const w = state.wines.find((x) => x.id === detailId);
  if (!w) { $("#detailDialog").close(); return; }
  const c = COLORS[w.color] || COLORS.rouge, st = statusOf(w), win = gardeWindow(w), y = year();
  $("#dTitle").innerHTML = `<span class="dot" style="background:${c.dot}"></span> ${esc(wineTitle(w))} ${w.vintage || ""}`;
  const field = (label, v) => (v !== "" && v != null ? `<div><span class="muted">${label}</span><b>${v}</b></div>` : "");
  const phases = win ? (() => {
    const span = win.to - win.from + 1 || 1, pc = (v) => Math.max(0, Math.min(100, ((v - win.from) / span) * 100));
    return `<div class="phases" title="Jeunesse, maturité, apogée, déclin">
      <div class="ph ph-young" style="width:${pc(win.peakFrom)}%"><span>Maturité</span></div><div class="ph ph-peak" style="width:${pc(win.peakTo + 1) - pc(win.peakFrom)}%"><span>Apogée</span></div><div class="ph ph-late" style="width:${100 - pc(win.peakTo + 1)}%"><span>Déclin</span></div>
      ${y >= win.from && y <= win.to ? `<div class="ph-now" style="left:${pc(y + new Date().getMonth() / 12)}%"></div>` : ""}</div>
      <div class="muted small">${y < win.from ? `Jeunesse : à attendre jusqu'en ${win.from}` : y > win.to ? "Au-delà de la fenêtre estimée : à goûter sans tarder" : `Buvable ${win.from}–${win.to}, apogée ${win.peakFrom}–${win.peakTo}`}${win.estimated ? " (estimation)" : ""}.</div>`;
  })() : "";
  const ts = tastingsOf(w).slice().sort((a, b) => (b.date || b.at).localeCompare(a.date || a.at));
  const moves = state.history.filter((h) => h.wineId === w.id).slice(0, 30);
  const lists = state.lists.filter((x) => x.wineId === w.id && !x.done);
  const priceQuery = encodeURIComponent([w.domaine, w.name !== w.domaine ? w.name : "", w.vintage, "prix"].filter(Boolean).join(" "));
  $("#dBody").innerHTML = `
    <div class="detail-top">
      ${w.photo ? `<img class="detail-photo" src="${w.photo}" alt="">` : ""}
      <div class="detail-main">
        <div class="tags"><span class="tag ${STATUS[st].cls}">${STATUS[st].label}</span>${w.favorite ? `<span class="tag fav-tag">★ Favori</span>` : ""}${ratingOf(w) ? `<span class="tag stars-tag">${starStr(ratingOf(w))} (${ratingOf(w).toLocaleString("fr-FR", { maximumFractionDigits: 1 })})</span>` : ""}${tagsOf(w).map((t) => `<span class="tag tag-user">#${esc(t)}</span>`).join("")}</div>
        ${phases}
        <div class="qty big-qty"><button class="btn sm" data-d="dec">−</button><b>${w.quantity || 0}</b><button class="btn sm" data-d="inc">+</button><span class="muted small">en cave · servir ${temp(c.service[0])}–${temp(c.service[1])}</span></div>
      </div>
    </div>
    <div class="fields">
      ${field("Domaine", esc(w.domaine))}${field("Cuvée", w.name !== w.domaine ? esc(w.name) : "")}${field("Appellation", esc(w.appellation))}${field("Région", esc([w.region, w.country].filter(Boolean).join(", ")))}
      ${field("Couleur", c.label)}${field("Cépages", esc(w.grapes))}${field("Alcool", w.alcohol ? esc(w.alcohol) + " %" : "")}${field("Format", formatLabel(w.format))}
      ${field("Cave", esc(w.cellar))}${field("Emplacement", esc(w.location))}${field("Rangement", slotsOf(w).map((s) => esc(slotLabel(s))).join("<br>"))}
      ${field("Prix d'achat", w.price ? money(w.price) : "")}${field("Valeur", w.value ? money(w.value) : "")}${field("Acheté le", w.purchasedAt ? new Date(w.purchasedAt).toLocaleDateString("fr-FR") : "")}${field("Chez", esc(w.supplier))}${field("Facture", esc(w.invoiceRef))}${field("Critiques", esc(w.critics))}
    </div>
    ${w.notes ? `<div class="advice">${esc(w.notes)}</div>` : ""}
    <div class="btn-row">
      <button class="btn primary" data-d="taste">✍ Noter une dégustation</button>
      <button class="btn" data-d="edit">✎ Modifier</button>
      <button class="btn" data-d="fav">${w.favorite ? "☆ Retirer des favoris" : "★ Favori"}</button>
      <button class="btn" data-d="plan">🗄 Plan</button>
      <button class="btn" data-d="qr">🏷 QR</button>
      <button class="btn" data-d="pair">🍽 Accords</button>
      <button class="btn" data-d="share">↗ Partager</button>
      <a class="btn ghost" href="https://www.google.com/search?q=${priceQuery}" target="_blank" rel="noopener">🔎 Prix en ligne</a>
    </div>
    <div class="btn-row"><span class="muted small">Ajouter à une liste :</span>${Object.entries(LIST_KINDS).map(([k, l]) => `<button class="btn sm ghost" data-list="${k}">${l}</button>`).join("")}${lists.length ? `<span class="muted small">Déjà dans : ${lists.map((x) => listName(x.list)).join(", ")}</span>` : ""}</div>
    <h3>Dégustations</h3>
    ${ts.length ? ts.map((t) => `<div class="tasting"><div class="row-between"><b>${starStr(t.rating)}</b><span class="muted small">${new Date(t.date || t.at).toLocaleDateString("fr-FR")}${t.occasion ? " · " + esc(t.occasion) : ""} <button class="icon-btn" data-tdel="${t.id}" title="Supprimer">🗑</button></span></div>${t.note ? `<div>${esc(t.note)}</div>` : ""}</div>`).join("") : `<p class="muted small">Pas encore de dégustation notée.</p>`}
    <h3>Mouvements</h3>
    ${moves.length ? moves.map(histRow).join("") : `<p class="muted small">Aucun mouvement.</p>`}`;
}
$("#dBody").addEventListener("click", (e) => {
  const w = state.wines.find((x) => x.id === detailId); if (!w) return;
  const b = e.target.closest("[data-d],[data-list],[data-tdel]"); if (!b) return;
  const d = b.dataset.d;
  if (d === "inc") changeQty(w.id, +1);
  if (d === "dec") changeQty(w.id, -1);
  if (d === "taste") openTasting(w.id);
  if (d === "edit") { $("#detailDialog").close(); openWineForm(w); }
  if (d === "fav") { w.favorite = !w.favorite; commit(); }
  if (d === "plan") { $("#detailDialog").close(); $("#planFind").value = ""; planHighlight = w.id; if (w.cellar) $("#planCellar").value = w.cellar; showView("plan"); }
  if (d === "qr") printQr([w]);
  if (d === "pair") { $("#detailDialog").close(); showView("accords"); $("#pairResults").innerHTML = `<div class="advice">${esc(wineTitle(w))} (${COLORS[w.color]?.label}) : ${esc(dishesFor(w))}</div>`; }
  if (d === "share") shareText(`${wineTitle(w)} ${w.vintage || ""}`.trim(), wineShareText(w));
  if (b.dataset.list) { addListItem(b.dataset.list, `${wineTitle(w)} ${w.vintage || ""}`.trim(), w.id); toast(`Ajouté à « ${listName(b.dataset.list)} »`); }
  if (b.dataset.tdel) {
    const t = (w.tastings || []).find((x) => x.id === b.dataset.tdel);
    if (t) { t.deleted = true; t.note = ""; commit(); toast("Dégustation supprimée", { label: "Annuler", fn: () => { t.deleted = false; commit(); } }); }
  }
});
function wineShareText(w) {
  const lines = [`🍷 ${wineTitle(w)} ${w.vintage || ""}`.trim(), [w.appellation, w.region].filter(Boolean).join(", ")];
  const t = tastingsOf(w).slice(-1)[0];
  if (t) lines.push(`${starStr(t.rating)} ${t.note || ""}`.trim());
  return lines.filter(Boolean).join("\n");
}
async function shareText(title, text) {
  try {
    if (navigator.share) { await navigator.share({ title, text }); return; }
  } catch (e) { if (e.name === "AbortError") return; }
  try { await navigator.clipboard.writeText(text); toast("Copié dans le presse-papiers"); }
  catch { download(new Blob([text], { type: "text/plain" }), "cave.txt"); }
}

// ------------------------------------------------------------------ dégustations
let tasteWine = null, tasteRating = 0;
function openTasting(id) {
  tasteWine = state.wines.find((w) => w.id === id); if (!tasteWine) return;
  const f = $("#tasteForm"); f.reset();
  f.date.value = new Date().toISOString().slice(0, 10);
  $("#tasteTitle").textContent = `Dégustation : ${wineTitle(tasteWine)} ${tasteWine.vintage || ""}`;
  setStars(0);
  $("#tasteDialog").showModal();
}
function setStars(r) {
  tasteRating = r;
  $("#tasteStars").innerHTML = [1, 2, 3, 4, 5].map((i) => `<button type="button" role="radio" aria-checked="${i === r}" aria-label="${i} sur 5" class="${i <= r ? "on" : ""}" data-r="${i}">★</button>`).join("");
}
$("#tasteStars").addEventListener("click", (e) => { const b = e.target.closest("[data-r]"); if (b) setStars(Number(b.dataset.r) === tasteRating ? 0 : Number(b.dataset.r)); });
$("#tasteForm").addEventListener("submit", () => {
  const f = $("#tasteForm"), w = state.wines.find((x) => x.id === tasteWine?.id); if (!w) return;
  w.tastings = [...(w.tastings || []), { id: uid(), at: new Date().toISOString(), date: f.date.value, rating: tasteRating, note: f.note.value.trim(), occasion: f.occasion.value.trim() }];
  commit(); toast("Dégustation enregistrée");
});

// ------------------------------------------------------------------ plan de cave (casiers)
let planHighlight = null, moving = null;
const planCellars = () => { const c = cellarsAll(); return c.length ? c : [""]; };
function renderPlan() {
  const sel = $("#planCellar"), cur = sel.value;
  const cs = planCellars();
  sel.innerHTML = cs.map((c) => `<option value="${esc(c)}">${esc(c || state.settings.cellarName)}</option>`).join("");
  sel.value = cs.includes(cur) ? cur : cs[0];
  sel.hidden = cs.length < 2;
  const cellar = sel.value;
  const racks = (state.settings.racks || []).filter((r) => (r.cellar || "") === cellar || (!cellars().includes(r.cellar || "") && cellar === cs[0]));
  const occ = new Map();
  for (const w of state.wines) for (const s of slotsOf(w)) occ.set(s, w);
  const q = $("#planFind").value.trim().toLowerCase();
  const hit = (w) => (planHighlight ? w.id === planHighlight : q && [wineTitle(w), w.vintage, w.appellation].join(" ").toLowerCase().includes(q));
  $("#planMsg").hidden = !moving;
  if (moving) $("#planMsg").innerHTML = `Déplacement de <b>${esc(wineTitle(moving.wine))}</b> : touchez une case vide. <button class="btn sm ghost" id="cancelMove">Annuler</button>`;
  const unplaced = state.wines.filter((w) => (!w.cellar || w.cellar === cellar || !cellar) && (w.quantity || 0) > slotsOf(w).length);
  const nUn = unplaced.reduce((a, w) => a + w.quantity - slotsOf(w).length, 0);
  $("#planUnplaced").textContent = racks.length ? (nUn ? `${nUn} bouteille${nUn > 1 ? "s" : ""} de cette cave ne ${nUn > 1 ? "sont" : "est"} pas encore rangée${nUn > 1 ? "s" : ""} dans le plan.` : "Toutes les bouteilles de cette cave sont rangées.") : "";
  $("#racks").innerHTML = racks.length ? racks.map((r) => {
    let cells = "";
    for (let i = 0; i < r.rows; i++) for (let j = 0; j < r.cols; j++) {
      const key = `${r.id}:${i}:${j}`, w = occ.get(key);
      const col = w ? (COLORS[w.color] || COLORS.rouge).dot : "";
      cells += w ? `<button class="cell full ${hit(w) ? "hit" : ""}" data-slot="${key}" style="--c:${col}" title="${esc(wineTitle(w))} ${w.vintage || ""}"><span>${w.vintage ? String(w.vintage).slice(-2) : "•"}</span></button>`
        : `<button class="cell" data-slot="${key}" title="R${i + 1} C${j + 1} : libre"></button>`;
    }
    const used = [...occ.keys()].filter((k) => k.startsWith(r.id + ":")).length;
    return `<div class="card rack"><div class="row-between"><h3>${esc(r.name)}</h3><span class="muted small">${used}/${r.rows * r.cols} <button class="icon-btn" data-rack="${r.id}" title="Modifier le casier">✎</button></span></div>
      <div class="grid-rack" style="grid-template-columns:repeat(${r.cols}, minmax(16px, 34px))">${cells}</div></div>`;
  }).join("") : `<div class="card empty-state"><p>Aucun casier pour cette cave. Créez-en un pour voir où se trouve chaque bouteille.</p><button class="btn primary" id="firstRack">＋ Créer un casier</button></div>`;
}
const cellars = () => cellarsAll();
$("#planCellar").onchange = () => { planHighlight = null; renderPlan(); };
$("#planFind").oninput = () => { planHighlight = null; renderPlan(); };
$("#view-plan").addEventListener("click", (e) => {
  if (e.target.closest("#cancelMove")) { moving = null; renderPlan(); return; }
  if (e.target.closest("#firstRack")) { openRack(); return; }
  const rk = e.target.closest("[data-rack]"); if (rk) { openRack(rk.dataset.rack); return; }
  const cell = e.target.closest("[data-slot]"); if (!cell) return;
  const slot = cell.dataset.slot;
  const owner = state.wines.find((w) => slotsOf(w).includes(slot));
  if (moving) {
    if (owner) return toast("Case occupée : choisissez une case libre");
    const w = state.wines.find((x) => x.id === moving.wine.id);
    if (w) { w.slots = slotsOf(w).filter((s) => s !== moving.from).concat(slot); commit(); }
    moving = null; renderPlan(); return;
  }
  openCell(slot, owner);
});
function openCell(slot, owner) {
  $("#cellTitle").textContent = slotLabel(slot);
  if (owner) {
    $("#cellBody").innerHTML = `<p><b>${esc(wineTitle(owner))}</b> ${owner.vintage || ""}<br><span class="muted small">${esc(owner.appellation || "")} · ${owner.quantity} en cave · ${STATUS[statusOf(owner)].label}</span></p>
      <div class="btn-row"><button class="btn primary" data-c="drink">Sortir cette bouteille</button><button class="btn" data-c="move">Déplacer</button><button class="btn" data-c="open">Voir la fiche</button><button class="btn ghost" data-c="free">Libérer la case</button></div>`;
  } else {
    const cellar = $("#planCellar").value;
    const cand = state.wines.filter((w) => (w.quantity || 0) > slotsOf(w).length).sort((a, b) => (a.cellar === cellar ? 0 : 1) - (b.cellar === cellar ? 0 : 1) || wineTitle(a).localeCompare(wineTitle(b), "fr"));
    $("#cellBody").innerHTML = cand.length ? `<label>Ranger ici <select id="cellWine">${cand.map((w) => `<option value="${w.id}">${esc(wineTitle(w))} ${w.vintage || ""} (${w.quantity - slotsOf(w).length} à ranger)${w.cellar && w.cellar !== cellar ? " · " + esc(w.cellar) : ""}</option>`).join("")}</select></label>
      <label class="chk"><input type="checkbox" id="cellFill" /> remplir les cases libres suivantes avec toutes ses bouteilles</label>
      <div class="btn-row end"><button class="btn primary" data-c="place">Ranger</button></div>` : `<p class="muted">Toutes les bouteilles sont déjà rangées. Ajoutez un vin pour remplir cette case.</p><div class="btn-row end"><button class="btn primary" data-c="add">＋ Ajouter un vin</button></div>`;
  }
  $("#cellDialog").dataset.slot = slot; $("#cellDialog").dataset.owner = owner?.id || "";
  $("#cellDialog").showModal();
}
$("#cellBody").addEventListener("click", (e) => {
  const b = e.target.closest("[data-c]"); if (!b) return;
  const dlg = $("#cellDialog"), slot = dlg.dataset.slot, owner = state.wines.find((w) => w.id === dlg.dataset.owner);
  const c = b.dataset.c;
  dlg.close();
  if (c === "drink" && owner) changeQty(owner.id, -1, "Sortie (plan)", slot);
  if (c === "free" && owner) { owner.slots = slotsOf(owner).filter((s) => s !== slot); commit(); }
  if (c === "move" && owner) { moving = { wine: owner, from: slot }; renderPlan(); }
  if (c === "open" && owner) openDetail(owner.id);
  if (c === "add") openWineForm(null, { cellar: $("#planCellar").value });
  if (c === "place") {
    const w = state.wines.find((x) => x.id === $("#cellWine").value); if (!w) return;
    const [rid, r0, c0] = slot.split(":"), rack = rackById(rid);
    const taken = new Set(state.wines.flatMap(slotsOf));
    let todo = $("#cellFill").checked ? w.quantity - slotsOf(w).length : 1;
    const add = [];
    for (let i = Number(r0) * rack.cols + Number(c0); i < rack.rows * rack.cols && todo > 0; i++) {
      const k = `${rid}:${Math.floor(i / rack.cols)}:${i % rack.cols}`;
      if (!taken.has(k)) { add.push(k); todo--; }
    }
    w.slots = slotsOf(w).concat(add);
    commit();
  }
});
let rackEditing = null;
function openRack(id) {
  rackEditing = id ? rackById(id) : null;
  const f = $("#rackForm"); f.reset();
  f.cellar.innerHTML = planCellars().map((c) => `<option value="${esc(c)}">${esc(c || state.settings.cellarName)}</option>`).join("");
  f.cellar.value = rackEditing ? rackEditing.cellar || "" : $("#planCellar").value;
  f.cellar.closest("label").hidden = planCellars().length < 2;
  if (rackEditing) { f.name.value = rackEditing.name; f.rows.value = rackEditing.rows; f.cols.value = rackEditing.cols; }
  else f.name.value = `Casier ${String.fromCharCode(65 + (state.settings.racks || []).length % 26)}`;
  $("#rackTitle").textContent = rackEditing ? "Modifier le casier" : "Nouveau casier";
  $("#rackDelete").hidden = !rackEditing;
  $("#rackDialog").showModal();
}
$("#btnAddRack").onclick = () => openRack();
$("#rackForm").addEventListener("submit", () => {
  const f = $("#rackForm");
  const r = { id: rackEditing?.id || uid(), name: f.name.value.trim() || "Casier", cellar: f.cellar.value, rows: Math.max(1, Math.min(40, Number(f.rows.value) || 1)), cols: Math.max(1, Math.min(40, Number(f.cols.value) || 1)) };
  const racks = (state.settings.racks || []).filter((x) => x.id !== r.id);
  const idx = (state.settings.racks || []).findIndex((x) => x.id === r.id);
  racks.splice(idx < 0 ? racks.length : idx, 0, r);
  state.settings.racks = racks;
  // Cases hors du nouveau format : les bouteilles redeviennent « à ranger ».
  for (const w of state.wines) if (slotsOf(w).some((s) => s.startsWith(r.id + ":"))) w.slots = w.slots.filter((s) => { const [id, i, j] = s.split(":"); return id !== r.id || (Number(i) < r.rows && Number(j) < r.cols); });
  $("#planCellar").value = r.cellar;
  commit();
});
$("#rackDelete").onclick = () => {
  const r = rackEditing; if (!r) return;
  const n = state.wines.reduce((a, w) => a + slotsOf(w).filter((s) => s.startsWith(r.id + ":")).length, 0);
  if (n && !confirm(`${n} bouteille${n > 1 ? "s sont rangées" : " est rangée"} dans ce casier. Elles resteront en cave mais ne seront plus placées. Supprimer le casier ?`)) return;
  state.settings.racks = state.settings.racks.filter((x) => x.id !== r.id);
  for (const w of state.wines) if (slotsOf(w).length) w.slots = w.slots.filter((s) => !s.startsWith(r.id + ":"));
  $("#rackDialog").close(); commit();
};

// ------------------------------------------------------------------ achats et listes
let curList = "acheter";
const listName = (k) => LIST_KINDS[k] || k;
function addListItem(list, text, wineId = "") {
  state.lists.push({ id: uid(), list, text, wineId, done: false, createdAt: new Date().toISOString() });
  commit();
}
function renderAchats() {
  const a = purchaseAdvice(state.wines, state.history, { bestRating: ratingOf });
  const months = (m) => (m === Infinity ? "∞" : m >= 24 ? `${Math.round(m / 12)} ans` : `${Math.round(m)} mois`);
  $("#buyKpis").innerHTML = [
    [a.stock, "bouteilles en stock"],
    [a.perMonth ? a.perMonth.toLocaleString("fr-FR", { maximumFractionDigits: 1 }) : "—", "bues par mois (12 mois)"],
    [a.perMonth ? months(a.autonomy) : "—", "d'autonomie au rythme actuel"],
    [a.rebuy.length, "vins à racheter"],
  ].map(([v, l]) => `<div class="kpi"><div class="v">${v}</div><div class="l">${l}</div></div>`).join("");
  const LV = { buy: ["Racheter", "st-soon"], watch: ["À surveiller", "st-young"], ok: ["Suffisant", "st-ready"] };
  const need = (rows, label = (k) => k) => rows.length ? `<table><thead><tr><th></th><th class="num">Stock</th><th class="num">Bues (12 mois)</th><th class="num">Autonomie</th><th></th></tr></thead><tbody>${rows.map((r) =>
    `<tr><td>${esc(label(r.key))}</td><td class="num">${r.stock}</td><td class="num">${r.drunk}</td><td class="num">${r.drunk ? months(r.months) : "—"}</td><td><span class="tag ${LV[r.level][1]}">${LV[r.level][0]}</span></td></tr>`).join("")}</tbody></table>` : `<p class="muted">—</p>`;
  $("#needRegion").innerHTML = need(a.byRegion);
  $("#needColor").innerHTML = need(a.byColor, (k) => COLORS[k]?.label || k);
  if (!a.perMonth) $("#needRegion").insertAdjacentHTML("afterbegin", `<p class="muted small">Sortez les bouteilles bues avec « − », le scan ou le plan : Cuvo calculera votre rythme.</p>`);
  $("#rebuyList").innerHTML = a.rebuy.length ? a.rebuy.map((w) => `<div class="match" data-id="${w.id}"><div><b>${esc(wineTitle(w))}</b> ${w.vintage || ""}<div class="muted small">${w.favorite ? "★ favori · " : ""}${ratingOf(w) ? starStr(ratingOf(w)) + " · " : ""}${w.quantity || 0} en cave${w.supplier ? " · acheté chez " + esc(w.supplier) : ""}</div></div>
    <button class="btn sm" data-rb="${w.id}">＋ Liste d'achats</button></div>`).join("") : `<p class="muted">Rien à signaler. Marquez vos vins préférés d'une étoile ou notez vos dégustations pour en profiter.</p>`;
  renderLists();
}
$("#rebuyList").addEventListener("click", (e) => {
  const b = e.target.closest("[data-rb]");
  if (b) { const w = state.wines.find((x) => x.id === b.dataset.rb); addListItem("acheter", `${wineTitle(w)} ${w.vintage || ""}`.trim(), w.id); toast("Ajouté à la liste d'achats"); return; }
  const m = e.target.closest("[data-id]"); if (m) openDetail(m.dataset.id);
});
function renderLists() {
  const kinds = { ...LIST_KINDS };
  state.lists.forEach((x) => (kinds[x.list] = kinds[x.list] || x.list));
  $("#listTabs").innerHTML = Object.entries(kinds).map(([k, l]) => { const n = state.lists.filter((x) => x.list === k && !x.done).length; return `<button data-l="${esc(k)}" class="${k === curList ? "active" : ""}">${esc(l)}${n ? ` (${n})` : ""}</button>`; }).join("");
  const items = state.lists.filter((x) => x.list === curList).sort((a, b) => Number(a.done) - Number(b.done) || (b.createdAt || "").localeCompare(a.createdAt || ""));
  $("#listItems").innerHTML = items.length ? items.map((x) => `<div class="list-item ${x.done ? "done" : ""}" data-li="${x.id}">
      <label class="chk"><input type="checkbox" data-li-done ${x.done ? "checked" : ""} /> <span>${esc(x.text)}</span></label>
      <span>${x.wineId && state.wines.some((w) => w.id === x.wineId) ? `<button class="icon-btn" data-li-open title="Voir la fiche">🍷</button>` : ""}${curList === "acheter" && x.done && x.wineId ? `<button class="btn sm" data-li-in title="Les bouteilles achetées entrent en cave">+ en cave</button>` : ""}<button class="icon-btn" data-li-del title="Supprimer">🗑</button></span></div>`).join("")
    : `<p class="muted small">Liste vide.</p>`;
}
$("#listTabs").onclick = (e) => { const b = e.target.closest("[data-l]"); if (b) { curList = b.dataset.l; renderLists(); } };
$("#listForm").onsubmit = (e) => { e.preventDefault(); const t = $("#listText").value.trim(); if (!t) return; $("#listText").value = ""; addListItem(curList, t); };
$("#listItems").addEventListener("click", (e) => {
  const row = e.target.closest("[data-li]"); if (!row) return;
  const x = state.lists.find((i) => i.id === row.dataset.li); if (!x) return;
  if (e.target.matches("[data-li-done]")) { x.done = e.target.checked; commit(); }
  if (e.target.closest("[data-li-open]")) openDetail(x.wineId);
  if (e.target.closest("[data-li-in]")) { changeQty(x.wineId, +1, "Entrée (achat)"); }
  if (e.target.closest("[data-li-del]")) { state.lists = state.lists.filter((i) => i !== x); commit(); toast("Retiré de la liste", { label: "Annuler", fn: () => { state.lists.push(x); commit(); } }); }
});

// ------------------------------------------------------------------ envies et assistants IA externes
$("#moodChips").innerHTML = MOODS.map((m) => `<button class="chip" type="button" data-mood="${m.id}">${m.label}</button>`).join("");
$("#moodChips").onclick = (e) => {
  const b = e.target.closest("[data-mood]"); if (!b) return;
  $$("#moodChips .chip").forEach((c) => c.classList.toggle("active", c === b));
  const picks = moodPicks(b.dataset.mood, state.wines, statusOf, ratingOf);
  $("#moodResults").innerHTML = picks.length ? picks.map((p, i) => { const w = p.wine, st = statusOf(w); return `<div class="pick" data-id="${w.id}"><div class="rank">${i + 1}</div><div>
      <div><b>${esc(wineTitle(w))}</b> ${w.vintage || ""}</div>
      <div class="muted small">${esc(w.appellation || COLORS[w.color].label)} · <span class="tag ${STATUS[st].cls}">${STATUS[st].label}</span> · ${w.quantity} en cave${w.location ? " · 📍 " + esc(w.location) : ""}${slotsOf(w)[0] ? " · 🗄 " + esc(slotLabel(slotsOf(w)[0])) : ""}</div>
      <div class="why">${esc(p.why)}</div></div></div>`; }).join("") : `<p class="muted">Rien dans la cave ne correspond à cette envie pour l'instant.</p>`;
};
$("#moodResults").addEventListener("click", (e) => { const p = e.target.closest("[data-id]"); if (p) openDetail(p.dataset.id); });
function cellarForAi() {
  const live = state.wines.filter((w) => w.quantity > 0).sort((a, b) => STATUS[statusOf(a)].rank - STATUS[statusOf(b)].rank);
  const lines = live.map((w) => { const win = gardeWindow(w); return `- ${wineTitle(w)} ${w.vintage || ""} | ${[w.appellation, w.region].filter(Boolean).join(", ")} | ${COLORS[w.color]?.label} | ${w.quantity} bt (${formatLabel(w.format)}) | ${STATUS[statusOf(w)].label}${win ? ` ${win.from}-${win.to}` : ""}${ratingOf(w) ? ` | ma note ${ratingOf(w).toFixed(1)}/5` : ""}${w.cellar ? ` | cave ${w.cellar}` : ""}`; });
  return `Voici ma cave à vin (${live.reduce((a, w) => a + w.quantity, 0)} bouteilles, exportée de Cuvo le ${new Date().toLocaleDateString("fr-FR")}). Tu es mon sommelier : réponds en t'appuyant uniquement sur ces vins quand je te demande quoi ouvrir.\n\nVin | Appellation, région | Couleur | Stock | État de garde | Note\n${lines.join("\n")}\n\nMa question : `;
}
$("#btnCopyForAi").onclick = async () => {
  const t = cellarForAi();
  try { await navigator.clipboard.writeText(t); toast("Cave copiée : collez-la dans votre assistant IA"); }
  catch { download(new Blob([t], { type: "text/plain" }), "ma-cave-pour-ia.txt"); }
};

// ------------------------------------------------------------------ guide
function renderGuide() {
  const q = $("#guideQ").value.trim().toLowerCase();
  const n = {}; state.wines.forEach((w) => { if (w.quantity > 0 && w.region) n[w.region] = (n[w.region] || 0) + w.quantity; });
  const appsOf = (r) => KNOWN_APPELLATIONS.filter((a) => regionFor(a) === r);
  const regions = Object.entries(REGIONS).filter(([r, x]) => !q || [r, x.grapes, x.styles, x.country, ...appsOf(r)].join(" ").toLowerCase().includes(q));
  $("#guideRegions").innerHTML = regions.map(([r, x]) => `<div class="card guide-card"><div class="row-between"><h3>${esc(r)}${n[r] ? ` <span class="muted">(${n[r]})</span>` : ""}</h3><span class="muted small">${esc(x.country)}</span></div>
    <p class="small">${esc(x.styles)}</p><p class="small"><span class="muted">Cépages :</span> ${esc(x.grapes)}</p><p class="small"><span class="muted">Garde :</span> ${esc(x.tip)}</p>
    ${appsOf(r).length ? `<div class="chips">${appsOf(r).map((a) => `<button class="chip" data-app="${esc(a)}">${esc(a)}</button>`).join("")}</div>` : ""}
    ${n[r] ? `<button class="btn sm ghost" data-greg="${esc(r)}">Voir mes vins de ${esc(r)}</button>` : ""}</div>`).join("") || `<p class="muted">Aucune région ne correspond.</p>`;
  const grapes = GRAPES.filter((g) => !q || g.join(" ").toLowerCase().includes(q));
  const mine = (g) => state.wines.filter((w) => w.quantity > 0 && String(w.grapes || "").toLowerCase().includes(g.toLowerCase().split(" ")[0])).reduce((a, w) => a + w.quantity, 0);
  $("#guideGrapes").innerHTML = grapes.length ? `<table><tbody>${grapes.map(([g, c, d]) => `<tr><td><b>${esc(g)}</b>${mine(g) ? ` <span class="muted">(${mine(g)})</span>` : ""}</td><td>${COLORS[c].label}</td><td>${esc(d)}</td></tr>`).join("")}</tbody></table>` : `<p class="muted">—</p>`;
}
$("#guideQ").oninput = renderGuide;
$("#view-guide").addEventListener("click", (e) => {
  const a = e.target.closest("[data-app]"); if (a) { const w = { appellation: a.dataset.app, color: /chablis|meursault|sancerre|muscadet|condrieu|pouilly|vouvray|savenni|montrachet/i.test(a.dataset.app) ? "blanc" : /champagne|crémant/i.test(a.dataset.app) ? "effervescent" : "rouge", vintage: year() }; const g = gardeWindow(w); toast(`${a.dataset.app} (${COLORS[w.color].label.toLowerCase()}) : garde type ${g.from - year()} à ${g.to - year()} ans, apogée ${g.peakFrom - year()}–${g.peakTo - year()} ans`); }
  const r = e.target.closest("[data-greg]"); if (r) goRegion(r.dataset.greg);
});

// ------------------------------------------------------------------ caves (réglages)
function renderCellarSettings() {
  const cs = cellarsAll();
  $("#cellarList").innerHTML = cs.length ? cs.map((c) => { const n = state.wines.filter((w) => w.cellar === c).reduce((a, w) => a + (w.quantity || 0), 0);
    return `<div class="list-item" data-cel="${esc(c)}"><span>🏠 ${esc(c)} <span class="muted small">${n} bt</span></span><span><button class="icon-btn" data-cel-ren title="Renommer">✎</button><button class="icon-btn" data-cel-del title="Supprimer">🗑</button></span></div>`; }).join("")
    : `<p class="muted small">Une seule cave pour l'instant (« ${esc(state.settings.cellarName)} »).</p>`;
}
$("#cellarForm").onsubmit = (e) => {
  e.preventDefault();
  const n = $("#cellarNew").value.trim(); if (!n) return;
  if (cellarsAll().includes(n)) return toast("Cette cave existe déjà");
  // À la création de la 2e cave, les vins existants sont rattachés à la cave principale.
  if (!cellarsAll().length && state.wines.length) {
    const main = state.settings.cellarName || "Cave principale";
    state.settings.cellars = [main];
    state.wines.forEach((w) => { if (!w.cellar) w.cellar = main; });
    (state.settings.racks || []).forEach((r) => { if (!r.cellar) r.cellar = main; });
    state.settings.racks = [...(state.settings.racks || [])];
  }
  state.settings.cellars = [...(state.settings.cellars || []), n];
  $("#cellarNew").value = "";
  commit();
};
$("#cellarList").addEventListener("click", (e) => {
  const row = e.target.closest("[data-cel]"); if (!row) return;
  const c = row.dataset.cel;
  if (e.target.closest("[data-cel-ren]")) {
    const n = prompt("Nouveau nom de la cave", c)?.trim(); if (!n || n === c) return;
    state.settings.cellars = [...new Set((state.settings.cellars || []).map((x) => (x === c ? n : x)).concat(n))];
    state.wines.forEach((w) => { if (w.cellar === c) w.cellar = n; });
    state.settings.racks = (state.settings.racks || []).map((r) => (r.cellar === c ? { ...r, cellar: n } : r));
    commit();
  }
  if (e.target.closest("[data-cel-del]")) {
    const n = state.wines.filter((w) => w.cellar === c).length;
    if (n && !confirm(`${n} vin${n > 1 ? "s sont rattachés" : " est rattaché"} à « ${c} ». Ils seront détachés de toute cave (rien n'est supprimé). Continuer ?`)) return;
    state.settings.cellars = (state.settings.cellars || []).filter((x) => x !== c);
    state.wines.forEach((w) => { if (w.cellar === c) w.cellar = ""; });
    state.settings.racks = (state.settings.racks || []).map((r) => (r.cellar === c ? { ...r, cellar: "" } : r));
    commit();
  }
});

// ------------------------------------------------------------------ import tableur / facture, export
let importRows = null, importMap = null, importWines = null;
const importDialog = $("#importDialog");
function importPreview() {
  const ws = importWines || rowsToWines(importRows, importMap);
  const cols = ["domaine", "name", "vintage", "appellation", "color", "quantity", "format", "price"];
  $("#importTable").innerHTML = `<thead><tr><th><input type="checkbox" id="impAll" checked /></th>${cols.map((c) => `<th>${FIELD_LABELS[c]}</th>`).join("")}</tr></thead><tbody>${ws.slice(0, 500).map((w, i) => `<tr><td><input type="checkbox" data-imp="${i}" checked /></td>${cols.map((c) => `<td>${esc(c === "color" ? COLORS[w[c]]?.label : c === "format" ? formatLabel(w[c]) : w[c])}</td>`).join("")}</tr>`).join("")}</tbody>`;
  $("#importGo").disabled = !ws.length;
  $("#importGo").textContent = `Ajouter ${ws.length} vin${ws.length > 1 ? "s" : ""} à la cave`;
  $("#importStatus").textContent = ws.length ? `${ws.length} vin${ws.length > 1 ? "s" : ""} détecté${ws.length > 1 ? "s" : ""}. Décochez ceux à ignorer${importWines ? "" : ", corrigez les colonnes si besoin"}.` : "Aucun vin reconnu.";
  importDialog._wines = ws;
}
$("#importTable").addEventListener("change", (e) => {
  if (e.target.id === "impAll") $$("[data-imp]").forEach((c) => (c.checked = e.target.checked));
  const n = $$("[data-imp]").filter((c) => c.checked).length;
  $("#importGo").textContent = `Ajouter ${n} vin${n > 1 ? "s" : ""} à la cave`; $("#importGo").disabled = !n;
});
$("#sheetInput").onchange = async (e) => {
  const f = e.target.files[0]; e.target.value = ""; if (!f) return;
  $("#importTitle").textContent = `Importer « ${f.name} »`; $("#importMapping").innerHTML = ""; $("#importTable").innerHTML = ""; $("#importGo").disabled = true;
  $("#importStatus").textContent = "Lecture du fichier…"; $("#importProgress").style.width = "30%";
  importDialog.showModal();
  try {
    importRows = await readSheet(f); importWines = null;
    if (importRows.length < 2) throw new Error("fichier vide ou sans en-tête");
    importMap = guessMapping(importRows[0]);
    $("#importProgress").style.width = "100%";
    $("#importMapping").innerHTML = `<p class="small muted">Colonnes du fichier → champs Cuvo :</p><div class="map-grid">${importRows[0].map((h, i) => `<label>${esc(h || `Colonne ${i + 1}`)}<select data-col="${i}"><option value="">(ignorer)</option>${Object.entries(FIELD_LABELS).map(([k, l]) => `<option value="${k}" ${importMap[i] === k ? "selected" : ""}>${l}</option>`).join("")}</select></label>`).join("")}</div>`;
    importPreview();
  } catch (err) { $("#importStatus").textContent = "Import impossible : " + err.message; }
};
$("#importMapping").addEventListener("change", (e) => { const s = e.target.closest("[data-col]"); if (!s) return; importMap[s.dataset.col] = s.value; importPreview(); });
$("#invoiceInput").onchange = async (e) => {
  const f = e.target.files[0]; e.target.value = ""; if (!f) return;
  $("#importTitle").textContent = "Importer une facture"; $("#importMapping").innerHTML = ""; $("#importTable").innerHTML = ""; $("#importGo").disabled = true;
  importDialog.showModal();
  const bar = $("#importProgress"), status = $("#importStatus");
  try {
    const img = await fileToImage(f);
    status.textContent = "Lecture de la facture (le premier passage télécharge le moteur OCR)…";
    const res = await ocr(img, (p, s) => { bar.style.width = Math.round(p * 100) + "%"; status.textContent = `OCR : ${s}…`; });
    let ws = parseInvoice(res.text);
    if (state.settings.llmProvider !== "rules") {
      status.textContent = `Analyse par ${llmLabel(state.settings)}…`;
      try { const j = await llmParseInvoice(state.settings, res.text); if (j.length) ws = j; } catch (err) { console.warn(err); }
    }
    const purchasedAt = new Date().toISOString().slice(0, 10);
    importWines = ws.map((w) => ({ ...w, purchasedAt: w.purchasedAt || purchasedAt, region: w.region || regionFor(w.appellation || ""), color: COLORS[w.color] ? w.color : "rouge" }));
    bar.style.width = "100%";
    $("#importMapping").innerHTML = `<details><summary class="small muted">Texte lu</summary><pre>${esc(res.text)}</pre></details>`;
    importPreview();
  } catch (err) { status.textContent = "Lecture impossible : " + err.message; }
};
$("#importGo").onclick = () => {
  const ws = (importDialog._wines || []).filter((_, i) => $(`[data-imp="${i}"]`)?.checked);
  const now = new Date().toISOString();
  for (const w of ws) {
    const nw = { ...w, id: uid(), addedAt: now };
    state.wines.push(nw);
    logMove(nw, nw.quantity || 0, "Entrée (import)");
  }
  importDialog.close(); commit();
  toast(`${ws.length} vin${ws.length > 1 ? "s" : ""} ajouté${ws.length > 1 ? "s" : ""}`, { label: "Annuler", fn: () => { const ids = new Set(); state.wines = state.wines.filter((w) => !(w.addedAt === now && ids.add(w.id))); state.history = state.history.filter((h) => !ids.has(h.wineId) || h.at < now); commit(); } });
};
const exportName = (ext) => `cuvo-${new Date().toISOString().slice(0, 10)}.${ext}`;
$("#btnExportCsvAll").onclick = () => {
  const rows = winesToRows(state.wines, (c) => COLORS[c]?.label || c);
  const csv = rows.map((r) => r.map((c) => `"${String(c ?? "").replace(/"/g, '""')}"`).join(";")).join("\n");
  download(new Blob(["﻿" + csv], { type: "text/csv" }), exportName("csv"));
};
$("#btnExportXlsx").onclick = async () => {
  try { await writeXlsx(winesToRows(state.wines, (c) => COLORS[c]?.label || c), exportName("xlsx")); }
  catch (e) { toast("Export Excel impossible : " + e.message); }
};

// ------------------------------------------------------------------ QR codes et partage
function printQr(wines) {
  wines = wines.filter((w) => w.quantity > 0 || wines.length === 1);
  if (!wines.length) return toast("Aucun vin à étiqueter");
  $("#qrSheet").innerHTML = `<p class="no-print muted small">Imprimez sur papier ou planche d'étiquettes adhésives, puis collez une étiquette sur le col ou la contre-étiquette. Scannez-la avec l'appareil photo ou le bouton Scanner de Cuvo pour ouvrir la fiche.</p>` +
    wines.map((w) => `<div class="qr-label">${qrSvg(wineUrl(w.id))}<div><b>${esc(wineTitle(w))}</b><br>${w.vintage || ""} ${esc(w.appellation || "")}<br><small>${esc([w.cellar, w.location, ...slotsOf(w).slice(0, 1).map(slotLabel)].filter(Boolean).join(" · "))}</small></div></div>`).join("");
  document.body.classList.add("print-qr");
  $("#qrSheet").hidden = false;
  const done = () => { document.body.classList.remove("print-qr"); $("#qrSheet").hidden = true; window.removeEventListener("afterprint", done); };
  window.addEventListener("afterprint", done);
  setTimeout(() => window.print(), 50);
}
$("#btnQrLabels").onclick = () => printQr(shownList);
$("#btnShareList").onclick = () => {
  const list = shownList.filter((w) => w.quantity > 0);
  const text = `${state.settings.cellarName} (${list.reduce((a, w) => a + w.quantity, 0)} bouteilles)\n` + list.map((w) => `• ${wineTitle(w)} ${w.vintage || ""} — ${w.appellation || COLORS[w.color]?.label} ×${w.quantity}`).join("\n");
  shareText(state.settings.cellarName, text);
};
function routeHash() {
  const id = wineIdFrom(location.hash);
  if (id) openDetail(id);
}
window.addEventListener("hashchange", routeHash);

// ------------------------------------------------------------------ démarrage
fillFilters();
bindSettings();
applySettings();
fileStateText();
render();
setSaveState("ok");
snapshot();
syncUi();
syncNow();
routeHash();
// Synchro : au retour sur l'app, à la reconnexion, et toutes les 30 s quand elle est visible.
document.addEventListener("visibilitychange", () => { if (!document.hidden) syncNow(); });
window.addEventListener("online", () => syncNow());
setInterval(() => { if (!document.hidden) syncNow(); }, 30 * 1000);
// Mise à jour auto : recalcul des états de garde (changement d'année, alertes) toutes les heures et au retour sur l'onglet.
setInterval(render, 60 * 60 * 1000);
document.addEventListener("visibilitychange", () => { if (!document.hidden) render(); });
matchMedia("(prefers-color-scheme: light)").addEventListener("change", applySettings);
if ("serviceWorker" in navigator && location.protocol !== "file:") navigator.serviceWorker.register("sw.js").catch(() => {});
window.__cave = { state: () => state, rulePairing, defaultGarde, syncNow, mergeData };  // pratique pour déboguer
