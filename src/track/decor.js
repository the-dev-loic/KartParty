// Décors par thème. Chaque fonction ajoute des pièces { geometry, color } (fusionnées ensuite en 1 appel de rendu).
// ctx = { sp, def, rng, parts, place(minDist, maxDist) → {x,z} | null, bounds }
import * as THREE from 'three';

const tr = (g, x, y, z, s = 1, ry = 0) => { g.scale(s, s, s); if (ry) g.rotateY(ry); g.translate(x, y, z); return g; };

// ---------- Prairie : arbres sucettes + buissons ----------
export function prairie(ctx) {
  const { parts, rng } = ctx;
  const tops = ['#ff8fab', '#7bd389', '#ffd23f', '#b388ff', '#4cc9f0'];
  for (let n = 0; n < ctx.count; n++) {
    const p = ctx.place(6, 45); if (!p) continue;
    const s = 0.8 + rng() * 0.6;
    if (rng() < 0.7) {
      parts.push({ geometry: tr(new THREE.CylinderGeometry(0.35, 0.45, 3, 5), p.x, 1.5 * s, p.z, s), color: '#a0704d' });
      parts.push({ geometry: tr(new THREE.IcosahedronGeometry(2.2, 1), p.x, 4 * s, p.z, s), color: tops[Math.floor(rng() * tops.length)] });
    } else parts.push({ geometry: tr(new THREE.IcosahedronGeometry(1.2, 0), p.x, 0.8 * s, p.z, s), color: '#5fbf77' });
  }
}

// ---------- Plage : palmiers, parasols, serviettes, châteaux de sable, rochers ----------
export function plage(ctx) {
  const { parts, rng } = ctx;
  const umb = ['#ff5d73', '#ffd23f', '#4cc9f0', '#b388ff', '#ff9f43'];
  for (let n = 0; n < ctx.count; n++) {
    const p = ctx.place(5, 40); if (!p) continue;
    const r = rng(), s = 0.8 + rng() * 0.5, a = rng() * Math.PI * 2;
    if (r < 0.45) { // palmier : tronc penché en segments + feuilles
      let x = p.x, y = 0, z = p.z; const lean = 0.25 * s, dx = Math.cos(a), dz = Math.sin(a);
      for (let k = 0; k < 5; k++) { parts.push({ geometry: tr(new THREE.CylinderGeometry(0.32, 0.4, 1.4, 6), x, y + 0.7, z, s), color: k % 2 ? '#c08a5a' : '#a0704d' }); x += dx * lean; z += dz * lean; y += 1.3 * s; }
      for (let f = 0; f < 6; f++) {
        const g = new THREE.ConeGeometry(0.5, 3.6, 4); g.rotateZ(Math.PI / 2.4); g.translate(1.6, 0, 0); g.rotateY(f * Math.PI / 3 + a);
        parts.push({ geometry: tr(g, x, y + 0.2, z, s), color: f % 2 ? '#5fbf77' : '#7bd389' });
      }
      parts.push({ geometry: tr(new THREE.SphereGeometry(0.3, 6, 4), x + 0.3, y - 0.2, z, s), color: '#7a5236' });
    } else if (r < 0.7) { // parasol + serviette
      parts.push({ geometry: tr(new THREE.CylinderGeometry(0.08, 0.08, 3, 5), p.x, 1.5, p.z), color: '#ffffff' });
      parts.push({ geometry: tr(new THREE.ConeGeometry(2, 0.9, 8), p.x, 3.2, p.z), color: umb[Math.floor(rng() * umb.length)] });
      const t = new THREE.BoxGeometry(1.2, 0.05, 2.2); parts.push({ geometry: tr(t, p.x + 1.2, 0.05, p.z, 1, a), color: umb[Math.floor(rng() * umb.length)] });
    } else if (r < 0.85) { // château de sable
      parts.push({ geometry: tr(new THREE.BoxGeometry(2.4, 1.2, 2.4), p.x, 0.6, p.z, s, a), color: '#f2d28b' });
      for (const [ox, oz] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) parts.push({ geometry: tr(new THREE.CylinderGeometry(0.4, 0.45, 1.8, 6), p.x + ox * s, 0.9 * s, p.z + oz * s, s), color: '#e9c46a' });
    } else parts.push({ geometry: tr(new THREE.DodecahedronGeometry(1.4, 0), p.x, 0.6, p.z, s, a), color: '#9a8c98' });
  }
}

// ---------- Château de bonbons : sucettes géantes, sucres d'orge, gommes, château ----------
export function bonbons(ctx) {
  const { parts, rng, sp } = ctx;
  const candy = ['#ff8fab', '#b388ff', '#4cc9f0', '#7bd389', '#ffd23f', '#ff9f43'];
  for (let n = 0; n < ctx.count; n++) {
    const p = ctx.place(5, 42); if (!p) continue;
    const r = rng(), s = 0.8 + rng() * 0.7, c = candy[Math.floor(rng() * candy.length)];
    if (r < 0.4) { // sucette géante
      parts.push({ geometry: tr(new THREE.CylinderGeometry(0.15, 0.15, 4.5, 6), p.x, 2.25 * s, p.z, s), color: '#ffffff' });
      const disc = new THREE.CylinderGeometry(1.6, 1.6, 0.4, 16); disc.rotateX(Math.PI / 2);
      parts.push({ geometry: tr(disc, p.x, 5 * s, p.z, s, rng() * Math.PI), color: c });
      const ring = new THREE.TorusGeometry(1.0, 0.18, 6, 16); parts.push({ geometry: tr(ring, p.x, 5 * s, p.z, s, rng() * Math.PI), color: '#ffffff' });
    } else if (r < 0.65) { // sucre d'orge (anneaux alternés + crosse)
      for (let k = 0; k < 6; k++) parts.push({ geometry: tr(new THREE.CylinderGeometry(0.3, 0.3, 0.7, 8), p.x, 0.35 + k * 0.7, p.z, s), color: k % 2 ? '#ff5d73' : '#ffffff' });
      const hook = new THREE.TorusGeometry(0.8, 0.3, 6, 10, Math.PI); hook.translate(0.8, 0, 0);
      parts.push({ geometry: tr(hook, p.x, 4.2 * s, p.z, s, rng() * 6), color: '#ff5d73' });
    } else if (r < 0.9) { // gomme (dôme)
      parts.push({ geometry: tr(new THREE.SphereGeometry(1.2, 10, 6, 0, Math.PI * 2, 0, Math.PI / 2), p.x, 0, p.z, s), color: c });
    } else { // cupcake
      parts.push({ geometry: tr(new THREE.CylinderGeometry(1.2, 0.9, 1.2, 10), p.x, 0.6, p.z, s), color: '#a0704d' });
      parts.push({ geometry: tr(new THREE.SphereGeometry(1.3, 10, 6, 0, Math.PI * 2, 0, Math.PI / 2), p.x, 1.2 * s, p.z, s), color: '#ffc2d1' });
      parts.push({ geometry: tr(new THREE.SphereGeometry(0.3, 6, 4), p.x, 2.4 * s, p.z, s), color: '#ff5d73' });
    }
  }
  // Le château, au milieu du circuit
  const b = ctx.bounds, cx = (b.minX + b.maxX) / 2, cz = (b.minZ + b.maxZ) / 2;
  if (sp.locate(cx, cz).dist > sp.width / 2 + 14) {
    parts.push({ geometry: tr(new THREE.BoxGeometry(14, 8, 14), cx, 4, cz), color: '#ffc2d1' });
    for (const [ox, oz] of [[-7, -7], [7, -7], [-7, 7], [7, 7]]) {
      parts.push({ geometry: tr(new THREE.CylinderGeometry(2.2, 2.4, 13, 10), cx + ox, 6.5, cz + oz), color: '#ff8fab' });
      parts.push({ geometry: tr(new THREE.ConeGeometry(2.8, 4.5, 10), cx + ox, 15.2, cz + oz), color: '#b388ff' });
    }
    parts.push({ geometry: tr(new THREE.CylinderGeometry(3, 3.2, 18, 12), cx, 9, cz), color: '#ffffff' });
    parts.push({ geometry: tr(new THREE.ConeGeometry(3.8, 6, 12), cx, 21, cz), color: '#ff5d73' });
    for (let k = 0; k < 8; k++) parts.push({ geometry: tr(new THREE.BoxGeometry(1.4, 1.2, 1.4), cx + Math.cos(k * 0.785) * 7.5, 8.6, cz + Math.sin(k * 0.785) * 7.5), color: '#ffffff' });
  }
}

// ---------- Ville (OpenStreetMap) : bâtiments extrudés aux couleurs bonbon + arbres ----------
export function ville(ctx) {
  const { parts, rng, def, sp } = ctx;
  const walls = ['#ffc2d1', '#bde0fe', '#fff1c1', '#caffbf', '#e0c3fc', '#ffd6a5', '#a0e7e5', '#fdffb6'];
  const roofs = ['#ff5d73', '#6a4c93', '#4cc9f0', '#ff9f43', '#7bd389'];
  for (const bld of def.buildings || []) {
    const pts = bld.p; if (!pts || pts.length < 3) continue;
    const shape = new THREE.Shape(pts.map(([x, z]) => new THREE.Vector2(x, -z)));
    const h = bld.h || 6 + rng() * 6;
    const g = new THREE.ExtrudeGeometry(shape, { depth: h + 4, bevelEnabled: false }); // 4 m sous le sol : pas de vide en pente
    g.rotateX(-Math.PI / 2); g.translate(0, -4, 0);
    parts.push({ geometry: g, color: walls[Math.floor(rng() * walls.length)] });
    // petit toit plat coloré par-dessus
    const roof = new THREE.ExtrudeGeometry(shape, { depth: 0.6, bevelEnabled: false }); roof.rotateX(-Math.PI / 2); roof.translate(0, h, 0);
    parts.push({ geometry: roof, color: roofs[Math.floor(rng() * roofs.length)] });
  }
  for (const [x, z] of def.trees || []) {
    if (sp.locate(x, z).dist < sp.width / 2 + 3) continue;
    parts.push({ geometry: tr(new THREE.CylinderGeometry(0.3, 0.4, 2.6, 5), x, 1.3, z), color: '#a0704d' });
    parts.push({ geometry: tr(new THREE.IcosahedronGeometry(1.8, 1), x, 3.6, z), color: '#7bd389' });
  }
  // Peu de bâtiments dans OpenStreetMap ici ? On complète avec des maisons cartoon au bord de la route.
  const wanted = Math.round(sp.length / 30), missing = wanted - (def.buildings?.length || 0);
  for (let n = 0; n < missing; n++) {
    const p = ctx.place(3.5, 22); if (!p) continue;
    const l = sp.locate(p.x, p.z), t = sp.tan[l.i], ang = Math.atan2(t[0], t[1]);
    const w = 6 + rng() * 5, d = 6 + rng() * 4, h = 4 + rng() * (rng() < 0.2 ? 14 : 4);
    parts.push({ geometry: tr(new THREE.BoxGeometry(w, h + 3, d), p.x, (h + 3) / 2 - 3, p.z, 1, ang), color: walls[Math.floor(rng() * walls.length)] });
    const roof = new THREE.ConeGeometry(Math.max(w, d) * 0.75, 3, 4); roof.rotateY(Math.PI / 4);
    parts.push({ geometry: tr(roof, p.x, h + 1.5, p.z, 1, ang), color: roofs[Math.floor(rng() * roofs.length)] });
  }
  // quelques arbres sucettes en plus le long de la piste
  prairie({ ...ctx, count: Math.round(ctx.count * 0.3) });
}

export const DECORS = { prairie, plage, bonbons, ville };
