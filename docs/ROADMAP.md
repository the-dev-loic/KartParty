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

## À faire
2. **v0.3 — À plusieurs** : écran partagé 1-4, classement, compte à rebours, résultats
3. **v0.4 — Le lobby** : choix perso/couleur, chef de salon qui lance, bots, profils IndexedDB
4. **v0.5 — Objets** : boîtes, 8 objets, vibrations, objet affiché sur le téléphone
5. **v0.6 — Contenu** : Plage, Château de bonbons, Grand Prix, records + fantôme
6. **v0.7 — Finition** : sons, musique, mode enfant, `admin.html`, PWA hors-ligne de l'hôte
7. **v0.8 — Ma ville (OpenStreetMap)** : voir `docs/PROMPT-KART.md` §7
8. Plus tard : bataille de ballons, classement en ligne (Supabase), relais WebSocket si WebRTC bloqué
