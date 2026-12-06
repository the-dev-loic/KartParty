// Fabrique des circuits jouables à partir du graphe des rues :
//  - propositions automatiques autour d'un point touché sur la carte
//  - tracé dessiné au doigt, « aimanté » aux rues
// Chaque circuit est VÉRIFIÉ : il ne doit jamais repasser près de lui-même (sinon le jeu confond
// deux morceaux de piste), ni réutiliser une rue, ni être trop court/long.
import { CONFIG } from '../core/config.js';
import { astar } from './graph.js';
import { routeToPoints, loopLength } from './toTrack.js';

const ekey = (a, b) => (a.id < b.id ? a.id + '-' + b.id : b.id + '-' + a.id);

// Relie une suite de nœuds en boucle (A*), sans repasser par une rue déjà prise si possible.
export function loopThrough(stops, penalty = CONFIG.osm.reusePenalty) {
  const used = new Set(), path = [];
  for (let i = 0; i < stops.length; i++) {
    const seg = astar(stops[i], stops[(i + 1) % stops.length], used, penalty);
    if (!seg) return null;
    for (let k = 1; k < seg.length; k++) used.add(ekey(seg[k - 1], seg[k]));
    path.push(...(path.length ? seg.slice(1) : seg));
  }
  return path;
}

// Contrôle qualité d'une boucle de nœuds. Renvoie { ok, reason, points, length, closeSpots[] }.
export function checkLoop(route) {
  const O = CONFIG.osm;
  if (!route || route.length < 4) return { ok: false, reason: 'trop court' };
  // rue empruntée deux fois = aller-retour
  const seen = new Set(); let reused = 0;
  for (let i = 1; i < route.length; i++) { const k = ekey(route[i - 1], route[i]); if (seen.has(k)) reused++; seen.add(k); }
  const points = routeToPoints(route);
  const length = loopLength(points);
  if (length < O.minLength) return { ok: false, reason: 'trop court', points, length };
  if (length > O.maxLength) return { ok: false, reason: 'trop long', points, length };
  if (reused) return { ok: false, reason: 'repasse par la même rue', points, length };
  // distance minimale entre deux portions éloignées le long de la piste (grille spatiale)
  const step = O.controlSpacing, minGap = O.minGap, cell = minGap, grid = new Map();
  const key = (x, z) => Math.floor(x / cell) + ',' + Math.floor(z / cell);
  points.forEach((p, i) => { const k = key(p[0], p[1]); if (!grid.has(k)) grid.set(k, []); grid.get(k).push(i); });
  const N = points.length, sepMin = Math.ceil(O.minAlongSeparation / step), close = [];
  for (let i = 0; i < N; i++) {
    const [x, z] = points[i], cx = Math.floor(x / cell), cz = Math.floor(z / cell);
    for (let dx = -1; dx <= 1; dx++) for (let dz = -1; dz <= 1; dz++) for (const j of grid.get((cx + dx) + ',' + (cz + dz)) || []) {
      if (j <= i) continue;
      const along = Math.min(j - i, N - (j - i));
      if (along < sepMin) continue;
      if (Math.hypot(points[j][0] - x, points[j][1] - z) < minGap) close.push([i, j]);
    }
  }
  if (close.length) return { ok: false, reason: 'passe trop près d’un autre bout du circuit', points, length, closeSpots: close };
  // virages : compter les épingles (changement de cap > 100° sur ~30 m)
  let hairpins = 0;
  const look = Math.max(1, Math.round(30 / step));
  for (let i = 0; i < N; i += look) {
    const a = points[(i - look + N) % N], b = points[i], c = points[(i + look) % N];
    const h1 = Math.atan2(b[1] - a[1], b[0] - a[0]), h2 = Math.atan2(c[1] - b[1], c[0] - b[0]);
    let d = Math.abs(h2 - h1); if (d > Math.PI) d = 2 * Math.PI - d;
    if (d > 1.75) hairpins++;
  }
  if (hairpins > O.maxHairpins) return { ok: false, reason: 'trop de demi-tours', points, length };
  return { ok: true, points, length, hairpins };
}

// Propositions autour d'un point : on essaie beaucoup de boucles (3 à 5 étapes sur un cercle),
// on garde les meilleures qui passent le contrôle, bien différentes les unes des autres.
export function proposeLoops(graph, x, z, targetLength, count = 3, seed = 1) {
  const O = CONFIG.osm;
  let s = seed * 9301 + 7;
  const rnd = () => (s = (s * 9301 + 49297) % 233280) / 233280;
  const found = [];
  const origin = graph.nearest(x, z);
  if (!origin) return [];
  for (let attempt = 0; attempt < O.proposalAttempts && found.length < count * 3; attempt++) {
    const n = 3 + Math.floor(rnd() * 3);                        // 3 à 5 étapes
    const R = targetLength / (2 * Math.PI) * (0.75 + rnd() * 0.5); // rayon du cercle
    const a0 = rnd() * Math.PI * 2;
    // le point touché fait partie de la boucle : le cercle passe par lui
    const cx = x + Math.cos(a0) * R, cz = z + Math.sin(a0) * R;
    const stops = [origin];
    for (let k = 1; k < n; k++) {
      const a = a0 + Math.PI + k * (2 * Math.PI / n) + (rnd() - 0.5) * 0.5;
      const node = graph.nearest(cx + Math.cos(a) * R, cz + Math.sin(a) * R);
      if (node && !stops.includes(node)) stops.push(node);
    }
    if (stops.length < 3) continue;
    const route = loopThrough(stops, O.proposalPenalty);
    const q = checkLoop(route);
    if (!q.ok) continue;
    // trop semblable à une boucle déjà trouvée ? (plus de 60 % des nœuds en commun)
    const ids = new Set(route.map(nd => nd.id));
    if (found.some(f => { let c = 0; for (const id of f.ids) if (ids.has(id)) c++; return c / Math.min(f.ids.size, ids.size) > 0.6; })) continue;
    const score = Math.abs(q.length - targetLength) / targetLength + q.hairpins * 0.08;
    found.push({ route, ids, length: q.length, hairpins: q.hairpins, score });
  }
  return found.sort((a, b) => a.score - b.score).slice(0, count);
}

// Tracé au doigt → boucle sur les rues : on prend un point tous les ~35 m du dessin,
// on l'aimante au carrefour/nœud le plus proche, puis on relie le tout par les rues.
export function snapDrawing(graph, xzPoints) {
  const O = CONFIG.osm, stops = [];
  let acc = O.drawSampling;
  for (let i = 0; i < xzPoints.length; i++) {
    if (i > 0) acc += Math.hypot(xzPoints[i][0] - xzPoints[i - 1][0], xzPoints[i][1] - xzPoints[i - 1][1]);
    if (acc < O.drawSampling) continue;
    acc = 0;
    const nd = graph.nearest(xzPoints[i][0], xzPoints[i][1]);
    if (nd && nd !== stops.at(-1)) stops.push(nd);
  }
  while (stops.length > 2 && stops[0] === stops.at(-1)) stops.pop();
  if (stops.length < 3) return null;
  const path = loopThrough(stops, O.drawPenalty);
  return path && removeSpurs(path);
}

// Enlève les petits allers-retours (… X, Y, X …) créés quand le doigt hésite entre deux rues.
export function removeSpurs(path) {
  let p = path.slice(0, -1); // boucle ouverte (le dernier = le premier)
  let changed = true;
  while (changed && p.length > 3) {
    changed = false;
    for (let i = 0; i < p.length; i++) {
      const a = p[i], c = p[(i + 2) % p.length];
      if (a === c) { // a → b → a : on retire b et le 2e a
        const idx = [(i + 1) % p.length, (i + 2) % p.length].sort((x, y) => y - x);
        for (const k of idx) p.splice(k, 1);
        changed = true; break;
      }
    }
  }
  return p.length >= 3 ? [...p, p[0]] : null;
}
