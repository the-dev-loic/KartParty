// Tous les réglages du jeu. Ne rien mettre en dur ailleurs.
export const CONFIG = {
  version: '2.7.0',
  net: {
    peerPrefix: 'kartparty-v1-',      // ID PeerJS de l'hôte = prefix + code salon
    codeLetters: 'ABCDEFGHJKMNPQRSTUVWXYZ', // sans I, L, O (confusions)
    codeLength: 4,
    inputHz: 60,                      // envoi des commandes par le téléphone
    stateHz: 10,                      // retour hôte → téléphone
    pingEveryMs: 1000,
    padTimeoutMs: 8000,               // sans message → joueur considéré absent (place gardée)
    reconnectDelayMs: 1500,
    hostSilenceMs: 3000,              // manette : sans nouvelles de l'écran → reconnexion
    snapHz: 30, // mode en ligne : instantanés du monde envoyés aux PC
    // Serveurs ICE. Ajouter un TURN ici si un réseau bloque le pair-à-pair.
    iceServers: [
      { urls: 'stun:stun.l.google.com:19302' },
      { urls: 'stun:global.stun.twilio.com:3478' },
      { urls: 'stun:stun.cloudflare.com:3478' },
    ],
  },
  room: { maxPlayers: 8 },
  colors: ['#ff5d73', '#4cc9f0', '#ffd23f', '#7bd389', '#b388ff', '#ff9f43', '#f78fb3', '#5eead4'],
  pad: { tiltMaxDeg: 28, tiltMinDeg: 12, tiltMaxDegLimit: 50, deadZone: 0.05, tiltCurve: 1.25, tiltSmoothing: 0.35, tiltSideLock: 6.5 },
  view: { maxPixelRatio: [2, 1.5, 1.25, 1.25] }, // selon le nombre de vues (1, 2, 3, 4)
  track: { padBoostTime: 0.9, padBoostMul: 1.35, terrainSegments: 90, worldPad: 380, worldCell: 4.5, worldMaxSeg: 230, subdiv: 12, sampleStep: 1, searchRange: 30, curbWidth: 1.2, wallMargin: 3.5, trees: 140, treeMinDist: 6, treeMaxDist: 45 },
  kart: {
    maxSpeed: 33,        // m/s (~120 km/h) — v2.3 : plus rapide
    accel: 21, brake: 36, reverseMax: 7, coastDrag: 5,
    turnRate: 2.6,       // rad/s à vitesse moyenne
    turnAtSpeed: 0.35,   // fraction de virage gardée à vitesse max (direction moins vive en vitesse)
    grip: 7,             // vitesse à laquelle la vitesse latérale disparaît
    offroadMax: 0.55,    // vitesse max dans l'herbe au bord de la route (fraction)
    roamMax: 0.62,       // vitesse max en coupant à travers la map (terrain ouvert)
    maxClimb: 1.0,       // pente au-delà de laquelle on ne peut plus monter (montagnes)
    wallBounce: 0.35,
    radius: 1.3, bump: 0.6, // chocs entre karts
    slopeAccel: 22,         // effet de la pente (≈ g × facteur arcade)
    drift: { minSpeed: 12, turnBoost: 1.45, grip: 2.2, chargePerSec: 1, levels: [0.8, 1.8, 3.0], boost: [1.25, 1.4, 1.55], boostTime: [0.7, 1.1, 1.5] }, // 3e niveau (v2.7) = ultra mini-turbo violet
  },
  bots: {
    max: 7, defaultCount: 3, defaultLevel: 1,
    levels: [
      { name: 'Facile',    lookAhead: 9,  steerGain: 2.2, wander: 0.6, throttle: 0.82, brakeBend: 0.10, cornerSpeed: 0.55, drift: false, startSkill: 0.1 },
      { name: 'Moyen',     lookAhead: 10, steerGain: 2.6, wander: 0.4, throttle: 0.93, brakeBend: 0.14, cornerSpeed: 0.70, drift: false, startSkill: 0.35 },
      { name: 'Difficile', lookAhead: 11, steerGain: 3.0, wander: 0.2, throttle: 1.00, brakeBend: 0.20, cornerSpeed: 0.85, drift: true, startSkill: 0.7 },
    ],
  },
  items: {
    boxRows: [0.18, 0.47, 0.76], boxesPerRow: 4, boxRespawn: 3, pickRadius: 2.2, rollTime: 1.2,
    life: { banane: 90, verte: 7, rouge: 9 }, shellSpeed: 42, redSpeed: 40, hitRadius: 1.7,
    spinTime: 1.1, turboTime: 1.3, turboMul: 1.45, starTime: 7, starMul: 1.15, shieldTime: 12,
    shockTime: 3.5, shockMul: 0.6, coinsPerItem: 3, maxCoins: 10, coinSpeedBonus: 0.015, coinsLostOnHit: 2,
    botUseDelay: [1.2, 4],
  },
  ghost: { hz: 10 },
  speedClasses: { '50cc': 0.78, '100cc': 1, '150cc': 1.2 },
  assist: { lookAhead: 10, gain: 3.2, blend: 0.75, maxSpeed: 0.8 }, // aide au pilotage (mode enfant / réglage manette)
  grandPrix: { tracks: ['prairie', 'plage', 'chateau'], points: [15, 12, 10, 8, 6, 4, 2, 1] },
  tracks: ['prairie', 'plage', 'chateau', 'desert', 'volcan', 'neige'],
  // v2.6 : du piment — tremplins/figures, départ canon, aspiration
  fun: { rampMinSpeed: 12, jumpFactor: 0.36, jumpMax: 12, gravity: 30, trickBoostTime: 1.0, trickBoostMul: 1.4,
    startWindow: 0.6, startBoostTime: 1.2, startBoostMul: 1.45,
    draftDist: 18, draftMinSpeed: 18, draftTime: 1.1, draftBoostTime: 0.9, draftBoostMul: 1.25 },
  // v2.7 : adrénaline — pièces sur la piste, rattrapage, dépassements, trophées, niveaux
  thrill: {
    coinRows: [0.06, 0.31, 0.6, 0.88], coinsPerRow: 6, coinGap: 3.2, coinRadius: 1.9, coinRespawn: 8,
    catchup: { enabled: true, dist: 120, bonus: 0.07, botAheadSlow: 0.06 }, // derrière le 1er : jusqu'à +7 % de vitesse ; bot loin devant le meilleur humain : jusqu'à −6 %
    posHold: 0.45,          // une place doit tenir ce temps avant d'être annoncée (pas de clignotement côte à côte)
    xp: { finish: 40, place: [60, 45, 35, 28, 22, 16, 10, 6], award: 25, overtake: 3, coin: 1, levelStep: 60 },
  },
  race: { laps: 3, countdown: 3, endAfterFirstSec: 25, gridSpacing: 5, gridRowGap: 10 },
  camera: { distance: 9, height: 4.2, lookAhead: 6, smooth: 6, fov: 62 },
};
