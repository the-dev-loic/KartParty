// Pilotes ordinateur : visent un point devant eux sur la piste, avec une petite erreur
// de trajectoire propre à chaque bot. 3 niveaux (voir CONFIG.bots.levels).
import { CONFIG } from '../core/config.js';

export function createBrain(level, seed) {
  const L = CONFIG.bots.levels[level] || CONFIG.bots.levels[1];
  let t = seed * 13.7;
  return { L, t, line: 0, driftTimer: 0 };
}

export function botInput(brain, kart, sp, dt) {
  const L = brain.L;
  brain.t += dt;
  // trajectoire qui ondule doucement autour de la ligne idéale
  brain.line = Math.sin(brain.t * 0.37) * L.wander * sp.width * 0.35;
  const ahead = Math.round((L.lookAhead + Math.max(0, kart.speed) * 0.45) / sp.step);
  const i = (kart.trackIndex + ahead) % sp.N, p = sp.pts[i], tg = sp.tan[i];
  // obstacle sur la trajectoire dans les ~35 m : on vise l'espace libre le plus large de la route
  let line = brain.line;
  for (const o of sp.avoid?.() || []) {
    let di = o.n - kart.trackIndex; if (di < 0) di += sp.N;
    if (di <= 0 || di > 35 / sp.step) continue;
    if (Math.abs(o.lat - line) < o.r + 2.2) { const half = sp.width / 2 - 1.5, up = half - (o.lat + o.r), down = (o.lat - o.r) + half; line = up > down ? (o.lat + o.r + half) / 2 + 0.6 : (o.lat - o.r - half) / 2 - 0.6; }
  }
  const tx = p[0] + -tg[1] * line, tz = p[1] + tg[0] * line;
  const want = Math.atan2(-(tx - kart.x), -(tz - kart.z));
  let d = want - kart.heading;
  while (d > Math.PI) d -= 2 * Math.PI;
  while (d < -Math.PI) d += 2 * Math.PI;
  const s = Math.max(-1, Math.min(1, -d * L.steerGain));
  // virage serré devant → lever le pied
  const far = sp.tan[(kart.trackIndex + Math.round(30 / sp.step)) % sp.N], here = sp.tan[kart.trackIndex];
  const bend = 1 - (far[0] * here[0] + far[1] * here[1]);
  const slow = bend > L.brakeBend && kart.speed > CONFIG.kart.maxSpeed * L.cornerSpeed;
  const g = !slow && Math.random() < L.throttle ? 1 : 0;
  // dérapage dans les longs virages pour les meilleurs
  const dr = L.drift && Math.abs(s) > 0.55 && kart.speed > 15 ? 1 : 0;
  return { s, g, b: slow ? 1 : 0, d: dr, i: 0 };
}

export const BOT_NAMES = ['Biscotte', 'Pistache', 'Caramel', 'Noisette', 'Praline', 'Myrtille', 'Guimauve', 'Churros'];
