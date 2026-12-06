// Tous les réglages du jeu. Ne rien mettre en dur ailleurs.
export const CONFIG = {
  version: '0.9.1',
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
    // Serveurs ICE. Ajouter un TURN ici si un réseau bloque le pair-à-pair.
    iceServers: [
      { urls: 'stun:stun.l.google.com:19302' },
      { urls: 'stun:global.stun.twilio.com:3478' },
    ],
  },
  room: { maxPlayers: 8 },
  colors: ['#ff5d73', '#4cc9f0', '#ffd23f', '#7bd389', '#b388ff', '#ff9f43', '#f78fb3', '#5eead4'],
  pad: { tiltMaxDeg: 28, tiltMinDeg: 12, tiltMaxDegLimit: 50, deadZone: 0.05, tiltCurve: 1.25, tiltSmoothing: 0.35, tiltSideLock: 6.5 },
  view: { maxPixelRatio: [2, 1.5, 1.25, 1.25] }, // selon le nombre de vues (1, 2, 3, 4)
  track: { terrainSegments: 90, subdiv: 12, sampleStep: 1, searchRange: 30, curbWidth: 1.2, wallMargin: 3.5, trees: 140, treeMinDist: 6, treeMaxDist: 45 },
  kart: {
    maxSpeed: 26,        // m/s (~95 km/h)
    accel: 16, brake: 30, reverseMax: 7, coastDrag: 5,
    turnRate: 2.4,       // rad/s à vitesse moyenne
    turnAtSpeed: 0.35,   // fraction de virage gardée à vitesse max (direction moins vive en vitesse)
    grip: 7,             // vitesse à laquelle la vitesse latérale disparaît
    offroadMax: 0.5,     // vitesse max hors piste (fraction)
    wallBounce: 0.35,
    radius: 1.3, bump: 0.6, // chocs entre karts
    slopeAccel: 22,         // effet de la pente (≈ g × facteur arcade)
    drift: { minSpeed: 12, turnBoost: 1.45, grip: 2.2, chargePerSec: 1, levels: [0.8, 1.8], boost: [1.25, 1.4], boostTime: [0.7, 1.1] },
  },
  bots: {
    max: 7, defaultCount: 3, defaultLevel: 1,
    levels: [
      { name: 'Facile',    lookAhead: 9,  steerGain: 2.2, wander: 0.6, throttle: 0.82, brakeBend: 0.10, cornerSpeed: 0.55, drift: false },
      { name: 'Moyen',     lookAhead: 10, steerGain: 2.6, wander: 0.4, throttle: 0.93, brakeBend: 0.14, cornerSpeed: 0.70, drift: false },
      { name: 'Difficile', lookAhead: 11, steerGain: 3.0, wander: 0.2, throttle: 1.00, brakeBend: 0.20, cornerSpeed: 0.85, drift: true },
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
  assist: { lookAhead: 12, gain: 2.4, blend: 0.65 }, // aide au pilotage (mode enfant / réglage manette)
  grandPrix: { tracks: ['prairie', 'plage', 'chateau'], points: [15, 12, 10, 8, 6, 4, 2, 1] },
  tracks: ['prairie', 'plage', 'chateau'],
  osm: {
    overpassUrls: ['https://overpass.osm.ch/api/interpreter', 'https://overpass-api.de/api/interpreter', 'https://maps.mail.ru/osm/tools/overpass/api/interpreter', 'https://overpass.kumi.systems/api/interpreter', 'https://overpass.private.coffee/api/interpreter'],
    nominatimUrl: 'https://nominatim.openstreetmap.org/search',
    tileUrl: 'https://tile.openstreetmap.org/{z}/{x}/{y}.png',
    timeoutMs: 15000,
    roadTypes: ['primary', 'secondary', 'tertiary', 'unclassified', 'residential', 'living_street', 'pedestrian', 'primary_link', 'secondary_link', 'tertiary_link'], // pas de « service » (parkings, allées)
    roadRadius: 1300,         // m autour du point touché : rues chargées une seule fois
    decorMargin: 120,         // m autour du circuit choisi : bâtiments et arbres
    lengths: { court: 1000, moyen: 1600, long: 2400 },
    proposalAttempts: 400, proposalPenalty: 40, drawPenalty: 2, drawSampling: 45,
    minGap: 30,               // m : deux portions du circuit jamais plus proches (sinon le jeu les confond)
    minAlongSeparation: 90,   // m le long de la piste à partir desquels on vérifie
    maxHairpins: 3,
    maxAreaKm: 2.5,           // côté max de la zone
    minLength: 500, maxLength: 3500, // m
    reusePenalty: 6,          // rue déjà prise : 6× plus chère (évite les allers-retours)
    smoothing: 2, controlSpacing: 16, trackWidth: 14,
    buildingClearance: 1, maxBuildingPush: 12, decorRadius: 90,
    elevationUrl: 'https://api.open-meteo.com/v1/elevation', elevationScale: 1.5, maxGrade: 0.14, elevationSmoothing: 3, maxBuildings: 600, maxTrees: 300,
  },
  race: { laps: 3, countdown: 3, endAfterFirstSec: 25, gridSpacing: 5, gridRowGap: 10 },
  camera: { distance: 9, height: 4.2, lookAhead: 6, smooth: 6, fov: 62 },
};
