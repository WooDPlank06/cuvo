// Connaissances vin : temps de garde par défaut, accords mets-vins, températures de service.
// Tout est modifiable ; ces valeurs servent quand l'utilisateur ne saisit rien.

export const COLORS = {
  rouge: { label: "Rouge", dot: "#7b1e2b", service: [15, 18] },
  blanc: { label: "Blanc", dot: "#e8d98a", service: [8, 12] },
  rose: { label: "Rosé", dot: "#f2a0a8", service: [8, 10] },
  effervescent: { label: "Effervescent", dot: "#f3e7b5", service: [6, 9] },
  liquoreux: { label: "Liquoreux / moelleux", dot: "#d99a2b", service: [8, 11] },
};

// Règles de garde : [min, apogée début, apogée fin, max] en années après le millésime.
// La première règle qui correspond (région/appellation + couleur) l'emporte.
export const GARDE_RULES = [
  { match: /sauternes|barsac|tokaj|quarts de chaume|bonnezeaux|vendanges tardives|s[ée]lection de grains nobles/i, color: "*", w: [5, 10, 30, 50] },
  { match: /champagne/i, color: "*", w: [0, 2, 8, 15] },
  { match: /pauillac|margaux|saint-julien|saint-est[èe]phe|pessac|graves|saint-[ée]milion|pomerol|m[ée]doc|bordeaux sup/i, color: "rouge", w: [4, 8, 20, 30] },
  { match: /bordeaux/i, color: "rouge", w: [2, 4, 8, 12] },
  { match: /bordeaux|entre-deux-mers|pessac|graves/i, color: "blanc", w: [1, 2, 6, 10] },
  { match: /gevrey|chambolle|vosne|nuits|pommard|volnay|corton|clos de vougeot|morey|grand cru/i, color: "rouge", w: [4, 7, 15, 25] },
  { match: /bourgogne|beaune|santenay|mercurey|givry|marsannay/i, color: "rouge", w: [2, 4, 10, 15] },
  { match: /meursault|puligny|chassagne|corton-charlemagne|montrachet/i, color: "blanc", w: [3, 5, 12, 18] },
  { match: /chablis/i, color: "blanc", w: [1, 3, 8, 12] },
  { match: /bourgogne|m[âa]con|pouilly-fuiss[ée]|rully|saint-v[ée]ran/i, color: "blanc", w: [1, 2, 6, 8] },
  { match: /beaujolais|morgon|moulin-[àa]-vent|fleurie|brouilly|juli[ée]nas|chiroubles|r[ée]gni[ée]/i, color: "rouge", w: [0, 1, 5, 8] },
  { match: /h(er)?mitage|c[ôo]te-r[ôo]tie|cornas|ch[âa]teauneuf/i, color: "rouge", w: [4, 7, 18, 25] },
  { match: /gigondas|vacqueyras|saint-joseph|crozes|rasteau|c[ôo]tes du rh[ôo]ne|rh[ôo]ne/i, color: "rouge", w: [1, 3, 8, 12] },
  { match: /condrieu|viognier/i, color: "blanc", w: [0, 1, 4, 6] },
  { match: /sancerre|pouilly-fum[ée]|menetou|quincy|reuilly|muscadet|touraine|sauvignon/i, color: "blanc", w: [0, 1, 4, 7] },
  { match: /vouvray|savenni[èe]res|montlouis|anjou|chenin/i, color: "blanc", w: [1, 3, 12, 25] },
  { match: /chinon|bourgueil|saumur|cabernet franc/i, color: "rouge", w: [1, 3, 10, 15] },
  { match: /alsace|riesling|gewurz|pinot gris/i, color: "blanc", w: [1, 3, 10, 15] },
  { match: /jura|vin jaune|savagnin|ch[âa]teau-chalon/i, color: "blanc", w: [3, 8, 30, 60] },
  { match: /madiran|cahors|bandol|irouleguy/i, color: "rouge", w: [3, 6, 15, 20] },
  { match: /languedoc|roussillon|corbi[èe]res|minervois|pic saint-loup|faug[èe]res/i, color: "rouge", w: [1, 3, 8, 12] },
  { match: /barolo|barbaresco|brunello|amarone/i, color: "rouge", w: [5, 10, 25, 35] },
  { match: /rioja|ribera|chianti|toscan|tuscany/i, color: "rouge", w: [2, 4, 12, 18] },
  { match: /porto|port\b|madeira|mad[èe]re/i, color: "*", w: [3, 10, 40, 60] },
];

const DEFAULT_BY_COLOR = {
  rouge: [1, 3, 8, 12],
  blanc: [0, 1, 4, 6],
  rose: [0, 0, 2, 3],
  effervescent: [0, 1, 4, 8],
  liquoreux: [3, 8, 20, 35],
};

export function defaultGarde(wine) {
  const hay = [wine.appellation, wine.region, wine.name, wine.grapes].filter(Boolean).join(" ");
  if (wine.color === "rose") return DEFAULT_BY_COLOR.rose;
  for (const r of GARDE_RULES) {
    if ((r.color === "*" || r.color === wine.color) && r.match.test(hay)) return r.w;
  }
  return DEFAULT_BY_COLOR[wine.color] || DEFAULT_BY_COLOR.rouge;
}

// Fenêtre de garde absolue (années) : utilise les valeurs saisies sinon les règles.
export function gardeWindow(wine) {
  const v = Number(wine.vintage);
  if (!v) return null;
  const [a, b, c, d] = defaultGarde(wine);
  const from = Number(wine.drinkFrom) || v + a;
  const to = Number(wine.drinkTo) || v + d;
  const peakFrom = Number(wine.drinkFrom) ? Math.max(from, v + b) : v + b;
  const peakTo = Number(wine.drinkTo) ? Math.min(to, v + c) : v + c;
  return { from, peakFrom: Math.min(peakFrom, peakTo), peakTo: Math.max(peakFrom, peakTo), to, estimated: !wine.drinkFrom && !wine.drinkTo };
}

export const STATUS = {
  young: { label: "Trop jeune", cls: "st-young", rank: 3 },
  ready: { label: "Prêt à boire", cls: "st-ready", rank: 1 },
  peak: { label: "À l'apogée", cls: "st-peak", rank: 0 },
  soon: { label: "À boire vite", cls: "st-soon", rank: -1 },
  past: { label: "Passé ?", cls: "st-past", rank: 2 },
  unknown: { label: "Millésime ?", cls: "st-unknown", rank: 4 },
};

export function gardeStatus(wine, year = new Date().getFullYear(), soonYears = 1) {
  const w = gardeWindow(wine);
  if (!w) return "unknown";
  if (year < w.from) return "young";
  if (year > w.to) return "past";
  if (w.to - year < soonYears) return "soon";
  if (year >= w.peakFrom && year <= w.peakTo) return "peak";
  return "ready";
}

// ---------- Accords mets-vins (moteur à règles, sert aussi de pré-filtre pour le LLM) ----------
// Chaque règle : mots-clés du plat -> profils de vin avec un poids.
export const PAIRING_RULES = [
  { k: /poisson|cabillaud|sole|bar\b|loup|dorade|merlu|lieu|colin|turbot|saint-pierre|truite|fish/i,
    want: [{ color: "blanc", w: 3 }, { color: "effervescent", w: 1.5 }, { color: "rose", w: 1 }],
    hint: /chablis|sancerre|muscadet|pouilly|riesling|bourgogne|loire|entre-deux-mers|graves|picpoul|albari/i, why: "poisson : blanc sec et frais" },
  { k: /citron|agrume|lime|yuzu|vinaigrette|ceviche|acidul/i,
    want: [{ color: "blanc", w: 2 }, { color: "effervescent", w: 1 }],
    hint: /sauvignon|sancerre|chablis|muscadet|riesling|pouilly-fum|menetou|picpoul|champagne/i, avoid: /liquoreux|sauternes|chardonnay boisé|meursault/i, why: "l'acidité du citron appelle un vin vif, peu boisé" },
  { k: /beurre blanc|cr[èe]me|sauce mousseline|hollandaise|normande/i,
    want: [{ color: "blanc", w: 2 }], hint: /meursault|bourgogne|chardonnay|vouvray|savenni|pessac|graves|alsace|pinot gris/i, why: "sauce crémeuse : blanc plus ample" },
  { k: /saumon|thon|espadon/i, want: [{ color: "blanc", w: 2 }, { color: "rose", w: 1.5 }, { color: "rouge", w: 0.7 }],
    hint: /pinot noir|bourgogne|sancerre|alsace|pinot gris|chinon/i, why: "poisson gras : blanc ample, rosé ou rouge léger" },
  { k: /hu[îi]tre|fruits de mer|crustac|coquillage|moules|langoust|homard|crevette|saint-jacques|bulot/i,
    want: [{ color: "blanc", w: 3 }, { color: "effervescent", w: 2.5 }], hint: /muscadet|chablis|picpoul|sancerre|champagne|entre-deux-mers|riesling/i, why: "iode : blanc minéral ou bulles" },
  { k: /b[œo]euf|c[ôo]te de b|entrec[ôo]te|steak|bavette|onglet|rumsteak|tournedos|filet/i,
    want: [{ color: "rouge", w: 3 }], hint: /bordeaux|m[ée]doc|pauillac|saint-[ée]milion|madiran|cahors|rh[ôo]ne|syrah|cabernet|malbec/i, why: "viande rouge grillée : rouge structuré" },
  { k: /agneau|gigot|mouton/i, want: [{ color: "rouge", w: 3 }], hint: /pauillac|bordeaux|rh[ôo]ne|bandol|rioja|saint-[ée]milion|pomerol/i, why: "agneau : rouge charpenté" },
  { k: /gibier|chevreuil|sanglier|biche|li[èe]vre|daube|civet|bourguignon/i, want: [{ color: "rouge", w: 3 }],
    hint: /bourgogne|c[ôo]te-r[ôo]tie|h(er)?mitage|ch[âa]teauneuf|madiran|cahors|barolo|pomerol/i, why: "plat mijoté / gibier : rouge puissant et évolué", preferPeak: true },
  { k: /volaille|poulet|dinde|chapon|pintade|caille/i, want: [{ color: "blanc", w: 2 }, { color: "rouge", w: 2 }],
    hint: /bourgogne|pinot noir|beaujolais|chardonnay|jura|alsace|chinon/i, why: "volaille : blanc ample ou rouge léger" },
  { k: /canard|magret|confit/i, want: [{ color: "rouge", w: 3 }], hint: /madiran|cahors|bordeaux|saint-[ée]milion|pomerol|irouleguy/i, why: "canard : rouge du Sud-Ouest ou de Bordeaux" },
  { k: /porc|veau|r[ôo]ti|charcuterie|saucisse/i, want: [{ color: "rouge", w: 2 }, { color: "rose", w: 1.5 }, { color: "blanc", w: 1.2 }],
    hint: /beaujolais|loire|chinon|bourgueil|pinot noir|c[ôo]tes du rh[ôo]ne|alsace/i, why: "viande blanche : rouge souple ou blanc fruité" },
  { k: /pizza|p[âa]tes|tomate|lasagne|bolognaise/i, want: [{ color: "rouge", w: 2 }, { color: "rose", w: 1.5 }], hint: /chianti|italie|c[ôo]tes du rh[ôo]ne|languedoc|beaujolais|sangiovese/i, why: "tomate : rouge fruité et acidulé" },
  { k: /curry|[ée]pic|asiat|tha[iï]|indien|piment/i, want: [{ color: "blanc", w: 2.5 }, { color: "rose", w: 1.5 }], hint: /gewurz|riesling|pinot gris|alsace|vouvray|viognier/i, avoid: /tannique|pauillac|madiran/i, why: "épices : blanc aromatique, éviter les tanins" },
  { k: /fromage de ch[èe]vre|ch[èe]vre|crottin/i, want: [{ color: "blanc", w: 3 }], hint: /sancerre|pouilly-fum|menetou|sauvignon|chavignol/i, why: "chèvre : sauvignon de Loire" },
  { k: /roquefort|bleu|persill/i, want: [{ color: "liquoreux", w: 3 }], hint: /sauternes|barsac|porto|banyuls|maury/i, why: "bleu : liquoreux" },
  { k: /comt[ée]|beaufort|gruy[èe]re|fromage/i, want: [{ color: "blanc", w: 2.5 }, { color: "rouge", w: 1.2 }], hint: /jura|vin jaune|savagnin|bourgogne|chardonnay/i, why: "fromage à pâte dure : blanc du Jura ou de Bourgogne" },
  { k: /foie gras/i, want: [{ color: "liquoreux", w: 3 }, { color: "blanc", w: 1 }], hint: /sauternes|jurançon|monbazillac|vendanges tardives|gewurz/i, why: "foie gras : liquoreux ou moelleux" },
  { k: /dessert|g[âa]teau|tarte|fruit|sucr[ée]/i, want: [{ color: "liquoreux", w: 2.5 }, { color: "effervescent", w: 2 }], hint: /sauternes|muscat|champagne|demi-sec|coteaux du layon/i, why: "dessert : vin plus sucré que le plat" },
  { k: /chocolat/i, want: [{ color: "liquoreux", w: 2 }, { color: "rouge", w: 1 }], hint: /banyuls|maury|porto/i, why: "chocolat : vin doux naturel" },
  { k: /ap[ée]ritif|ap[ée]ro|tapas/i, want: [{ color: "effervescent", w: 3 }, { color: "blanc", w: 1.5 }, { color: "rose", w: 1.5 }], hint: /champagne|cr[ée]mant/i, why: "apéritif : bulles" },
  { k: /salade|l[ée]gume|v[ée]g[ée]tarien|asperge/i, want: [{ color: "blanc", w: 2 }, { color: "rose", w: 2 }], hint: /sauvignon|alsace|muscat sec|loire|provence/i, why: "légumes : blanc ou rosé frais" },
  { k: /barbecue|grillade|merguez|plancha/i, want: [{ color: "rouge", w: 2 }, { color: "rose", w: 2.5 }], hint: /provence|tavel|languedoc|rh[ôo]ne|beaujolais/i, why: "grillades d'été : rosé ou rouge fruité" },
];

export function rulePairing(dish, wines, settings = {}) {
  const rules = PAIRING_RULES.filter((r) => r.k.test(dish));
  const year = new Date().getFullYear();
  const scored = wines
    .filter((w) => (w.quantity || 0) > 0)
    .map((w) => {
      const hay = [w.name, w.domaine, w.appellation, w.region, w.grapes].filter(Boolean).join(" ");
      let score = 0;
      const reasons = [];
      for (const r of rules) {
        const want = r.want.find((x) => x.color === w.color);
        if (want) { score += want.w; reasons.push(r.why); }
        if (r.hint && r.hint.test(hay)) score += 1.5;
        if (r.avoid && r.avoid.test(hay)) score -= 3;
      }
      if (rules.length && score <= 0) return { wine: w, score: 0 };
      const st = gardeStatus(w, year, settings.soonYears || 1);
      if (st === "peak") score += 1;
      if (st === "soon") score += 1.2; // on pousse les bouteilles à boire vite
      if (st === "young") score -= 2;
      if (st === "past") score -= 1;
      return { wine: w, score, status: st, reasons: [...new Set(reasons)] };
    })
    .filter((x) => x.score > 0)
    .sort((a, b) => b.score - a.score);
  return { matchedRules: rules.map((r) => r.why), results: scored };
}

// ---------- Extraction heuristique depuis le texte OCR d'une étiquette ----------
export const KNOWN_APPELLATIONS = [
  "Pauillac", "Margaux", "Saint-Julien", "Saint-Estèphe", "Pessac-Léognan", "Graves", "Saint-Émilion", "Pomerol", "Médoc", "Haut-Médoc", "Bordeaux Supérieur", "Bordeaux", "Sauternes", "Barsac", "Entre-Deux-Mers",
  "Chablis", "Meursault", "Puligny-Montrachet", "Chassagne-Montrachet", "Gevrey-Chambertin", "Chambolle-Musigny", "Vosne-Romanée", "Nuits-Saint-Georges", "Pommard", "Volnay", "Beaune", "Corton", "Mercurey", "Givry", "Mâcon", "Pouilly-Fuissé", "Bourgogne",
  "Beaujolais", "Morgon", "Moulin-à-Vent", "Fleurie", "Brouilly", "Juliénas",
  "Châteauneuf-du-Pape", "Gigondas", "Vacqueyras", "Côte-Rôtie", "Hermitage", "Crozes-Hermitage", "Saint-Joseph", "Cornas", "Condrieu", "Côtes du Rhône", "Tavel",
  "Sancerre", "Pouilly-Fumé", "Menetou-Salon", "Muscadet", "Vouvray", "Savennières", "Chinon", "Bourgueil", "Saumur-Champigny", "Anjou",
  "Alsace", "Champagne", "Crémant", "Jura", "Château-Chalon", "Madiran", "Cahors", "Jurançon", "Bandol", "Côtes de Provence", "Languedoc", "Pic Saint-Loup", "Corbières", "Minervois",
  "Savoie", "Patrimonio", "Ajaccio", "Banyuls", "Maury", "Coteaux du Layon", "Monbazillac", "Saint-Chinian",
  "Rioja", "Ribera del Duero", "Chianti", "Barolo", "Barbaresco", "Brunello di Montalcino", "Porto",
];

const REGION_OF = [
  [/pauillac|margaux|julien|est[èe]phe|pessac|graves|[ée]milion|pomerol|m[ée]doc|bordeaux|sauternes|barsac|entre-deux/i, "Bordeaux"],
  [/chablis|meursault|montrachet|chambertin|musigny|roman[ée]e|nuits|pommard|volnay|beaune|corton|mercurey|givry|m[âa]con|fuiss[ée]|bourgogne/i, "Bourgogne"],
  [/beaujolais|morgon|moulin|fleurie|brouilly|juli[ée]nas/i, "Beaujolais"],
  [/ch[âa]teauneuf|gigondas|vacqueyras|r[ôo]tie|hermitage|joseph|cornas|condrieu|rh[ôo]ne|tavel/i, "Rhône"],
  [/sancerre|pouilly-fum|menetou|muscadet|vouvray|savenni|chinon|bourgueil|saumur|anjou|layon/i, "Loire"],
  [/alsace/i, "Alsace"], [/champagne/i, "Champagne"], [/jura|chalon/i, "Jura"],
  [/madiran|cahors|juran[çc]on|monbazillac|bergerac|gaillac/i, "Sud-Ouest"], [/bandol|provence/i, "Provence"],
  [/languedoc|pic saint|corbi|minervois|chinian|banyuls|maury|roussillon|faug[èe]res/i, "Languedoc-Roussillon"],
  [/savoie|apremont|chignin|mondeuse|jacqu[èe]re/i, "Savoie"], [/corse|patrimonio|ajaccio/i, "Corse"],
  [/rioja|ribera/i, "Espagne"], [/chianti|barolo|barbaresco|brunello/i, "Italie"], [/porto/i, "Portugal"],
];

export function regionFor(text) {
  for (const [re, r] of REGION_OF) if (re.test(text)) return r;
  return "";
}

export function guessColor(text, appellation) {
  const t = text.toLowerCase();
  if (/champagne|cr[ée]mant|brut|m[ée]thode traditionnelle|p[ée]tillant/.test(t)) return "effervescent";
  if (/ros[ée]\b|tavel/.test(t)) return "rose";
  if (/sauternes|barsac|liquoreux|moelleux|vendanges tardives|grains nobles|porto/.test(t)) return "liquoreux";
  if (/blanc|white|chardonnay|sauvignon|riesling|chenin|viognier|gewurz|chablis|meursault|montrachet|sancerre|muscadet|condrieu|pouilly/.test(t)) return "blanc";
  if (/rouge|red|merlot|cabernet|syrah|pinot noir|grenache|malbec/.test(t)) return "rouge";
  if (/chablis|meursault|sancerre|muscadet|condrieu/i.test(appellation || "")) return "blanc";
  return "rouge";
}

export function heuristicParseLabel(raw) {
  const text = raw.replace(/[|_]/g, " ").replace(/\s+\n/g, "\n");
  const lines = text.split("\n").map((l) => l.trim()).filter((l) => l.length > 2);
  const flat = lines.join(" ");
  const years = [...flat.matchAll(/\b(19[5-9]\d|20[0-4]\d)\b/g)].map((m) => +m[1]).filter((y) => y <= new Date().getFullYear());
  const vintage = years.length ? years[0] : "";
  const norm = (s) => s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();
  const nflat = norm(flat);
  // Plus longue appellation trouvée (ex. "Haut-Médoc" avant "Médoc").
  const appellation = KNOWN_APPELLATIONS.filter((a) => nflat.includes(norm(a))).sort((a, b) => b.length - a.length)[0] || "";
  const domLine = lines.find((l) => /ch[âa]teau|domaine|clos|maison|cave|mas\b|bodega|tenuta|weingut/i.test(l)) || "";
  const domaine = domLine.replace(/[^\p{L}\p{N}' \-]/gu, "").trim();
  const cuvee = lines.find((l) => /cuv[ée]e|r[ée]serve|vieilles vignes|premier cru|1er cru|grand cru/i.test(l)) || "";
  const pct = flat.match(/(\d{1,2}[.,]?\d?)\s?%\s?vol/i);
  return {
    name: (cuvee || domaine || lines[0] || "").slice(0, 80),
    domaine: domaine.slice(0, 80),
    appellation,
    region: regionFor(appellation || flat),
    color: guessColor(flat, appellation),
    vintage,
    alcohol: pct ? pct[1].replace(",", ".") : "",
  };
}
