import { COLORS, STATUS, gardeWindow, gardeStatus, defaultGarde, rulePairing, heuristicParseLabel, regionFor, KNOWN_APPELLATIONS } from "./data.js";
import { WEBLLM_MODELS, llmLabel, loadWebLLM, webllmReady, webgpuAvailable, llmParseLabel, llmPairing, llmAsk } from "./llm.js";
import { ocr, fileToImage, startCamera, stopCamera } from "./scan.js";
import { DEMO_WINES } from "./demo.js";
import { SYNCED_SETTINGS, loadSyncCfg, saveSyncCfg, clearSyncCfg, encodeLinkCode, decodeLinkCode, mergeData, sameData, pullGist, pushGist, findGist, createGist } from "./sync.js";

// ------------------------------------------------------------------ état
const LS_KEY = "cuvo.v1";
const OLD_LS_KEY = "caveMouille.v1"; // ancien nom de l'app : données reprises automatiquement
const DEFAULT_SETTINGS = {
  cellarName: "Ma cave", theme: "bordeaux", accent: "#b23a48", density: "cards", thumbs: true,
  currency: "EUR", tempUnit: "C", volume: "bottles", soonYears: 1, insuranceMargin: 20,
  llmProvider: "rules", webllmModel: WEBLLM_MODELS[1].id,
  ollamaUrl: "http://localhost:11434", ollamaModel: "qwen2.5:1.5b",
  openaiUrl: "http://localhost:1234/v1", openaiModel: "", openaiKey: "",
};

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
    if (raw && Array.isArray(raw.wines)) return { wines: raw.wines, history: raw.history || [], deleted: raw.deleted || {}, settings: { ...DEFAULT_SETTINGS, ...raw.settings }, settingsUpdatedAt: raw.settingsUpdatedAt || "", updatedAt: raw.updatedAt };
  } catch {}
  return { wines: [], history: [], deleted: {}, settings: { ...DEFAULT_SETTINGS }, settingsUpdatedAt: "", updatedAt: null };
}

// Horodatage par vin (nécessaire à la fusion entre appareils) : on compare à l'instantané précédent,
// ce qui couvre toutes les modifications (fiche, +/−, suppression, annulation, import, remise à zéro).
let snap = new Map(), snapSettings = "";
const wineSig = (w) => JSON.stringify({ ...w, updatedAt: undefined });
const sharedSettings = () => Object.fromEntries(SYNCED_SETTINGS.map((k) => [k, state.settings[k]]));
function snapshot() {
  snap = new Map(state.wines.map((w) => [w.id, wineSig(w)]));
  snapSettings = JSON.stringify(sharedSettings());
}
function stamp(now) {
  const ids = new Set();
  for (const w of state.wines) {
    ids.add(w.id);
    if (snap.get(w.id) !== wineSig(w) || state.deleted[w.id]) { w.updatedAt = now; delete state.deleted[w.id]; }
  }
  for (const id of snap.keys()) if (!ids.has(id)) state.deleted[id] = now;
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
const exportPayload = () => ({ app: "cuvo", version: 1, exportedAt: new Date().toISOString(), wines: state.wines, history: state.history, settings: { ...state.settings, openaiKey: "" } });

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

function toast(msg, action) {
  const t = $("#toast");
  t.innerHTML = esc(msg) + (action ? `<button>${esc(action.label)}</button>` : "");
  t.hidden = false;
  if (action) t.querySelector("button").onclick = () => { action.fn(); t.hidden = true; };
  clearTimeout(toast.t);
  toast.t = setTimeout(() => (t.hidden = true), action ? 6000 : 2600);
}

// ------------------------------------------------------------------ opérations cave
function logMove(wine, delta, reason) {
  state.history.unshift({ id: uid(), at: new Date().toISOString(), wineId: wine.id, label: `${wineTitle(wine)} ${wine.vintage || ""}`.trim(), delta, reason });
  state.history = state.history.slice(0, 1000);
}
function changeQty(id, delta, reason = delta > 0 ? "Entrée" : "Sortie") {
  const w = state.wines.find((x) => x.id === id);
  if (!w) return;
  const before = w.quantity || 0;
  w.quantity = Math.max(0, before + delta);
  if (w.quantity === before) return;
  logMove(w, w.quantity - before, reason);
  commit();
  if (delta < 0) toast(`${wineTitle(w)} : il en reste ${w.quantity}`, { label: "Annuler", fn: () => changeQty(id, before - w.quantity, "Annulation") });
}
function upsertWine(data, fromScan = false) {
  const existing = data.id && state.wines.find((w) => w.id === data.id);
  if (existing) {
    const diff = (data.quantity || 0) - (existing.quantity || 0);
    Object.assign(existing, data, { updatedAt: new Date().toISOString() });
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
}
function currentView() { return $(".tabs button.active").dataset.view; }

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
  $("#wineForm [name=color]").innerHTML = Object.entries(COLORS).map(([k, c]) => `<option value="${k}">${c.label}</option>`).join("");
  $("#appList").innerHTML = KNOWN_APPELLATIONS.map((a) => `<option value="${esc(a)}">`).join("");
}
function refreshRegionFilter() {
  const regions = [...new Set(state.wines.map((w) => w.region).filter(Boolean))].sort();
  const cur = $("#fRegion").value;
  $("#fRegion").innerHTML = `<option value="">Toutes régions</option>` + regions.map((r) => `<option ${r === cur ? "selected" : ""}>${esc(r)}</option>`).join("");
  $("#regionList").innerHTML = regions.map((r) => `<option value="${esc(r)}">`).join("");
}

function renderList() {
  refreshRegionFilter();
  const q = $("#q").value.trim().toLowerCase();
  const fc = $("#fColor").value, fs = $("#fStatus").value, fr = $("#fRegion").value;
  const showEmpty = $("#showEmpty").checked;
  let list = state.wines.filter((w) => {
    if (!showEmpty && !(w.quantity > 0)) return false;
    if (fc && w.color !== fc) return false;
    if (fr && w.region !== fr) return false;
    const st = statusOf(w);
    if (fs && !(st === fs || (fs === "soon" && st === "past"))) return false;
    if (q && ![w.name, w.domaine, w.appellation, w.region, w.vintage, w.location, w.grapes, w.notes].join(" ").toLowerCase().includes(q)) return false;
    return true;
  });
  const sorters = {
    status: (a, b) => STATUS[statusOf(a)].rank - STATUS[statusOf(b)].rank || (gardeWindow(a)?.to || 9999) - (gardeWindow(b)?.to || 9999),
    name: (a, b) => wineTitle(a).localeCompare(wineTitle(b), "fr"),
    vintage: (a, b) => (a.vintage || 0) - (b.vintage || 0),
    value: (a, b) => unitValue(b) * b.quantity - unitValue(a) * a.quantity,
    added: (a, b) => (b.addedAt || "").localeCompare(a.addedAt || ""),
  };
  list.sort(sorters[$("#sort").value]);
  const el = $("#wineList");
  el.className = "wine-list " + (state.settings.density === "compact" ? "compact" : "");
  if (!state.wines.length) {
    el.innerHTML = `<div class="empty-state card"><h2>Votre cave est vide</h2><p>Scannez une étiquette, ajoutez un vin à la main, ou chargez des données d'exemple pour essayer.</p><div class="btn-row" style="justify-content:center"><button class="btn primary" data-act="scan">📷 Scanner</button><button class="btn" data-act="demo">Données d'exemple</button></div></div>`;
    return;
  }
  if (!list.length) { el.innerHTML = `<div class="empty-state">Aucun vin ne correspond aux filtres.</div>`; return; }
  el.innerHTML = list.map(wineCard).join("");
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
        <div class="title"><span class="dot" style="background:${c.dot}"></span>${esc(wineTitle(w))} ${w.vintage ? `<span class="muted">${w.vintage}</span>` : ""}</div>
        <div class="meta">${esc([w.appellation, w.region].filter(Boolean).join(" · ") || c.label)}${w.location ? ` · 📍 ${esc(w.location)}` : ""}</div>
      </div>
      <div class="tags">
        <span class="tag ${STATUS[st].cls}">${STATUS[st].label}</span>
        ${win ? `<span class="tag" title="${win.estimated ? "Estimé automatiquement" : "Saisi"}">${win.from}–${win.to}${win.estimated ? " ~" : ""}</span>` : ""}
        <span class="tag">${temp(c.service[0])}–${temp(c.service[1])}</span>
        ${unitValue(w) ? `<span class="tag">${money(unitValue(w))}</span>` : ""}
        ${Number(w.format) && Number(w.format) !== 0.75 ? `<span class="tag">${Number(w.format) * 100} cl</span>` : ""}
      </div>
      <div class="foot">
        <div class="qty">
          <button class="btn sm" data-act="dec" title="Sortir une bouteille">−</button>
          <b>${w.quantity || 0}</b>
          <button class="btn sm" data-act="inc" title="Ajouter une bouteille">+</button>
        </div>
        <div class="actions">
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
  if (act === "demo") loadDemo();
  if (act === "pair") {
    const w = state.wines.find((x) => x.id === id);
    showView("accords");
    $("#pairResults").innerHTML = `<div class="advice">${esc(wineTitle(w))} (${COLORS[w.color]?.label}) : ${esc(dishesFor(w))}</div>`;
  }
});
["#q", "#fColor", "#fStatus", "#fRegion", "#sort", "#showEmpty"].forEach((s) => $(s).addEventListener("input", renderList));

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
  $$(".tabs button").forEach((b) => b.classList.toggle("active", b.dataset.view === v));
  $$(".view").forEach((s) => s.classList.toggle("active", s.id === "view-" + v));
  render();
}
$("#tabs").addEventListener("click", (e) => { const b = e.target.closest("button"); if (b) showView(b.dataset.view); });

// ------------------------------------------------------------------ fiche vin
const wineDialog = $("#wineDialog");
let editing = null;
function openWineForm(w = null, prefill = {}) {
  editing = w;
  const f = $("#wineForm");
  f.reset();
  const data = { quantity: 1, format: "0.75", color: "rouge", ...(w || {}), ...prefill };
  for (const el of f.elements) if (el.name && data[el.name] != null) el.value = data[el.name];
  f.dataset.photo = data.photo || "";
  $("#wineFormTitle").textContent = w ? "Modifier le vin" : "Ajouter un vin";
  updateGardeHint();
  wineDialog.showModal();
}
function formData() {
  const fd = Object.fromEntries(new FormData($("#wineForm")));
  for (const k of ["vintage", "quantity", "price", "value", "drinkFrom", "drinkTo"]) fd[k] = fd[k] === "" ? "" : Number(fd[k]);
  if (!fd.region && fd.appellation) fd.region = regionFor(fd.appellation);
  return fd;
}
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
  $("#ocrDetails").hidden = true; $("#scanPreview").hidden = true; $("#scanVideo").hidden = false;
  $("#scanProgress").style.width = "0";
  scanDialog.showModal();
}
scanDialog.addEventListener("close", () => { stopCamera(); $("#btnShot").disabled = true; });
$("#scanMode").addEventListener("click", (e) => { const b = e.target.closest("button"); if (b) openScan(b.dataset.mode); });
$("#btnScanIn").onclick = () => openScan("in");
$("#btnScanOut").onclick = () => openScan("out");
$("#btnCam").onclick = async () => {
  try { await startCamera($("#scanVideo")); $("#btnShot").disabled = false; $("#scanVideo").hidden = false; $("#scanPreview").hidden = true; }
  catch (e) { $("#scanStatus").textContent = "Caméra indisponible (" + e.message + "). Utilisez « Choisir une photo »."; }
};
$("#btnShot").onclick = async () => {
  const v = $("#scanVideo");
  const c = document.createElement("canvas"); c.width = v.videoWidth; c.height = v.videoHeight;
  c.getContext("2d").drawImage(v, 0, 0);
  $("#scanPreview").src = c.toDataURL("image/jpeg", 0.9); $("#scanPreview").hidden = false; v.hidden = true;
  stopCamera(); $("#btnShot").disabled = true;
  await runScan(c);
};
$("#scanFile").onchange = async (e) => {
  const file = e.target.files[0]; if (!file) return;
  const img = await fileToImage(file);
  $("#scanPreview").src = img.src; $("#scanPreview").hidden = false; $("#scanVideo").hidden = true;
  stopCamera();
  await runScan(img);
  e.target.value = "";
};

async function runScan(source) {
  const status = $("#scanStatus"), bar = $("#scanProgress");
  status.textContent = "Lecture de l'étiquette (le premier scan télécharge le moteur OCR)…";
  let res;
  try {
    res = await ocr(source, (p, s) => { bar.style.width = Math.round(p * 100) + "%"; status.textContent = `OCR : ${s}…`; });
  } catch (e) { status.textContent = "Échec de l'OCR : " + e.message; return; }
  $("#ocrText").textContent = res.text || "(rien lu)"; $("#ocrDetails").hidden = false;
  let parsed = heuristicParseLabel(res.text);
  if (state.settings.llmProvider !== "rules" && res.text.trim()) {
    status.textContent = `Analyse par ${llmLabel(state.settings)}…`;
    try {
      const j = await llmParseLabel(state.settings, res.text, parsed, { onProgress: (p, t) => { bar.style.width = Math.round(p * 100) + "%"; status.textContent = t; } });
      for (const k of Object.keys(j)) if (j[k] !== "" && j[k] != null) parsed[k] = j[k];
      if (parsed.color && !COLORS[parsed.color]) parsed.color = heuristicParseLabel(res.text).color;
    } catch (e) { status.textContent = "LLM indisponible, analyse par règles. (" + e.message + ")"; }
  }
  bar.style.width = "100%";
  status.textContent = `Lu avec une confiance de ${Math.round(res.confidence)} %. Vérifiez les champs.`;
  const matches = findMatches(parsed, res.text);
  showScanResult(parsed, matches, res.thumb);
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
  const summary = `<p><b>${esc(parsed.domaine || parsed.name || "Vin non identifié")}</b> ${esc(parsed.appellation || "")} ${esc(parsed.vintage || "")} <span class="muted">(${COLORS[parsed.color]?.label || "?"})</span></p>`;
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

  const group = (key, label) => {
    const g = {};
    live.forEach((w) => { const k = key(w) || "Autre"; g[k] = g[k] || { n: 0, v: 0 }; g[k].n += w.quantity; g[k].v += w.quantity * unitValue(w); });
    const max = Math.max(1, ...Object.values(g).map((x) => x.v));
    return Object.entries(g).sort((a, b) => b[1].v - a[1].v).map(([k, x]) =>
      `<div class="bar"><span>${esc(label(k))}</span><div class="fill" style="width:${(x.v / max) * 100}%"></div><span class="muted">${x.n} bt · ${money(x.v)}</span></div>`).join("") || `<p class="muted">—</p>`;
  };
  $("#byColor").innerHTML = group((w) => w.color, (k) => COLORS[k]?.label || k);
  $("#byRegion").innerHTML = group((w) => w.region, (k) => k);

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
function renderHistory() {
  const el = $("#historyList");
  if (!state.history.length) { el.innerHTML = `<p class="muted">Aucun mouvement pour l'instant.</p>`; return; }
  el.innerHTML = state.history.slice(0, 300).map((h) => `<div class="h-item"><span class="d">${new Date(h.at).toLocaleString("fr-FR", { dateStyle: "short", timeStyle: "short" })}</span>
    <span class="${h.delta > 0 ? "h-in" : "h-out"}">${h.delta > 0 ? "+" : ""}${h.delta}</span><span>${esc(h.label)}</span><span class="muted">${esc(h.reason)}</span></div>`).join("");
}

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
  if (s.llmProvider === "webllm" && !webgpuAvailable()) $("#llmProgressText").textContent = "⚠ WebGPU non détecté : utilisez Chrome/Edge récent, ou Ollama.";
  else if (s.llmProvider === "webllm") $("#llmProgressText").textContent = webllmReady(s.webllmModel) ? "Modèle chargé ✓" : "Le modèle sera téléchargé une seule fois puis mis en cache.";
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
    state.wines = j.wines; state.history = j.history || [];
    state.settings = { ...state.settings, ...(j.settings || {}), openaiKey: state.settings.openaiKey };
    refreshSettingInputs(); applySettings(); commit(); toast(`${j.wines.length} références importées`);
  } catch (e) { toast("Import impossible : " + e.message); }
}
$("#btnExport").onclick = () => download(new Blob([JSON.stringify(exportPayload(), null, 2)], { type: "application/json" }), "cave.json");
$("#btnReset").onclick = () => {
  const backup = JSON.stringify(state);
  state.wines = []; state.history = []; commit();
  toast("Cave effacée", { label: "Annuler", fn: () => { const d = state.deleted; state = JSON.parse(backup); state.deleted = d; commit(); } });
};
$("#btnDemo").onclick = () => loadDemo();
function loadDemo() {
  const now = new Date().toISOString();
  state.wines = DEMO_WINES.map((w) => ({ ...w, id: uid(), addedAt: now }));
  state.history = state.wines.map((w) => ({ id: uid(), at: now, wineId: w.id, label: `${wineTitle(w)} ${w.vintage || ""}`, delta: w.quantity, reason: "Données d'exemple" }));
  commit(); toast("Données d'exemple chargées");
}

// ------------------------------------------------------------------ synchronisation entre appareils (Gist GitHub)
let sync = loadSyncCfg();
let syncRun = null, syncAgain = false, syncTimer = null;
const syncReady = () => !!(sync.token && sync.gistId);
const syncPayload = () => ({ app: "cuvo", version: 2, updatedAt: state.updatedAt, wines: state.wines, history: state.history, deleted: state.deleted, settings: sharedSettings(), settingsUpdatedAt: state.settingsUpdatedAt });

function scheduleSync(delay = 1500) {
  if (!syncReady()) return;
  setSyncState("dirty");
  clearTimeout(syncTimer);
  syncTimer = setTimeout(() => syncNow(), delay);
}
function applyMerged(m) {
  state.wines = m.wines; state.history = m.history; state.deleted = m.deleted;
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
