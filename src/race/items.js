// Objets : boîtes ❓ sur la piste, tirage selon la place, effets et projectiles.
// Tout tourne sur l'hôte. Chaque kart a : item, rolling, spin, star, shield, shock, coins.
import * as THREE from 'three';
import { CONFIG } from '../core/config.js';
import { toon, toonColors, mergeColored, withOutline } from '../render/style.js';

export function createItems(scene, sp, data, { onEvent } = {}) {
  const I = CONFIG.items;
  const group = new THREE.Group(); scene.add(group);

  // ---------- Boîtes ----------
  const boxGeo = new THREE.BoxGeometry(1.5, 1.5, 1.5);
  const boxColors = ['#ff5d73', '#ffd23f', '#4cc9f0', '#7bd389', '#b388ff'];
  const qTex = (() => { const c = document.createElement('canvas'); c.width = c.height = 64; const g = c.getContext('2d'); g.fillStyle = '#fff'; g.font = 'bold 52px sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText('?', 32, 36); return new THREE.CanvasTexture(c); })();
  const qMat = new THREE.MeshBasicMaterial({ map: qTex, transparent: true, depthWrite: false });
  const boxes = [];
  const nBoxes = I.boxRows.length * I.boxesPerRow;
  // Toutes les boîtes en 2 appels de rendu : cubes colorés + faces « ? » (instances)
  const cubeInst = new THREE.InstancedMesh(boxGeo, toon('#ffffff', { transparent: true, opacity: 0.9 }), nBoxes);
  const qGeo = mergeQ(); const qInst = new THREE.InstancedMesh(qGeo, qMat, nBoxes);
  group.add(cubeInst, qInst);
  function mergeQ() { const a = new THREE.PlaneGeometry(1.2, 1.2).translate(0, 0, 0.76), b = new THREE.PlaneGeometry(1.2, 1.2).rotateY(Math.PI).translate(0, 0, -0.76); const g = new THREE.BufferGeometry(); for (const n of ['position', 'uv', 'normal']) { const A = a.attributes[n].array, B = b.attributes[n].array, C = new Float32Array(A.length + B.length); C.set(A); C.set(B, A.length); g.setAttribute(n, new THREE.BufferAttribute(C, a.attributes[n].itemSize)); } const ia = a.index.array, ib = b.index.array, off = a.attributes.position.count; g.setIndex([...ia, ...Array.from(ib, v => v + off)]); return g; }
  const zero = new THREE.Matrix4().makeScale(0, 0, 0);
  function syncBoxes() {
    boxes.forEach((b, i) => { const m = b.mesh; m.updateMatrix(); const M = m.visible ? m.matrix : zero; cubeInst.setMatrixAt(i, M); qInst.setMatrixAt(i, M); });
    cubeInst.instanceMatrix.needsUpdate = true; qInst.instanceMatrix.needsUpdate = true;
  }
  for (const f of I.boxRows) {
    const i = Math.floor(f * sp.N), p = sp.pts[i], t = sp.tan[i], nx = -t[1], nz = t[0];
    for (let k = 0; k < I.boxesPerRow; k++) {
      const off = (k - (I.boxesPerRow - 1) / 2) * (sp.width - 3) / (I.boxesPerRow - 1);
      const m = new THREE.Object3D(); m.userData.color = boxColors[k % boxColors.length]; // position/rotation/visible → recopiés dans les instances
      m.position.set(p[0] + nx * off, 1.2 + (sp.h ? sp.h[i] : 0), p[1] + nz * off);
      boxes.push({ mesh: m, x: m.position.x, z: m.position.z, respawn: 0 });
    }
  }

  boxes.forEach((b, i) => cubeInst.setColorAt(i, new THREE.Color(b.mesh.userData.color)));
  syncBoxes();

  // ---------- Projectiles / objets posés ----------
  let enabled = true;
  const things = []; // { kind, x, z, vx, vz, mesh, life, owner, target, idx }
  // Banane : un arc épais avec deux bouts bruns ; carapaces : dôme à motif + bord blanc.
  const arc = new THREE.QuadraticBezierCurve3(new THREE.Vector3(-0.7, 0.55, 0), new THREE.Vector3(0, -0.15, 0), new THREE.Vector3(0.7, 0.55, 0));
  const bananaGeo = mergeColored([
    { geometry: new THREE.TubeGeometry(arc, 12, 0.26, 8), color: '#ffd23f' },
    { geometry: new THREE.SphereGeometry(0.12, 6, 4).translate(-0.72, 0.58, 0), color: '#7a5236' },
    { geometry: new THREE.SphereGeometry(0.12, 6, 4).translate(0.72, 0.58, 0), color: '#7a5236' },
  ]);
  const shell = (c, spikes) => {
    const parts = [
      { geometry: new THREE.SphereGeometry(0.72, 14, 8, 0, Math.PI * 2, 0, Math.PI / 2), color: c },
      { geometry: new THREE.TorusGeometry(0.72, 0.14, 6, 18).rotateX(Math.PI / 2).translate(0, 0.02, 0), color: '#ffffff' },
      { geometry: new THREE.CylinderGeometry(0.7, 0.6, 0.2, 14).translate(0, -0.08, 0), color: '#fff1c1' },
    ];
    for (let k = 0; k < 5; k++) { const a = k * Math.PI * 2 / 5; parts.push({ geometry: new THREE.SphereGeometry(0.2, 6, 4).scale(1, 0.5, 1).translate(Math.cos(a) * 0.42, 0.55, Math.sin(a) * 0.42), color: '#ffffff' }); }
    if (spikes) parts.push({ geometry: new THREE.ConeGeometry(0.14, 0.3, 6).translate(0, 0.82, 0), color: '#ffffff' });
    return mergeColored(parts);
  };
  const geos = { banane: bananaGeo, verte: shell('#5fbf77', false), rouge: shell('#ff5d73', true) };
  const itemMat = toonColors();
  function spawn(kind, x, z, extra = {}) {
    const mesh = withOutline(new THREE.Mesh(geos[kind], itemMat));
    mesh.position.set(x, (kind === 'banane' ? 0.5 : 0.2) + (sp.hasRelief ? sp.heightAt(x, z) + 0.35 : 0), z);
    group.add(mesh);
    const th = { kind, x, z, vx: 0, vz: 0, mesh, life: I.life[kind], idx: sp.locate(x, z).i, ...extra };
    things.push(th); return th;
  }
  function remove(th) { group.remove(th.mesh); things.splice(things.indexOf(th), 1); }

  // ---------- Tirage ----------
  function roll(position, count) {
    const third = count <= 1 ? 'premier' : position === 1 ? 'premier' : position / count > 0.66 ? 'dernier' : 'milieu';
    const odds = data.odds[third];
    let total = 0; for (const v of Object.values(odds)) total += v;
    let x = Math.random() * total;
    for (const [k, v] of Object.entries(odds)) { x -= v; if (x <= 0) return k; }
    return Object.keys(odds)[0];
  }

  function resetKart(k) { Object.assign(k, { item: null, rolling: 0, spin: 0, spinAngle: 0, star: 0, shield: 0, shock: 0, coins: 0, topMul: 1, itemCooldown: 0 }); }

  // Un kart se fait toucher : bouclier et étoile protègent.
  function hit(r, by) {
    const k = r.kart;
    if (k.star > 0) return false;
    if (k.shield > 0) { k.shield = 0; onEvent?.('shield', r); return true; }
    k.spin = I.spinTime; k.boost = 0; k.drift = 0; k.driftCharge = 0;
    k.coins = Math.max(0, k.coins - I.coinsLostOnHit);
    onEvent?.('hit', r, by);
    return true;
  }

  // ---------- Utiliser l'objet tenu ----------
  function use(r, racers) {
    const k = r.kart;
    if (!k.item || k.rolling > 0 || k.spin > 0) return false;
    const it = k.item; k.item = null;
    const fx = -Math.sin(k.heading), fz = -Math.cos(k.heading);
    switch (it) {
      case 'turbo': k.boost = I.turboTime; k.boostMul = I.turboMul; break;
      case 'banane': spawn('banane', k.x - fx * 2.8, k.z - fz * 2.8, { owner: r, arm: 0.4 }); break;
      case 'verte': { const th = spawn('verte', k.x + fx * 2.6, k.z + fz * 2.6, { owner: r, arm: 0.25 }); th.vx = fx * I.shellSpeed; th.vz = fz * I.shellSpeed; break; }
      case 'rouge': {
        const ahead = [...racers.values()].filter(o => o !== r && o.position === r.position - 1)[0];
        const th = spawn('rouge', k.x + fx * 2.6, k.z + fz * 2.6, { owner: r, target: ahead || null, arm: 0.25 });
        th.vx = fx * I.redSpeed; th.vz = fz * I.redSpeed; break;
      }
      case 'eclair': for (const o of racers.values()) if (o !== r && o.kart.star <= 0) { if (o.kart.shield > 0) { o.kart.shield = 0; onEvent?.('shield', o); } else { o.kart.shock = I.shockTime; o.kart.spin = Math.max(o.kart.spin, 0.5); onEvent?.('shock', o, r); } } break;
      case 'etoile': k.star = I.starTime; k.spin = 0; break;
      case 'bouclier': k.shield = I.shieldTime; break;
      case 'pieces': k.coins = Math.min(I.maxCoins, k.coins + I.coinsPerItem); break;
    }
    onEvent?.('use', r, it);
    return true;
  }

  // ---------- Pas de simulation ----------
  function update(dt, racers, racing) {
    const list = [...racers.values()];
    // boîtes
    for (const b of boxes) {
      b.mesh.visible = enabled && b.respawn <= 0;
      if (!enabled) continue;
      if (b.respawn > 0) { b.respawn -= dt; b.mesh.visible = b.respawn <= 0; continue; }
      b.mesh.rotation.y += dt * 1.8; b.mesh.rotation.x = Math.sin(b.mesh.rotation.y) * 0.3;
      if (!racing) continue;
      for (const r of list) {
        const k = r.kart;
        if ((k.x - b.x) ** 2 + (k.z - b.z) ** 2 > I.pickRadius ** 2) continue;
        b.respawn = I.boxRespawn; b.mesh.visible = false;
        if (!k.item && k.rolling <= 0) { k.rolling = I.rollTime; k.rollResult = roll(r.position, list.length); onEvent?.('box', r); }
        break;
      }
    }
    syncBoxes();
    // états des karts
    for (const r of list) {
      const k = r.kart;
      if (k.rolling > 0) { k.rolling -= dt; if (k.rolling <= 0) { k.item = k.rollResult; onEvent?.('got', r, k.item); } }
      for (const key of ['star', 'shield', 'shock']) if (k[key] > 0) k[key] = Math.max(0, k[key] - dt);
      k.topMul = (k.classMul || 1) * (1 + k.coins * I.coinSpeedBonus) * (k.star > 0 ? I.starMul : 1) * (k.shock > 0 ? I.shockMul : 1);
      // étoile : on renverse ceux qu'on touche
      if (k.star > 0) for (const o of list) if (o !== r && (o.kart.x - k.x) ** 2 + (o.kart.z - k.z) ** 2 < 6 && o.kart.spin <= 0) hit(o, r);
    }
    // projectiles
    for (const th of [...things]) {
      th.life -= dt; if (th.arm > 0) th.arm -= dt;
      if (th.life <= 0) { remove(th); continue; }
      if (th.kind === 'rouge' && th.target) { // tête chercheuse : suit la piste puis fonce sur la cible
        const tk = th.target.kart, d = Math.hypot(tk.x - th.x, tk.z - th.z);
        let ax, az;
        if (d < 18) { ax = (tk.x - th.x) / d; az = (tk.z - th.z) / d; }
        else { const loc = sp.locate(th.x, th.z, th.idx); th.idx = loc.i; const p = sp.pts[(loc.i + 8) % sp.N]; const l = Math.hypot(p[0] - th.x, p[1] - th.z) || 1; ax = (p[0] - th.x) / l; az = (p[1] - th.z) / l; }
        const sp0 = Math.hypot(th.vx, th.vz) || I.redSpeed;
        th.vx += (ax * sp0 - th.vx) * Math.min(1, dt * 6); th.vz += (az * sp0 - th.vz) * Math.min(1, dt * 6);
      }
      if (th.kind !== 'banane') {
        th.x += th.vx * dt; th.z += th.vz * dt;
        const loc = sp.locate(th.x, th.z, th.idx); th.idx = loc.i;
        const lim = sp.width / 2 + CONFIG.track.wallMargin - 0.5;
        if (Math.abs(loc.lateral) > lim) { // rebond sur le bord
          const t = sp.tan[loc.i], nx = -t[1], nz = t[0], sgn = Math.sign(loc.lateral), vn = th.vx * nx + th.vz * nz;
          th.x -= nx * sgn * (Math.abs(loc.lateral) - lim); th.z -= nz * sgn * (Math.abs(loc.lateral) - lim);
          if (vn * sgn > 0) { th.vx -= 2 * vn * nx; th.vz -= 2 * vn * nz; }
          if (th.kind === 'rouge') th.life = Math.min(th.life, 0.6);
        }
        th.mesh.rotation.y += dt * 12;
      }
      th.mesh.position.x = th.x; th.mesh.position.z = th.z;
      if (sp.hasRelief && th.kind !== 'banane') th.mesh.position.y = sp.h[th.idx] + 0.55;
      // contact avec un kart
      for (const r of list) {
        if (th.arm > 0 && r === th.owner) continue;
        const k = r.kart;
        if ((k.x - th.x) ** 2 + (k.z - th.z) ** 2 < I.hitRadius ** 2) { hit(r, th.owner); remove(th); break; }
      }
    }
  }

  function reset(racers) { for (const th of [...things]) remove(th); for (const b of boxes) { b.respawn = 0; b.mesh.visible = true; } syncBoxes(); for (const r of racers.values()) resetKart(r.kart); }

  function dispose() { scene.remove(group); }

  // Mode en ligne : l'hôte exporte l'état visible, le PC distant le recopie (aucune logique de jeu chez lui).
  function exportState() {
    return { b: boxes.map(b => (b.mesh.visible ? 1 : 0)).join(''), t: things.map(th => [th.kind[0], Math.round(th.x * 10) / 10, Math.round(th.z * 10) / 10]) };
  }
  const KIND = { b: 'banane', v: 'verte', r: 'rouge' };
  function applyRemote(st) {
    if (!st) return;
    let changed = false;
    boxes.forEach((b, i) => { const v = st.b[i] === '1'; if (b.mesh.visible !== v) { b.mesh.visible = v; changed = true; } });
    if (changed) syncBoxes();
    while (things.length > st.t.length) remove(things[things.length - 1]);
    st.t.forEach(([k, x, z], i) => {
      let th = things[i];
      if (th && th.kind !== KIND[k]) { remove(th); th = null; }
      if (!th) { th = spawn(KIND[k], x, z); things.splice(things.indexOf(th), 1); things.splice(i, 0, th); }
      th.x = x; th.z = z; th.mesh.position.x = x; th.mesh.position.z = z;
      if (th.kind !== 'banane') { th.mesh.rotation.y += 0.2; if (sp.hasRelief) th.mesh.position.y = sp.heightAt(x, z) + 0.9; }
    });
  }
  function setEnabled(v) { enabled = !!v; for (const b of boxes) b.mesh.visible = enabled && b.respawn <= 0; syncBoxes(); if (!enabled) for (const th of [...things]) remove(th); }
  return { update, use, reset, resetKart, roll, hit, dispose, setEnabled, exportState, applyRemote, get enabled() { return enabled; }, get things() { return things; }, boxes, data };
}
