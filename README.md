# Cuvo : gestion de cave à vin

Application web (HTML/CSS/JS, sans build) qui tourne dans le navigateur, sur ordinateur ou téléphone.

## Lancer
Les modules JS ne se chargent pas en `file://`, il faut un petit serveur local :

- Windows : double-cliquer `lancer.bat`
- macOS / Linux : `./lancer.sh`
- ou à la main : `python -m http.server 8000` puis ouvrir http://localhost:8000

Pour scanner avec le téléphone, ouvrez l'adresse de l'ordinateur sur le réseau local (la caméra live demande du HTTPS ; sinon le bouton « Choisir une photo » ouvre directement l'appareil photo du téléphone).

## Fonctions
| Besoin | Où |
|---|---|
| Ajout / retrait en scannant l'étiquette | Boutons 📷 Scanner (entrée) et ⤴ Sortir (sortie). OCR Tesseract.js (fra+eng), extraction domaine/appellation/millésime/couleur, rapprochement avec les vins déjà en cave. |
| Temps de garde | Onglet Garde : frise des fenêtres de garde et apogées. Estimées par appellation + couleur (règles dans `js/data.js`) ou saisies dans la fiche. Alerte « à boire vite ». |
| Accord mets-vins | Onglet Accords : « poisson sauce citron » → vins de VOTRE cave classés. Règles intégrées + LLM optionnel. |
| Prix / quantité, valeur, assurance | Fiche vin (prix d'achat, valeur estimée, format). Onglet Valeur : totaux, répartition, inventaire assurance, export CSV, impression PDF. |
| Mise à jour auto | Enregistrement automatique (navigateur + fichier `cave.json` lié), synchro entre onglets, états de garde recalculés automatiquement, historique des entrées/sorties. |
| Synchro entre appareils | Réglages › Synchronisation : la même cave sur iPhone, iMac, etc., via un Gist secret GitHub (gratuit). Fonctionne hors ligne, fusion vin par vin. Voir plus bas. |
| Petit LLM | Par défaut : **Qwen3 dans le navigateur** via WebLLM (WebGPU, privé). « Automatique » = Qwen3 1.7B (≈ 1 Go) sur ordinateur, Qwen3 0.6B (≈ 0,4 Go) sur téléphone ; Qwen3 4B, Qwen2.5 et Llama au choix. Téléchargé une seule fois au premier scan puis gardé en cache (marche hors ligne). Il corrige la lecture OCR des étiquettes en champs propres et sert aux accords et questions. Sans WebGPU (iPhone avant iOS 26, vieux navigateurs), les dictionnaires seuls prennent le relais. Autres moteurs : Ollama local, API compatible OpenAI (LM Studio…), ou aucun. |
| Plusieurs caves | Réglages › Caves : maison, campagne, cave chez un caviste… Chaque vin est rattaché à une cave ; filtre, plan et statistiques par cave. |
| Plan de cave | Onglet Plan : casiers en grille (rangées × colonnes). Ranger, voir, déplacer ou sortir une bouteille case par case ; surlignage d'un vin ; « Plan » depuis la fiche. |
| Fiche complète | Toucher un vin : phases de garde (maturité, apogée, déclin), stock, rangement, achat (date, lieu, facture), critiques, tags, photo, dégustations, mouvements, lien « prix en ligne ». |
| Dégustations | ✍ sur un vin, ou « Noter » juste après une sortie : note sur 5, date, occasion, commentaire. Moyenne affichée, tri et filtre par note. |
| Recherche multicritère | « Plus de filtres » : cave, tag, millésimes, prix max, note, favoris, bouteilles non rangées. Recherche par mots sur tous les champs. |
| Statistiques | Onglet Stats & valeur : évolution des bouteilles et de la valeur, consommation mensuelle, répartition par couleur, région, appellation, millésime, cépage, format, état de garde et cave, carte des régions. |
| Assistant d'achat et listes | Onglet Achats & listes : autonomie au rythme actuel, besoins par région et couleur (racheter / surveiller / suffisant), favoris presque épuisés, listes « À acheter », « À goûter », « À offrir ». |
| Envies | Onglet Accords : « Quelle bouteille ouvrir ? » selon l'envie (soir tranquille, fête, grande occasion, réconfortant, léger, ne rien gâcher, découverte). « Copier ma cave pour un assistant IA » pour Claude, ChatGPT, Mistral… |
| Étiquettes QR | 🏷 Étiquettes QR (liste affichée) ou QR depuis la fiche : à imprimer et coller. L'appareil photo ouvre la fiche ; dans Cuvo, Scanner/Sortir reconnaît le QR (caméra ou photo). |
| Import / export | Réglages › Importer et exporter : tableur Excel ou CSV (colonnes reconnues, modifiables), facture en photo (OCR, + LLM si activé), export complet CSV ou Excel réimportable. |
| Guide | Onglet Guide : repères hors ligne par région et cépage, avec vos bouteilles correspondantes. |
| Partage | ↗ Partager la liste affichée ou un vin (partage du téléphone ou presse-papiers). |
| Personnalisation | Thèmes (Bordeaux, Cave voûtée, Champagne, Auto), couleur d'accent, affichage cartes/compact, devise, °C/°F, bouteilles/litres, seuil d'alerte, marge d'assurance. |

## Mettre l'app en ligne (HTTPS, pour l'iPhone)
Sur iPhone il faut une adresse **HTTPS** (caméra, presse-papiers, installation sur l'écran d'accueil). Hébergement statique gratuit, au choix :

**GitHub Pages** (recommandé, car la synchro utilise déjà GitHub)
1. Créez un dépôt (ex. `cuvo`) et envoyez-y le contenu de ce dossier (`index.html` à la racine) : `git init && git add . && git commit -m "Cuvo" && git branch -M main && git remote add origin https://github.com/<vous>/cuvo.git && git push -u origin main`.
2. Sur GitHub : *Settings › Pages › Build and deployment › Source : Deploy from a branch*, branche `main`, dossier `/ (root)`, *Save*.
3. Une minute après, l'app est sur `https://<vous>.github.io/cuvo/`.

Le dépôt peut rester public : il ne contient que le code, **vos données n'y sont pas** (elles sont dans le navigateur et dans le Gist secret). Pages sur un dépôt privé demande GitHub Pro (offert avec le GitHub Student Developer Pack).

**Netlify Drop** (sans Git) : https://app.netlify.com/drop, glissez-déposez le dossier, c'est en ligne en HTTPS. Créez un compte gratuit pour garder l'adresse (sinon le site expire).

**Installer sur l'iPhone** : ouvrez l'adresse dans Safari › bouton Partager › *Sur l'écran d'accueil*. Sur iMac : Safari › Fichier › *Ajouter au Dock* (ou installer depuis Chrome).

⚠ Sur iPhone, l'app de l'écran d'accueil et l'onglet Safari ont des stockages **séparés** : configurez la synchro dans celle que vous utilisez (l'app de l'écran d'accueil, en général).

## Synchronisation entre appareils (iPhone ↔ iMac)
**Principe** : chaque appareil garde sa copie complète (enregistrement auto, marche hors ligne). Une copie partagée est stockée dans un **Gist secret** de votre compte GitHub (un petit fichier `cuvo.json`). Toutes les 30 s quand l'app est ouverte, à chaque modification, au retour dans l'app et à la reconnexion, l'appareil télécharge le Gist, **fusionne** les deux versions et renvoie le résultat. Gratuit, aucun serveur à maintenir.

**Fusion** : vin par vin (et élément de liste par élément de liste), la version modifiée le plus récemment l'emporte, et les dégustations ajoutées sur deux appareils sont réunies ; une suppression se propage (sauf si le vin a été modifié après) ; l'historique des entrées/sorties est réuni. Donc sortir une bouteille sur l'iPhone dans la cave sans réseau et modifier un autre vin sur l'iMac donne bien les deux changements. Limite : si **le même vin** est modifié sur les deux appareils pendant qu'ils sont déconnectés, la dernière modification gagne. Les réglages d'affichage (nom, thème, devise…), les caves et les casiers du plan sont partagés ; les réglages du LLM restent propres à chaque appareil.

**1er appareil (iMac)**
1. Créez un jeton GitHub avec **uniquement** le droit `gist` : https://github.com/settings/tokens/new?scopes=gist&description=Cuvo (choisissez une expiration ; « No expiration » est possible pour éviter de le renouveler). Un jeton *fine-grained* avec la permission de compte *Gists : Read and write* marche aussi.
2. Dans l'app : Réglages › Synchronisation, collez le jeton, laissez l'ID du Gist vide, *Activer la synchronisation*. Le Gist est créé avec votre cave actuelle (ou retrouvé s'il existe déjà sur le compte).

**Autres appareils (iPhone)**
1. Sur l'iMac : Réglages › Synchronisation › *Ajouter un autre appareil* › *Copier*.
2. Sur l'iPhone : collez le code dans *Code de liaison* (presse-papiers universel Apple, ou AirDrop / Notes). La cave de l'iPhone est fusionnée avec celle du Gist.

Variante : collez sur l'iPhone le même jeton (l'app retrouve le Gist toute seule).

**Indicateur** : le nuage ☁ en haut est vert (synchronisé), orange (envoi en cours / modifications en attente), gris (hors ligne), rouge (erreur : survolez ou touchez pour réessayer).

**Sécurité** : un Gist secret n'est pas listé publiquement mais reste lisible par quiconque connaît son URL ; le jeton ne donne accès qu'à vos Gists. Il est stocké uniquement dans le navigateur de chaque appareil et n'est jamais inclus dans `cave.json`. Pour couper l'accès : supprimez le jeton sur https://github.com/settings/tokens.

**Secours manuel** (toujours disponible) : Réglages › *Télécharger cave.json* sur un appareil, puis *Ouvrir un fichier…* sur l'autre (attention : l'import remplace la cave de l'appareil).

## Ancien nom
L'app s'appelait « Cave Mouille ». Rien à faire : au premier lancement, les données du navigateur, la configuration de synchro et le fichier du Gist (`cave-mouille.json` → `cuvo.json`) sont repris automatiquement, et les anciens codes de liaison `CAVE1-…` restent acceptés. Si l'app est déjà en ligne, gardez la **même adresse** (stockage lié à l'adresse) ou, si vous changez d'adresse et que la synchro était activée, recollez le jeton sur la nouvelle adresse : la cave revient depuis le Gist.

## Structure
- `index.html`, `styles.css`
- `js/app.js` : interface, état, sauvegarde
- `js/data.js` : règles de garde, accords, analyse d'étiquette
- `js/llm.js` : fournisseurs LLM
- `js/scan.js` : caméra + OCR
- `js/sync.js` : synchronisation entre appareils (Gist GitHub, fusion)
- `js/insights.js` : consommation, assistant d'achat, évolution, envies
- `js/importer.js` : import CSV / Excel / facture, export tableur
- `js/qr.js` : étiquettes QR (génération, lecture)
- `js/guide.js` : guide des régions et cépages, carte
- `js/vendor/` : bibliothèques tierces copiées localement (QR, lecture QR, Excel), voir `js/vendor/README.md`

## Ollama (option)
```
ollama pull qwen2.5:1.5b
```
puis choisir « Ollama » dans les réglages.
