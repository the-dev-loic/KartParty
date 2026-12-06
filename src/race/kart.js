// Physique arcade d'un kart + son modèle 3D cartoon.
import * as THREE from 'three';
import { CONFIG } from '../core/config.js';
import { toon } from '../render/style.js';

// Tête d'animal (personnage original) posée sur le pilote.
function animalHead(ch) {
  const g = new THREE.Group();
  const skin = toon(ch?.skin || '#ffe0bd'), ear = toon(ch?.earColor || '#ffe0bd'), dark = toon('#2b2d42');
  const head = new THREE.Mesh(new THREE.SphereGeometry(0.62, 14, 10), skin); g.add(head);
  const add = (geo, mat, x, y, z, rz = 0) => { const m = new THREE.Mesh(geo, mat); m.position.set(x, y, z); m.rotation.z = rz; g.add(m); return m; };
  switch (ch?.ears) {
    case 'long': for (const s of [-1, 1]) add(new THREE.CapsuleGeometry(0.15, 0.7, 4, 8), ear, s * 0.25, 0.85, 0.05, -s * 0.15); break;
    case 'pointy': for (const s of [-1, 1]) add(new THREE.ConeGeometry(0.22, 0.45, 4), ear, s * 0.35, 0.62, 0, -s * 0.35); break;
    case 'round': for (const s of [-1, 1]) add(new THREE.SphereGeometry(0.22, 8, 6), ear, s * 0.45, 0.48, 0); break;
    case 'big': for (const s of [-1, 1]) add(new THREE.CylinderGeometry(0.34, 0.34, 0.08, 12), ear, s * 0.5, 0.5, 0).rotation.x = Math.PI / 2; break;
    case 'eyes': for (const s of [-1, 1]) { add(new THREE.SphereGeometry(0.2, 8, 6), ear, s * 0.28, 0.55, -0.15); add(new THREE.SphereGeometry(0.09, 6, 4), dark, s * 0.28, 0.58, -0.32); } break;
    case 'none': add(new THREE.ConeGeometry(0.14, 0.35, 6), ear, 0, -0.05, -0.7).rotation.x = -Math.PI / 2; break; // bec
  }
  if (ch?.ears !== 'eyes') for (const s of [-1, 1]) add(new THREE.SphereGeometry(0.08, 6, 4), dark, s * 0.22, 0.12, -0.55);
  return g;
}

export function makeKartMesh(color, character) {
  const g = new THREE.Group();
  const body = new THREE.Mesh(new THREE.BoxGeometry(1.8, 0.6, 2.8), toon(color)); body.position.y = 0.6;
  const nose = new THREE.Mesh(new THREE.BoxGeometry(1.4, 0.4, 0.8), toon(color)); nose.position.set(0, 0.55, -1.6);
  const seat = new THREE.Mesh(new THREE.BoxGeometry(1, 0.8, 0.5), toon('#2b2d42')); seat.position.set(0, 1.1, 0.7);
  const head = animalHead(character); head.position.set(0, 1.8, 0.2);
  g.add(body, nose, seat, head);
  g.userData.body = body; g.userData.color = color;
  const bubble = new THREE.Mesh(new THREE.SphereGeometry(2.3, 16, 12), new THREE.MeshBasicMaterial({ color: '#4cc9f0', transparent: true, opacity: 0.28, depthWrite: false }));
  bubble.position.y = 1; bubble.visible = false; g.add(bubble); g.userData.bubble = bubble;
  const wheelGeo = new THREE.CylinderGeometry(0.42, 0.42, 0.4, 10); wheelGeo.rotateZ(Math.PI / 2);
  const wheelMat = toon('#2b2d42');
  g.userData.wheels = [];
  for (const [x, z] of [[-1, -1], [1, -1], [-1, 1.05], [1, 1.05]]) {
    const w = new THREE.Mesh(wheelGeo, wheelMat); w.position.set(x, 0.42, z); g.add(w); g.userData.wheels.push(w);
  }
  // étincelles de dérapage
  const spark = new THREE.Mesh(new THREE.SphereGeometry(0.28, 6, 4), new THREE.MeshBasicMaterial({ color: '#4cc9f0' }));
  spark.visible = false; spark.position.set(0, 0.3, 1.6); g.add(spark); g.userData.spark = spark;
  return g;
}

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
  // étoile : le kart clignote en couleurs ; bouclier : bulle
  const ud = mesh.userData;
  if (k.star > 0) { ud.body.material.color.setHSL((performance.now() / 300) % 1, 0.9, 0.6); ud.starOn = true; }
  else if (ud.starOn) { ud.body.material.color.set(ud.color); ud.starOn = false; }
  ud.bubble.visible = k.shield > 0;
  if (k.shock > 0) mesh.scale.setScalar(0.65); else mesh.scale.setScalar(1);
  for (const w of mesh.userData.wheels) w.rotation.x -= k.speed * dt / 0.42;
  const spark = mesh.userData.spark;
  const D = CONFIG.kart.drift;
  spark.visible = !!k.drift && k.driftCharge >= D.levels[0];
  if (spark.visible) { spark.material.color.set(k.driftCharge >= D.levels[1] ? '#ff9f43' : '#4cc9f0'); spark.scale.setScalar(0.8 + Math.random() * 0.6); }
}
