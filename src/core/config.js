// Tous les réglages du jeu. Ne rien mettre en dur ailleurs.
export const CONFIG = {
  version: '0.1.0',
  net: {
    peerPrefix: 'kartparty-v1-',      // ID PeerJS de l'hôte = prefix + code salon
    codeLetters: 'ABCDEFGHJKMNPQRSTUVWXYZ', // sans I, L, O (confusions)
    codeLength: 4,
    inputHz: 60,                      // envoi des commandes par le téléphone
    stateHz: 10,                      // retour hôte → téléphone
    pingEveryMs: 1000,
    padTimeoutMs: 8000,               // sans message → joueur considéré absent (place gardée)
    reconnectDelayMs: 1500,
    // Serveurs ICE. Ajouter un TURN ici si un réseau bloque le pair-à-pair.
    iceServers: [
      { urls: 'stun:stun.l.google.com:19302' },
      { urls: 'stun:global.stun.twilio.com:3478' },
    ],
  },
  room: { maxPlayers: 8 },
  colors: ['#ff5d73', '#4cc9f0', '#ffd23f', '#7bd389', '#b388ff', '#ff9f43', '#f78fb3', '#5eead4'],
  pad: { tiltMaxDeg: 35, deadZone: 0.06 },
  // v0.1 : cube de test
  testCube: { speed: 14, reverse: 6, turn: 2.6, arena: 40 },
};
