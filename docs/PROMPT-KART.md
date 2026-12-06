# Prompt de lancement — « Kart Party » (course de karts, téléphones = manettes)

> Cahier des charges du projet. Les jalons faits sont cochés (voir `docs/ROADMAP.md`) ; une nouvelle session reprend au jalon suivant.

---

## 1. Ce que tu construis

Un jeu de course de karts façon Mario Kart, **multijoueur local en salon** :

- **L'hôte** = un écran partagé (PC, TV via navigateur, tablette, console avec navigateur). Il affiche le jeu en **écran partagé** : 1 vue par joueur (1 → plein écran, 2 → haut/bas, 3-4 → 4 quarts ; 5-8 → grille 2×4 ou vue « caméra commune » au choix).
- **Les manettes** = les **téléphones des joueurs**. Ils scannent un **QR code** affiché sur l'hôte (ou tapent un **code de salon à 4 lettres**) et la page manette s'ouvre dans le navigateur. **Aucune appli à installer.**
- Tout le **calcul du jeu tourne sur l'hôte** (physique, IA, objets, classement). Les téléphones envoient uniquement leurs commandes et reçoivent un petit retour (position, objet en main, vibration).

Objectif v1 : 2 à 4 joueurs, 3 circuits + mode « Ma ville », 8 objets, des bots pour compléter la grille, une partie lancée en moins de 30 secondes.

## 2. Contraintes et choix techniques

### Stack
- **HTML + JS modules natifs + Three.js** (dans `vendor/`, importmap), **sans étape de build** — même philosophie qu'Envol.
- Hébergement **statique HTTPS** : GitHub Pages. HTTPS obligatoire (iOS : capteurs, plein écran).
- Deux pages : `index.html` (hôte) et `pad.html` (manette). Le QR code pointe vers `pad.html?room=ABCD`.

### Réseau
- **WebRTC DataChannel pair-à-pair** via **PeerJS** (signalisation par le serveur public gratuit). L'hôte = pair `kartparty-v1-ABCD`.
- Tout le réseau derrière `src/net/transport.js` → remplaçable par un relais WebSocket (Cloudflare Worker / PartyKit) si un réseau bloque WebRTC. Serveur **TURN** optionnel dans la config.
- Reconnexion par `playerToken` (place gardée), départ d'un joueur → un bot prend sa place, Wake Lock sur la manette.

### Protocole
```
pad → host   { t:'join', v, token, name, color }
host → pad   { t:'welcome', playerId, token, slot, color, name, reconnected }
pad → host   { t:'in', s:-1..1, g, b, d, i, seq }      // direction, gaz, frein, dérapage, objet
pad → host   { t:'menu', action }                      // naviguer les menus depuis le tél
host → pad   { t:'state', phase, pos, lap, item, coins } // ~10 Hz
host → pad   { t:'rumble', ms }
```

### Manette
- **Paysage forcé** (rotation CSS). Modes **Inclinaison** (calibration, permission iOS dans un tap) ou **Boutons**, mémorisés.
- Gros boutons Gaz / Frein / Dérapage / Objet, retour haptique (visuel sur iOS).
- Affiche nom, couleur, position, tour, objet, pièces ; écran d'attente avec choix du perso et bouton Prêt.
- **Seul l'écran (l'hôte) lance et relance la course.** Les téléphones choisissent leur personnage et leurs réglages.

### Écran hôte
- Accueil : QR + code, joueurs connectés, bots ajoutables.
- Modes : Grand Prix (3 courses), Course simple, Contre-la-montre, **Ma ville**, Bataille de ballons (plus tard).
- Écran partagé via `setViewport/setScissor` sur un seul canvas ; mini-carte et classement au centre ; podium.
- Jouable au clavier / manette USB (Gamepad API) pour tester.

### Jeu
- Physique arcade maison : adhérence, **dérapage + mini-turbo**, tremplins, hors-piste lent, murs qui rebondissent.
- **Circuit = spline** (courbe + largeur) → route, bords, checkpoints, départ, chemin des bots. Un circuit = un fichier de données.
- Bots à 3 niveaux. Objets tirés selon la position : turbo, banane, carapace verte, carapace rouge, éclair, étoile, bouclier, pièces.
- Circuits : **Prairie**, **Plage**, **Château de bonbons**.

### Style
- **Enfantin / dessin animé** (couleurs bonbon, `MeshToonMaterial` 3 tons, interface « gommes »). Animaux mignons **originaux** uniquement.
- Perf avec 4 vues : 60 fps PC moyen, 30 fps tablette → décor fusionné, LOD, ombres pré-calculées, `pixelRatio` auto.

## 3. Données

- **Hôte — IndexedDB** (`src/data/db.js`) : `profiles`, `records`, `ghosts`, `history`, `settings`, `osmTracks`.
- **Téléphone — localStorage** : `kp.token`, `kp.name`, `kp.color`, `kp.character`, `kp.room`, `kp.control`, `kp.sens`, `kp.invert`, `kp.autoGas`, `kp.vibrate`.
- **Appli** : PWA installable (écran et manette), partage du lien, rechargement sans perdre sa place.
- **Fichiers JSON** : `data/tracks/*.json`, `data/characters.json`, `data/items.json`, `reglages.json` (+ `admin.html`).
- **v2** : classements en ligne via Supabase. IDs en UUID et dates ISO dès maintenant.

## 4. Architecture

```
index.html / pad.html / reglages.json / admin.html
src/core     config.js game.js loop.js
src/net      transport.js protocol.js room.js
src/host     main.js
src/pad      main.js orientation.js tilt.js
src/race     kart.js drift.js items.js ranking.js bots.js
src/track    spline.js builder.js tracks/*.js
src/osm      picker.js overpass.js graph.js toTrack.js
src/render   splitscreen.js style.js
src/ui       lobby.js hud.js results.js
src/data     db.js
src/audio    sfx.js
data/ tests/ docs/ CLAUDE.md
```

## 5. Jalons

1. ✅ **v0.1 — Le lien** : salon, QR, manette, cube piloté, latence, reconnexion.
2. ✅ **v0.2 — Conduire** : kart, physique arcade, Prairie (spline), caméra de poursuite, tours + chrono.
3. ✅ **v0.3 — À plusieurs** : écran partagé 1-4, classement, compte à rebours, résultats.
4. ✅ **v0.4 — Le lobby** : perso/couleur, chef de salon, bots, profils IndexedDB.
5. ✅ **v0.5 — Objets**.
6. ✅ **v0.6 — Contenu** : Plage, Château de bonbons, Grand Prix, records + fantôme.
7. ✅ **v0.7 — Finition** : sons, musique, mode enfant, `admin.html`, PWA hors-ligne de l'hôte.
8. ✅ **v0.8 — Ma ville (OpenStreetMap)** : voir §7.
9. ✅ **v0.9 — Ma ville en relief** : dénivelé réel, bâtiments au bord des rues.
10. Plus tard : bataille de ballons, Supabase, relais WebSocket, variante Google 3D Tiles.

## 6. Règles de travail pour Claude

- Tenir à jour `CLAUDE.md` et `docs/ROADMAP.md` après chaque jalon.
- Toute valeur réglable dans `core/config.js`, jamais en dur.
- Tests headless à chaque jalon (faux PeerJS de `tests/mock-peer.js`).
- Mesurer les perfs avec 4 vues et noter les chiffres dans `CLAUDE.md`.
- Commits petits, un jalon = une version (GitHub Release).
- Expliquer en français simple ce qui a été fait et comment tester sur téléphone.

## 7. Mode « Ma ville » (OpenStreetMap) — jalon v0.8

Courir sur les **vraies rues** d'un quartier, redessinées dans le style cartoon du jeu. Gratuit, léger, sans clé.

### Déroulé pour le joueur
1. Sur **l'écran** (seul l'hôte décide), on choisit « 🗺️ Ma ville » → une carte s'ouvre (**Leaflet** + tuiles OSM, avec la mention « © contributeurs OpenStreetMap »).
2. Il cherche un lieu (adresse via **Nominatim**, 1 requête/s max, avec un en-tête d'identification) ou utilise « Autour de moi » (géolocalisation, seulement s'il le demande).
3. Il **touche un seul point** : le jeu **propose 3 circuits** sur les vraies rues autour (Court / Moyen / Long, « Autres circuits »). Ou il **dessine** la boucle au doigt, aimantée aux rues.
4. Chaque circuit est **vérifié** (pas d'aller-retour, jamais à moins de 30 m de lui-même, longueur, demi-tours) avant d'être proposé. « Créer ce circuit » → bâtiments chargés autour, circuit enregistré.

### Technique
- **Routes et bâtiments** : une requête **Overpass API** sur la zone (rectangle autour du tracé + 150 m) : `highway=*` praticables (pas d'autoroute ni d'escaliers), `building=*` avec `height` ou `building:levels`, plus parcs, eau, arbres (`natural=tree`).
- **Tracé** : graphe des rues construit dans le navigateur, plus court chemin (A*) entre les points touchés, puis fermeture de la boucle. Conversion lat/lon → mètres (projection locale autour du centre). Lissage → **la même spline que les circuits normaux** : route, bords, checkpoints, chemin des bots et boîtes à objets viennent du moteur existant (`track/spline.js`). Largeur de piste fixe et confortable (ex. 14 m), quelle que soit la largeur réelle de la rue.
- **Décor** : bâtiments extrudés à leur vraie place (hauteur = `height` ou étages × 3 m, sinon 6-12 m aléatoire), avec toits ronds/pointus, couleurs bonbon, fenêtres en texture procédurale ; parcs en herbe + arbres sucettes ; eau animée. Tout ce qui est à plus de 60 m de la piste est simplifié ou supprimé (perf avec 4 vues).
- **Collisions** : seulement les bords de piste (les bâtiments sont du décor, jamais un piège).
- **Fichiers** : `src/osm/picker.js` (carte sur l'écran), `src/osm/overpass.js` (requête + cache), `src/osm/graph.js` (graphe + A*), `src/osm/toTrack.js` (boucle → spline + liste de décor), `src/track/decor.js` → `ville` (style du décor).
- **Données** : chaque quartier généré est enregistré dans IndexedDB `osmTracks` `{ id, name, center, points[], spline[], decor[], createdAt }` → rejouable sans réseau et sans redemander Overpass. Bouton « Mes circuits » dans le menu.
- **Respect des services gratuits** : 1 seule requête Overpass par circuit (mise en cache), délai et message clair si le serveur est saturé, possibilité de changer de serveur Overpass dans `config.js`. Attribution OSM affichée sur l'écran de chargement et les résultats.
- **Relief (v0.9)** : altitudes réelles (Open-Meteo), lissées, exagérées ×1,5, pente max ~14 % ; route, sol, décor, karts et caméras suivent ; la pente agit sur la vitesse.
- **Bâtiments** : ceux qui bordent la rue sont reculés (pas supprimés) ; maisons cartoon ajoutées si OSM en a peu.
- **Limites** : rues chargées dans un rayon de 1,3 km, ponts et tunnels ignorés.
- **Option plus tard** : variante « réaliste » avec Google Photorealistic 3D Tiles (clé payante, PC puissant seulement) ; le moteur de piste reste le même.

### Tests
Fixture Overpass enregistrée dans `tests/fixtures/` (pas d'appel réseau en test) → générer le circuit, vérifier que la boucle est fermée, que sa longueur est dans les bornes et qu'une course de bots se termine sans sortir de la piste.
