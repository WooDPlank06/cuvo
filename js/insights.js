// Analyses calculées localement à partir de la cave et de l'historique :
// consommation, autonomie, conseils d'achat, évolution de la valeur, humeurs.

const MONTH = 30.44 * 864e5;
const isDrink = (h) => h.delta < 0 && /^(Sortie|Dégustation)/.test(h.reason || "");
const isUndo = (h) => h.delta > 0 && h.reason === "Annulation";

// Bouteilles bues par mois (net des annulations) sur la période observée.
export function consumption(history, now = Date.now(), months = 12) {
  const since = now - months * MONTH;
  const recent = history.filter((h) => Date.parse(h.at) >= since);
  const drunk = recent.reduce((a, h) => a + (isDrink(h) ? -h.delta : isUndo(h) ? -h.delta : 0), 0);
  const first = history.length ? Math.min(...history.map((h) => Date.parse(h.at))) : now;
  const span = Math.max(1, Math.min(months, (now - Math.max(first, since)) / MONTH));
  return { drunk: Math.max(0, drunk), perMonth: Math.max(0, drunk) / span, months: span };
}

// Bouteilles bues par clé (région, couleur…) sur 12 mois.
function drunkBy(history, wines, key, now, months) {
  const byId = new Map(wines.map((w) => [w.id, w]));
  const since = now - months * MONTH, out = {};
  for (const h of history) {
    if (Date.parse(h.at) < since || !(isDrink(h) || isUndo(h))) continue;
    const w = byId.get(h.wineId); if (!w) continue;
    const k = key(w) || "Autre";
    out[k] = (out[k] || 0) - h.delta;
  }
  return out;
}

// Assistant d'achat : autonomie globale, besoins par région / couleur, vins à racheter.
export function purchaseAdvice(wines, history, { now = Date.now(), bestRating } = {}) {
  const live = wines.filter((w) => w.quantity > 0);
  const stock = live.reduce((a, w) => a + w.quantity, 0);
  const c = consumption(history, now);
  const autonomy = c.perMonth > 0 ? stock / c.perMonth : Infinity;
  const groups = (key) => {
    const drunk = drunkBy(history, wines, key, now, 12);
    const st = {};
    live.forEach((w) => { const k = key(w) || "Autre"; st[k] = (st[k] || 0) + w.quantity; });
    const keys = new Set([...Object.keys(st), ...Object.keys(drunk)]);
    return [...keys].map((k) => {
      const perMonth = Math.max(0, drunk[k] || 0) / c.months; // même période observée que le rythme global
      const months = perMonth > 0 ? (st[k] || 0) / perMonth : Infinity;
      const level = perMonth === 0 ? "ok" : months < 6 ? "buy" : months < 12 ? "watch" : "ok";
      return { key: k, stock: st[k] || 0, drunk: Math.max(0, drunk[k] || 0), months, level };
    }).sort((a, b) => ({ buy: 0, watch: 1, ok: 2 }[a.level] - { buy: 0, watch: 1, ok: 2 }[b.level]) || a.months - b.months);
  };
  const drunkIds = new Set(history.filter(isDrink).map((h) => h.wineId));
  const rebuy = wines.filter((w) => (w.quantity || 0) <= 1 && (w.favorite || (bestRating?.(w) || 0) >= 4 || (drunkIds.has(w.id) && (bestRating?.(w) || 0) >= 3.5)))
    .sort((a, b) => (a.quantity || 0) - (b.quantity || 0) || (bestRating?.(b) || 0) - (bestRating?.(a) || 0));
  return { stock, ...c, autonomy, byRegion: groups((w) => w.region), byColor: groups((w) => w.color), rebuy };
}

// Évolution mensuelle (bouteilles et valeur aux valeurs actuelles) reconstruite à partir de l'historique.
export function timeline(wines, history, unitValue, months = 24, now = new Date()) {
  const qty = new Map(wines.map((w) => [w.id, w.quantity || 0]));
  const byId = new Map(wines.map((w) => [w.id, w]));
  const sorted = [...history].sort((a, b) => b.at.localeCompare(a.at)); // du plus récent au plus ancien
  const points = [];
  let i = 0;
  for (let m = 0; m < months; m++) {
    const end = new Date(now.getFullYear(), now.getMonth() - m + 1, 1); // fin du mois m
    // Annule les mouvements postérieurs à la fin de ce mois.
    while (i < sorted.length && sorted[i].at >= end.toISOString()) {
      const h = sorted[i++];
      if (qty.has(h.wineId)) qty.set(h.wineId, Math.max(0, qty.get(h.wineId) - h.delta));
    }
    let n = 0, v = 0;
    for (const [id, q] of qty) { n += q; v += q * unitValue(byId.get(id)); }
    const d = new Date(end - 1);
    points.unshift({ label: d.toLocaleDateString("fr-FR", { month: "short", year: "2-digit" }), n, v });
  }
  // Ne garde pas les mois antérieurs au premier mouvement connu (courbe plate et trompeuse).
  const first = history.length ? history.reduce((a, h) => (h.at < a ? h.at : a), history[0].at) : null;
  if (first) {
    const f = new Date(first), start = (now.getFullYear() - f.getFullYear()) * 12 + now.getMonth() - f.getMonth();
    return points.slice(Math.max(0, points.length - 1 - start));
  }
  return points.slice(-1);
}

// Bouteilles bues par mois (12 derniers mois) pour le graphique de consommation.
export function monthlyDrinks(history, months = 12, now = new Date()) {
  const out = [];
  for (let m = months - 1; m >= 0; m--) {
    const a = new Date(now.getFullYear(), now.getMonth() - m, 1), b = new Date(now.getFullYear(), now.getMonth() - m + 1, 1);
    const n = history.filter((h) => (isDrink(h) || isUndo(h)) && h.at >= a.toISOString() && h.at < b.toISOString()).reduce((s, h) => s - h.delta, 0);
    out.push({ label: a.toLocaleDateString("fr-FR", { month: "short" }), n: Math.max(0, n) });
  }
  return out;
}

// Envies : chaque humeur favorise certains profils de vin ; l'état de garde et la note départagent.
export const MOODS = [
  { id: "soir", label: "Un soir tranquille", why: "simple et prêt à boire", score: (w, x) => (x.st === "ready" || x.st === "peak" ? 2 : 0) + (x.pricePct < 0.5 ? 1.5 : 0) },
  { id: "fete", label: "Fête / apéro", why: "des bulles ou un vin frais", score: (w) => ({ effervescent: 4, rose: 2, blanc: 1.5 }[w.color] || 0) },
  { id: "grand", label: "Grande occasion", why: "une de vos plus belles bouteilles, à son apogée", score: (w, x) => x.pricePct * 3 + (x.st === "peak" ? 2.5 : x.st === "ready" ? 1 : -2) },
  { id: "hiver", label: "Réconfortant", why: "un rouge généreux pour un plat d'hiver", score: (w) => (w.color === "rouge" ? 2.5 : 0) + (/rh[ôo]ne|madiran|cahors|ch[âa]teauneuf|syrah|languedoc|bordeaux/i.test([w.appellation, w.region, w.grapes].join(" ")) ? 1.5 : 0) },
  { id: "ete", label: "Léger et frais", why: "frais, léger, de saison chaude", score: (w) => ({ rose: 3, blanc: 2.5, effervescent: 2 }[w.color] || (/beaujolais|pinot|gamay|loire/i.test([w.appellation, w.region, w.grapes].join(" ")) ? 1.5 : 0)) },
  { id: "urgent", label: "Ne rien gâcher", why: "à boire avant qu'il ne décline", score: (w, x) => (x.st === "soon" ? 4 : x.st === "past" ? 3 : 0) },
  { id: "decouverte", label: "Découverte", why: "une bouteille que vous n'avez jamais notée", score: (w, x) => (!x.rated ? 2.5 : 0) + (x.st === "young" ? -2 : 1) },
];

export function moodPicks(moodId, wines, statusOf, bestRating, n = 3) {
  const mood = MOODS.find((m) => m.id === moodId);
  const live = wines.filter((w) => w.quantity > 0);
  const prices = live.map((w) => Number(w.value) || Number(w.price) || 0).sort((a, b) => a - b);
  const pct = (w) => { const p = Number(w.value) || Number(w.price) || 0; return prices.length > 1 ? prices.filter((x) => x < p).length / (prices.length - 1) : 0.5; };
  return live.map((w) => {
    const st = statusOf(w), r = bestRating(w);
    const x = { st, pricePct: pct(w), rated: r > 0 };
    let s = mood.score(w, x) + (r ? (r - 3) * 0.5 : 0) + (w.favorite ? 0.5 : 0);
    if (st === "young" && mood.id !== "decouverte") s -= 3;
    return { wine: w, score: s + Math.random() * 0.3 };
  }).filter((p) => p.score > 0).sort((a, b) => b.score - a.score).slice(0, n).map((p) => ({ ...p, why: mood.why }));
}
