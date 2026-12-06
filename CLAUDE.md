# Kart Party — course de karts, l'écran = hôte, les téléphones = manettes

**À lire en premier. Ne relire que les fichiers concernés par la tâche.**
Cahier des charges complet : `docs/PROMPT-KART.md`. Feuille de route : `docs/ROADMAP.md`.

- Code : https://github.com/the-dev-loic/KartParty (branche `main`)
- En ligne : https://the-dev-loic.github.io/KartParty/ (écran) et `/pad.html` (manette). Publié par `.github/workflows/pages.yml` à chaque push.

## Principe
- `index.html` = **hôte** (PC, TV, tablette). Tout le calcul du jeu tourne ici.
- `pad.html?room=ABCD` = **manette** sur téléphone (QR code affiché sur l'hôte). Envoie ses commandes à 60 Hz, reçoit un état à 10 Hz.
- Réseau **WebRTC pair-à-pair via PeerJS** (serveur de signalisation public `0.peerjs.com`). ID de l'hôte = `CONFIG.net.peerPrefix + code`.
- Style **enfantin / dessin animé** (comme Envol), personnages originaux uniquement.

## Stack (aucune étape de build)
HTML + JS modules natifs + Three.js (`vendor/three.module.min.js`, importmap `"three"`) + `vendor/peerjs.min.js` (global `Peer`) + `vendor/qrcode.mjs`.
`package.json` ne sert qu'aux tests. HTTPS obligatoire sur téléphone (GitHub Pages).
Test local : `python3 -m http.server` → `http://localhost:8000` (l'hôte marche ; un vrai téléphone doit passer par l'URL GitHub Pages).

## Carte des fichiers
| Fichier | Rôle |
|---|---|
| `src/core/config.js` | **Tous les réglages** (réseau, couleurs, manette, piste, kart, course, caméra) |
| `src/net/protocol.js` | Types de messages + `sanitize()` (validation de tout ce qui arrive) |
| `src/net/transport.js` | **Seule porte réseau** : `createHost(code, handlers)` / `createPad(code, handlers)`. Changer de techno = ne toucher que ce fichier |
| `src/net/room.js` | Salon : code, joueurs, places, **reconnexion par jeton** (place gardée), chef = 1er connecté |
| `src/host/main.js` | Hôte : Wake Lock, QR, liste des joueurs, latences, état 10 Hz, expulsion après 8 s de silence, joueur clavier (flèches + Espace), **bouton « Lancer la course » / « Rejouer » : seul l'écran lance** (ou Entrée), **HUD par vue** (calques `.view` posés sur les rects de `game.views` ; classement dans le 4e quart si 3 joueurs), bannières par vue, vibrations (mur, choc, tour, arrivée). Une vue par joueur humain connecté (+ clavier). **Bots** (+/−, niveau, mémorisés) qui prennent les places libres. Records affichés au salon et aux résultats. **Choix du circuit et du mode** (🏁 Course / 🏆 Grand Prix : 3 courses enchaînées, points 15-12-10-8-6-4-2-1, classement général, « Course suivante ▶ », podium). Nouveau record → fantôme enregistré. Outils 📤 partager le lien manette · 📲 installer · ⛶ plein écran · ⚙️ réglages (tours, vitesse, objets, **mode enfant**, fantôme, musique, effets) · 🔄 recharger. Panneau « course » à droite (mode, circuit, **villes réelles** (`#cities`, lignes `.cityrow` — ne pas réutiliser la classe `.city`, prise par l'écran Ma ville), **🗺️ Ma ville** + circuits enregistrés avec ✕ pour supprimer, bots, record, Lancer) ; QR + joueurs à gauche : **le code du salon survit au rechargement** (sessionStorage) et les manettes reviennent seules |
| `src/core/game.js` | `setOptions({ speedMul, items, kid, ghost })`, **aide au pilotage** (`assist` : direction mélangée avec celle de la piste + pas de ralentissement hors piste ; si mode enfant ou `in.a` du téléphone), `loadTrack(id | définition)` (change de circuit, recrée les objets), **fantôme** (`setGhost`, enregistrement `r.trace` à 10 Hz pour les humains), `setLaps`. Phases `lobby → countdown → race → results`, simulation à pas fixe 60 Hz, grille de départ, chocs entre karts, **écran partagé** (`setViews(ids)` : 1 = plein écran, 2 = haut/bas, 3-4 = quarts ; 1 caméra de poursuite par kart, scissor sur un seul canvas, `pixelRatio` réduit selon le nombre de vues), `views` (rects pour le HUD), `simulateSteps(n)` pour les tests |
| `src/track/spline.js` | Circuit = Catmull-Rom fermée ré-échantillonnée à 1 m ; `locate(x,z,hint)` → indice, distance, écart latéral. Si `def.heights` : `h[i]`, `hasRelief`, `heightAt(x,z)` (sol), `slope(i)` |
| `src/track/builder.js` | Sol (grille en relief si `hasRelief`, + mer si `theme.water`), décor posé sur le sol, route + bordures (rubans DoubleSide), damier + arche, décor du thème fusionné (1 appel) |
| `src/track/decor.js` | Décors par thème (`theme.decor`) : `prairie` (arbres sucettes), `plage` (palmiers, parasols, châteaux de sable), `bonbons` (sucettes, sucres d'orge, cupcakes, château au centre), `ville` (bâtiments OSM extrudés, enfoncés de 4 m pour les pentes ; **maisons cartoon ajoutées** si OSM en a peu : ~1 bâtiment / 30 m de piste) |
| `data/tracks/*.json` | Un circuit = `{ id, name, emoji, laps, width, seed, points[[x,z]…], theme{ sky, grass, road, curbA, curbB, decor, water?, decorCount } }`. Ajouter un circuit : le fichier + son id dans `CONFIG.tracks` (et `CONFIG.grandPrix.tracks` si besoin). Vérifier qu'il ne se croise pas (distance entre portions > largeur + 2 × wallMargin) |
| `src/race/kart.js` | Physique arcade (accélération, adhérence, hors-piste, mur invisible qui renvoie) + **dérapage / mini-turbo** (bleu puis orange) + toupie quand touché (`spin`), **pente** (accélère en descente, freine en montée, kart penché, hauteur lissée), `topMul` (étoile, éclair, pièces) + modèle 3D (tête d'animal, bulle de bouclier, arc-en-ciel d'étoile, rétréci par l'éclair) |
| `src/race/items.js` | **Objets** : 3 rangées de boîtes ❓ (réapparition 3 s), tirage selon la place (`data/items.json`, rattrapage), effets (turbo, banane posée, carapace verte qui rebondit, rouge à tête chercheuse, éclair qui rétrécit les autres, étoile invincible, bouclier, pièces = +vitesse), `hit()` (bouclier/étoile protègent), projectiles et contacts |
| `data/items.json` | Liste des objets (emoji, nom) + chances par tiers de classement |
| `src/race/bots.js` | Pilotes ordinateur : visent un point devant sur la piste, trajectoire qui ondule, freinent avant les virages, 3 niveaux (`CONFIG.bots.levels`), `BOT_NAMES` |
| `src/data/db.js` | **Seule porte vers IndexedDB** (repli en mémoire) : `profiles` (clé = jeton du téléphone : nom, couleur, perso, courses, victoires, podiums), `records` (meilleur temps + meilleur tour par circuit), `history`, `settings` (bots), `ghosts` (fantôme du record par circuit), `osmTracks` (circuits « Ma ville ») |
| `data/characters.json` | 8 animaux originaux (emoji, couleur, type d'oreilles) — partagé hôte/manette |
| `src/app/pwa.js` | Appli installable : service worker, bouton Installer (aide iPhone), partage natif / copie, recharger en gardant sa place |
| `sw.js`, `manifest.webmanifest` (écran), `manifest-pad.webmanifest` (manette), `icons/` | PWA : réseau d'abord (délai 3 s), cache en secours |
| `src/audio/sfx.js` | **Sons synthétisés WebAudio** (aucun fichier) : `unlock()` au 1er geste, `sfx.*` (décompte, départ, boîte, objet, turbo, choc, éclair, étoile, tour, arrivée…), moteur qui suit la vitesse moyenne des vues, `playMusic(thème)` (petite boucle par circuit + salon), `setVolumes` |
| `reglages.json` | Réglages de départ de l'écran (tours, vitesse 50/100/150cc, objets, mode enfant, fantôme, volumes) ; ensuite modifiés dans ⚙️ et gardés en IndexedDB (`settings.host`) |
| `src/osm/picker.js` | **« Ma ville »** sur l'écran : carte Leaflet (chargée à la demande), recherche (Nominatim), 📍 autour de moi. **On touche UN point → 3 circuits proposés** (Rouge/Bleu/Vert, longueur Court/Moyen/Long, 🔄 autres) ; ou **✏️ Dessiner** au doigt sur une **couche `#drawLayer` posée au-dessus de la carte** (la carte ne capte plus le geste ; souris, doigt, stylet), tracé aimanté aux rues, points rouges là où ça passe trop près. Panneau compact ; en portrait il passe sous la carte. Les rues sont chargées une fois (rayon 1,3 km) ; les bâtiments seulement à la création, autour du circuit choisi |
| `src/osm/overpass.js` | `fetchRoads(bbox)` (rues seules, léger) puis `fetchDecor(bbox)` (bâtiments, arbres) ; pas de `service` (parkings, allées) ; 3 serveurs de secours, délai 30 s, cache mémoire ; `searchPlace()` |
| `src/osm/generate.js` | **Contrôle qualité** `checkLoop` : refuse aller-retour, boucle qui repasse à < 30 m d'elle-même (sinon le jeu confond deux morceaux de piste → murs bizarres, tours faux), trop court/long, trop de demi-tours. `proposeLoops` (400 essais de boucles à 3-5 étapes sur un cercle passant par le point, garde les 3 meilleures bien différentes), `snapDrawing` + `removeSpurs` (dessin → rues, sans zigzags) |
| `src/osm/graph.js` | Graphe des rues, nœud le plus proche (index spatial), **A\*** avec pénalité réglable pour les rues déjà prises |
| `src/osm/toTrack.js` | Boucle → lissage de Chaikin, **départ placé sur la portion la plus droite** (angles des carrefours arrondis) → points tous les 16 m → définition de circuit (`osm: true`, largeur 14 m, thème `ville`) + bâtiments à < 90 m (**ceux qui touchent la piste sont reculés**, jusqu'à 12 m ; supprimés seulement s'ils sont sur la route) + arbres |
| `src/osm/elevation.js` | **Relief réel** : altitudes Open-Meteo (100 points/requête) → `gameHeights` (lissage, ×1,5, pente limitée à ~14 % sur la vraie distance entre points) → `def.heights` |
| `tools/build-cities.mjs` + `tools/cities.json` | **Villes réelles pré-fabriquées** : pour chaque ville (nom ou `center`), géocodage Nominatim, rues, 3 circuits vérifiés (court/moyen/long, différents), bâtiments, relief → `data/cities/<id>-<taille>.json` + `data/cities/index.json`. Utilise les mêmes modules `src/osm/*` que le jeu. `OUT_DIR`/`CITIES_FILE` pour tester avec un faux `fetch` (`node --import mock.mjs`) |
| `.github/workflows/cities.yml` | Workflow « Villes réelles » : lancé quand `tools/cities.json` change (ou à la main, option « refaire »), fabrique les circuits sur les serveurs GitHub (qui, eux, ont accès à OSM) et les commite ; `pages.yml` republie ensuite (`workflow_run`) |
| `src/osm/geo.js` | Projection lat/lon ↔ mètres autour du centre, distance |
| `tests/fixtures/overpass-grid.json`, `quartier-irregulier.json` | Faux quartiers pour tester sans Internet (grille ; rues tordues + impasses + rues parallèles à 18 m). Ne pas mettre « overpass » dans le nom d'un fichier que le test ne doit pas intercepter |
| `src/race/ranking.js` | 4 quarts à passer dans l'ordre = 1 tour, progression continue, classement |
| `src/render/style.js` | `toon()`, `toonColors()`, `mergeColored()` |
| `src/ui/format.js` | Format du chrono, « 1er/2e » |
| `src/pad/main.js` | Manette : écran Rejoindre (**choix du personnage** et Inclinaison / Boutons, permission iOS demandée dans le tap Rejoindre ou au 1er toucher après rechargement), outils 📤 🔄 ⚙️ **toujours visibles, même avant de rejoindre**, panneau salon (personnage, « Essayer de rouler » — sinon on ne roule pas dans le menu ; **aucun bouton de lancement : seul l'écran lance**), panneau résultats, **🎁 affiche l'objet tenu** (🎲 pendant le tirage), réglages (sensibilité + volant de test, inverser, gaz auto, **aide au pilotage**, vibrations, installer, quitter), **reconnexion si l'écran se tait 3 s**, envoi 60 Hz, ping, reconnexion au retour de veille, Wake Lock |
| `src/pad/orientation.js` | Paysage forcé (rotation de `#app` si portrait). Tout l'UI de la manette vit dans `#app` |
| `src/pad/tilt.js` | Volant par inclinaison : angle = atan2(gy·côté, abs(gx)) sur la gravité `devicemotion` (signes iOS/Android opposés mais le produit est identique), côté suivi en continu, zéro = tenu droit (🎯 Recentrer le change), zone morte + courbe, `_simulate(gx,gy)` pour les tests |
| `styles/host.css`, `styles/pad.css` | Styles « gommes » |
| `tests/v01.test.mjs` + `tests/mock-peer.js` | Test headless avec un **faux PeerJS** (BroadcastChannel) |

## Protocole (v2)
```
pad→host join{v,token,name,color,character} · in{s,g,b,d,i,a,seq} · pick{character} · ping{ts} · rtt{ms}
host→pad welcome{playerId,token,slot,color,name,character,reconnected} · full · pong{ts} · state{phase,leader,players,character,item,rolling,coins,pos,lap,laps,finished} · rumble{ms}
```
Jeton `kp.token` en localStorage du téléphone → même place après veille/rechargement.
Autres clés téléphone : `kp.name`, `kp.color`, `kp.room`, `kp.control` (`buttons`|`tilt`, défaut `tilt` sur écran tactile), `kp.sens` (0-100), `kp.invert`, `kp.autoGas`, `kp.assist`, `kp.vibrate`, `kp.character`. sessionStorage : `kp.rejoin` (🔄 manette), `kp.hostCode` (🔄 écran).

## Tests
`npm i && npm test` (Chrome dans `/usr/bin/google-chrome`). Vérifie : 4 manettes connectées, commande gaz reçue, ping affiché,
manette fermée → place gardée → rouverte = même place, paysage forcé, 0 erreur JS.
`tests/v02.test.mjs` : 3 karts autopilotés finissent 3 tours, classement = ordre d'arrivée, 0 erreur.
`tests/v03.test.mjs` : sens de l'inclinaison (Android, iOS, inversion, sensibilité, recentrer), 1→4 vues + calques HUD.
`tests/v04.test.mjs` : personnage choisi/changé, bots +/− et niveau, course avec bots qui finissent, record enregistré, Rejouer depuis le téléphone, 🔄 manette = même place, 🔄 écran = même code + manette revenue.
`tests/v05.test.mjs` : chaque objet (turbo, banane, bouclier qui bloque, verte qui touche, étoile, éclair, pièces, rattrapage), course de 5 bots qui ramassent/utilisent, objet affiché sur le téléphone.
`tests/v06.test.mjs` : rendu Plage/Château, Grand Prix complet (ordre, points, fin), fantôme présent après un record.
`tests/v07.test.mjs` : objets coupés, mode enfant (finit 1 tour sans toucher la direction, reste sur la piste), 50cc < 150cc, sons sans erreur.
`tests/v08.test.mjs` : 1 point → 3 circuits valides, 1 seule requête rues, Court/Long, quartier irrégulier (3 circuits valides à 9 endroits/longueurs, < 4 s, bots qui finissent sur 3 d'entre eux), aller-retour refusé, dessin réel à la souris sur la carte OK, bâtiment collé à la rue reculé (pas supprimé), création avec bâtiments + **relief** (colline simulée, pente ≤ 15 %), course, circuit gardé après rechargement.
Perf mesurée (1 vue, 4 karts) : Prairie ~32 appels, Château ~34 appels / ~38 k triangles.
Pièges tests : sur une page en arrière-plan, pas de rAF (`waitForFunction` avec `polling`), pas de `page.click` ; enrober les clics manette dans `setTimeout`.
Pièges : chaque page manette doit avoir son propre localStorage (le test préfixe les clés), et l'hôte doit être au premier plan (sinon les minuteries sont ralenties).

## Conventions
- Toute valeur réglable dans `config.js`. Axe d'avance : -Z.
- Après une modif : mettre à jour cette carte et `docs/ROADMAP.md`.
- `window.__kp` exposé sur l'hôte pour le debug.

## Pièges iOS
- Permission des mouvements à demander **dans un tap** (bouton Rejoindre ou bouton Inclinaison), redemandée à chaque lancement.
- Pas de verrouillage d'orientation → rotation CSS. Pas de `navigator.vibrate` sur iOS (retour visuel seulement).
- Wake Lock dispo depuis iOS 16.4 ; à redemander au retour de veille (fait dans `visibilitychange`).

## Ajouter une ville réelle
1. Ajouter `{ "id": "lausanne", "name": "Lausanne", "query": "Lausanne, Vaud, Suisse", "emoji": "🇨🇭" }` dans `tools/cities.json` (ou `"center": [lat, lon]`).
2. Pousser sur `main` : le workflow « Villes réelles » fabrique les 3 circuits, les commite, puis le site est republié (~2 min).
