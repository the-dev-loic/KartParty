// Construit le circuit 3D à partir de la spline : herbe, route, bordures, ligne de départ, décor.
import * as THREE from 'three';
import { CONFIG } from '../core/config.js';
import { toon, toonColors, mergeColored } from '../render/style.js';
import { DECORS } from './decor.js';
import { textures, worldUV } from '../render/quality.js';

function ribbon(sp, inner, outer, y, colorFn) {
  const N = sp.N, pos = [], col = [], idx = [];
  for (let i = 0; i < N; i++) {
    const p = sp.pts[i], t = sp.tan[i], nx = -t[1], nz = t[0];
    const yy = y + (sp.h ? sp.h[i] : 0);
    pos.push(p[0] + nx * inner, yy, p[1] + nz * inner, p[0] + nx * outer, yy, p[1] + nz * outer);
    const c = new THREE.Color(colorFn(i));
    col.push(c.r, c.g, c.b, c.r, c.g, c.b);
    const a = i * 2, b = ((i + 1) % N) * 2;
    idx.push(a, b, a + 1, a + 1, b, b + 1);
  }
  // les triangles doivent regarder vers le haut (sinon, vus de dessus, ils sont éclairés « par en dessous » → noirs)
  const ax = pos[3] - pos[0], az = pos[5] - pos[2], bx = pos[6] - pos[0], bz = pos[8] - pos[2];
  if (az * bx - ax * bz > 0) for (let k = 0; k < idx.length; k += 3) { const t = idx[k + 1]; idx[k + 1] = idx[k + 2]; idx[k + 2] = t; }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  g.setIndex(idx);
  g.computeVertexNormals();
  // la normale doit pointer vers le haut quel que soit le sens
  if (!sp.hasRelief) { const n = g.attributes.normal; for (let i = 0; i < n.count; i++) n.setXYZ(i, 0, 1, 0); }
  else { const n = g.attributes.normal; for (let i = 0; i < n.count; i++) if (n.getY(i) < 0) n.setXYZ(i, -n.getX(i), -n.getY(i), -n.getZ(i)); }
  return g;
}

function mulberry(seed) { return () => { seed |= 0; seed = seed + 0x6D2B79F5 | 0; let t = Math.imul(seed ^ seed >>> 15, 1 | seed); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; }

export function buildTrack(sp, def) {
  const T = def.theme, W = sp.width / 2, C = CONFIG.track;
  const group = new THREE.Group();

  // Herbe
  let minX = Infinity, maxX = -Infinity, minZ = Infinity, maxZ = -Infinity;
  for (const p of sp.pts) { minX = Math.min(minX, p[0]); maxX = Math.max(maxX, p[0]); minZ = Math.min(minZ, p[1]); maxZ = Math.max(maxZ, p[1]); }
  const pad = sp.terrain ? C.worldPad : 120;
  const grass = new THREE.Mesh(new THREE.PlaneGeometry(maxX - minX + pad * 2, maxZ - minZ + pad * 2), toon(T.grass));
  grass.rotation.x = -Math.PI / 2; grass.position.set((minX + maxX) / 2, 0, (minZ + maxZ) / 2);
  group.add(grass);
  // Relief : le sol devient une grille qui suit la hauteur de la piste (et s'enfonce un peu sous la route)
  if (sp.hasRelief) {
    const w = maxX - minX + pad * 2, d = maxZ - minZ + pad * 2;
    const segX = sp.terrain ? Math.min(C.worldMaxSeg, Math.round(w / C.worldCell)) : C.terrainSegments;
    const segZ = sp.terrain ? Math.min(C.worldMaxSeg, Math.round(d / C.worldCell)) : C.terrainSegments;
    const tg = new THREE.PlaneGeometry(w, d, segX, segZ); tg.rotateX(-Math.PI / 2); tg.translate((minX + maxX) / 2, 0, (minZ + maxZ) / 2);
    const P = tg.attributes.position;
    for (let i = 0; i < P.count; i++) P.setY(i, sp.heightAt(P.getX(i), P.getZ(i)) - 0.35);
    tg.computeVertexNormals();
    if (sp.terrain) { // couleurs naturelles : herbe variée, terre, roche dans les pentes, neige en altitude, sable au bord des lacs
      const N = tg.attributes.normal, col = new Float32Array(P.count * 3), c = new THREE.Color();
      const G = T.ground || {}; // palette du thème (désert, volcan, neige…)
      const g1 = new THREE.Color(T.grass), g2 = new THREE.Color(G.grass2 || new THREE.Color(T.grass).offsetHSL(0.03, -0.05, 0.07).getStyle()), dirt = new THREE.Color(G.dirt || '#7a6a4f');
      const dry = g1.clone().offsetHSL(-0.045, -0.12, 0.05);
      const rock = new THREE.Color(G.rock || '#77736d'), rock2 = new THREE.Color(G.rock2 || '#5c5853'), snow = new THREE.Color(G.snow || '#f4f6f8'), sand = new THREE.Color(G.sand || '#c9b98d');
      const lakes = sp.terrain.lakes || [], snowLine = sp.terrain.snow ?? 55;
      for (let i = 0; i < P.count; i++) {
        const x = P.getX(i), y = P.getY(i), z = P.getZ(i), ny = N.getY(i);
        const n = (Math.sin(x * 0.11) + Math.sin(z * 0.13 + x * 0.05) + Math.sin((x - z) * 0.31)) / 3;
        c.copy(g1).lerp(g2, 0.5 + n * 0.5);
        const patch = Math.sin(x * 0.023 + 1.3) * Math.sin(z * 0.019 - 0.7) + Math.sin(x * 0.061 - z * 0.047) * 0.35; // v3.0 : plaques d'herbe sèche
        if (patch > 0) c.lerp(dry, Math.min(0.55, patch * 0.5));
        if (n > 0.55) c.lerp(dirt, (n - 0.55) * 1.5);
        const steep = Math.min(1, Math.max(0, (0.9 - ny) * 5));
        c.lerp(i % 3 ? rock : rock2, Math.max(steep, Math.min(1, Math.max(0, (y - snowLine * 0.6) / 20))));
        if (y > snowLine + n * 8 && ny > 0.6) c.lerp(snow, Math.min(1, (y - snowLine - n * 8) / 6));
        for (const L of lakes) if (y < L.y + 1.2 && Math.hypot(x - L.x, z - L.z) < L.r * 1.5) c.lerp(sand, 0.8);
        col.set([c.r, c.g, c.b], i * 3);
      }
      tg.setAttribute('color', new THREE.BufferAttribute(col, 3));
      const TX = textures(); worldUV(tg, 9);
      grass.material = toonColors({ map: TX.ground.map, normalMap: TX.ground.normal, normalScale: new THREE.Vector2(0.8, 0.8) });
      for (const L of lakes) { // eau : disque brillant légèrement transparent
        const wm = L.lava ? new THREE.MeshStandardMaterial({ color: '#ff5a1f', emissive: '#ff3a00', emissiveIntensity: 1.2, roughness: 0.6 })
          : L.ice ? new THREE.MeshStandardMaterial({ color: '#cfe9f3', roughness: 0.12, metalness: 0.2 })
          : new THREE.MeshStandardMaterial({ color: L.color || '#2f6f8f', roughness: 0.08, metalness: 0.6, transparent: true, opacity: 0.88 });
        if (!L.lava) { const wn = textures().water.normal.clone(); wn.needsUpdate = true; wn.repeat.set(L.r / 6, L.r / 6); wm.normalMap = wn; wm.normalScale = new THREE.Vector2(L.ice ? 0.15 : 0.6, L.ice ? 0.15 : 0.6); if (!L.ice) { wm.roughness = 0.04; wm.metalness = 0.15; } (group.userData.water ||= []).push(wn); }
        const water = new THREE.Mesh(new THREE.CircleGeometry(L.r * 1.45, 48), wm);
        water.rotation.x = -Math.PI / 2; water.position.set(L.x, L.y, L.z); group.add(water);
      }
    }
    grass.geometry.dispose(); grass.geometry = tg; grass.rotation.x = 0; grass.position.set(0, 0, 0);
  }
  // Mer autour de l'île (thème plage) : grand plan bleu un peu plus bas, le sable s'arrête plus tôt
  if (T.water) {
    grass.geometry.dispose(); grass.geometry = new THREE.PlaneGeometry(maxX - minX + 110, maxZ - minZ + 110);
    const sea = new THREE.Mesh(new THREE.PlaneGeometry(2000, 2000), toon(T.water));
    sea.rotation.x = -Math.PI / 2; sea.position.set((minX + maxX) / 2, -0.15, (minZ + maxZ) / 2);
    group.add(sea);
  }

  const vc = toonColors();
  const flat = toonColors(); flat.side = THREE.DoubleSide; // rubans : visibles quel que soit le sens de la piste
  const TX = textures();
  const roadMat = toonColors({ map: TX.asphalt.map, normalMap: TX.asphalt.normal, normalScale: new THREE.Vector2(0.6, 0.6), roughness: 0.92 }); roadMat.side = THREE.DoubleSide;
  const gravelMat = toonColors({ map: TX.ground.map, normalMap: TX.ground.normal, roughness: 0.95 }); gravelMat.side = THREE.DoubleSide;
  // Route (asphalte texturé, légère alternance de teinte pour sentir la vitesse) + bordures rouges/blanches
  const road = new THREE.Color(T.road).multiplyScalar(1.15), road2 = road.clone().offsetHSL(0, 0, 0.012);
  group.add(new THREE.Mesh(worldUV(ribbon(sp, -W, W, 0.02, i => (Math.floor(i / 6) % 2 ? road : road2)), 7), roadMat));
  // bas-côtés en gravier (le sol ne perce pas au bord de la route)
  if (sp.terrain) {
    const gr = new THREE.Color('#8b8478'), gr2 = new THREE.Color('#7d776c');
    for (const s of [1, -1]) group.add(new THREE.Mesh(worldUV(ribbon(sp, s * (W + C.curbWidth), s * (W + C.curbWidth + 3.5), -0.05, i => (i % 5 ? gr : gr2)), 3), gravelMat));
    // ligne blanche continue sur chaque bord + pointillés au centre
    const white = new THREE.Color('#e9e9e9');
    for (const s of [1, -1]) group.add(new THREE.Mesh(ribbon(sp, s * (W - 0.9), s * (W - 0.6), 0.03, () => white), flat));
    const dash = ribbon(sp, -0.15, 0.15, 0.03, () => white), keep = [];
    const ix = dash.index.array; for (let k = 0; k < ix.length; k += 6) if (Math.floor(k / 6 / 4) % 2 === 0) keep.push(...ix.slice(k, k + 6));
    dash.setIndex(keep); group.add(new THREE.Mesh(dash, flat));
  }
  const curb = i => (Math.floor(i / 3) % 2 ? T.curbA : T.curbB);
  group.add(new THREE.Mesh(ribbon(sp, W, W + C.curbWidth, 0.04, curb), flat));
  group.add(new THREE.Mesh(ribbon(sp, -W - C.curbWidth, -W, 0.04, curb), flat));

  // Ligne de départ en damier
  const parts = [];
  const p0 = sp.pts[0], t0 = sp.tan[0], ang = Math.atan2(t0[0], t0[1]), h0 = sp.h ? sp.h[0] : 0;
  const cells = 8, cw = sp.width / cells;
  for (let r = 0; r < 2; r++) for (let c = 0; c < cells; c++) {
    const g = new THREE.PlaneGeometry(cw, 1.2); g.rotateX(-Math.PI / 2);
    g.translate(-W + cw * (c + 0.5), 0.06, (r - 0.5) * 1.2);
    g.rotateY(ang); g.translate(p0[0], h0, p0[1]);
    parts.push({ geometry: g, color: (r + c) % 2 ? '#ffffff' : '#2b2d42' });
  }
  // Arche de départ
  for (const side of [-1, 1]) {
    const g = new THREE.CylinderGeometry(0.5, 0.5, 7, 8); g.translate(side * (W + 2), 3.5, 0); g.rotateY(ang); g.translate(p0[0], h0, p0[1]);
    parts.push({ geometry: g, color: '#ffd23f' });
  }
  const banner = new THREE.BoxGeometry(sp.width + 5, 1.6, 0.6); banner.translate(0, 7, 0); banner.rotateY(ang); banner.translate(p0[0], h0, p0[1]);
  parts.push({ geometry: banner, color: '#ff5d73' });

  // ---------- Bord de piste : pneus et barrières dans les virages, panneaux fléchés, tribune, drapeaux ----------
  const hAt = i => (sp.h ? sp.h[((i % sp.N) + sp.N) % sp.N] : 0);
  const at = (i, off) => { const k = ((i % sp.N) + sp.N) % sp.N, p = sp.pts[k], t = sp.tan[k]; return { x: p[0] - t[1] * off, z: p[1] + t[0] * off, y: hAt(k), ang: Math.atan2(t[0], t[1]) }; };
  const turnAt = i => { const a = sp.tan[((i - 12) % sp.N + sp.N) % sp.N], b = sp.tan[(i + 12) % sp.N]; return Math.atan2(a[0] * b[1] - a[1] * b[0], a[0] * b[0] + a[1] * b[1]); };
  const tyreColors = ['#2b2d42', '#ffffff', '#ff5d73'];
  let lastSign = -999;
  for (let i = 0; i < sp.N; i += 4) {
    const tr2 = turnAt(i);
    if (Math.abs(tr2) < 0.55 || i < 20) continue;
    const outside = tr2 > 0 ? -1 : 1, q = at(i, outside * (W + C.curbWidth + 2.2));
    // pile de pneus
    for (let h = 0; h < 2; h++) parts.push({ geometry: new THREE.TorusGeometry(0.55, 0.28, 6, 10).rotateX(Math.PI / 2).translate(q.x, q.y + 0.28 + h * 0.5, q.z), color: tyreColors[(i / 4 + h) % 3] });
    // panneau fléché avant le virage (un par virage)
    if (i - lastSign > 60) {
      lastSign = i;
      const sgn = at(i - 26, outside * (W + C.curbWidth + 3.5));
      const board = new THREE.BoxGeometry(3.2, 1.2, 0.2); board.translate(0, 1.6, 0); board.rotateY(sgn.ang); board.translate(sgn.x, sgn.y, sgn.z);
      parts.push({ geometry: board, color: '#ffd23f' });
      for (const px of [-1.2, 1.2]) parts.push({ geometry: new THREE.CylinderGeometry(0.08, 0.08, 1.2, 5).translate(px, 0.6, 0).rotateY(sgn.ang).translate(sgn.x, sgn.y, sgn.z), color: '#2b2d42' });
      for (let c = -1; c <= 1; c++) { // chevrons ▶ dans le sens du virage
        const tri = new THREE.ConeGeometry(0.45, 0.7, 3); tri.rotateZ(tr2 > 0 ? -Math.PI / 2 : Math.PI / 2); // pointe du côté où tourne la route tri.scale(1, 1, 0.3);
        tri.translate(c * 0.95, 1.6, -0.15); tri.rotateY(sgn.ang + Math.PI); tri.translate(sgn.x, sgn.y, sgn.z);
        parts.push({ geometry: tri, color: '#2b2d42' });
      }
    }
  }
  // drapeaux colorés le long de la ligne droite de départ
  const flagC = ['#ff5d73', '#4cc9f0', '#ffd23f', '#7bd389', '#b388ff'];
  for (let i = -70, n = 0; i <= 40; i += 10, n++) for (const side of [-1, 1]) {
    const q = at(i, side * (W + C.curbWidth + 1.8));
    parts.push({ geometry: new THREE.CylinderGeometry(0.07, 0.07, 4.5, 5).translate(q.x, q.y + 2.25, q.z), color: '#ffffff' });
    const f = new THREE.BoxGeometry(0.05, 0.9, 1.3); f.translate(0, 4, 0.7); f.rotateY(q.ang); f.translate(q.x, q.y, q.z);
    parts.push({ geometry: f, color: flagC[(n + (side > 0 ? 2 : 0)) % flagC.length] });
  }
  // tribune avec le public, juste avant la ligne
  { const q = at(-25, -(W + C.curbWidth + 9)), stand = [];
    for (let r = 0; r < 4; r++) {
      stand.push({ geometry: new THREE.BoxGeometry(26, 1, 2.2).translate(0, 0.5 + r * 1, -r * 2.2), color: r % 2 ? '#e0c3fc' : '#ffffff' });
      for (let c = 0; c < 18; c++) stand.push({ geometry: new THREE.SphereGeometry(0.42, 7, 5).translate(-12 + c * 1.42 + (r % 2) * 0.6, 1.5 + r, -r * 2.2), color: flagC[(c * 7 + r * 3) % flagC.length] });
    }
    stand.push({ geometry: new THREE.BoxGeometry(27, 0.3, 10).translate(0, 7.2, -3.3), color: '#ff5d73' });
    for (const px of [-13, 13]) stand.push({ geometry: new THREE.CylinderGeometry(0.2, 0.2, 7, 6).translate(px, 3.5, -7.5), color: '#ffffff' });
    for (const st of stand) { st.geometry.rotateY(q.ang + Math.PI / 2); st.geometry.translate(q.x, q.y, q.z); parts.push(st); }
  }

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
  const fixed = parts.length;
  (DECORS[T.decor || 'prairie'] || DECORS.prairie)({ sp, def, rng, parts, place, bounds, count: T.decorCount || C.trees });
  // Relief : chaque objet du décor est posé sur le sol à sa place (bâtiments un peu enfoncés pour ne pas flotter)
  if (sp.hasRelief) for (let i = fixed; i < parts.length; i++) {
    const g = parts[i].geometry; g.computeBoundingBox();
    const bb = g.boundingBox, cx = (bb.min.x + bb.max.x) / 2, cz = (bb.min.z + bb.max.z) / 2;
    g.translate(0, sp.heightAt(cx, cz) - 0.6, 0);
  }
  // Décor découpé en carrés de 110 m : la caméra (et les ombres) ne dessinent que les morceaux visibles
  const chunks = new Map();
  for (const pt of parts) {
    const g = pt.geometry; g.computeBoundingBox();
    const bb = g.boundingBox, key = Math.floor((bb.min.x + bb.max.x) / 220) + ',' + Math.floor((bb.min.z + bb.max.z) / 220);
    if (!chunks.has(key)) chunks.set(key, []); chunks.get(key).push(pt);
  }
  for (const list of chunks.values()) { const m = new THREE.Mesh(mergeColored(list), vc); m.castShadow = true; m.receiveShadow = true; m.userData.decor = true; group.add(m); }
  group.traverse(o => { if (o.isMesh && !o.userData.decor) o.receiveShadow = true; });
  // Feux de départ sur la banderole : 3 rouges puis vert
  const lights = [];
  for (let k = 0; k < 4; k++) {
    const m = new THREE.Mesh(new THREE.SphereGeometry(0.45, 12, 8), new THREE.MeshBasicMaterial({ color: '#40323a' }));
    m.position.set(-2.4 + k * 1.6, 7, -0.35); m.position.applyAxisAngle(new THREE.Vector3(0, 1, 0), ang); m.position.x += p0[0]; m.position.z += p0[1]; m.position.y += h0;
    group.add(m); lights.push(m);
  }
  group.userData.lights = lights;
  return group;
}
