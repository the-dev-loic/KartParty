# Kart Party — héberger les parties sur ton PC

Ton PC devient le serveur : il fait tourner la course, et chaque joueur a **sa propre vue** sur son PC (mode « 🌐 En ligne »).
Le mode « 📱 Téléphones » marche aussi avec ce serveur (téléphones = manettes, tout le monde regarde ton écran).

## 1. Installer Node (une seule fois)
https://nodejs.org → version « LTS ». Rien d'autre à installer : le serveur n'a aucune dépendance.

## 2. Lancer
- **Windows** : double-clic sur `server/lancer.bat`
- **Mac / Linux** : `sh server/lancer.sh` (ou `node server/server.mjs`)

La fenêtre affiche les adresses, par exemple :
```
Écran (ce PC)      : http://localhost:8080/
Autres PC (réseau) : http://192.168.1.42:8080/play.html
```

## 3. Jouer
1. Sur ton PC, ouvre **http://localhost:8080/** → c'est l'écran hôte.
2. Choisis **🌐 En ligne** en haut du panneau de gauche. Le QR code et le lien deviennent ceux de `play.html`.
3. Les autres ouvrent le lien sur leur PC, tapent leur prénom → **Rejoindre**. Ils conduisent avec les flèches ou WASD.
4. Toi, tu peux jouer aussi au clavier sur l'écran hôte (flèches ou WASD), ou juste regarder.
5. **Lancer la course** depuis l'écran hôte (bouton ou Entrée).

## Jouer par Internet (amis pas chez toi)
Les adresses `192.168…` ne marchent que sur ton réseau. Pour Internet, le plus simple et gratuit, **sans compte** :
1. Télécharge `cloudflared` : https://developers.cloudflare.com/cloudflare-one/connections/connect-networks/downloads/
2. Pendant que le serveur tourne, dans une autre fenêtre : `cloudflared tunnel --url http://localhost:8080`
3. Il affiche une adresse `https://quelque-chose.trycloudflare.com` → ouvre-la sur ton PC (écran hôte), choisis 🌐 En ligne et envoie le lien affiché à tes amis.

L'adresse change à chaque lancement. Le tunnel passe par le port 443 : il marche aussi derrière les pare-feu d'école ou d'entreprise, et les téléphones en 4G passent.

## Bon à savoir
- Autre port : `PORT=9000 node server/server.mjs` (Windows : `set PORT=9000` puis `node server\server.mjs`).
- Pare-feu Windows : au premier lancement, autorise Node sur les « réseaux privés » sinon les autres PC ne te voient pas.
- L'inclinaison des téléphones demande une adresse en **https** (le tunnel) ; en `http://192.168…`, utilise les boutons.
- Le serveur ne fait que relayer : la course est calculée dans l'onglet de l'écran hôte, garde-le ouvert et au premier plan.
