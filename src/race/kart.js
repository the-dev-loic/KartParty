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
  const free = !!sp.terrain && !k.noOffroad;               // terrain ouvert : on peut couper à travers la map
  const far = free && Math.abs(loc.lateral) > sp.width / 2 + 2; // vraiment hors de la route (relief du terrain)
  const lake = free ? sp.lakeAt(k.x, k.z) : null;
  k.onIce = !!(lake && lake.ice);

  if (frozen) input = { s: 0, g: 0, b: 0, d: 0 };
  k.steerIn = input.s || 0;
  if (k.spin > 0) { // touché : on tourne sur soi-même, plus de contrôle, on ralentit fort
    k.spin -= dt; k.spinAngle = (k.spinAngle || 0) + dt * 14;
    input = { s: 0, g: 0, b: 0, d: 0 }; fwd *= Math.max(0, 1 - 3 * dt);
    if (k.spin <= 0) k.spinAngle = 0;
  }
  const boosting = k.boost > 0;
  if (boosting) k.boost -= dt; else k.boostMul = 1;
  const offMul = k.onIce ? 0.9 : far ? K.roamMax : K.offroadMax;
  const top = K.maxSpeed * (k.offroad && !boosting && !(k.star > 0) && !k.noOffroad ? offMul : 1) * k.boostMul * (k.topMul || 1) * (k.catchMul || 1); // catchMul = rattrapage (v2.7)

  // Pente : ça accélère en descente, ça freine en montée (pente de la route, ou du terrain hors piste)
  if (far) { const g0 = sp.heightAt(k.x, k.z, loc.i), g1 = sp.heightAt(k.x + fx * 2, k.z + fz * 2, loc.i); fwd -= CONFIG.kart.slopeAccel * Math.max(-0.6, Math.min(0.6, (g1 - g0) / 2)) * dt; }
  else if (sp.hasRelief) { const dir = -Math.sin(k.heading) * sp.tan[loc.i][0] - Math.cos(k.heading) * sp.tan[loc.i][1]; fwd -= CONFIG.kart.slopeAccel * sp.slope(loc.i) * dir * dt; }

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
  const grip = (k.drift ? D.grip : K.grip) * (k.onIce ? 0.18 : 1);
  side -= side * Math.min(1, grip * dt);

  const nfx = -Math.sin(k.heading), nfz = -Math.cos(k.heading);
  k.vx = nfx * fwd + -nfz * side;
  k.vz = nfz * fwd + nfx * side;
  const ox = k.x, oz = k.z;
  k.x += k.vx * dt; k.z += k.vz * dt;
  k.speed = fwd;
  k.fell = false;

  if (free) { // terrain ouvert : pas de mur de piste, mais pentes trop raides, bord du monde et lacs
    k.hitWall = false;
    const B = sp.bounds;
    const steep = () => { const g0 = sp.heightAt(ox, oz, k.trackIndex), g1 = sp.heightAt(k.x, k.z, k.trackIndex), d = Math.hypot(k.x - ox, k.z - oz) || 1e-3; return (g1 - g0) / d > K.maxClimb; };
    if (k.x < B.x0 || k.x > B.x1 || k.z < B.z0 || k.z > B.z1 || (Math.abs(sp.locate(k.x, k.z, k.trackIndex).lateral) > sp.width / 2 + 2 && steep())) {
      k.x = ox; k.z = oz; k.vx *= -K.wallBounce; k.vz *= -K.wallBounce; k.speed = k.vx * nfx + k.vz * nfz;
      k.drift = 0; k.driftCharge = 0; k.hitWall = true;
    }
    const L = sp.lakeAt(k.x, k.z);
    if (L && !L.ice) respawn(k, sp); // plouf (ou lave) : retour sur la piste
    return;
  }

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

// Tombé dans l'eau ou la lave : on repart arrêté sur la route, au point le plus proche.
export function respawn(k, sp) {
  const i = sp.locate(k.x, k.z, -1).i, p = sp.pts[i], t = sp.tan[i];
  k.x = p[0]; k.z = p[1]; k.heading = Math.atan2(-t[0], -t[1]); k.vx = k.vz = 0; k.speed = 0;
  k.trackIndex = i; k.lateral = 0; k.drift = 0; k.driftCharge = 0; k.boost = 0; k.y = null;
  k.spin = 0.6; k.fell = true;
}

export function updateKartMesh(mesh, k, dt, sp) {
  const far = sp?.terrain && Math.abs(k.lateral) > sp.width / 2 + 2;
  const y = far ? sp.heightAt(k.x, k.z, k.trackIndex) - 0.1 : sp?.hasRelief ? sp.h[k.trackIndex] + (Math.abs(k.lateral) > sp.width / 2 ? -0.1 : 0) : 0;
  k.y = k.y == null ? y : k.y + (y - k.y) * Math.min(1, dt * 12);
  mesh.position.set(k.x, k.y + (k.jy || 0), k.z);
  if (far) { // hors piste : le kart suit la pente du terrain
    const fx = -Math.sin(k.heading), fz = -Math.cos(k.heading);
    mesh.rotation.x = Math.atan((sp.heightAt(k.x + fx * 1.5, k.z + fz * 1.5, k.trackIndex) - sp.heightAt(k.x - fx * 1.5, k.z - fz * 1.5, k.trackIndex)) / 3);
  } else if (sp?.hasRelief) { // le kart se penche avec la pente
    const dir = -Math.sin(k.heading) * sp.tan[k.trackIndex][0] - Math.cos(k.heading) * sp.tan[k.trackIndex][1];
    mesh.rotation.x = Math.atan(sp.slope(k.trackIndex) * dir);
  }
  mesh.rotation.y = k.heading + (k.drift ? k.drift * 0.35 : 0) + (k.spinAngle || 0) + (k.trickA || 0); // + vrille de la figure
  const ud = mesh.userData;
  ud.bubble.visible = k.shield > 0;
  mesh.scale.setScalar(k.shock > 0 ? 0.65 : 1);
  animateKartModel(mesh, k, dt, Math.min(1, Math.abs(k.speed) / CONFIG.kart.maxSpeed));
  const D = CONFIG.kart.drift, on = !!k.drift && k.driftCharge >= D.levels[0];
  ud.sparkMat.color.set(k.driftCharge >= D.levels[2] ? '#c77dff' : k.driftCharge >= D.levels[1] ? '#ff9f43' : '#4cc9f0'); // bleu → orange → violet (ultra)
  for (const sp2 of ud.sparks) { sp2.visible = on; if (on) { sp2.scale.setScalar(0.7 + Math.random() * 0.8); sp2.rotation.set(Math.random() * 6, Math.random() * 6, 0); } }
}
