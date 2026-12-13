// Petit guide intégré (hors ligne) et carte schématique des régions.
// Textes rédigés pour Cuvo ; les durées de garde viennent des règles de data.js.

export const REGIONS = {
  Bordeaux: { country: "France", ll: [-0.55, 44.85], grapes: "Merlot, cabernet sauvignon, cabernet franc ; sémillon, sauvignon blanc", styles: "Rouges d'assemblage structurés (rive gauche plus tannique, rive droite plus ronde), blancs secs, liquoreux de Sauternes.", tip: "Les grands crus demandent souvent 8 ans et plus ; les Bordeaux génériques se boivent dans les 5 ans." },
  Bourgogne: { country: "France", ll: [4.8, 47.0], grapes: "Pinot noir, chardonnay, aligoté", styles: "Vins de terroir mono-cépage, hiérarchie régionale → village → premier cru → grand cru. Rouges fins, blancs de Chablis à Meursault.", tip: "Un village se boit vers 4–10 ans ; un grand cru peut dépasser 20 ans." },
  Beaujolais: { country: "France", ll: [4.6, 46.1], grapes: "Gamay", styles: "Rouges fruités et gouleyants ; les dix crus (Morgon, Moulin-à-Vent…) gagnent en profondeur.", tip: "Servir un peu frais ; les crus de garde vont jusqu'à 8–10 ans." },
  Rhône: { country: "France", ll: [4.8, 44.5], grapes: "Syrah (nord), grenache, mourvèdre (sud) ; viognier, marsanne, roussanne", styles: "Nord : syrah poivrée (Côte-Rôtie, Hermitage). Sud : assemblages solaires (Châteauneuf-du-Pape, Gigondas).", tip: "Les grandes syrahs du nord méritent 7 ans de cave minimum." },
  Loire: { country: "France", ll: [0.5, 47.3], grapes: "Chenin, sauvignon blanc, melon de Bourgogne ; cabernet franc", styles: "Blancs vifs (Sancerre, Muscadet), chenins secs à liquoreux (Vouvray, Layon), rouges frais (Chinon, Bourgueil).", tip: "Les chenins de garde évoluent magnifiquement sur 15 ans et plus." },
  Alsace: { country: "France", ll: [7.3, 48.2], grapes: "Riesling, gewurztraminer, pinot gris, muscat, sylvaner", styles: "Blancs aromatiques souvent mono-cépage, du sec aux vendanges tardives.", tip: "Les rieslings de grand cru gagnent à attendre 5–10 ans." },
  Champagne: { country: "France", ll: [4.0, 49.05], grapes: "Chardonnay, pinot noir, pinot meunier", styles: "Effervescents de méthode traditionnelle : bruts sans année, millésimés, blancs de blancs, rosés.", tip: "Un millésimé s'apprécie souvent après 8–10 ans." },
  Jura: { country: "France", ll: [5.7, 46.8], grapes: "Savagnin, chardonnay, poulsard, trousseau", styles: "Vin jaune élevé sous voile, blancs oxydatifs, rouges légers, vin de paille.", tip: "Le vin jaune se garde des décennies ; ouvrir quelques heures avant." },
  "Sud-Ouest": { country: "France", ll: [0.5, 44.0], grapes: "Tannat, malbec (côt), fer servadou ; petit et gros manseng", styles: "Rouges puissants (Madiran, Cahors), blancs secs et moelleux (Jurançon).", tip: "Madiran et Cahors s'assouplissent après 5–8 ans." },
  Provence: { country: "France", ll: [6.0, 43.5], grapes: "Grenache, cinsault, mourvèdre, rolle", styles: "Rosés pâles et secs, rouges de Bandol à base de mourvèdre.", tip: "Les rosés se boivent jeunes ; Bandol rouge se garde 10 ans et plus." },
  "Languedoc-Roussillon": { country: "France", ll: [3.3, 43.3], grapes: "Syrah, grenache, carignan, mourvèdre", styles: "Grande diversité : rouges ensoleillés, blancs du Midi, vins doux naturels (Banyuls, Maury).", tip: "Bon rapport qualité-prix ; la plupart se boivent entre 3 et 8 ans." },
  Savoie: { country: "France", ll: [6.2, 45.6], grapes: "Jacquère, altesse, mondeuse", styles: "Blancs alpins légers, rouges de mondeuse poivrés.", tip: "À boire plutôt jeune, à part les belles mondeuses." },
  Corse: { country: "France", ll: [9.1, 42.2], grapes: "Nielluccio, sciaccarellu, vermentinu", styles: "Rouges épicés, blancs de vermentinu, muscats du Cap Corse.", tip: "Patrimonio rouge se garde 5–10 ans." },
  Italie: { country: "Italie", grapes: "Nebbiolo, sangiovese, barbera, corvina…", styles: "Barolo et Barbaresco (Piémont), Chianti et Brunello (Toscane), Amarone (Vénétie).", tip: "Nebbiolo et Brunello sont de très longue garde." },
  Espagne: { country: "Espagne", grapes: "Tempranillo, garnacha, albariño…", styles: "Rioja et Ribera del Duero classés selon l'élevage (crianza, reserva, gran reserva).", tip: "Un gran reserva est commercialisé déjà prêt à boire." },
  Portugal: { country: "Portugal", grapes: "Touriga nacional, tinta roriz…", styles: "Portos (ruby, tawny, vintage), vins du Douro, vinho verde.", tip: "Un porto vintage se garde plusieurs décennies." },
};

export const GRAPES = [
  ["Cabernet sauvignon", "rouge", "Tanins fermes, cassis, cèdre ; base des grands Médoc."],
  ["Merlot", "rouge", "Rond et charnu, prune ; domine la rive droite de Bordeaux."],
  ["Cabernet franc", "rouge", "Frais, notes de framboise et de poivron ; Chinon, Saint-Émilion."],
  ["Pinot noir", "rouge", "Fin et aromatique (cerise, sous-bois) ; Bourgogne, Champagne."],
  ["Gamay", "rouge", "Fruité, peu tannique ; Beaujolais."],
  ["Syrah", "rouge", "Poivre, violette, fruits noirs ; Rhône nord."],
  ["Grenache", "rouge", "Chaleureux, fruits mûrs ; Rhône sud, Languedoc."],
  ["Mourvèdre", "rouge", "Dense, épicé, garde longue ; Bandol."],
  ["Tannat", "rouge", "Très tannique, demande du temps ; Madiran."],
  ["Malbec", "rouge", "Sombre et charpenté ; Cahors."],
  ["Nebbiolo", "rouge", "Rose, goudron, acidité et tanins élevés ; Barolo."],
  ["Sangiovese", "rouge", "Cerise acidulée, herbes ; Chianti, Brunello."],
  ["Tempranillo", "rouge", "Fruits rouges, vanille d'élevage ; Rioja."],
  ["Chardonnay", "blanc", "Du minéral (Chablis) au beurré (Meursault) selon terroir et élevage."],
  ["Sauvignon blanc", "blanc", "Vif, agrumes, buis ; Sancerre, Pouilly-Fumé."],
  ["Chenin", "blanc", "Acidité haute, coing, miel ; du sec au liquoreux en Loire."],
  ["Riesling", "blanc", "Tendu, citron, notes minérales qui évoluent vers le pétrole ; Alsace."],
  ["Gewurztraminer", "blanc", "Très aromatique, litchi et rose ; Alsace."],
  ["Viognier", "blanc", "Abricot, fleurs blanches ; Condrieu."],
  ["Savagnin", "blanc", "Noix, curry, élevé sous voile ; vin jaune du Jura."],
  ["Sémillon", "blanc", "Gras, cire d'abeille ; Sauternes, Graves."],
  ["Melon de Bourgogne", "blanc", "Léger et iodé ; Muscadet."],
];

// Contour schématique de la France (lon, lat), suffisant pour situer les régions.
const FRANCE = [[2.55,51.1],[1.85,50.95],[1.6,50.7],[1.6,50.2],[1.08,49.93],[0.1,49.5],[-0.3,49.3],[-1.1,49.4],[-1.3,49.7],[-1.9,49.7],[-1.6,49.2],[-1.5,48.65],[-2.0,48.65],[-3.0,48.8],[-4.0,48.7],[-4.75,48.4],[-4.4,48.0],[-4.3,47.8],[-3.4,47.7],[-2.8,47.5],[-2.2,47.25],[-2.0,46.9],[-1.8,46.5],[-1.2,46.15],[-1.1,45.6],[-1.2,45.2],[-1.25,44.6],[-1.4,44.0],[-1.5,43.4],[-1.75,43.35],[-1.0,43.0],[0.0,42.7],[1.0,42.6],[2.0,42.4],[3.15,42.45],[3.05,42.8],[3.3,43.2],[3.9,43.5],[4.6,43.4],[5.35,43.3],[6.0,43.1],[6.7,43.4],[7.3,43.7],[7.5,43.8],[7.6,44.2],[6.9,44.4],[7.0,45.0],[6.8,45.8],[6.1,46.2],[6.1,46.6],[7.0,47.3],[7.6,47.6],[7.8,48.6],[8.2,49.0],[7.0,49.15],[6.4,49.5],[5.8,49.55],[4.8,50.0],[4.2,49.95],[4.0,50.35],[3.0,50.8]];
const CORSE = [[9.4,43.0],[9.5,42.7],[9.4,42.0],[9.2,41.4],[8.8,41.6],[8.6,42.0],[8.7,42.5]];
const K = Math.cos((46 * Math.PI) / 180);
const proj = ([lon, lat]) => [(lon + 5.2) * K * 60, (51.4 - lat) * 60];

// Carte : bulles proportionnelles au nombre de bouteilles par région ; autres pays en liste.
export function mapSvg(stats, color = "var(--accent)") {
  const path = (pts) => "M" + pts.map((p) => proj(p).map((v) => v.toFixed(1)).join(",")).join("L") + "Z";
  const max = Math.max(1, ...Object.values(stats).map((s) => s.n));
  const bubbles = Object.entries(stats).filter(([r]) => REGIONS[r]?.ll).sort((a, b) => b[1].n - a[1].n).map(([r, s]) => {
    const [x, y] = proj(REGIONS[r].ll);
    const rad = 7 + Math.sqrt(s.n / max) * 22;
    return `<g class="map-pin" data-region="${r}"><title>${r} : ${s.n} bouteille${s.n > 1 ? "s" : ""}</title>
      <circle cx="${x.toFixed(1)}" cy="${y.toFixed(1)}" r="${rad.toFixed(1)}" fill="${color}" fill-opacity=".55" stroke="${color}"/>
      <text x="${x.toFixed(1)}" y="${(y + 4).toFixed(1)}" text-anchor="middle">${s.n}</text>
      <text class="lbl" x="${x.toFixed(1)}" y="${(y + rad + 12).toFixed(1)}" text-anchor="middle">${r}</text></g>`;
  }).join("");
  return `<svg viewBox="-10 -10 640 640" class="map-svg" role="img" aria-label="Carte des régions de la cave">
    <path d="${path(FRANCE)}" class="land"/><path d="${path(CORSE)}" class="land"/>${bubbles}</svg>`;
}
