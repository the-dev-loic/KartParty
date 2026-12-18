# Feuille de route — Kart Party

## Fait
### v0.1 — Le lien
- Salon avec code à 4 lettres + QR code sur l'écran hôte
- Manette `pad.html` : prénom, couleur, paysage forcé, boutons ← → / Gaz / Frein / Dérapage / Objet (multi-touch), option inclinaison
- WebRTC pair-à-pair (PeerJS), commandes 60 Hz, latence affichée des deux côtés
- Reconnexion : place gardée par jeton après veille ou rechargement, chef de salon 👑
- Scène de test : un cube par joueur piloté depuis son téléphone ; joueur clavier sur l'hôte
- Test automatique headless (4 manettes simulées)

### v0.1.1
- Hôte possible sur téléphone (écran toujours allumé, salon compact)

### v0.2 — Conduire
- Circuit Prairie (spline) : route, bordures rouge/blanc, damier, arche, arbres sucettes
- Karts cartoon, physique arcade, hors-piste qui ralentit, murs invisibles, dérapage + mini-turbo
- Grille de départ, compte à rebours, 3 tours, chrono, classement, résultats, « Rejouer »
- Lancer depuis l'écran (bouton), le téléphone du chef (🎁) ou le clavier (Entrée)
- Téléphone : position et tour affichés, vibration sur choc / tour / arrivée

### v0.3 — À plusieurs
- Écran partagé : 1 vue par joueur (plein écran, haut/bas, quarts ; classement dans le 4e quart à 3 joueurs), HUD par vue
- Conduite par **inclinaison** refaite : choisie dès l'écran Rejoindre, sens corrigé (testé iOS/Android), volant affiché, 🎯 Recentrer
- Réglages ⚙️ sur la manette : sensibilité, inverser, gaz automatique
- Chocs entre karts (avec vibration)

### v0.4 — Le salon et l'appli
- 8 personnages animaux originaux (têtes sur les karts), choisis sur le téléphone avant ou après avoir rejoint
- Bots (0 à 7, Facile / Moyen / Difficile) qui complètent la grille ; réglage mémorisé
- Profils (stats par téléphone) et records par circuit en IndexedDB, affichés au salon et aux résultats
- Le chef lance / relance depuis son téléphone ; « Essayer de rouler » dans le salon
- **Appli installable** (écran + manette), 📤 partager le lien, ⛶ plein écran
- **🔄 Recharger sans perdre sa place** : manette (rejoint seule) et écran (garde le code, les manettes reviennent seules)
- Réglages de la manette accessibles avant de rejoindre (sensibilité avec volant de test, inverser, gaz auto, vibrations)

### v0.5 — Objets
- Seul l'écran lance / relance la course (plus de bouton sur les téléphones)
- Boîtes ❓ sur la piste, tirage selon la place (les derniers ont les meilleurs objets)
- 8 objets : 🍄 turbo, 🍌 banane, 🟢 carapace verte (rebondit), 🔴 carapace rouge (tête chercheuse), ⚡ éclair, ⭐ étoile, 🛡️ bouclier, 🪙 pièces (+ vitesse, perdues quand on est touché)
- Objet affiché dans chaque vue et sur le bouton 🎁 du téléphone, vibrations, bannières (« Aïe ! », « Protégé ! »)
- Les bots ramassent et utilisent les objets

### v0.6 — Contenu
- Circuits **Plage** 🏖️ (île, mer, palmiers, parasols) et **Château de bonbons** 🍭 (sucettes géantes, sucres d'orge, cupcakes, château)
- Choix du circuit et du mode sur l'écran : 🏁 Course ou 🏆 **Grand Prix** (3 courses, points, podium)
- **Fantôme** du record : kart transparent qui rejoue le meilleur temps du circuit

### v0.7 — Finition
- **Sons et musique** synthétisés (décompte, objets, chocs, turbo, tours, arrivée, moteur, une musique par circuit)
- **Réglages de l'écran** ⚙️ : tours (1-5), vitesse 50/100/150cc, objets oui/non, **mode enfant**, fantôme, volumes ; valeurs de départ dans `reglages.json`
- **Aide au pilotage** : pour tous (mode enfant) ou par téléphone (⚙️ de la manette)
- Salon réorganisé : QR + joueurs à gauche, choix de la course à droite

### v0.8 — Ma ville (OpenStreetMap)
- 🗺️ **Ma ville** sur l'écran : chercher un lieu (ou 📍 autour de moi), toucher 3 à 8 points dans des rues
- La boucle suit les vraies rues (A*, évite de repasser au même endroit), angles arrondis, longueur affichée
- Décor « ville » : vrais bâtiments du quartier en couleurs bonbon, arbres
- Circuits enregistrés (IndexedDB) et rejouables sans réseau, supprimables
- Données © contributeurs OpenStreetMap (attribution sur la carte et aux résultats)

### v0.8.1 — Ma ville refait
- On touche **un seul point** : le jeu propose **3 circuits** autour (Court / Moyen / Long, 🔄 autres propositions)
- **✏️ Dessiner** : suivre les rues au doigt, le tracé est aimanté aux rues (zigzags nettoyés)
- **Chaque circuit est vérifié** avant d'être proposé : jamais d'aller-retour ni de portion qui repasse trop près (cause des bugs : murs bizarres, karts renvoyés, tours mal comptés)
- Départ placé sur une ligne droite ; rues chargées une fois, bâtiments seulement à la création (plus rapide, moins de pannes)

### v0.8.2
- ✏️ Dessiner marche au doigt (couche de dessin au-dessus de la carte)
- Panneau « Ma ville » compact (sous la carte en portrait) ; textes inutiles retirés de l'écran

### v0.9 — Ma ville en relief
- **Dénivelé réel** (altitudes Open-Meteo) : la route monte et descend, le sol, les bâtiments, les objets et les caméras suivent ; ça accélère en descente et ça freine en montée
- **Bâtiments au bord des rues** : ils sont reculés au lieu d'être supprimés (avant, presque tous disparaissaient en ville)
- Maisons cartoon ajoutées là où OpenStreetMap a peu de bâtiments

### v0.9.1 — Villes réelles
- Circuits pré-fabriqués dans de vraies villes (première : **Payerne**), en court / moyen / long, prêts tout de suite et jouables sans Internet
- Fabriqués par GitHub depuis OpenStreetMap (vraies rues, bâtiments, relief), vérifiés comme ceux de « Ma ville »
- Ajouter une ville = une ligne dans `tools/cities.json`

### v1.0 — Nettoyage
- **Retrait du côté cartes réelles** (Ma ville, villes réelles, OpenStreetMap, Leaflet) : trop compliqué. Le relief reste dans le moteur pour faire des collines.

### v1.1 — Karts et pilotes
- Karts arrondis (aileron, pare-chocs, pots d'échappement, volant, jantes), pilotes avec corps, bras et grands yeux expressifs
- Animations : roues qui braquent, tête qui suit les virages, kart qui penche, sauts de joie à l'arrivée

### v1.2 — Ciel, contours et effets
- Ciel en dégradé avec gros nuages, contours noirs façon BD sur les karts et les objets, ombres douces
- Poussière dans l'herbe, fumée de dérapage, flammes du turbo, étoiles quand on est touché, confettis à l'arrivée
- Vraie banane et carapaces à motifs

### v1.3 — Circuits et interface
- Bord de piste : piles de pneus, panneaux fléchés avant les virages, drapeaux, tribune avec public ; **collines** sur les 3 circuits
- **Feux de départ** sur la banderole et à l'écran ; **podium 3D** avec les 3 premiers qui sautent de joie sous les confettis
- Interface plus soignée (écran et manette), musique plus entraînante (batterie, basse, mélodies)
- Plus fluide à 4 joueurs (boîtes regroupées, détail réduit au loin)

## À faire
2. Essai sur vrais téléphones et réglages au ressenti (vitesse, virages, inclinaison)
2. Plus tard : bataille de ballons, classement en ligne (Supabase), relais WebSocket si WebRTC bloqué


## v2.0 — Style réaliste ✅
- Fin du dessin animé : matériaux physiques, éclairage soleil + ciel, tone mapping, fumée douce, pilotes en casque.
- Terrain de ~1 km : collines, montagnes enneigées, roche dans les pentes, lacs avec plages.
- 3 nouveaux circuits (Col des Alpes, Tour du lac, Château fort), 900–1200 m, jusqu'à 35 m de dénivelé, lacets.
- Route avec lignes blanches, pointillés, bas-côtés en gravier ; sapins, rochers, chalets ; château fort sur un plateau.
- Idées suivantes : pont / croisement de pistes, tunnels, ombres portées, karts plus réalistes.

## v2.1 — 2 joueurs au clavier ✅
- Flèches et WASD sur le même PC, chacun sa vue, dérapage et objet au clavier. Aide au pilotage renforcée pour les nouveaux virages.

## v2.2 — Serveur local + mode en ligne ✅
- `server/` : serveur Node sans dépendance (fichiers + relais WebSocket), lanceurs Windows/Mac/Linux, mode d'emploi (réseau local, tunnel Cloudflare gratuit pour Internet).
- L'écran choisit 📱 Téléphones ou 🌐 En ligne ; en ligne, chaque PC a sa propre vue (`play.html`), clavier, HUD, reconnexion.
- Corrigé : Grand Prix lancé juste après le choix du mode pouvait partir sur l'ancien circuit.
- Suite possible : prédiction locale du kart (moins de latence ressentie), chat/emoji, salon visible depuis plusieurs écrans.

## v2.2.1 — Lancement façon CubeFront ✅
- `start.bat` / `start.sh` à la racine (vérifie Node, ouvre le navigateur une fois le serveur prêt), `ouvrir-pare-feu.bat`, port libre trouvé tout seul, message clair si on ouvre index.html en double-clic.

## v2.3 — Couper à travers la map, 6 circuits, obstacles, plus rapide ✅
- Terrain ouvert : plus de mur au bord de la route, on coupe par l'herbe et les collines (montagnes trop raides = infranchissables), lacs → plouf et retour sur la route, lac gelé glissant (Lac gelé), lave (Volcan). Un tour compte si on saute au plus un quart du circuit.
- 3 nouveaux circuits : Canyon rouge 🏜️, Volcan 🌋, Lac gelé ❄️ (décors désert, volcan, neige).
- Obstacles (barils, caisses, rochers, cônes, bottes de foin), rochers qui roulent, bandes d'accélération ; bots et aide au pilotage les évitent.
- Karts plus rapides (33 m/s au lieu de 26, accélération +30 %) ; l'aide au pilotage freine avant les virages et plafonne à 80 %.
- Idées : 2e coupe Grand Prix avec les nouveaux circuits, tremplins, ponts.

## v2.4 — Graphismes ✅
- Vraies ombres, reflets du ciel (carrosseries, casques, eau), asphalte/sol texturés, herbe en touffes, soleil et halo, eau qui ondule, décor découpé en morceaux (moins de calcul).
- Réglage Graphismes : Auto (haute à 1-2 vues, moyenne à 3-4), Basse, Moyenne, Haute.
- L'écran affiche l'IP du serveur local (QR et lien sans « localhost »).

## v2.5 — Mini-carte ✅
- Tracé, lacs, turbos et un point par kart ; au milieu de l'écran partagé, en bas à droite en plein écran, en bas à gauche sur les PC en ligne.

## v2.6 — Piment + personnalisation ✅
- Flèches corrigées (chevrons des turbos et panneaux de virage).
- Tremplins avec figures (turbo à l'atterrissage), départ canon, aspiration, secousses de caméra.
- Personnalisation : 4 karts, 4 roues, photo (sinon l'emoji du personnage) sur le casque et au dos ; l'écran autorise ou non karts et photos.
- Idées : pièces à ramasser sur la piste, objets bonus (bombe), coupe GP 2.

## v2.7 — Adrénaline ✅
- **Pièces sur la piste** : lignes dorées qui récompensent la bonne trajectoire (+1 🪙, plus de vitesse jusqu'à 10).
- **Ultra mini-turbo** : 3e niveau de dérapage (étincelles violettes), sons qui montent avec le niveau.
- **Dépassements annoncés** (« ▲ 2e ! », place qui saute en vert, son) et places perdues (« ▼ »).
- **Dernier tour** : bannière, fanfare et musique qui accélère ; **⏱ fin dans N s** après la 1re arrivée (écran, manette, PC).
- **Rattrapage** : un peu plus de vitesse loin derrière le 1er, les bots trop loin devant les humains ralentissent → courses serrées.
- **Trophées** de fin de course révélés un par un (tour le plus rapide, remontada, tireur d'élite, roi du dérapage, chasseur, collectionneur, voltigeur, roi du plongeon).
- **Niveaux de pilote** : XP par course (place, trophées, dépassements, pièces), niveau au salon, aux résultats et sur le téléphone (barre d'XP, « Niveau ⬆️ »).
- Corrigé au passage : un joueur qui n'a pas fini la course a quand même sa course comptée dans son profil.
- Idées : défis du jour, objectifs par circuit (médailles bronze/argent/or contre la montre), déblocages de karts par niveau.

## v3.0 — Graphismes et interface réalistes ✅
- Post-traitement « cinéma » : rendu HDR anticrénelé, halo lumineux (soleil, reflets, flammes), étalonnage, vignette, grain, aberration sur les bords, flou de vitesse pendant les turbos (par vue en écran partagé).
- Ciel atmosphérique avec vrais nuages qui dérivent, brume de la couleur de l'horizon.
- Sapins à 6 étages dentelés et ombrés, rochers bosselés, herbe plus fine avec pied sombre, plaques d'herbe sèche, carrosseries vernies.
- Nouvelle interface façon retransmission TV : verre fumé, police Barlow, compteur de vitesse, classement en tour, feux de départ réalistes, feuille de résultats ; manette et PC en ligne au même style.
- Qualité « moyenne » (écran partagé 3-4) : post-traitement sans ombres, pixelRatio 1,25 ; « basse » = sans post-traitement.
- Idées : occlusion ambiante, karts et pilotes plus détaillés (modèles glTF), herbe animée par le vent, pluie / nuit.
