// Obstacles sur la piste + bandes d'accélération (v2.3).
// def.obstacles : [{ k: 'baril'|'caisse'|'rocher'|'cone'|'botte', i, lat }]  (i = indice de piste, lat = écart latéral en m)
// def.movers    : [{ k: 'boule', i, amp, period }]  rocher qui roule d'un bord à l'autre (position = f(temps de course) → identique sur l'hôte et les PC en ligne)
// def.pads      : [{ i, lat }]  bande d'accélération
import * as THREE from 'three';
import { CONFIG } from '../core/config.js';
import { toonColors, mergeColored } from '../render/style.js';

const R = { baril: 0.9, caisse: 1.1, rocher: 1.6, cone: 0.45, botte: 1.2, boule: 2.2 };

function shape(k) {
  switch (k) {
    case 'baril': return [
      { geometry: new THREE.CylinderGeometry(0.8, 0.8, 1.7, 14).translate(0, 0.85, 0), color: '#c0392b' },
      { geometry: new THREE.TorusGeometry(0.81, 0.05, 6, 18).rotateX(Math.PI / 2).translate(0, 0.45, 0), color: '#3d3d3d' },
      { geometry: new THREE.TorusGeometry(0.81, 0.05, 6, 18).rotateX(Math.PI / 2).translate(0, 1.25, 0), color: '#3d3d3d' },
      { geometry: new THREE.CylinderGeometry(0.82, 0.82, 0.3, 14).translate(0, 0.85, 0), color: '#f1c40f' }];
    case 'caisse': return [
      { geometry: new THREE.BoxGeometry(1.9, 1.9, 1.9).translate(0, 0.95, 0), color: '#a9743f' },
      { geometry: new THREE.BoxGeometry(2, 0.25, 2).translate(0, 0.2, 0), color: '#7d5229' },
      { geometry: new THREE.BoxGeometry(2, 0.25, 2).translate(0, 1.7, 0), color: '#7d5229' }];
    case 'rocher': { const g = new THREE.DodecahedronGeometry(1.7, 0); g.scale(1.1, 0.75, 1); g.translate(0, 0.9, 0); return [{ geometry: g, color: '#7b766f' }]; }
    case 'cone': return [
      { geometry: new THREE.ConeGeometry(0.42, 1.1, 12).translate(0, 0.6, 0), color: '#ff7a1a' },
      { geometry: new THREE.CylinderGeometry(0.27, 0.33, 0.18, 12).translate(0, 0.55, 0), color: '#ffffff' },
      { geometry: new THREE.BoxGeometry(0.95, 0.08, 0.95).translate(0, 0.04, 0), color: '#222222' }];
    case 'botte': { const g = new THREE.CylinderGeometry(1.1, 1.1, 1.6, 16); g.rotateZ(Math.PI / 2); g.translate(0, 1.1, 0); return [{ geometry: g, color: '#d9b55a' }]; }
    case 'boule': { const g = new THREE.IcosahedronGeometry(2.2, 1); g.translate(0, 2.1, 0); return [{ geometry: g, color: '#6d665e' }]; }
  }
  return [];
}

export function createObstacles(scene, sp, def) {
  const group = new THREE.Group(); scene.add(group);
  const at = (i, lat) => { const n = ((i % sp.N) + sp.N) % sp.N, p = sp.pts[n], t = sp.tan[n]; return { x: p[0] - t[1] * lat, z: p[1] + t[0] * lat, y: sp.hasRelief ? sp.h[n] : 0, ang: Math.atan2(t[0], t[1]), n }; };
  const mat = toonColors();

  // statiques : tout fusionné en 1 maillage
  const statics = (def.obstacles || []).map(o => ({ ...o, ...at(o.i, o.lat), r: R[o.k] || 1 }));
  if (statics.length) {
    const parts = [];
    statics.forEach((o, n) => { for (const p of shape(o.k)) { p.geometry.rotateY(o.ang + n * 0.7); p.geometry.translate(o.x, o.y, o.z); parts.push(p); } });
    const sm = new THREE.Mesh(mergeColored(parts), mat); sm.castShadow = sm.receiveShadow = true; group.add(sm);
  }
  // bandes d'accélération : chevrons jaunes lumineux à plat sur la route
  const pads = (def.pads || []).map(o => ({ ...o, ...at(o.i, o.lat) }));
  if (pads.length) {
    const parts = [], base = [];
    for (const o of pads) {
      base.push({ geometry: new THREE.BoxGeometry(3.6, 0.06, 5).translate(0, 0.07, 0).rotateY(o.ang).translate(o.x, o.y, o.z), color: '#16213a' });
      for (let c = 0; c < 3; c++) for (const s of [-1, 1]) {
        const g = new THREE.BoxGeometry(0.45, 0.08, 1.7); g.rotateY(-s * 0.75); // chevrons « Λ » : la pointe vers l'avant (sens de la course) g.translate(s * 0.6, 0.1, 1.5 - c * 1.5); g.rotateY(o.ang); g.translate(o.x, o.y, o.z);
        parts.push({ geometry: g, color: '#ffd23f' });
      }
    }
    group.add(new THREE.Mesh(mergeColored(base), mat));
    group.add(new THREE.Mesh(mergeColored(parts), new THREE.MeshStandardMaterial({ vertexColors: true, emissive: '#ffb800', emissiveIntensity: 0.6, roughness: 0.4 })));
  }
  // tremplins : rampe jaune et noire sur toute la largeur, on décolle en passant son bord
  const ramps = (def.ramps || []).map(o => ({ ...o, ...at(o.i, 0) }));
  if (ramps.length) {
    const parts = [];
    for (const o of ramps) {
      // profil en triangle (vu de côté) extrudé sur la largeur de la route : 0 m à l'entrée, 1,3 m au bord
      const prof = new THREE.Shape(); prof.moveTo(-5, 0); prof.lineTo(0, 0); prof.lineTo(0, 1.3); prof.lineTo(-5, 0);
      const W2 = sp.width - 1, g = new THREE.ExtrudeGeometry(prof, { depth: W2, bevelEnabled: false });
      g.rotateY(-Math.PI / 2); g.translate(W2 / 2, 0.02, 0); // x du profil → z (sens de la course), extrusion → largeur
      g.rotateY(o.ang); g.translate(o.x, o.y, o.z);
      parts.push({ geometry: g, color: '#f2c12e' });
      for (let c = -3; c <= 3; c++) { const st = new THREE.BoxGeometry(0.9, 0.04, 5.1); const sp2 = st.attributes.position; for (let v = 0; v < sp2.count; v++) { const z = sp2.getZ(v); sp2.setY(v, (z > 0 ? 1.3 : 0.02) + (sp2.getY(v) > 0 ? 0.03 : 0.01)); } st.translate(c * 2, 0.02, -2.5); st.rotateY(o.ang); st.translate(o.x, o.y, o.z); parts.push({ geometry: st, color: '#22242a' }); }
    }
    const rm = new THREE.Mesh(mergeColored(parts), mat); rm.castShadow = rm.receiveShadow = true; group.add(rm);
  }
  // Tremplin franchi entre l'indice précédent et l'actuel, sur la route : on décolle
  function rampAt(k, prev) {
    for (const o of ramps) {
      let d0 = (o.n - prev + sp.N) % sp.N, d1 = (o.n - k.trackIndex + sp.N) % sp.N;
      if (d0 > 0 && d0 < 8 && (d1 === 0 || d1 > sp.N - 8) && Math.abs(k.lateral) < sp.width / 2) return o;
    }
    return null;
  }
  // rochers qui roulent : un maillage chacun, déplacé selon le temps de course
  const movers = (def.movers || []).map(o => {
    const mesh = new THREE.Mesh(mergeColored(shape(o.k)), mat); mesh.castShadow = true; group.add(mesh);
    return { ...o, ...at(o.i, 0), r: R[o.k], mesh, cx: 0, cz: 0 };
  });

  let lastT = 0;
  function update(time) {
    lastT = time;
    for (const m of movers) {
      const t = sp.tan[m.n], u = Math.sin(time * Math.PI * 2 / m.period), lat = u * m.amp;
      m.cx = m.x - t[1] * lat; m.cz = m.z + t[0] * lat;
      m.mesh.position.set(m.cx, m.y, m.cz);
      m.mesh.rotation.set(0, m.ang, -lat / R.boule); // roule
    }
  }
  update(0);

  // Collisions : le kart rebondit sur l'obstacle ; renvoie l'obstacle touché (pour le son / la vibration)
  function collide(k) {
    let hit = null;
    const KR = CONFIG.kart.radius;
    const test = (ox, oz, r, moving) => {
      const dx = k.x - ox, dz = k.z - oz, d = Math.hypot(dx, dz), min = r + KR;
      if (d >= min || d === 0) return false;
      const nx = dx / d, nz = dz / d;
      k.x = ox + nx * min; k.z = oz + nz * min;
      const vn = k.vx * nx + k.vz * nz;
      if (vn < 0) { k.vx -= nx * vn * (1 + CONFIG.kart.wallBounce); k.vz -= nz * vn * (1 + CONFIG.kart.wallBounce); }
      if (moving) { k.vx *= 0.8; k.vz *= 0.8; } // contre un obstacle fixe on glisse le long (la vitesse tangente est gardée)
      k.speed = k.vx * -Math.sin(k.heading) + k.vz * -Math.cos(k.heading);
      k.drift = 0; k.driftCharge = 0;
      if (moving && k.star <= 0 && !(k.spin > 0)) k.spin = 0.8; // le rocher qui roule fait tourner
      return true;
    };
    for (const o of statics) if (Math.abs(k.x - o.x) < 5 && Math.abs(k.z - o.z) < 5 && test(o.x, o.z, o.r, false)) hit = o;
    for (const m of movers) if (Math.abs(k.x - m.cx) < 6 && Math.abs(k.z - m.cz) < 6 && test(m.cx, m.cz, m.r, true)) hit = m;
    for (const p of pads) {
      const t = sp.tan[p.n], dx = k.x - p.x, dz = k.z - p.z, al = dx * t[0] + dz * t[1], la = dx * -t[1] + dz * t[0];
      if (!k.noOffroad && Math.abs(al) < 2.6 && Math.abs(la) < 1.9 && !(k.boost > 0.3)) // pas de turbo avec l'aide au pilotage (elle joue la sécurité)
        { k.boost = CONFIG.track.padBoostTime; k.boostMul = CONFIG.track.padBoostMul; hit = hit || { pad: true }; }
    }
    return hit;
  }

  // Pour les bots : obstacles (indice de piste, écart latéral, rayon) — les rochers qui roulent à leur position actuelle
  const avoidList = () => [...statics.map(o => ({ n: o.n, lat: o.lat, r: o.r })), ...movers.map(m => ({ n: m.n, lat: Math.sin(lastT * Math.PI * 2 / m.period) * m.amp, r: m.r }))];
  sp.avoid = avoidList;
  return { update, collide, rampAt, ramps, dispose() { scene.remove(group); }, statics, movers, pads };
}
