# Kart Party — course de karts, l'écran = hôte, les téléphones = manettes

**À lire en premier. Ne relire que les fichiers concernés par la tâche.**
Cahier des charges complet : `docs/PROMPT-KART.md`. Feuille de route : `docs/ROADMAP.md`.

- Code : https://github.com/the-dev-loic/KartParty (branche `main`)
- En ligne : https://the-dev-loic.github.io/KartParty/ (écran) et `/pad.html` (manette). Publié par `.github/workflows/pages.yml` à chaque push.

## Principe
- `index.html` = **hôte** (PC, TV, tablette). Tout le calcul du jeu tourne ici.
- `pad.html?room=ABCD` = **manette** sur téléphone (QR code affiché sur l'hôte). Envoie ses commandes à 60 Hz, reçoit un état à 10 Hz.
- Réseau, 2 moteurs derrière `transport.js` : **PeerJS** (WebRTC pair-à-pair, `0.peerjs.com`, version GitHub Pages ; ID hôte = `CONFIG.net.peerPrefix + code`) ou **WebSocket vers le serveur local** `server/server.mjs` quand la page est servie par lui (`/kp-server.js` → `window.KP_WS = true` ; le fichier du dépôt dit `false`).
- **2 modes choisis sur l'écran** (`netMode`, gardé en IndexedDB) : 📱 **Téléphones** (QR → `pad.html`, écran partagé) ou 🌐 **En ligne** (QR/lien → `play.html` : chaque PC a SA vue, joue au clavier ; l'hôte calcule tout et envoie un instantané du monde à 30 Hz).
- Style **réaliste** depuis v2.0 (matériaux physiques, tone mapping ACES, montagnes, lacs, sapins, château fort ; pilotes en casque intégral). Personnages originaux uniquement.

## Stack (aucune étape de build)
HTML + JS modules natifs + Three.js (`vendor/three.module.min.js`, importmap `"three"`) + `vendor/peerjs.min.js` (global `Peer`) + `vendor/qrcode.mjs`.
`package.json` ne sert qu'aux tests. HTTPS obligatoire sur téléphone (GitHub Pages).
Test local : `python3 -m http.server` → `http://localhost:8000` (l'hôte marche ; un vrai téléphone doit passer par l'URL GitHub Pages).

## Carte des fichiers
| Fichier | Rôle |
|---|---|
| `server/server.mjs` | **Serveur local sans dépendance** (Node 18+) : sert le jeu + relais WebSocket `/ws?role=host|client&code=` (salons, 1 hôte, l'écran a 30 s pour revenir), WebSocket RFC 6455 écrit à la main, refuse `.git`/`node_modules`/`server`. lanceurs **à la racine** (modèle CubeFront) : `start.bat` (chcp 65001, vérifie Node ≥ 18 sinon ouvre nodejs.org, `KP_OPEN=1` → le serveur ouvre le navigateur **une fois prêt**), `start.sh`, `ouvrir-pare-feu.bat` (admin, port 8080 réseau local) ; port pris → essaie les suivants ; `.gitattributes` garde les .bat en CRLF ; pages ouvertes en `file://` → message « lance start.bat ». Mode d'emploi `server/LISEZMOI.md` (réseau local, tunnel `cloudflared` gratuit sans compte pour Internet) |
| `play.html`, `src/online/main.js`, `styles/play.css` | **PC en ligne** : rejoindre (code, prénom, couleur, perso), `join{kind:'pc'}`, clavier flèches OU WASD (Espace/Maj dérape, E/Ctrl objet), `createGame` en **mode affichage** (`game.setRemote(true)`, `applySnapshot` sur `snap`, `syncPlayers` + `loadTrack` sur `roster`), HUD (place, tour, objet, décompte, résultats), sons, ping, reconnexion par jeton (`kp.pc.*`) |
| `src/core/config.js` | **Tous les réglages** (réseau, couleurs, manette, piste, kart, course, caméra) |
| `src/net/protocol.js` | Types de messages + `sanitize()` (validation de tout ce qui arrive) |
| `src/net/transport.js` | **Seule porte réseau** : `createHost(code, handlers)` / `createPad(code, handlers)`. Changer de techno = ne toucher que ce fichier |
| `src/net/room.js` | Salon : code, joueurs, places, **reconnexion par jeton** (place gardée), chef = 1er connecté |
| `src/host/main.js` | Hôte : Wake Lock, QR, liste des joueurs, latences, état 10 Hz, expulsion après 8 s de silence, **2 joueurs clavier** sur le même PC (`kbs` : « Flèches » = flèches, Maj droite dérape, Ctrl droit / 0 pavé / « . » objet ; « WASD » = WASD/ZQSD par touche physique `e.code`, Espace dérape, E / Maj gauche objet ; chacun rejoint à sa 1re touche de direction, a sa vue), **bouton « Lancer la course » / « Rejouer » : seul l'écran lance** (ou Entrée), **HUD par vue** (calques `.view` posés sur les rects de `game.views` ; classement dans le 4e quart si 3 joueurs), bannières par vue, vibrations (mur, choc, tour, arrivée). Une vue par joueur humain connecté (+ clavier). **Bots** (+/−, niveau, mémorisés) qui prennent les places libres. Records affichés au salon et aux résultats. **Mode réseau 📱/🌐** (`setNetMode`, lien/QR `pad.html` ou `play.html`, joueurs `kind:'pc'` marqués 💻 et **sans vue sur l'écran**, `snap` 30 Hz + `roster` aux PC). **Choix du circuit et du mode** (🏁 Course / 🏆 Grand Prix : 3 courses enchaînées, points 15-12-10-8-6-4-2-1, classement général, « Course suivante ▶ », podium). Nouveau record → fantôme enregistré. Outils 📤 partager le lien manette · 📲 installer · ⛶ plein écran · ⚙️ réglages (tours, vitesse, objets, **mode enfant**, fantôme, musique, effets) · 🔄 recharger. Panneau « course » à droite (mode, circuit, bots, record, Lancer) ; QR + joueurs à gauche : **le code du salon survit au rechargement** (sessionStorage) et les manettes reviennent seules |
| `src/core/game.js` | **Podium 3D** à la fin (`buildPodium` : à ~90 m de la piste, loin des arbres ; les 3 premiers face à la caméra, sauts + confettis ; vue unique pendant `results`), karts trop près d'une caméra masqués, **niveau de détail** par vue (`setKartDetail` : contours > 35 m, roues > 80 m), `setOptions({ speedMul, items, kid, ghost })`, **aide au pilotage** (`assist` : direction mélangée avec celle de la piste + pas de ralentissement hors piste ; si mode enfant ou `in.a` du téléphone), `loadTrack(id | définition)` (change de circuit, recrée les objets), **fantôme** (`setGhost`, enregistrement `r.trace` à 10 Hz pour les humains), `setLaps`. Phases `lobby → countdown → race → results`, simulation à pas fixe 60 Hz, grille de départ, chocs entre karts, **écran partagé** (`setViews(ids)` : 1 = plein écran, 2 = haut/bas, 3-4 = quarts ; 1 caméra de poursuite par kart, scissor sur un seul canvas, `pixelRatio` réduit selon le nombre de vues), `views` (rects pour le HUD), `simulateSteps(n)` pour les tests. **En ligne** : `snapshot()` (phase, temps, circuit, karts `[id, …KF, offroad, item, position, tour, fini, temps]`, objets via `items.exportState`), `setRemote(true)` + `applySnapshot(s)` côté PC (pas de simulation, interpolation entre les 2 derniers instantanés, ~1 instantané de retard) |
| `src/track/spline.js` | Circuit = Catmull-Rom fermée ré-échantillonnée à 1 m ; `locate(x,z,hint)` → indice, distance, écart latéral. Si `def.heights` (une hauteur par point de contrôle) : `h[i]`, `hasRelief`, `heightAt(x,z)` (sol), `slope(i)`. Si `def.terrain { mountains, hills, rise, snow?, roam?, lakes[{x,z,r,y,depth,ice?,lava?,color?}], flats[{x,z,r,y}] }`, `theme.ground` = palette du sol (grass2, dirt, rock, rock2, sand, snow) ; `lakeAt(x,z)`, `bounds` ; `locate` refait une recherche complète si le kart est à > 40 m (raccourci) : collines + montagnes (bruit fbm/crêtes) qui montent avec la distance à la piste, lacs creusés, plateaux aplanis (château) |
| `src/track/builder.js` | Sol (grille en relief si `hasRelief`, + mer si `theme.water`), route + bordures (rubans DoubleSide), damier + arche, **bord de piste** (piles de pneus à l'extérieur des virages serrés, panneaux à chevrons avant chaque virage, drapeaux le long de la ligne droite, tribune avec public), décor du thème posé sur le sol, tout fusionné (1 appel) ; **feux de départ** (`group.userData.lights`, 3 rouges + 1 vert, pilotés par `game.updateLights`) |
| `src/track/decor.js` | Décors par thème (`theme.decor`) : **`desert`** (cactus, mesas, arbres morts), **`volcan`** (rochers noirs, arbres calcinés, cheminées de lave), **`neige`** (sapins enneigés, bonshommes de neige, chalets), **`alpes`** (sapins, rochers, chalets, rien au-dessus de la neige ni dans les lacs), **`chateau`** (château fort à `theme.castle` : 8 tours, remparts crénelés, donjon + alpes), anciens : `prairie` (arbres sucettes), `plage` (palmiers, parasols, châteaux de sable), `bonbons` (sucettes, sucres d'orge, cupcakes, château au centre) |
| `src/race/obstacles.js` | **Obstacles** (v2.3) : `def.obstacles` fixes (baril, caisse, rocher, cône, botte ; 1 maillage fusionné, le kart glisse le long), `def.movers` rochers qui roulent d'un bord à l'autre selon le **temps de course** (même position sur l'hôte et les PC en ligne, font tourner), `def.pads` bandes d'accélération (turbo `CONFIG.track.padBoost*`, ignorées avec l'aide au pilotage). `sp.avoid()` → liste pour l'évitement des bots et de l'aide |
| `tools/make-tracks.mjs` | **Génère les 6 circuits** + obstacles/turbos (sur les lignes droites, loin du départ et des boîtes, toujours un passage) (points + hauteurs + `terrain`) et vérifie : pas de croisement, pente ≤ 16 %, lacs/plateaux loin de la route. Modifier un circuit = éditer ce script puis `node tools/make-tracks.mjs` |
| `data/tracks/*.json` | Un circuit = `{ id, name, emoji, laps, width, seed, points[[x,z]…], heights?[…] (collines, une par point), theme{ sky, grass, road, curbA, curbB, decor, water?, decorCount } }`. Ajouter un circuit : le fichier + son id dans `CONFIG.tracks` (et `CONFIG.grandPrix.tracks` si besoin). Vérifier qu'il ne se croise pas (distance entre portions > largeur + 2 × wallMargin) |
| `src/race/kart.js` | Physique arcade (accélération, adhérence, hors-piste) ; **terrain ouvert** (v2.3, si `def.terrain` et sans aide) : plus de mur de piste, on **coupe à travers la map** (vitesse `roamMax`, pente du terrain, montée impossible au-delà de `maxClimb`, bord du monde `sp.bounds`), **lac** → `respawn` sur la route (eau/lave), **glace** (`lake.ice`) = adhérence ×0,18 ; avec l'aide/mode enfant : ancien mur invisible + **dérapage / mini-turbo** (bleu puis orange) + toupie quand touché (`spin`), **pente** (accélère en descente, freine en montée, kart penché, hauteur lissée), `topMul` (étoile, éclair, pièces) ; `k.steerIn` pour l'animation |
| `src/race/kartModel.js` | **Modèle du kart + pilote** : coque arrondie, nez, pare-chocs, pontons, aileron, pots, volant ; pilote avec corps, bras aux gants sur le volant, tête d'animal (museau, grands yeux + reflets, joues, sourire, oreilles par perso) ; roues avec jantes jaunes. Fusionné : 1 appel carrosserie + 1 pilote + 1 tête + 4 roues. `animateKartModel` : roues avant qui braquent, roulis, vibration, tête qui suit le virage, sauts de joie à l'arrivée (`k.celebrate`), arc-en-ciel d'étoile, étincelles aux roues arrière |
| `src/race/items.js` | **Objets** : 3 rangées de boîtes ❓ (2 `InstancedMesh` : cubes + faces « ? », `syncBoxes`) (réapparition 3 s), tirage selon la place (`data/items.json`, rattrapage), effets (turbo, banane posée, carapace verte qui rebondit, rouge à tête chercheuse, éclair qui rétrécit les autres, étoile invincible, bouclier, pièces = +vitesse), `hit()` (bouclier/étoile protègent), projectiles et contacts |
| `data/items.json` | Liste des objets (emoji, nom) + chances par tiers de classement |
| `src/race/bots.js` | Pilotes ordinateur : visent un point devant sur la piste, trajectoire qui ondule, freinent avant les virages, 3 niveaux (`CONFIG.bots.levels`), `BOT_NAMES` |
| `src/data/db.js` | **Seule porte vers IndexedDB** (repli en mémoire) : `profiles` (clé = jeton du téléphone : nom, couleur, perso, courses, victoires, podiums), `records` (meilleur temps + meilleur tour par circuit), `history`, `settings` (bots), `ghosts` (fantôme du record par circuit), `osmTracks` (ancien mode supprimé, gardé pour compatibilité) |
| `data/characters.json` | 8 animaux originaux (emoji, couleur, type d'oreilles) — partagé hôte/manette |
| `src/app/pwa.js` | Appli installable : service worker, bouton Installer (aide iPhone), partage natif / copie, recharger en gardant sa place |
| `sw.js`, `manifest.webmanifest` (écran), `manifest-pad.webmanifest` (manette), `icons/` | PWA : réseau d'abord (délai 3 s), cache en secours |
| `src/audio/sfx.js` | **Sons synthétisés WebAudio** (aucun fichier) : `unlock()` au 1er geste, `sfx.*` (décompte, départ, boîte, objet, turbo, choc, éclair, étoile, tour, arrivée…), moteur qui suit la vitesse moyenne des vues, `playMusic(thème)` (petite boucle par circuit + salon), `setVolumes` |
| `reglages.json` | Réglages de départ de l'écran (tours, vitesse 50/100/150cc, objets, mode enfant, fantôme, volumes) ; ensuite modifiés dans ⚙️ et gardés en IndexedDB (`settings.host`) |
| `src/race/ranking.js` | 4 quarts à passer dans l'ordre = 1 tour (**un quart peut être sauté** = raccourci), progression continue, classement |
| `src/render/style.js` | v2 : `toon()`/`toonColors()` = **MeshStandardMaterial** (noms gardés), `paint()` (carrosserie/casque brillants), `withOutline` ne fait plus rien, `mergeColored()`, **`withOutline(mesh)`** (contour BD : même géométrie gonflée le long des normales, faces arrière, 1 matériau partagé), `blobShadow(r)` (ombre ronde douce) |
| `src/render/sky.js` | Dôme de ciel en dégradé (rayon 1000 < far 1300 des caméras !) qui suit chaque caméra + 22 nuages fusionnés qui tournent doucement ; `setColors(couleur du thème)` |
| `src/render/particles.js` | **Particules** : 1 seul `Points` (900 max, shader rond), `emit(x,y,z,{vx,vy,vz,spread,color,size,life,gravity,growth,count})`, taille adaptée à la hauteur de chaque vue. Utilisé par `game.emitEffects` : poussière hors piste, fumée de dérapage, flammes du turbo, étoiles quand touché, confettis à l'arrivée |
| `src/ui/format.js` | Format du chrono, « 1er/2e » |
| `src/pad/main.js` | Manette : écran Rejoindre (**choix du personnage** et Inclinaison / Boutons, permission iOS demandée dans le tap Rejoindre ou au 1er toucher après rechargement), outils 📤 🔄 ⚙️ **toujours visibles, même avant de rejoindre**, panneau salon (personnage, « Essayer de rouler » — sinon on ne roule pas dans le menu ; **aucun bouton de lancement : seul l'écran lance**), panneau résultats, **🎁 affiche l'objet tenu** (🎲 pendant le tirage), réglages (sensibilité + volant de test, inverser, gaz auto, **aide au pilotage**, vibrations, installer, quitter), **reconnexion si l'écran se tait 3 s**, envoi 60 Hz, ping, reconnexion au retour de veille, Wake Lock |
| `src/pad/orientation.js` | Paysage forcé (rotation de `#app` si portrait). Tout l'UI de la manette vit dans `#app` |
| `src/pad/tilt.js` | Volant par inclinaison : angle = atan2(gy·côté, abs(gx)) sur la gravité `devicemotion` (signes iOS/Android opposés mais le produit est identique), côté suivi en continu, zéro = tenu droit (🎯 Recentrer le change), zone morte + courbe, `_simulate(gx,gy)` pour les tests |
| `styles/host.css`, `styles/pad.css` | Styles « gommes » ; v1.3 : panneaux en dégradé, feux tricolores du décompte (`#count .lamps`), bannières qui « popent », résultats à droite du podium ; manette avec boutons brillants en dégradé. ⚠️ Ne jamais filtrer des lignes CSS par un mot comme « city » : ça touche aussi « opa**city** » |
| `tests/v01.test.mjs` + `tests/mock-peer.js` | Test headless avec un **faux PeerJS** (BroadcastChannel) |

## Protocole (v2)
```
pad→host join{v,token,name,color,character,kind:'pad'|'pc'} · in{s,g,b,d,i,a,seq} · pick{character} · ping{ts} · rtt{ms}
host→pad welcome{playerId,token,slot,color,name,character,reconnected} · full · pong{ts} · state{phase,leader,players,character,item,rolling,coins,pos,lap,laps,finished} · rumble{ms}
host→PC  snap{ph,pt,rt,tr,laps,k[],it{b,t}} (30 Hz) · roster{players[],track}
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
`tests/v08.test.mjs` : **vrai serveur Node + vrais WebSockets** : écran en mode 🌐, 2 PC (`play.html`) + 1 téléphone, types/vues/💻, chaque PC voit tous les karts et suit le sien, gaz clavier du PC → kart rapide sur l'hôte et chez lui, course complète + résultats sur le PC, PC rechargé = même place.
`tests/v09.test.mjs` : 6 circuits, tour compté avec raccourci (hors piste, plus rapide), traversée du lac gelé, lave → retour sur la route, on ne traverse pas un obstacle, bande d'accélération = turbo.
`tests/v07.test.mjs` : objets coupés, mode enfant (finit 1 tour sans toucher la direction, reste sur la piste), 50cc < 150cc, sons sans erreur.
Perf mesurée (v1.3) : 1 vue + 4 karts ≈ 60 appels ; **4 vues + 7 karts en course ≈ 175 appels / 330 k triangles par image** (au départ, karts groupés : ~330 appels).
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

