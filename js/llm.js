// Couche LLM interchangeable : aucun (règles), WebLLM (dans le navigateur), Ollama (local), API compatible OpenAI.
// L'application marche sans LLM : le moteur à règles de data.js prend le relais.

// Modèles Qwen exécutés dans le navigateur par WebLLM (WebGPU). Téléchargés une seule fois depuis
// Hugging Face au premier usage, puis gardés dans le cache du navigateur (marche ensuite hors ligne).
export const WEBLLM_MODELS = [
  { id: "auto", label: "Automatique : Qwen3 1.7B sur ordinateur, Qwen3 0.6B sur téléphone" },
  { id: "Qwen3-0.6B-q4f16_1-MLC", label: "Qwen3 0.6B (≈ 0,4 Go, léger, conseillé sur iPhone)" },
  { id: "Qwen3-1.7B-q4f16_1-MLC", label: "Qwen3 1.7B (≈ 1 Go, recommandé)" },
  { id: "Qwen3-4B-q4f16_1-MLC", label: "Qwen3 4B (≈ 2,3 Go, le plus précis, ordinateur)" },
  { id: "Qwen2.5-1.5B-Instruct-q4f16_1-MLC", label: "Qwen2.5 1.5B (≈ 0,9 Go)" },
  { id: "Qwen2.5-0.5B-Instruct-q4f16_1-MLC", label: "Qwen2.5 0.5B (≈ 0,3 Go, très rapide)" },
  { id: "Llama-3.2-1B-Instruct-q4f16_1-MLC", label: "Llama 3.2 1B (≈ 0,9 Go)" },
];

const WEBLLM_URL = "https://esm.run/@mlc-ai/web-llm@0.2.89";

let engine = null;
let engineModel = null;
let loading = null;

export const isPhone = () => typeof navigator !== "undefined" && (/iPhone|iPod|Android.*Mobile/i.test(navigator.userAgent) || (navigator.deviceMemory && navigator.deviceMemory <= 4));

// Choix effectif : « auto » selon l'appareil ; variante f32 si le GPU ne gère pas les demi-flottants.
let f16 = null;
async function hasF16() {
  if (f16 !== null) return f16;
  try { const a = await navigator.gpu.requestAdapter(); f16 = !!a?.features?.has("shader-f16"); } catch { f16 = false; }
  return f16;
}
export function autoModel() { return isPhone() ? "Qwen3-0.6B-q4f16_1-MLC" : "Qwen3-1.7B-q4f16_1-MLC"; }
export async function resolveModel(id) {
  let m = !id || id === "auto" ? autoModel() : id;
  if (m.includes("q4f16_1") && !(await hasF16())) m = m.replace("q4f16_1", "q4f32_1");
  return m;
}
export const modelName = (id) => (id === "auto" ? autoModel() : id).split("-q")[0].replace(/-Instruct$/, "");

export function llmLabel(s) {
  switch (s.llmProvider) {
    case "webllm": return `${modelName(s.webllmModel)} (WebLLM)`;
    case "ollama": return `Ollama · ${s.ollamaModel}`;
    case "openai": return `API · ${s.openaiModel}`;
    default: return "Règles (sans LLM)";
  }
}

export function webgpuAvailable() {
  return typeof navigator !== "undefined" && "gpu" in navigator;
}
// WebGPU présent ET un adaptateur réellement utilisable (certains navigateurs exposent l'API sans GPU).
let gpuOk = null;
export async function webgpuUsable() {
  if (gpuOk !== null) return gpuOk;
  if (!webgpuAvailable()) return (gpuOk = false);
  try { gpuOk = !!(await navigator.gpu.requestAdapter()); } catch { gpuOk = false; }
  return gpuOk;
}

export async function webllmCached(id) {
  try { const webllm = await import(/* @vite-ignore */ WEBLLM_URL); return await webllm.hasModelInCache(await resolveModel(id)); } catch { return false; }
}

export async function loadWebLLM(id, onProgress) {
  const model = await resolveModel(id);
  if (engine && engineModel === model) return engine;
  if (loading) return loading;
  if (!(await webgpuUsable())) throw new Error("WebGPU indisponible sur cet appareil (iPhone : iOS 26 ou plus récent ; ordinateur : Chrome, Edge ou Safari récents).");
  loading = (async () => {
    const webllm = await import(/* @vite-ignore */ WEBLLM_URL);
    if (engine) { try { await engine.unload(); } catch {} }
    engine = await webllm.CreateMLCEngine(model, {
      initProgressCallback: (p) => onProgress && onProgress(p.progress ?? 0, frProgress(p.text, model)),
    });
    engineModel = model;
    return engine;
  })();
  try { return await loading; } finally { loading = null; }
}
function frProgress(t, model) {
  const m = String(t || "").match(/(\d+)MB fetched.*?(\d+)% completed/i) || String(t || "").match(/\[(\d+)\/(\d+)\]/);
  if (/fetch/i.test(t || "")) return `Téléchargement de ${modelName(model)} (une seule fois)… ${m ? m[1] + " Mo" : ""}`.trim();
  if (/loading|cache/i.test(t || "")) return `Chargement de ${modelName(model)} en mémoire…`;
  return t || "";
}

export function webllmReady(id) { return !!engine && (engineModel === id || (id === "auto" && engineModel?.startsWith(modelName("auto")))); }

const withTimeout = (p, ms, msg) => Promise.race([p, new Promise((_, rej) => setTimeout(() => rej(new Error(msg)), ms))]);

// Sortie JSON contrainte (grammaire) : WebLLM attend le schéma sous forme de TEXTE JSON. Si la grammaire
// ne s'initialise pas (ex. Safari / iPhone), on refait la demande sans contrainte et on extrait le JSON du texte.
let grammarBroken = false;
async function chat(settings, messages, { json = false, schema = null, onProgress } = {}) {
  const p = settings.llmProvider;
  if (p === "webllm") {
    const e = await loadWebLLM(settings.webllmModel, onProgress);
    onProgress && onProgress(1, `${modelName(engineModel)} réfléchit…`);
    const ask = (constrained) => withTimeout(e.chat.completions.create({
      messages, temperature: json ? 0 : 0.3, max_tokens: 600,
      ...(json && constrained ? { response_format: { type: "json_object", schema: JSON.stringify(schema || { type: "object" }) } } : {}),
      ...(/^Qwen3/.test(engineModel) ? { extra_body: { enable_thinking: false } } : {}), // réponse directe, sans « réflexion »
    }), 90000, "le modèle met trop de temps à répondre");
    let r;
    if (json && !grammarBroken) {
      try { r = await ask(true); }
      catch (err) {
        if (!/grammar|response.?format|schema|std::/i.test(err.message || "")) throw err;
        grammarBroken = true; // on ne réessaie plus la grammaire pendant cette session
        try { await e.resetChat(); } catch {}
      }
    }
    if (!r) r = await ask(false);
    return r.choices[0].message.content;
  }
  if (p === "ollama") {
    const r = await fetch(settings.ollamaUrl.replace(/\/$/, "") + "/api/chat", {
      method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ model: settings.ollamaModel, messages, stream: false, ...(json ? { format: "json" } : {}), options: { temperature: 0.3 } }),
    });
    if (!r.ok) throw new Error(`Ollama : HTTP ${r.status}`);
    return (await r.json()).message.content;
  }
  if (p === "openai") {
    const r = await fetch(settings.openaiUrl.replace(/\/$/, "") + "/chat/completions", {
      method: "POST",
      headers: { "Content-Type": "application/json", ...(settings.openaiKey ? { Authorization: `Bearer ${settings.openaiKey}` } : {}) },
      body: JSON.stringify({ model: settings.openaiModel, messages, temperature: 0.3, ...(json ? { response_format: { type: "json_object" } } : {}) }),
    });
    if (!r.ok) throw new Error(`API : HTTP ${r.status}`);
    return (await r.json()).choices[0].message.content;
  }
  throw new Error("Aucun LLM configuré");
}

function extractJson(txt) {
  const clean = txt.replace(/<think>[\s\S]*?<\/think>/g, "").replace(/```json|```/g, "");
  const s = clean.indexOf("{"), e = clean.lastIndexOf("}");
  if (s < 0 || e < 0) throw new Error("Réponse LLM non JSON");
  return JSON.parse(clean.slice(s, e + 1));
}

const S = { type: "string" };
const LABEL_SCHEMA = { type: "object", properties: { domaine: S, name: S, appellation: S, region: S, color: S, vintage: S, grapes: S, alcohol: S, drinkFrom: S, drinkTo: S }, required: ["domaine", "name", "appellation", "color", "vintage"] };
export async function llmParseLabel(settings, ocrText, hint, opts) {
  const sys = `Tu lis des étiquettes de vin à partir de lectures OCR bruitées (lettres manquantes, mots coupés, symboles parasites).
Chaque domaine a sa propre police (manuscrite, gothique, très décorée) et sa propre disposition : le producteur peut être en très gros en haut ou en petit en bas, l'appellation peut être la plus grosse ligne, le millésime peut être sur le col, sur le côté ou répété. Ne te fie pas à l'ordre des lignes : sers-toi du sens des mots, de la taille relative et des lectures croisées.
Repères : l'appellation est souvent suivie ou précédée de « Appellation … Contrôlée / Protégée » ; le producteur commence souvent par Château, Domaine, Caveau, Clos, Maison, Cave, Mas… ; l'adresse (code postal, village) n'est pas l'appellation ; « Mis en bouteille par/au… » est suivi du producteur ; le millésime est une année à 4 chiffres (OCR : O→0, I/l→1, S→5).
Corrige les erreurs de lecture évidentes (« C0TES DU JUBA » = « Côtes du Jura », « CHARDONNAV » = « Chardonnay », « CAVEAU CHANCE / NARD » = « Caveau Chancenard ») en recollant les morceaux répartis sur plusieurs lignes ou lectures. N'invente rien qui ne soit pas suggéré par le texte.
Réponds UNIQUEMENT par un objet JSON avec ces clés :
domaine (producteur), name (nom de la cuvée, sinon le cépage), appellation (appellation officielle, orthographe correcte), region, color (exactement une valeur parmi : rouge, blanc, rose, effervescent, liquoreux, ou "" si l'étiquette ne permet pas de le savoir), vintage (année à 4 chiffres), grapes (cépages écrits ou évidents), alcohol (degré), drinkFrom (année), drinkTo (année). Toutes les valeurs sont des chaînes de caractères.
Mets "" quand tu ne sais pas. Ne choisis jamais « rouge » par défaut.`;
  const user = `${ocrText.slice(0, 3500)}\n\nPremière analyse automatique (peut être incomplète ou fausse, à corriger si les lectures disent autre chose) : ${JSON.stringify(hint)}`;
  const out = await chat(settings, [{ role: "system", content: sys }, { role: "user", content: user }], { json: true, schema: LABEL_SCHEMA, ...opts });
  return extractJson(out);
}

export async function llmPairing(settings, dish, candidates, opts) {
  const list = candidates.slice(0, 12).map((c) => ({
    id: c.wine.id, vin: [c.wine.domaine, c.wine.name].filter(Boolean).join(" – "),
    appellation: c.wine.appellation, couleur: c.wine.color, millesime: c.wine.vintage, etat: c.statusLabel, stock: c.wine.quantity,
  }));
  const sys = "Tu es un sommelier français concis. Choisis dans la cave de l'utilisateur les vins qui s'accordent le mieux avec le plat. Ne propose QUE des id présents dans la liste. Réponds UNIQUEMENT en JSON : {\"picks\":[{\"id\":\"...\",\"why\":\"une phrase\"}], \"conseil\":\"une ou deux phrases (température, carafe, alternative si rien ne convient)\"}. Maximum 3 vins.";
  const user = `Plat : ${dish}\nVins disponibles : ${JSON.stringify(list)}`;
  const out = await chat(settings, [{ role: "system", content: sys }, { role: "user", content: user }], { json: true, ...opts });
  const j = extractJson(out);
  const ids = new Set(list.map((x) => x.id));
  j.picks = (j.picks || []).filter((p) => ids.has(p.id));
  return j;
}

export async function llmAsk(settings, question, cellarSummary, opts) {
  const sys = "Tu es le sommelier de la cave de l'utilisateur. Réponds en français, en 5 phrases maximum, en t'appuyant sur la cave fournie quand c'est pertinent.";
  return (await chat(settings, [{ role: "system", content: sys }, { role: "user", content: `Cave : ${cellarSummary}\n\nQuestion : ${question}` }], opts)).replace(/<think>[\s\S]*?<\/think>/g, "").trim();
}

export async function llmParseInvoice(settings, ocrText, opts) {
  const sys = "Tu lis le texte OCR (bruité) d'une facture de vins. Réponds UNIQUEMENT en JSON : {\"wines\":[{\"name\":\"cuvée ou nom\",\"domaine\":\"\",\"appellation\":\"\",\"color\":\"rouge|blanc|rose|effervescent|liquoreux\",\"vintage\":2020,\"quantity\":6,\"price\":12.5,\"format\":\"0.75\"}]}. price = prix unitaire TTC si possible. Ignore frais de port, remises et totaux.";
  const out = await chat(settings, [{ role: "system", content: sys }, { role: "user", content: ocrText.slice(0, 3000) }], { json: true, ...opts });
  const j = extractJson(out);
  return (j.wines || []).filter((w) => w && (w.name || w.domaine)).map((w) => ({
    name: String(w.name || w.domaine).slice(0, 80), domaine: String(w.domaine || ""), appellation: String(w.appellation || ""),
    color: String(w.color || "rouge"), vintage: Number(w.vintage) || "", quantity: Math.max(1, Math.round(Number(w.quantity) || 1)),
    price: Number(w.price) || "", format: String(w.format || "0.75"),
  }));
}
