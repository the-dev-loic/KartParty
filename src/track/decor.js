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

// ---------- v3.0 : formes naturelles (bords dentelés, ombrage interne par couleurs de sommets) ----------
// Étage de sapin : cône au bord irrégulier (sans couture : le bruit dépend de l'angle), branches qui tombent,
// sombre au cœur et sous l'étage, pointes plus claires.
function pineTier(r, h, rng) {
  const g = new THREE.ConeGeometry(r, h, 11, 2), P = g.attributes.position, ph = rng() * 6.28, ph2 = rng() * 6.28, col = [];
  for (let i = 0; i < P.count; i++) {
    const x = P.getX(i), y = P.getY(i), z = P.getZ(i), a = Math.atan2(z, x), t = (y + h / 2) / h; // t : 0 en bas, 1 en haut
    const k = 1 + 0.22 * Math.sin(a * 5 + ph) + 0.1 * Math.sin(a * 11 + ph2);
    P.setXYZ(i, x * k, y - (1 - t) * (k - 0.8) * 0.5 * h * 0.35, z * k);
    const lit = 0.55 + 0.45 * Math.min(1, Math.hypot(x, z) / r * k) * (0.6 + t * 0.4); // bout des branches éclairé
    col.push(lit, lit * 1.02, lit * 0.95);
  }
  g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  g.computeVertexNormals();
  return g;
}
// Rocher : boule subdivisée bosselée (bruit d'angle), aplatie, avec lichen sombre dans les creux.
function rockGeo(rng) {
  const g = new THREE.IcosahedronGeometry(1.4, 2), P = g.attributes.position, col = [], f = [rng() * 6, rng() * 6, rng() * 6];
  const seen = new Map();
  for (let i = 0; i < P.count; i++) {
    const x = P.getX(i), y = P.getY(i), z = P.getZ(i), key = `${x.toFixed(3)},${y.toFixed(3)},${z.toFixed(3)}`;
    let n = seen.get(key);
    if (n === undefined) { n = 1 + 0.16 * Math.sin(x * 2.1 + f[0]) * Math.sin(z * 1.7 + f[1]) + 0.1 * Math.sin(y * 3.3 + f[2]) + 0.07 * Math.sin((x + z) * 5.1); seen.set(key, n); }
    P.setXYZ(i, x * n, Math.max(-0.5, y * n), z * n);
    const c = 0.75 + (n - 1) * 1.4 + (y > 0 ? 0.08 : -0.1); col.push(c, c, c * 0.97);
  }
  g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  g.computeVertexNormals();
  return g;
}

// ---------- Alpes : sapins, rochers, chalets ----------
function pine(parts, x, z, s, rng, tiers = 6) {
  const dark = ['#1a3a22', '#1f4427', '#24492b', '#183420', '#2a4a2a'][Math.floor(rng() * 5)];
  const tall = 1 + rng() * 0.35;
  parts.push({ geometry: tr(new THREE.CylinderGeometry(0.16, 0.34, 3, 6), x, 1.5 * s, z, s), color: '#3b2a1e' });
  for (let k = 0; k < tiers; k++) {
    const t = k / (tiers - 1), r = 2.5 * (1 - t * 0.8), h = 2.6 - t * 0.9;
    const c = new THREE.Color(dark).offsetHSL((rng() - 0.5) * 0.02, 0, (rng() - 0.5) * 0.03 + t * 0.03);
    parts.push({ geometry: tr(pineTier(r, h, rng), x, (2.2 + k * 1.25 * tall) * s, z, s, rng() * 6), color: c.getStyle() });
  }
}
function rockAt(parts, x, z, s, rng) {
  const g = rockGeo(rng); g.scale(1 + rng() * 0.8, 0.6 + rng() * 0.5, 1 + rng() * 0.8);
  parts.push({ geometry: tr(g, x, 0.3 * s, z, s, rng() * 6), color: ['#7d7973', '#6b6862', '#8a857c', '#76726a'][Math.floor(rng() * 4)] });
}
function chalet(parts, x, z, s, ry) {
  const add = (g, c) => parts.push({ geometry: tr(g, x, 0, z, s, ry), color: c });
  add(new THREE.BoxGeometry(7, 1.2, 6).translate(0, 0.6, 0), '#8e8a83');           // socle en pierre
  add(new THREE.BoxGeometry(6.6, 3.4, 5.6).translate(0, 2.9, 0), '#8a5a33');       // bois
  const roof = new THREE.CylinderGeometry(0.01, 5.2, 2.6, 4, 1); roof.rotateY(Math.PI / 4); roof.scale(1.15, 1, 0.95); roof.translate(0, 5.9, 0);
  add(roof, '#5a3b2a');
  for (const sx of [-1.8, 1.8]) add(new THREE.BoxGeometry(1.1, 1.1, 0.1).translate(sx, 3, -2.85), '#d9e4ea');  // fenêtres
}
export function alpes(ctx) {
  const { parts, rng } = ctx;
  const snow = ctx.sp.terrain?.snow ?? 55;
  for (let n = 0; n < ctx.count; n++) {
    const near = rng() < 0.35, p = near ? ctx.place(5, 40) : ctx.place(25, 260); if (!p) continue;
    const y = ctx.sp.heightAt(p.x, p.z); if (y > snow - 5) continue;
    const cs = ctx.def.theme.castle; if (cs && Math.hypot(p.x - cs[0], p.z - cs[1]) < 34) continue;
    if ((ctx.sp.terrain.lakes || []).some(L => Math.hypot(p.x - L.x, p.z - L.z) < L.r * 1.5)) continue;
    const r = rng(), s = 0.8 + rng() * 0.8;
    if (r < 0.8) pine(parts, p.x, p.z, s, rng); else if (r < 0.96) rockAt(parts, p.x, p.z, s, rng);
    else if (near) chalet(parts, p.x, p.z, 1, rng() * 6);
  }
}
// ---------- Château fort : remparts, tours, donjon (sur un plateau), puis décor alpin ----------
export function chateau(ctx) {
  const { parts } = ctx, [cx, cz] = ctx.def.theme.castle || [0, 0];
  const stone = '#9a948a', stone2 = '#878177', roofC = '#3d4652';
  const P = (g, c) => parts.push({ geometry: g.translate(cx, 0, cz), color: c });
  const R = 24, towers = 8;
  for (let k = 0; k < towers; k++) {
    const a = (k / towers) * Math.PI * 2, x = Math.cos(a) * R, z = Math.sin(a) * R;
    P(new THREE.CylinderGeometry(3, 3.4, 14, 12).translate(x, 7, z), stone);
    P(new THREE.ConeGeometry(3.8, 6, 12).translate(x, 17, z), roofC);
    const b = ((k + 1) / towers) * Math.PI * 2, x2 = Math.cos(b) * R, z2 = Math.sin(b) * R, len = Math.hypot(x2 - x, z2 - z);
    const wall = new THREE.BoxGeometry(len, 9, 2.2); wall.rotateY(-Math.atan2(z2 - z, x2 - x)); wall.translate((x + x2) / 2, 4.5, (z + z2) / 2); P(wall, stone2);
    for (let m = 0; m < 6; m++) { const t = (m + 0.5) / 6, mer = new THREE.BoxGeometry(1.1, 1.3, 2.4); mer.rotateY(-Math.atan2(z2 - z, x2 - x)); mer.translate(x + (x2 - x) * t, 9.6, z + (z2 - z) * t); P(mer, stone2); }
  }
  P(new THREE.BoxGeometry(14, 22, 14).translate(0, 11, 0), stone);              // donjon
  for (const [sx, sz] of [[-7, -7], [7, -7], [-7, 7], [7, 7]]) { P(new THREE.CylinderGeometry(1.8, 1.8, 26, 10).translate(sx, 13, sz), stone2); P(new THREE.ConeGeometry(2.4, 5, 10).translate(sx, 28.5, sz), roofC); }
  P(new THREE.ConeGeometry(10.5, 8, 4).rotateY(Math.PI / 4).translate(0, 26, 0), roofC);
  P(new THREE.CylinderGeometry(0.12, 0.12, 6, 5).translate(0, 33, 0), '#333333');
  P(new THREE.BoxGeometry(0.1, 1.6, 2.6).translate(0, 35, 1.3), '#b03a2e');     // drapeau
  ctx.count = Math.round(ctx.count * 0.9); alpes(ctx);
}
// ---------- Désert : cactus, mesas (piliers de roche rouge), arbres morts, rochers ----------
function cactus(parts, x, z, s, rng) {
  const c = '#4f7d3a';
  parts.push({ geometry: tr(new THREE.CylinderGeometry(0.45, 0.5, 5, 8).translate(0, 2.5, 0), x, 0, z, s), color: c });
  for (const side of [-1, 1]) if (rng() < 0.8) {
    const h = 1.6 + rng() * 1.4;
    parts.push({ geometry: tr(new THREE.CylinderGeometry(0.3, 0.3, 1.2, 7).rotateZ(Math.PI / 2).translate(side * 0.9, h, 0), x, 0, z, s), color: c });
    parts.push({ geometry: tr(new THREE.CylinderGeometry(0.3, 0.3, 1.6, 7).translate(side * 1.4, h + 0.75, 0), x, 0, z, s), color: c });
  }
}
function mesa(parts, x, z, s, rng) {
  const h = 14 + rng() * 22, r = 6 + rng() * 8;
  parts.push({ geometry: tr(new THREE.CylinderGeometry(r * 0.8, r, h, 7).translate(0, h / 2, 0), x, -2, z, s, rng() * 6), color: ['#b8693f', '#a95c36', '#c47a4b'][Math.floor(rng() * 3)] });
  parts.push({ geometry: tr(new THREE.CylinderGeometry(r * 0.82, r * 0.82, 1.2, 7).translate(0, h - 0.4, 0), x, -2, z, s), color: '#d49a68' });
}
function deadTree(parts, x, z, s, rng, c = '#5b4636') {
  parts.push({ geometry: tr(new THREE.CylinderGeometry(0.18, 0.3, 4, 5).translate(0, 2, 0), x, 0, z, s), color: c });
  for (let b = 0; b < 3; b++) { const g = new THREE.CylinderGeometry(0.08, 0.14, 2, 4); g.translate(0, 1, 0); g.rotateZ(0.7 + rng() * 0.4); g.rotateY(b * 2.1 + rng()); g.translate(0, 2.4 + b * 0.5, 0); parts.push({ geometry: tr(g, x, 0, z, s), color: c }); }
}
export function desert(ctx) {
  const { parts, rng } = ctx;
  for (let n = 0; n < ctx.count; n++) {
    const near = rng() < 0.45, p = near ? ctx.place(6, 45) : ctx.place(35, 260); if (!p) continue;
    if (ctx.sp.lakeAt(p.x, p.z)) continue;
    const r = rng(), s = 0.8 + rng() * 0.6;
    if (!near && r < 0.18) mesa(parts, p.x, p.z, 1, rng);
    else if (r < 0.65) cactus(parts, p.x, p.z, s, rng);
    else if (r < 0.85) rockAt(parts, p.x, p.z, s * 1.3, rng);
    else deadTree(parts, p.x, p.z, s, rng);
  }
}
// ---------- Volcan : rochers noirs, arbres calcinés, cheminées fumantes ----------
export function volcan(ctx) {
  const { parts, rng } = ctx;
  for (let n = 0; n < ctx.count; n++) {
    const p = rng() < 0.5 ? ctx.place(6, 45) : ctx.place(30, 260); if (!p) continue;
    if (ctx.sp.lakeAt(p.x, p.z)) continue;
    const r = rng(), s = 0.8 + rng() * 0.9;
    if (r < 0.55) { const g = rockGeo(rng); g.scale(1 + rng(), 0.6 + rng() * 0.8, 1 + rng()); parts.push({ geometry: tr(g.translate(0, 0.4, 0), p.x, 0, p.z, s, rng() * 6), color: ['#2b2624', '#38302c', '#4a3d36'][Math.floor(rng() * 3)] }); }
    else if (r < 0.85) deadTree(parts, p.x, p.z, s, rng, '#1f1a18');
    else { parts.push({ geometry: tr(new THREE.ConeGeometry(2.4, 3.5, 8).translate(0, 1.75, 0), p.x, 0, p.z, s), color: '#3a302b' }); parts.push({ geometry: tr(new THREE.CylinderGeometry(0.7, 0.7, 0.2, 8).translate(0, 3.45, 0), p.x, 0, p.z, s), color: '#ff5a1f' }); }
  }
}
// ---------- Neige : sapins enneigés, bonshommes de neige, chalets ----------
function snowPine(parts, x, z, s, rng) {
  pine(parts, x, z, s, rng, 5);
  for (let k = 0; k < 4; k++) { const t = k / 4; parts.push({ geometry: tr(pineTier(2.3 * (1 - t * 0.8) * 0.8, 0.8, rng).translate(0, 3.0 + k * 1.25, 0), x, 0, z, s, rng() * 6), color: '#eef3f8' }); } // neige sur les branches
}
function snowman(parts, x, z, s) {
  parts.push({ geometry: tr(new THREE.SphereGeometry(1, 12, 8).translate(0, 0.9, 0), x, 0, z, s), color: '#f6f8fb' });
  parts.push({ geometry: tr(new THREE.SphereGeometry(0.7, 12, 8).translate(0, 2.2, 0), x, 0, z, s), color: '#f6f8fb' });
  parts.push({ geometry: tr(new THREE.SphereGeometry(0.5, 12, 8).translate(0, 3.2, 0), x, 0, z, s), color: '#f6f8fb' });
  parts.push({ geometry: tr(new THREE.ConeGeometry(0.1, 0.6, 6).rotateX(-Math.PI / 2).translate(0, 3.2, -0.7), x, 0, z, s), color: '#ff7a1a' });
  parts.push({ geometry: tr(new THREE.CylinderGeometry(0.35, 0.35, 0.6, 10).translate(0, 3.85, 0), x, 0, z, s), color: '#222222' });
}
export function neige(ctx) {
  const { parts, rng } = ctx;
  for (let n = 0; n < ctx.count; n++) {
    const near = rng() < 0.4, p = near ? ctx.place(6, 40) : ctx.place(25, 260); if (!p) continue;
    if (ctx.sp.lakeAt(p.x, p.z)) continue;
    const r = rng(), s = 0.8 + rng() * 0.8;
    if (r < 0.8) snowPine(parts, p.x, p.z, s, rng); else if (r < 0.9) rockAt(parts, p.x, p.z, s, rng);
    else if (near && r < 0.95) snowman(parts, p.x, p.z, 1); else if (near) chalet(parts, p.x, p.z, 1, rng() * 6);
  }
}
export const DECORS = { prairie, plage, bonbons, alpes, chateau, desert, volcan, neige };
