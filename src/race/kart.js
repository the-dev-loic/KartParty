// Physique arcade d'un kart + son modèle 3D cartoon.
import * as THREE from 'three';
import { CONFIG } from '../core/config.js';

import { makeKartModel, animateKartModel } from './kartModel.js';
export const makeKartMesh = makeKartModel;

export function createKart(x, z, heading) {
  return { x, z, heading, vx: 0, vz: 0, speed: 0, drift: 0, driftCharge: 0, boost: 0, boostMul: 1, offroad: false, trackIndex: -1, lateral: 0 };
}

// input : { s, g, b, d }  —  sp : spline du circuit
export function stepKart(k, input, dt, sp, frozen = false) {
  const K = CONFIG.kart;
  const fx = -Math.sin(k.heading), fz = -Math.cos(k.heading);
  let fwd = k.vx * fx + k.vz * fz;
  let side = k.vx * -fz + k.vz * fx;

  // Position sur la piste
  const loc = sp.locate(k.x, k.z, k.trackIndex);
  k.trackIndex = loc.i; k.lateral = loc.lateral;
  k.offroad = Math.abs(loc.lateral) > sp.width / 2 + CONFIG.track.curbWidth;

  if (frozen) input = { s: 0, g: 0, b: 0, d: 0 };
  k.steerIn = input.s || 0;
  if (k.spin > 0) { // touché : on tourne sur soi-même, plus de contrôle, on ralentit fort
    k.spin -= dt; k.spinAngle = (k.spinAngle || 0) + dt * 14;
    input = { s: 0, g: 0, b: 0, d: 0 }; fwd *= Math.max(0, 1 - 3 * dt);
    if (k.spin <= 0) k.spinAngle = 0;
  }
  const boosting = k.boost > 0;
  if (boosting) k.boost -= dt; else k.boostMul = 1;
  const top = K.maxSpeed * (k.offroad && !boosting && !(k.star > 0) && !k.noOffroad ? K.offroadMax : 1) * k.boostMul * (k.topMul || 1);

  // Pente : ça accélère en descente, ça freine en montée
  if (sp.hasRelief) { const dir = -Math.sin(k.heading) * sp.tan[loc.i][0] - Math.cos(k.heading) * sp.tan[loc.i][1]; fwd -= CONFIG.kart.slopeAccel * sp.slope(loc.i) * dir * dt; }

  // Accélération / freinage
  if (boosting) fwd += K.accel * 2 * dt;
  else if (input.g) fwd += K.accel * dt * (1 - Math.max(0, fwd) / top * 0.6);
  else if (input.b) fwd -= (fwd > 0 ? K.brake : K.accel) * dt;
  else fwd -= Math.sign(fwd) * Math.min(Math.abs(fwd), K.coastDrag * dt);
  if (fwd > top) fwd -= Math.min(fwd - top, K.brake * dt);
  fwd = Math.max(-K.reverseMax, fwd);

  // Dérapage : bouton maintenu + direction + vitesse suffisante
  const D = K.drift;
  if (input.d && Math.abs(input.s) > 0.3 && fwd > D.minSpeed && !k.drift) k.drift = Math.sign(input.s);
  if (k.drift && (!input.d || fwd < D.minSpeed * 0.7)) {
    const lvl = D.levels.filter(l => k.driftCharge >= l).length;
    if (lvl > 0 && input.d === 0) { k.boost = D.boostTime[lvl - 1]; k.boostMul = D.boost[lvl - 1]; }
    k.drift = 0; k.driftCharge = 0;
  }
  if (k.drift) k.driftCharge += dt * D.chargePerSec * (0.6 + 0.6 * Math.abs(input.s) * Math.sign(input.s) * k.drift + 0.4);

  // Direction : plus vive à basse vitesse, en dérapage le kart pivote vers l'intérieur
  const speedFrac = Math.min(1, Math.abs(fwd) / K.maxSpeed);
  let steer = input.s;
  if (k.drift) steer = k.drift * (0.55 + 0.45 * Math.max(0, input.s * k.drift)) * D.turnBoost - (input.s * k.drift < 0 ? k.drift * 0.4 : 0);
  const turn = K.turnRate * (1 - (1 - K.turnAtSpeed) * speedFrac) * Math.min(1, Math.abs(fwd) / 4);
  k.heading -= steer * turn * dt * Math.sign(fwd || 1);

  // Adhérence : la vitesse latérale disparaît (moins en dérapage)
  const grip = k.drift ? D.grip : K.grip;
  side -= side * Math.min(1, grip * dt);

  const nfx = -Math.sin(k.heading), nfz = -Math.cos(k.heading);
  k.vx = nfx * fwd + -nfz * side;
  k.vz = nfz * fwd + nfx * side;
  k.x += k.vx * dt; k.z += k.vz * dt;
  k.speed = fwd;

  // Mur invisible : on renvoie le kart vers la piste
  const limit = sp.width / 2 + CONFIG.track.wallMargin;
  const loc2 = sp.locate(k.x, k.z, k.trackIndex);
  if (Math.abs(loc2.lateral) > limit) {
    const t = sp.tan[loc2.i], nx = -t[1], nz = t[0], sgn = Math.sign(loc2.lateral);
    const over = Math.abs(loc2.lateral) - limit;
    k.x -= nx * sgn * over; k.z -= nz * sgn * over;
    const vn = k.vx * nx + k.vz * nz;
    if (vn * sgn > 0) { k.vx -= nx * vn * (1 + K.wallBounce); k.vz -= nz * vn * (1 + K.wallBounce); }
    k.vx *= 0.92; k.vz *= 0.92;
    k.speed = k.vx * nfx + k.vz * nfz;
    k.drift = 0; k.driftCharge = 0;
    k.hitWall = true;
  } else k.hitWall = false;
}

export function updateKartMesh(mesh, k, dt, sp) {
  const y = sp?.hasRelief ? sp.h[k.trackIndex] + (Math.abs(k.lateral) > sp.width / 2 ? -0.1 : 0) : 0;
  k.y = k.y == null ? y : k.y + (y - k.y) * Math.min(1, dt * 12);
  mesh.position.set(k.x, k.y, k.z);
  if (sp?.hasRelief) { // le kart se penche avec la pente
    const dir = -Math.sin(k.heading) * sp.tan[k.trackIndex][0] - Math.cos(k.heading) * sp.tan[k.trackIndex][1];
    mesh.rotation.x = Math.atan(sp.slope(k.trackIndex) * dir);
  }
  mesh.rotation.y = k.heading + (k.drift ? k.drift * 0.35 : 0) + (k.spinAngle || 0);
  const ud = mesh.userData;
  ud.bubble.visible = k.shield > 0;
  mesh.scale.setScalar(k.shock > 0 ? 0.65 : 1);
  animateKartModel(mesh, k, dt, Math.min(1, Math.abs(k.speed) / CONFIG.kart.maxSpeed));
  const D = CONFIG.kart.drift, on = !!k.drift && k.driftCharge >= D.levels[0];
  ud.sparkMat.color.set(k.driftCharge >= D.levels[1] ? '#ff9f43' : '#4cc9f0');
  for (const sp2 of ud.sparks) { sp2.visible = on; if (on) { sp2.scale.setScalar(0.7 + Math.random() * 0.8); sp2.rotation.set(Math.random() * 6, Math.random() * 6, 0); } }
}
