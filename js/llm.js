// Couche LLM interchangeable : aucun (règles), WebLLM (dans le navigateur), Ollama (local), API compatible OpenAI.
// L'application marche sans LLM : le moteur à règles de data.js prend le relais.

export const WEBLLM_MODELS = [
  { id: "Qwen2.5-0.5B-Instruct-q4f16_1-MLC", label: "Qwen2.5 0.5B (≈ 400 Mo, rapide)" },
  { id: "Qwen2.5-1.5B-Instruct-q4f16_1-MLC", label: "Qwen2.5 1.5B (≈ 1 Go, recommandé)" },
  { id: "Llama-3.2-1B-Instruct-q4f16_1-MLC", label: "Llama 3.2 1B (≈ 900 Mo)" },
];

const WEBLLM_URL = "https://esm.run/@mlc-ai/web-llm@0.2.89";

let engine = null;
let engineModel = null;
let loading = null;

export function llmLabel(s) {
  switch (s.llmProvider) {
    case "webllm": return `WebLLM · ${s.webllmModel.split("-q")[0]}`;
    case "ollama": return `Ollama · ${s.ollamaModel}`;
    case "openai": return `API · ${s.openaiModel}`;
    default: return "Règles (sans LLM)";
  }
}

export function webgpuAvailable() {
  return typeof navigator !== "undefined" && "gpu" in navigator;
}

export async function loadWebLLM(model, onProgress) {
  if (engine && engineModel === model) return engine;
  if (loading) return loading;
  if (!webgpuAvailable()) throw new Error("WebGPU indisponible dans ce navigateur (essayez Chrome ou Edge récent).");
  loading = (async () => {
    const webllm = await import(/* @vite-ignore */ WEBLLM_URL);
    if (engine) { try { await engine.unload(); } catch {} }
    engine = await webllm.CreateMLCEngine(model, {
      initProgressCallback: (p) => onProgress && onProgress(p.progress ?? 0, p.text),
    });
    engineModel = model;
    return engine;
  })();
  try { return await loading; } finally { loading = null; }
}

export function webllmReady(model) { return !!engine && engineModel === model; }

async function chat(settings, messages, { json = false, onProgress } = {}) {
  const p = settings.llmProvider;
  if (p === "webllm") {
    const e = await loadWebLLM(settings.webllmModel, onProgress);
    const r = await e.chat.completions.create({
      messages, temperature: 0.3, max_tokens: 600,
      ...(json ? { response_format: { type: "json_object" } } : {}),
    });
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

export async function llmParseLabel(settings, ocrText, hint, opts) {
  const sys = "Tu es un sommelier. On te donne le texte OCR (bruité) d'une étiquette de vin. Réponds UNIQUEMENT en JSON avec les clés : name (cuvée ou nom du vin), domaine, appellation, region, color (une de: rouge, blanc, rose, effervescent, liquoreux), vintage (nombre ou null), grapes (cépages probables), drinkFrom (année), drinkTo (année). Si tu ne sais pas, mets une chaîne vide.";
  const user = `Texte OCR :\n"""${ocrText.slice(0, 1500)}"""\nPremière analyse heuristique : ${JSON.stringify(hint)}`;
  const out = await chat(settings, [{ role: "system", content: sys }, { role: "user", content: user }], { json: true, ...opts });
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
  return chat(settings, [{ role: "system", content: sys }, { role: "user", content: `Cave : ${cellarSummary}\n\nQuestion : ${question}` }], opts);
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
