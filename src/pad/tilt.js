// Volant par inclinaison. On lit le vecteur gravité (devicemotion) pour éviter
// les sauts de gamma d'Envol, et on mesure à la calibration quel bord est en haut.
import { CONFIG } from '../core/config.js';

let gx = 0, gy = 0, zero = 0, side = 1, enabled = false;

function onMotion(e) {
  const a = e.accelerationIncludingGravity;
  if (!a || a.x == null) return;
  gx = gx * 0.6 + a.x * 0.4;
  gy = gy * 0.6 + a.y * 0.4;
}

// Doit être appelé DANS un tap (iOS).
export async function enableTilt() {
  try {
    if (typeof DeviceMotionEvent !== 'undefined' && DeviceMotionEvent.requestPermission) {
      if ((await DeviceMotionEvent.requestPermission()) !== 'granted') return false;
    }
  } catch { return false; }
  if (!enabled) addEventListener('devicemotion', onMotion);
  enabled = true;
  setTimeout(calibrate, 300);
  return true;
}

// En paysage, la gravité est surtout sur x ; tourner le volant la fait passer sur y.
export function calibrate() {
  side = gx >= 0 ? 1 : -1; // bord gauche ou droit du téléphone vers le haut, mesuré physiquement
  zero = Math.atan2(gy * side, Math.abs(gx) || 0.0001) * 180 / Math.PI;
}

export function tiltSteer() {
  if (!enabled) return 0;
  const deg = Math.atan2(gy * side, Math.abs(gx) || 0.0001) * 180 / Math.PI - zero;
  let s = Math.max(-1, Math.min(1, deg / CONFIG.pad.tiltMaxDeg));
  if (Math.abs(s) < CONFIG.pad.deadZone) s = 0;
  return -s;
}
export const tiltEnabled = () => enabled;
