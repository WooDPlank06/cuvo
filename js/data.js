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
  "Alsace", "Champagne", "Crémant", "Château-Chalon", "Madiran", "Cahors", "Jurançon", "Bandol", "Côtes de Provence", "Languedoc", "Pic Saint-Loup", "Corbières", "Minervois",
  "Savoie", "Patrimonio", "Ajaccio", "Banyuls", "Maury", "Coteaux du Layon", "Monbazillac", "Saint-Chinian",
  "Rioja", "Ribera del Duero", "Chianti", "Barolo", "Barbaresco", "Brunello di Montalcino", "Porto",
  // Compléments (reconnaissance d'étiquettes)
  "Côtes du Jura", "Arbois", "L'Étoile", "Crémant du Jura", "Macvin du Jura", "Arbois Pupillin",
  "Listrac-Médoc", "Moulis", "Lalande-de-Pomerol", "Fronsac", "Canon-Fronsac", "Côtes de Bourg", "Blaye", "Côtes de Castillon", "Montagne-Saint-Émilion", "Lussac-Saint-Émilion", "Loupiac", "Cadillac", "Sainte-Croix-du-Mont",
  "Chablis Premier Cru", "Chablis Grand Cru", "Petit Chablis", "Aloxe-Corton", "Savigny-lès-Beaune", "Chorey-lès-Beaune", "Santenay", "Saint-Aubin", "Auxey-Duresses", "Monthélie", "Saint-Romain", "Pernand-Vergelesses", "Ladoix", "Fixin", "Marsannay", "Morey-Saint-Denis", "Clos de Vougeot", "Vougeot", "Rully", "Montagny", "Saint-Véran", "Viré-Clessé", "Mâcon-Villages", "Bourgogne Aligoté", "Hautes-Côtes de Nuits", "Hautes-Côtes de Beaune", "Irancy", "Crémant de Bourgogne",
  "Saint-Amour", "Chénas", "Chiroubles", "Régnié", "Côte de Brouilly", "Beaujolais-Villages",
  "Saint-Péray", "Côtes du Rhône Villages", "Rasteau", "Cairanne", "Lirac", "Ventoux", "Luberon", "Costières de Nîmes", "Beaumes-de-Venise", "Vinsobres", "Grignan-les-Adhémar",
  "Pouilly-sur-Loire", "Quincy", "Reuilly", "Touraine", "Montlouis-sur-Loire", "Saumur", "Saint-Nicolas-de-Bourgueil", "Anjou Villages", "Quarts de Chaume", "Bonnezeaux", "Crémant de Loire", "Muscadet Sèvre et Maine", "Cheverny", "Jasnières",
  "Crémant d'Alsace", "Alsace Grand Cru",
  "Bergerac", "Pécharmant", "Gaillac", "Fronton", "Marcillac", "Irouléguy", "Pacherenc du Vic-Bilh", "Saint-Mont", "Buzet", "Côtes de Gascogne",
  "Coteaux d'Aix-en-Provence", "Cassis", "Palette", "Bellet", "Les Baux-de-Provence",
  "Faugères", "Fitou", "La Clape", "Terrasses du Larzac", "Picpoul de Pinet", "Limoux", "Blanquette de Limoux", "Collioure", "Côtes du Roussillon", "Côtes du Roussillon Villages", "Rivesaltes", "Muscat de Rivesaltes", "Muscat de Frontignan",
  "Vin de Savoie", "Roussette de Savoie", "Apremont", "Chignin", "Seyssel", "Crépy",
  "Prosecco", "Valpolicella", "Amarone della Valpolicella", "Soave", "Montepulciano d'Abruzzo", "Vino Nobile di Montepulciano", "Bolgheri", "Etna", "Priorat", "Rías Baixas", "Cava", "Jerez", "Douro", "Vinho Verde", "Mosel", "Rheingau", "Napa Valley", "Mendoza",
];

// Cépages : nom, couleur la plus probable du vin.
export const GRAPE_COLORS = [
  ["Chardonnay", "blanc"], ["Savagnin", "blanc"], ["Sauvignon blanc", "blanc"], ["Sauvignon", "blanc"], ["Chenin", "blanc"], ["Riesling", "blanc"], ["Gewurztraminer", "blanc"],
  ["Pinot gris", "blanc"], ["Pinot blanc", "blanc"], ["Viognier", "blanc"], ["Sémillon", "blanc"], ["Muscadelle", "blanc"], ["Melon de Bourgogne", "blanc"], ["Aligoté", "blanc"],
  ["Marsanne", "blanc"], ["Roussanne", "blanc"], ["Vermentino", "blanc"], ["Rolle", "blanc"], ["Picpoul", "blanc"], ["Jacquère", "blanc"], ["Altesse", "blanc"], ["Gros manseng", "blanc"], ["Petit manseng", "blanc"],
  ["Sylvaner", "blanc"], ["Muscat", "blanc"], ["Grüner Veltliner", "blanc"], ["Albariño", "blanc"], ["Colombard", "blanc"], ["Ugni blanc", "blanc"],
  ["Pinot noir", "rouge"], ["Gamay", "rouge"], ["Poulsard", "rouge"], ["Ploussard", "rouge"], ["Trousseau", "rouge"], ["Merlot", "rouge"], ["Cabernet sauvignon", "rouge"], ["Cabernet franc", "rouge"],
  ["Syrah", "rouge"], ["Shiraz", "rouge"], ["Grenache", "rouge"], ["Mourvèdre", "rouge"], ["Carignan", "rouge"], ["Cinsault", "rouge"], ["Malbec", "rouge"], ["Côt", "rouge"], ["Tannat", "rouge"],
  ["Petit verdot", "rouge"], ["Mondeuse", "rouge"], ["Nebbiolo", "rouge"], ["Sangiovese", "rouge"], ["Tempranillo", "rouge"], ["Zinfandel", "rouge"], ["Pinotage", "rouge"], ["Négrette", "rouge"], ["Fer servadou", "rouge"],
];

const REGION_OF = [
  [/pauillac|margaux|julien|est[èe]phe|pessac|graves|[ée]milion|pomerol|m[ée]doc|bordeaux|sauternes|barsac|entre-deux/i, "Bordeaux"],
  [/chablis|meursault|montrachet|chambertin|musigny|roman[ée]e|nuits|pommard|volnay|beaune|corton|mercurey|givry|m[âa]con|fuiss[ée]|bourgogne/i, "Bourgogne"],
  [/beaujolais|morgon|moulin|fleurie|brouilly|juli[ée]nas/i, "Beaujolais"],
  [/ch[âa]teauneuf|gigondas|vacqueyras|r[ôo]tie|hermitage|joseph|cornas|condrieu|rh[ôo]ne|tavel/i, "Rhône"],
  [/sancerre|pouilly-fum|menetou|muscadet|vouvray|savenni|chinon|bourgueil|saumur|anjou|layon/i, "Loire"],
  [/alsace/i, "Alsace"], [/champagne/i, "Champagne"], [/jura|chalon|arbois|l'[ée]toile/i, "Jura"],
  [/madiran|cahors|juran[çc]on|monbazillac|bergerac|gaillac/i, "Sud-Ouest"], [/bandol|provence/i, "Provence"],
  [/languedoc|pic saint|corbi|minervois|chinian|banyuls|maury|roussillon|faug[èe]res/i, "Languedoc-Roussillon"],
  [/savoie|apremont|chignin|mondeuse|jacqu[èe]re/i, "Savoie"], [/corse|patrimonio|ajaccio/i, "Corse"],
  [/rioja|ribera/i, "Espagne"], [/chianti|barolo|barbaresco|brunello/i, "Italie"], [/porto/i, "Portugal"],
];

export function regionFor(text) {
  for (const [re, r] of REGION_OF) if (re.test(text)) return r;
  return "";
}

export function guessColor(text, appellation, fallback = "rouge") {
  const t = text.toLowerCase();
  if (/champagne|cr[ée]mant|brut\b|m[ée]thode traditionnelle|p[ée]tillant|mousseux|prosecco|\bcava\b/.test(t)) return "effervescent";
  if (/ros[ée]\b|tavel/.test(t)) return "rose";
  if (/sauternes|barsac|liquoreux|moelleux|vendanges tardives|grains nobles|porto|vin de paille|vin jaune|macvin/.test(t)) return /vin jaune/.test(t) ? "blanc" : "liquoreux";
  if (/\bblanc\b|white|chardonnay|sauvignon|riesling|chenin|viognier|gewurz|savagnin|chablis|meursault|montrachet|sancerre|muscadet|condrieu|pouilly/.test(t)) return "blanc";
  if (/\brouge\b|\bred\b|merlot|cabernet|syrah|pinot noir|grenache|malbec|gamay|poulsard|trousseau/.test(t)) return "rouge";
  if (/chablis|meursault|sancerre|muscadet|condrieu/i.test(appellation || "")) return "blanc";
  return fallback;
}

// ---------- Lecture d'étiquette tolérante aux erreurs d'OCR ----------
// Le texte est normalisé (majuscules, sans accents) et comparé mot à mot aux dictionnaires
// (appellations, cépages, couleurs) avec une distance d'édition proportionnelle à la longueur.
const fold = (s) => String(s || "").normalize("NFD").replace(/[̀-ͯ]/g, "").toUpperCase();
const toks = (s) => fold(s).replace(/[’`]/g, "'").split(/[^A-Z0-9']+/).filter(Boolean);
function lev(a, b, max) {
  if (Math.abs(a.length - b.length) > max) return max + 1;
  let prev = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    const cur = [i];
    let best = i;
    for (let j = 1; j <= b.length; j++) {
      cur[j] = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
      if (cur[j] < best) best = cur[j];
    }
    if (best > max) return max + 1;
    prev = cur;
  }
  return prev[b.length];
}
// Corrige les confusions classiques de l'OCR dans les nombres (O→0, I/l→1, S→5, B→8, Z→2).
const digitize = (w) => w.replace(/[OQD]/g, "0").replace(/[IL|!]/g, "1").replace(/S/g, "5").replace(/B/g, "8").replace(/Z/g, "2");

// Cherche une expression (1 à 5 mots) dans une liste de mots ; renvoie les positions trouvées.
function findPhrase(words, phrase, loose = false) {
  const pw = toks(phrase);
  const target = pw.join(" ");
  const max = loose ? Math.ceil(target.length / 4) : target.length <= 4 ? 0 : target.length <= 7 ? 1 : Math.min(3, Math.floor(target.length / 5));
  const hits = [];
  for (let i = 0; i + pw.length <= words.length; i++) {
    for (const span of new Set([pw.length, pw.length - 1, pw.length + 1])) { // mots collés ou coupés par l'OCR
      if (span < 1 || i + span > words.length) continue;
      const cand = words.slice(i, i + span).join(" ");
      const d = Math.min(lev(cand, target, max), lev(cand.replace(/ /g, ""), target.replace(/ /g, ""), max));
      if (d <= max) { hits.push({ at: i, len: span, d }); break; }
    }
  }
  return hits;
}

const COLOR_WORDS = [["BLANC", "blanc"], ["BLANCS", "blanc"], ["WHITE", "blanc"], ["ROUGE", "rouge"], ["ROUGES", "rouge"], ["RED", "rouge"], ["ROSE", "rose"],
  ["BRUT", "effervescent"], ["CREMANT", "effervescent"], ["MOUSSEUX", "effervescent"], ["PETILLANT", "effervescent"], ["EXTRA BRUT", "effervescent"],
  ["MOELLEUX", "liquoreux"], ["LIQUOREUX", "liquoreux"], ["VENDANGES TARDIVES", "liquoreux"], ["VIN DE PAILLE", "liquoreux"], ["VIN JAUNE", "blanc"]];
const PRODUCER_RE = /^(CHATEAU|CH\.|DOMAINE|DOM\.|CAVEAU|CAVE|CAVES|CLOS|MAISON|MAS|CELLIER|VIGNERONS|FRUITIERE|BODEGA|BODEGAS|TENUTA|WEINGUT|QUINTA|ESTATE|MANOIR|PRIEURE|ABBAYE|COUVENT|LES VIGNERONS|FAMILLE|VIGNOBLES|VIGNOBLE|HERITIERS|EARL|GAEC|SCEA)$/;
// Négociants et domaines signés d'une initiale : « M. Chapoutier », « E. Guigal », « J.L. Chave », « P. Jaboulet Aîné ».
const INITIAL_PRODUCER_RE = /(?:^|\s)((?:[A-Z]\s?\.\s?){1,2}-?\s?[A-ZÀ-Ý][A-Za-zÀ-ÿ'-]{3,}(?:\s+(?:A[IÎ]N[EÉ]|PERE|PÈRE|FILS|& FILS|ET FILS))?)/;
const CUVEE_RE = /CUVEE|RESERVE|VIEILLES VIGNES|PREMIER CRU|1ER CRU|GRAND CRU|SELECTION|PRESTIGE|TRADITION/;

// extra : texte brut complet de l'OCR (mots peu sûrs compris), utilisé seulement pour confirmer un indice.
// Appellations qui ne produisent (presque) qu'une couleur : sert seulement si l'étiquette ne la dit pas.
const APPELLATION_COLOR = [
  [/^(pauillac|margaux|saint-julien|saint-est[èe]phe|pomerol|lalande|saint-[ée]milion|montagne|lussac|m[ée]doc|haut-m[ée]doc|listrac|moulis|fronsac|canon-fronsac|c[ôo]tes de castillon)/i, "rouge"],
  [/^(vacqueyras|gigondas|rasteau|vinsobres|morgon|fleurie|brouilly|c[ôo]te de brouilly|juli[ée]nas|moulin-[àa]-vent|ch[ée]nas|chiroubles|r[ée]gni[ée]|saint-amour|c[ôo]te-r[ôo]tie|cornas|madiran|cahors|bourgueil|saint-nicolas|pommard|volnay|gevrey|chambolle|vosne|morey|clos de vougeot|irancy|p[ée]charmant|fitou|barolo|barbaresco|brunello|chianti|amarone|valpolicella|ribera|priorat|vino nobile|bolgheri)/i, "rouge"],
  [/^(chablis|petit chablis|muscadet|pouilly-fum|pouilly-fuiss|pouilly-sur|condrieu|savenni|meursault|puligny|picpoul|saint-v[ée]ran|vir[ée]-cless|entre-deux-mers|bourgogne aligot|soave|r[íi]as baixas|vinho verde|jasni|crépy|roussette|apremont|chignin|seyssel)/i, "blanc"],
  [/^(sauternes|barsac|coteaux du layon|quarts de chaume|bonnezeaux|monbazillac|loupiac|cadillac|sainte-croix|banyuls|maury|rivesaltes|muscat de|beaumes|porto|macvin|jerez)/i, "liquoreux"],
  [/^(tavel)/i, "rose"],
];

export function heuristicParseLabel(raw, extra = "") {
  const lines = String(raw || "").split("\n").map((l) => l.replace(/[|_~«»"“”]/g, " ").replace(/\s+/g, " ").trim()).filter((l) => /[A-Za-zÀ-ÿ0-9]{2}/.test(l));
  const lineToks = lines.map(toks);
  const words = lineToks.flat();
  const allWords = words.concat(toks(extra));
  const flat = lines.join(" ");
  const isAddress = (i) => /\b\d{5}\b/.test(lines[i]) || /\b(RUE|ROUTE|CHEMIN|BP|CEDEX|TEL|WWW)\b/.test(fold(lines[i]));

  // Millésime : années plausibles, y compris lues avec des lettres (2O22) ; la plus fréquente l'emporte.
  const now = new Date().getFullYear(), yc = {};
  words.forEach((w) => { if (/^[0-9OQDILSBZ|!]{4}$/.test(w) && /\d{2}/.test(w)) { const y = Number(digitize(w)); if (y >= 1950 && y <= now) yc[y] = (yc[y] || 0) + 1; } });
  lines.forEach((l, i) => { if (isAddress(i)) toks(l).forEach((w) => { const y = Number(digitize(w)); if (yc[y] && /\d{5}/.test(l)) yc[y] -= 0.5; }); });
  const vintage = Number(Object.entries(yc).sort((a, b) => b[1] - a[1] || b[0] - a[0])[0]?.[0]) || "";

  // Appellation : meilleure correspondance (répétée, longue, sur une ligne « Appellation … Contrôlée », hors adresse).
  let appellation = "", best = 0;
  for (const a of KNOWN_APPELLATIONS) {
    let score = 0;
    lineToks.forEach((lt, i) => {
      for (const h of findPhrase(lt, a)) {
        let sc = 2 + toks(a).join("").length / 6 - h.d * 0.8;
        if (/APPELLATION|CONTROLEE|PROTEGEE|AOC|AOP|DOC/.test(fold(lines[i]))) sc += 2;
        if (isAddress(i)) sc = 0; // village du domaine dans l'adresse, pas l'appellation
        score += Math.max(0, sc);
      }
    });
    if (score > best) { best = score; appellation = a; }
  }
  // Appellation tronquée par l'OCR (« CÔTES DL… ») : début reconnu sur une ligne et dernier mot présent ailleurs (ex. JURA dans l'adresse).
  if (!appellation || best < 3) {
    for (const a of KNOWN_APPELLATIONS) {
      const pw = toks(a); if (pw.length < 3) continue;
      const head = pw.slice(0, -1).join(" "), last = pw[pw.length - 1];
      if (last.length < 4 || !allWords.some((w) => lev(w, last, 1) <= 1)) continue;
      let sc = 0;
      lineToks.forEach((lt, i) => { if (!isAddress(i) && findPhrase(lt, head, true).length) sc += 1; });
      if (sc && sc * 2.5 > best) { best = sc * 2.5; appellation = a; }
    }
  }

  // Cépages, couleur
  const grapes = GRAPE_COLORS.filter(([g]) => findPhrase(words, g).length).map(([g]) => g);
  const grapesClean = grapes.filter((g) => !grapes.some((o) => o !== g && o.startsWith(g))); // « Sauvignon blanc » plutôt que « Sauvignon »
  let color = "";
  for (const [w, c] of COLOR_WORDS) if (findPhrase(words, w).length) { color = c; break; }
  if (!color && grapesClean.length) color = GRAPE_COLORS.find(([g]) => g === grapesClean[0])[1];
  if (!color) color = guessColor(fold(flat).toLowerCase() + " " + (appellation || "").toLowerCase(), appellation, "");
  if (/champagne|cr[ée]mant|prosecco|cava/i.test(appellation)) color = "effervescent";
  if (!color && appellation) color = APPELLATION_COLOR.find(([re]) => re.test(appellation))?.[1] || "";

  // Producteur : ligne commençant (ou contenant) un mot-clé de producteur, sans l'adresse.
  let domaine = "";
  for (let i = 0; i < lines.length && !domaine; i++) {
    const t = lineToks[i];
    const k = t.findIndex((w, j) => PRODUCER_RE.test(w) || (w.length >= 5 && ["CHATEAU", "DOMAINE", "CAVEAU"].some((x) => lev(w, x, 1) <= 1)));
    if (k < 0) continue;
    const orig = lines[i].split(/\s+/);
    const start = Math.max(0, orig.length - t.length + k);
    domaine = orig.slice(start).join(" ").replace(/\b\d{5}\b.*$/, "").replace(/[^\p{L}\p{N}' .-]/gu, "").replace(/\s+/g, " ").trim();
    if (domaine.split(" ").length < 2) domaine = "";
  }
  if (!domaine) {
    for (let i = 0; i < lines.length && !domaine; i++) {
      if (isAddress(i)) continue;
      const m = lines[i].match(INITIAL_PRODUCER_RE);
      if (m && !/^(\d|AOC|AOP)/.test(m[1])) domaine = m[1].replace(/\s+/g, " ").replace(/\.\s?(?=\S)/g, ". ").trim();
    }
  }
  // « Mis en bouteille par / au domaine X » : ce qui suit est le producteur.
  if (!domaine) {
    const m = lines.map((l) => l.match(/mis(?:e)? en bouteilles? (?:par|au|à la|chez)\s+([^,.]{4,40})/i)).find(Boolean);
    if (m && !/propri[ée]t[ée]|domaine$|ch[âa]teau$/i.test(m[1].trim())) domaine = m[1].trim();
  }
  domaine = domaine.split(" ").slice(0, 6).join(" ").toLowerCase().replace(/(^|[\s'-])\p{L}/gu, (m) => m.toUpperCase());
  let cuveeLine = lines.find((l) => CUVEE_RE.test(fold(l)));
  // Nom de cuvée sans mot-clé (souvent en grande écriture manuscrite, ex. « Avarum ») : ligne courte de vrais mots,
  // au-dessus de l'appellation, qui n'est ni l'appellation, ni un cépage, ni le producteur, ni une mention légale.
  if (!cuveeLine) {
    const appLine = appellation ? lineToks.findIndex((lt) => findPhrase(lt, appellation).length) : lines.length;
    const LEGAL = /APPELLATION|ORIGINE|PROTEGEE|CONTROLEE|PRODUCT|PRODUIT|FRANCE|BOUTEILLE|CONTIENT|SULFITES|ALC|VOL|GRAND VIN|VIN DE|WINE/;
    for (let i = 0; i < (appLine < 0 ? lines.length : appLine); i++) {
      const lt = lineToks[i], f = fold(lines[i]);
      if (!lt.length || lt.length > 3 || isAddress(i) || LEGAL.test(f) || /\d/.test(f)) continue;
      if (!lt.every((w) => w.length >= 3 && /[AEIOUY]/.test(w) && !/(.)\1\1/.test(w)) || lt.join("").length < 4) continue;
      if (domaine && fold(domaine).includes(lt.join(" "))) continue;
      if (GRAPE_COLORS.some(([g]) => findPhrase(lt, g).length) || COLOR_WORDS.some(([w]) => findPhrase(lt, w).length) || PRODUCER_RE.test(lt[0])) continue;
      cuveeLine = lines[i].replace(/[^\p{L}' -]/gu, "").trim();
      cuveeLine = cuveeLine.charAt(0).toUpperCase() + cuveeLine.slice(1).toLowerCase();
      break;
    }
  }
  const name = (cuveeLine ? cuveeLine.replace(/[^\p{L}\p{N}' .-]/gu, "").trim() : grapesClean[0] || appellation || domaine || "").slice(0, 80);
  const pct = flat.match(/(\d{1,2}(?:[.,]\d)?)\s?%\s?(?:vol|alc)?/i);
  const alcohol = pct && Number(pct[1].replace(",", ".")) >= 5 && Number(pct[1].replace(",", ".")) <= 23 ? pct[1].replace(",", ".") : "";
  const regionWord = ["Bordeaux", "Bourgogne", "Jura", "Alsace", "Champagne", "Loire", "Rhône", "Provence", "Languedoc", "Savoie", "Corse", "Beaujolais"].find((r) => findPhrase(allWords, r).length);
  const region = regionFor(appellation) || (regionWord ? regionFor(regionWord) || regionWord : "");
  const found = [vintage, appellation, color, grapesClean.length, domaine, alcohol].filter(Boolean).length;
  return { name, domaine: domaine.slice(0, 80), appellation, region, color, vintage, grapes: grapesClean.join(", "), alcohol, found };
}

// Note de « vraisemblance » d'un texte OCR comme étiquette de vin (sert à choisir la meilleure lecture).
export function labelScore(text, extra = "") {
  const p = heuristicParseLabel(text, extra);
  const real = toks(text).filter((w) => w.length >= 3 && /[AEIOUY]/.test(w) && !/(.)\1\1/.test(w)).length;
  return (p.vintage ? 3 : 0) + (p.appellation ? 4 : 0) + (p.color ? 1.5 : 0) + (p.grapes ? 2.5 : 0) + (p.domaine ? 2 : 0) + (p.alcohol ? 1 : 0) + Math.min(real, 25) * 0.15;
}

// Le texte lu contient-il (à peu près) cette expression ? Sert à vérifier une proposition du LLM.
export function supportedBy(text, phrase) {
  const ws = toks(text), pw = toks(phrase);
  if (!pw.length) return false;
  if (findPhrase(ws, phrase, true).length) return true;
  // Sinon : au moins la moitié des mots significatifs retrouvés (mots coupés ou dans le désordre).
  const GENERIC = /^(CHATEAU|DOMAINE|CAVEAU|CAVE|CAVES|CLOS|MAISON|COTES|COTE|COTEAUX|GRAND|CRU|VIEILLES|VIGNES|CUVEE|RESERVE|SAINT|SAINTE|BLANC|ROUGE|ROSE|VIN|VINS|LES|DES|DU|DE|LA|LE)$/;
  const sig = pw.filter((w) => w.length >= 4 && !GENERIC.test(w));
  const hit = sig.filter((w) => ws.some((x) => lev(x, w, Math.ceil(w.length / 4)) <= Math.ceil(w.length / 4) || (x.length >= 4 && w.startsWith(x))));
  return sig.length > 0 && hit.length / sig.length >= 0.5;
}
