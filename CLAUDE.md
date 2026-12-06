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
| `src/host/main.js` | Hôte : Wake Lock, QR, liste des joueurs, latences, état 10 Hz, expulsion après 8 s de silence, joueur clavier (flèches + Espace), **bouton « Lancer la course » / « Rejouer »** (ou 🎁 du chef, ou Entrée), **HUD par vue** (calques `.view` posés sur les rects de `game.views` ; classement dans le 4e quart si 3 joueurs), bannières par vue, vibrations (mur, choc, tour, arrivée). Une vue par joueur humain connecté (+ clavier) |
| `src/core/game.js` | Phases `lobby → countdown → race → results`, simulation à pas fixe 60 Hz, grille de départ, chocs entre karts, **écran partagé** (`setViews(ids)` : 1 = plein écran, 2 = haut/bas, 3-4 = quarts ; 1 caméra de poursuite par kart, scissor sur un seul canvas, `pixelRatio` réduit selon le nombre de vues), `views` (rects pour le HUD), `simulateSteps(n)` pour les tests |
| `src/track/spline.js` | Circuit = Catmull-Rom fermée ré-échantillonnée à 1 m ; `locate(x,z,hint)` → indice, distance, écart latéral |
| `src/track/builder.js` | Herbe, route + bordures (rubans DoubleSide), damier + arche, arbres sucettes fusionnés (1 appel) |
| `data/tracks/prairie.json` | Points de contrôle, largeur, couleurs du circuit Prairie |
| `src/race/kart.js` | Physique arcade (accélération, adhérence, hors-piste, mur invisible qui renvoie) + **dérapage / mini-turbo** (bleu puis orange) + modèle 3D |
| `src/race/ranking.js` | 4 quarts à passer dans l'ordre = 1 tour, progression continue, classement |
| `src/render/style.js` | `toon()`, `toonColors()`, `mergeColored()` |
| `src/ui/format.js` | Format du chrono, « 1er/2e » |
| `src/pad/main.js` | Manette : écran Rejoindre (**choix Inclinaison / Boutons**, permission iOS demandée dans le tap Rejoindre), boutons multi-touch, volant affiché, réglages ⚙️ (sensibilité, inverser, gaz auto), envoi 60 Hz, ping, reconnexion au retour de veille, Wake Lock |
| `src/pad/orientation.js` | Paysage forcé (rotation de `#app` si portrait). Tout l'UI de la manette vit dans `#app` |
| `src/pad/tilt.js` | Volant par inclinaison : angle = atan2(gy·côté, abs(gx)) sur la gravité `devicemotion` (signes iOS/Android opposés mais le produit est identique), côté suivi en continu, zéro = tenu droit (🎯 Recentrer le change), zone morte + courbe, `_simulate(gx,gy)` pour les tests |
| `styles/host.css`, `styles/pad.css` | Styles « gommes » |
| `tests/v01.test.mjs` + `tests/mock-peer.js` | Test headless avec un **faux PeerJS** (BroadcastChannel) |

## Protocole (v1)
```
pad→host join{v,token,name,color} · in{s,g,b,d,i,seq} · menu{action} · ping{ts} · rtt{ms}
host→pad welcome{playerId,token,slot,color,name,reconnected} · full · pong{ts} · state{phase,leader,players,...} · rumble{ms}
```
Jeton `kp.token` en localStorage du téléphone → même place après veille/rechargement.
Autres clés téléphone : `kp.name`, `kp.color`, `kp.room`, `kp.control` (`buttons`|`tilt`, défaut `tilt` sur écran tactile), `kp.sens` (0-100), `kp.invert`, `kp.autoGas`.

## Tests
`npm i && npm test` (Chrome dans `/usr/bin/google-chrome`). Vérifie : 4 manettes connectées, commande gaz reçue, ping affiché,
manette fermée → place gardée → rouverte = même place, paysage forcé, 0 erreur JS.
`tests/v02.test.mjs` : 3 karts autopilotés finissent 3 tours, classement = ordre d'arrivée, 0 erreur.
`tests/v03.test.mjs` : sens de l'inclinaison (Android, iOS, inversion, sensibilité, recentrer), 1→4 vues + calques HUD.
Perf mesurée (1 vue) : ~32 appels de rendu, ~17 k triangles.
Pièges : chaque page manette doit avoir son propre localStorage (le test préfixe les clés), et l'hôte doit être au premier plan (sinon les minuteries sont ralenties).

## Conventions
- Toute valeur réglable dans `config.js`. Axe d'avance : -Z.
- Après une modif : mettre à jour cette carte et `docs/ROADMAP.md`.
- `window.__kp` exposé sur l'hôte pour le debug.

## Pièges iOS
- Permission des mouvements à demander **dans un tap** (bouton Rejoindre ou bouton Inclinaison), redemandée à chaque lancement.
- Pas de verrouillage d'orientation → rotation CSS. Pas de `navigator.vibrate` sur iOS (retour visuel seulement).
- Wake Lock dispo depuis iOS 16.4 ; à redemander au retour de veille (fait dans `visibilitychange`).
