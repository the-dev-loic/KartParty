# Kart Party — héberger les parties sur ton PC

Ton PC devient le serveur : il fait tourner la course, et chaque joueur a **sa propre vue** sur son PC (mode « 🌐 En ligne »).
Le mode « 📱 Téléphones » marche aussi avec ce serveur (téléphones = manettes, tout le monde regarde ton écran).

## 1. Installer Node (une seule fois)
https://nodejs.org → version « LTS ». Rien d'autre à installer : le serveur n'a aucune dépendance.

## 2. Lancer
1. Télécharge le jeu : https://github.com/the-dev-loic/KartParty/archive/refs/heads/main.zip et **dézippe-le** (clic droit → Extraire tout). Ne lance rien depuis l'intérieur du zip.
2. **Windows** : double-clic sur **`start.bat`** (à la racine du dossier). **Mac / Linux** : `sh start.sh`.
3. Une fenêtre noire affiche les adresses et ton navigateur s'ouvre tout seul sur l'écran hôte :
```
Écran hôte (ce PC)  : http://localhost:8080/
Pour tes amis       : http://192.168.1.42:8080/play.html
```
4. **Laisse cette fenêtre ouverte** pendant que vous jouez (la fermer = arrêter le serveur).

⚠️ Double-cliquer sur `index.html` ne marche pas (page blanche) : il faut passer par `start.bat`.

### Pare-feu Windows (important)
- La première fois, Windows demande « Autoriser l'accès ? » pour Node.js : coche **« Réseaux privés »** puis **Autoriser**.
- Tes amis n'arrivent pas à se connecter ? **Clic droit sur `ouvrir-pare-feu.bat` → Exécuter en tant qu'administrateur** (ouvre le port 8080 au réseau local seulement), puis relance `start.bat`.
- Vérifie que ton réseau est en **Privé** : Paramètres → Réseau et Internet → Wi-Fi (ou Ethernet) → ton réseau → Type de profil réseau : Privé.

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
- Autre port : `PORT=9000 node server/server.mjs` (Windows : `set PORT=9000` puis `start.bat`).
- Port 8080 déjà pris ? Le serveur essaie tout seul 8081, 8082… et affiche la bonne adresse.
- L'inclinaison des téléphones demande une adresse en **https** (le tunnel) ; en `http://192.168…`, utilise les boutons.
- Le serveur ne fait que relayer : la course est calculée dans l'onglet de l'écran hôte, garde-le ouvert et au premier plan.
