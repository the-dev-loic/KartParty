// Construit le circuit 3D à partir de la spline : herbe, route, bordures, ligne de départ, décor.
import * as THREE from 'three';
import { CONFIG } from '../core/config.js';
import { toon, toonColors, mergeColored } from '../render/style.js';

function ribbon(sp, inner, outer, y, colorFn) {
  const N = sp.N, pos = [], col = [], idx = [];
  for (let i = 0; i < N; i++) {
    const p = sp.pts[i], t = sp.tan[i], nx = -t[1], nz = t[0];
    pos.push(p[0] + nx * inner, y, p[1] + nz * inner, p[0] + nx * outer, y, p[1] + nz * outer);
    const c = new THREE.Color(colorFn(i));
    col.push(c.r, c.g, c.b, c.r, c.g, c.b);
    const a = i * 2, b = ((i + 1) % N) * 2;
    idx.push(a, b, a + 1, a + 1, b, b + 1);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  g.setIndex(idx);
  g.computeVertexNormals();
  // la normale doit pointer vers le haut quel que soit le sens
  const n = g.attributes.normal; for (let i = 0; i < n.count; i++) n.setXYZ(i, 0, 1, 0);
  return g;
}

function mulberry(seed) { return () => { seed |= 0; seed = seed + 0x6D2B79F5 | 0; let t = Math.imul(seed ^ seed >>> 15, 1 | seed); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; }

export function buildTrack(sp, def) {
  const T = def.theme, W = sp.width / 2, C = CONFIG.track;
  const group = new THREE.Group();

  // Herbe
  let minX = Infinity, maxX = -Infinity, minZ = Infinity, maxZ = -Infinity;
  for (const p of sp.pts) { minX = Math.min(minX, p[0]); maxX = Math.max(maxX, p[0]); minZ = Math.min(minZ, p[1]); maxZ = Math.max(maxZ, p[1]); }
  const pad = 120;
  const grass = new THREE.Mesh(new THREE.PlaneGeometry(maxX - minX + pad * 2, maxZ - minZ + pad * 2), toon(T.grass));
  grass.rotation.x = -Math.PI / 2; grass.position.set((minX + maxX) / 2, 0, (minZ + maxZ) / 2);
  group.add(grass);

  const vc = toonColors();
  const flat = toonColors(); flat.side = THREE.DoubleSide; // rubans : visibles quel que soit le sens de la piste
  // Route (légère alternance de teinte pour sentir la vitesse) + bordures rouges/blanches
  const road = new THREE.Color(T.road), road2 = road.clone().offsetHSL(0, 0, 0.03);
  group.add(new THREE.Mesh(ribbon(sp, -W, W, 0.02, i => (Math.floor(i / 6) % 2 ? road : road2)), flat));
  const curb = i => (Math.floor(i / 3) % 2 ? T.curbA : T.curbB);
  group.add(new THREE.Mesh(ribbon(sp, W, W + C.curbWidth, 0.04, curb), flat));
  group.add(new THREE.Mesh(ribbon(sp, -W - C.curbWidth, -W, 0.04, curb), flat));

  // Ligne de départ en damier
  const parts = [];
  const p0 = sp.pts[0], t0 = sp.tan[0], ang = Math.atan2(t0[0], t0[1]);
  const cells = 8, cw = sp.width / cells;
  for (let r = 0; r < 2; r++) for (let c = 0; c < cells; c++) {
    const g = new THREE.PlaneGeometry(cw, 1.2); g.rotateX(-Math.PI / 2);
    g.translate(-W + cw * (c + 0.5), 0.06, (r - 0.5) * 1.2);
    g.rotateY(ang); g.translate(p0[0], 0, p0[1]);
    parts.push({ geometry: g, color: (r + c) % 2 ? '#ffffff' : '#2b2d42' });
  }
  // Arche de départ
  for (const side of [-1, 1]) {
    const g = new THREE.CylinderGeometry(0.5, 0.5, 7, 8); g.translate(side * (W + 2), 3.5, 0); g.rotateY(ang); g.translate(p0[0], 0, p0[1]);
    parts.push({ geometry: g, color: '#ffd23f' });
  }
  const banner = new THREE.BoxGeometry(sp.width + 5, 1.6, 0.6); banner.translate(0, 7, 0); banner.rotateY(ang); banner.translate(p0[0], 0, p0[1]);
  parts.push({ geometry: banner, color: '#ff5d73' });

  // Arbres sucettes et buissons autour (jamais sur la piste)
  const rng = mulberry(42);
  const trunk = new THREE.CylinderGeometry(0.35, 0.45, 3, 5), top = new THREE.IcosahedronGeometry(2.2, 1), bush = new THREE.IcosahedronGeometry(1.2, 0);
  const tops = ['#ff8fab', '#7bd389', '#ffd23f', '#b388ff', '#4cc9f0'];
  let placed = 0, tries = 0;
  while (placed < C.trees && tries++ < C.trees * 20) {
    const x = minX - 40 + rng() * (maxX - minX + 80), z = minZ - 40 + rng() * (maxZ - minZ + 80);
    const loc = sp.locate(x, z);
    if (loc.dist < W + C.treeMinDist || loc.dist > W + C.treeMaxDist) continue;
    const s = 0.8 + rng() * 0.6;
    if (rng() < 0.7) {
      parts.push({ geometry: trunk.clone().scale(s, s, s).translate(x, 1.5 * s, z), color: '#a0704d' });
      parts.push({ geometry: top.clone().scale(s, s, s).translate(x, 4 * s, z), color: tops[Math.floor(rng() * tops.length)] });
    } else parts.push({ geometry: bush.clone().scale(s, s * 0.8, s).translate(x, 0.8 * s, z), color: '#5fbf77' });
    placed++;
  }
  group.add(new THREE.Mesh(mergeColored(parts), vc));
  return group;
}
