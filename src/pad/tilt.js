// Volant par inclinaison : le téléphone tenu en paysage comme un volant.
// On lit le vecteur gravité (devicemotion) dans le plan de l'écran :
//   - téléphone droit → gravité le long du grand côté (axe x)
//   - on tourne       → la gravité passe sur l'axe y → angle = atan2(gy·côté, |gx|)
// iOS et Android ont des signes opposés, mais le produit gy·côté est le même partout.
// Le côté (bord gauche ou droit en haut) est mesuré physiquement et suivi en continu.
import { CONFIG } from '../core/config.js';

const P = CONFIG.pad;
let gx = 0, gy = 0, side = 1, zero = 0, enabled = false, angle = 0;
let maxDeg = P.tiltMaxDeg, invert = false;

function onMotion(e) {
  const a = e.accelerationIncludingGravity;
  if (!a || a.x == null) return;
  const k = P.tiltSmoothing;
  gx += (a.x - gx) * k;
  gy += (a.y - gy) * k;
  if (Math.abs(gx) > P.tiltSideLock) side = Math.sign(gx); // téléphone retourné : on suit
}

// À appeler DANS un tap (exigence iOS). Renvoie true si l'inclinaison est disponible.
export async function enableTilt() {
  try {
    if (typeof DeviceMotionEvent === 'undefined') return false;
    if (DeviceMotionEvent.requestPermission && (await DeviceMotionEvent.requestPermission()) !== 'granted') return false;
  } catch { return false; }
  if (!enabled) addEventListener('devicemotion', onMotion);
  enabled = true;
  return true;
}

// Degrés d'inclinaison actuels (positif = tourné vers la droite).
function rawDeg() {
  if (Math.abs(gx) + Math.abs(gy) < 3) return angle; // téléphone à plat : on garde la dernière valeur
  angle = Math.atan2(gy * side, Math.abs(gx)) * 180 / Math.PI;
  return angle;
}

// « Recentrer » : la position actuelle devient le tout droit.
export function calibrate() { if (Math.abs(gx) > 2) side = Math.sign(gx); zero = rawDeg(); }

export function setSensitivity(deg) { maxDeg = Math.max(P.tiltMinDeg, Math.min(P.tiltMaxDegLimit, deg)); }
export function setInvert(v) { invert = !!v; }

// Direction ∈ [-1, 1] (droite positive), zone morte + petite courbe pour la précision au centre.
export function tiltSteer() {
  if (!enabled) return 0;
  let s = Math.max(-1, Math.min(1, (rawDeg() - zero) / maxDeg));
  const dz = P.deadZone;
  s = Math.abs(s) < dz ? 0 : Math.sign(s) * (Math.abs(s) - dz) / (1 - dz);
  s = Math.sign(s) * Math.pow(Math.abs(s), P.tiltCurve);
  return invert ? -s : s;
}
export const tiltEnabled = () => enabled;
// Tests : injecter une gravité simulée.
export function _simulate(x, y) { gx = x; gy = y; if (Math.abs(gx) > P.tiltSideLock) side = Math.sign(gx); }
