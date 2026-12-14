// v2.7 — Pièces à ramasser sur la piste : des petites lignes dorées qui récompensent la bonne trajectoire.
// Chaque pièce = +1 🪙 (max CONFIG.items.maxCoins, +vitesse via items.update), réapparaît après quelques secondes.
// Tout le rendu en 1 appel (InstancedMesh). L'hôte décide ; un PC en ligne recopie l'état (exportState/applyRemote).
import * as THREE from 'three';
import { CONFIG } from '../core/config.js';

export function createCoins(scene, sp, def, { onEvent } = {}) {
  const T = CONFIG.thrill, I = CONFIG.items;
  const coins = []; // { x, z, y, respawn }
  const avoid = sp.avoid?.() || [];
  const ramps = (def.ramps || []).map(o => o.i);
  const step = Math.max(1, Math.round(T.coinGap / sp.step));
  const free = (n, lat) => !avoid.some(o => { let d = Math.abs(o.n - n); d = Math.min(d, sp.N - d); return d * sp.step < 6 && Math.abs(o.lat - lat) < o.r + 1.6; });
  const nearRamp = n => ramps.some(r => { let d = Math.abs(r - n); d = Math.min(d, sp.N - d); return d * sp.step < 22; });
  T.coinRows.forEach((f, row) => {
    let i0 = Math.floor(f * sp.N);
    for (let tries = 0; tries < 20 && nearRamp(i0); tries++) i0 = (i0 + Math.round(10 / sp.step)) % sp.N;
    // une ligne qui serpente doucement d'un côté à l'autre (récompense la trajectoire), sur une voie libre
    const side = [-1, 1, 0, -1, 1][row % 5] * sp.width / 4;
    for (let c = 0; c < T.coinsPerRow; c++) {
      const n = (i0 + c * step) % sp.N, p = sp.pts[n], t = sp.tan[n];
      let lat = side * Math.cos(c / Math.max(1, T.coinsPerRow - 1) * Math.PI * 0.5);
      if (!free(n, lat)) lat = [0, -sp.width / 3, sp.width / 3].find(l => free(n, l)) ?? null;
      if (lat == null) continue;
      const x = p[0] - t[1] * lat, z = p[1] + t[0] * lat;
      coins.push({ x, z, y: 1.15 + (sp.h ? sp.h[n] : 0), respawn: 0 });
    }
  });

  // Une pièce : cylindre doré brillant (reflets du ciel), avec un liseré plus clair
  const geo = new THREE.CylinderGeometry(0.7, 0.7, 0.16, 20).rotateX(Math.PI / 2);
  const mat = new THREE.MeshStandardMaterial({ color: '#ffcf3a', metalness: 0.85, roughness: 0.25, emissive: '#7a4f00', emissiveIntensity: 0.35 });
  const mesh = new THREE.InstancedMesh(geo, mat, Math.max(1, coins.length));
  mesh.count = coins.length; mesh.frustumCulled = false;
  scene.add(mesh);
  const o = new THREE.Object3D(), zero = new THREE.Matrix4().makeScale(0, 0, 0);
  let spin = 0;
  function sync() {
    coins.forEach((c, i) => {
      if (c.respawn > 0) { mesh.setMatrixAt(i, zero); return; }
      o.position.set(c.x, c.y + Math.sin(spin * 2 + i) * 0.12, c.z); o.rotation.set(0, spin + i * 0.4, 0); o.updateMatrix();
      mesh.setMatrixAt(i, o.matrix);
    });
    mesh.instanceMatrix.needsUpdate = true;
  }
  sync();

  function update(dt, racers, racing) {
    spin += dt * 3;
    for (const c of coins) {
      if (c.respawn > 0) { c.respawn -= dt; continue; }
      if (!racing) continue;
      for (const r of racers.values()) {
        const k = r.kart;
        if ((k.x - c.x) ** 2 + (k.z - c.z) ** 2 > T.coinRadius ** 2 || (k.jy || 0) > 2.5) continue;
        c.respawn = T.coinRespawn;
        const full = (k.coins || 0) >= I.maxCoins;
        k.coins = Math.min(I.maxCoins, (k.coins || 0) + 1);
        onEvent?.('coin', r, full);
        break;
      }
    }
    sync();
  }
  function reset() { for (const c of coins) c.respawn = 0; sync(); }
  function exportState() { return coins.map(c => (c.respawn > 0 ? 0 : 1)).join(''); }
  function applyRemote(s) { if (typeof s !== 'string') return; coins.forEach((c, i) => { c.respawn = s[i] === '0' ? 1 : 0; }); }
  function animate(dt) { spin += dt * 3; sync(); } // PC en ligne : juste la rotation
  function dispose() { scene.remove(mesh); geo.dispose(); mat.dispose(); }
  return { update, reset, exportState, applyRemote, animate, dispose, coins, mesh };
}
