// Construit le circuit 3D à partir de la spline : herbe, route, bordures, ligne de départ, décor.
import * as THREE from 'three';
import { CONFIG } from '../core/config.js';
import { toon, toonColors, mergeColored } from '../render/style.js';
import { DECORS } from './decor.js';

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
  // Mer autour de l'île (thème plage) : grand plan bleu un peu plus bas, le sable s'arrête plus tôt
  if (T.water) {
    grass.geometry.dispose(); grass.geometry = new THREE.PlaneGeometry(maxX - minX + 110, maxZ - minZ + 110);
    const sea = new THREE.Mesh(new THREE.PlaneGeometry(2000, 2000), toon(T.water));
    sea.rotation.x = -Math.PI / 2; sea.position.set((minX + maxX) / 2, -0.15, (minZ + maxZ) / 2);
    group.add(sea);
  }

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

  // Décor du thème (jamais sur la piste)
  const rng = mulberry(def.seed || 42);
  const bounds = { minX, maxX, minZ, maxZ };
  const place = (minD, maxD) => {
    for (let t = 0; t < 25; t++) {
      const x = minX - maxD + rng() * (maxX - minX + 2 * maxD), z = minZ - maxD + rng() * (maxZ - minZ + 2 * maxD);
      const d = sp.locate(x, z).dist - W;
      if (d >= minD && d <= maxD) return { x, z };
    }
    return null;
  };
  (DECORS[T.decor || 'prairie'] || DECORS.prairie)({ sp, def, rng, parts, place, bounds, count: T.decorCount || C.trees });
  group.add(new THREE.Mesh(mergeColored(parts), vc));
  return group;
}
