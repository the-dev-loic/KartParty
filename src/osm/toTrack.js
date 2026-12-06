// Transforme une boucle de rues en circuit du jeu : tracé lissé (même spline que les autres circuits)
// + bâtiments et arbres voisins pour le décor « ville ».
import { CONFIG } from '../core/config.js';

const dist = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]);

// Lissage de Chaikin sur une boucle fermée : arrondit les angles des carrefours.
function chaikin(pts, iter) {
  for (let k = 0; k < iter; k++) {
    const out = [];
    for (let i = 0; i < pts.length; i++) {
      const a = pts[i], b = pts[(i + 1) % pts.length];
      out.push([a[0] * 0.75 + b[0] * 0.25, a[1] * 0.75 + b[1] * 0.25], [a[0] * 0.25 + b[0] * 0.75, a[1] * 0.25 + b[1] * 0.75]);
    }
    pts = out;
  }
  return pts;
}

// Points régulièrement espacés le long d'une boucle.
function resample(pts, step) {
  const out = [pts[0]]; let acc = 0;
  for (let i = 1; i <= pts.length; i++) {
    const a = pts[i - 1], b = pts[i % pts.length], seg = dist(a, b);
    let d = step - acc;
    while (d <= seg) { const t = d / seg; out.push([a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t]); d += step; }
    acc = seg - (d - step);
  }
  if (dist(out.at(-1), out[0]) < step * 0.5) out.pop();
  return out;
}

export function loopLength(pts) { let L = 0; for (let i = 0; i < pts.length; i++) L += dist(pts[i], pts[(i + 1) % pts.length]); return L; }

// Distance d'un point à la polyligne fermée.
function distToLoop(p, loop) {
  let best = Infinity;
  for (let i = 0; i < loop.length; i++) {
    const a = loop[i], b = loop[(i + 1) % loop.length], dx = b[0] - a[0], dz = b[1] - a[1], l2 = dx * dx + dz * dz || 1;
    const t = Math.max(0, Math.min(1, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dz) / l2));
    best = Math.min(best, Math.hypot(p[0] - a[0] - t * dx, p[1] - a[1] - t * dz));
  }
  return best;
}

// Point le plus proche sur la boucle : distance + direction pour s'en éloigner.
function nearestOnLoop(p, loop) {
  let best = { d: Infinity, nx: 0, nz: 0 };
  for (let i = 0; i < loop.length; i++) {
    const a = loop[i], b = loop[(i + 1) % loop.length], dx = b[0] - a[0], dz = b[1] - a[1], l2 = dx * dx + dz * dz || 1;
    const t = Math.max(0, Math.min(1, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dz) / l2));
    const qx = a[0] + t * dx, qz = a[1] + t * dz, d = Math.hypot(p[0] - qx, p[1] - qz);
    if (d < best.d) best = { d, nx: (p[0] - qx) / (d || 1), nz: (p[1] - qz) / (d || 1) };
  }
  return best;
}

// route = nœuds du graphe (boucle), osm = réponse Overpass, proj = projection du centre.
export function routeToPoints(route) {
  let pts = route.map(n => [n.x, n.z]);
  if (pts.length > 1 && dist(pts[0], pts.at(-1)) < 1) pts.pop();
  pts = pts.filter((p, i) => i === 0 || dist(p, pts[i - 1]) > 1);
  const O = CONFIG.osm;
  return resample(chaikin(pts, O.smoothing), O.controlSpacing);
}

// La ligne de départ va sur la portion la plus droite du circuit (la grille a besoin de place derrière).
function startOnStraight(points) {
  const N = points.length, w = 4;
  let best = 0, bestTurn = Infinity;
  for (let i = 0; i < N; i++) {
    let turn = 0;
    for (let k = -w * 2; k < w; k++) { // surtout derrière la ligne (la grille)
      const a = points[(i + k - 1 + N) % N], b = points[(i + k + N) % N], c = points[(i + k + 1 + N) % N];
      let d = Math.abs(Math.atan2(c[1] - b[1], c[0] - b[0]) - Math.atan2(b[1] - a[1], b[0] - a[0])); if (d > Math.PI) d = 2 * Math.PI - d;
      turn += d;
    }
    if (turn < bestTurn) { bestTurn = turn; best = i; }
  }
  return points.slice(best).concat(points.slice(0, best));
}

export function buildCityTrack({ name, center, waypoints, route, osm, proj }) {
  const O = CONFIG.osm;
  const points = startOnStraight(routeToPoints(route));
  const length = loopLength(points);
  const W = O.trackWidth, clear = W / 2 + CONFIG.track.curbWidth + O.buildingClearance;
  // (les bâtiments trop près sont reculés jusqu'à `clear`)
  // Bâtiments proches, jamais sur la piste
  const nodes = new Map();
  osm = osm || { elements: [] };
  for (const el of osm.elements) if (el.type === 'node') nodes.set(el.id, el);
  const buildings = [], trees = [];
  for (const el of osm.elements) {
    if (el.type === 'way' && el.tags?.building) {
      const poly = el.nodes.map(id => nodes.get(id)).filter(Boolean).map(n => proj.toXZ(n.lat, n.lon));
      if (poly.length < 4) continue;
      if (dist(poly[0], poly.at(-1)) < 0.5) poly.pop();
      const c = poly.reduce((a, p) => [a[0] + p[0] / poly.length, a[1] + p[1] / poly.length], [0, 0]);
      const dc = distToLoop(c, points);
      if (dc > O.decorRadius) continue;
      // En ville les façades bordent la rue : au lieu de supprimer le bâtiment, on le recule juste ce qu'il faut.
      let poly2 = poly;
      for (let pass = 0; pass < 3; pass++) {
        let worst = null;
        for (const p of poly2) { const n = nearestOnLoop(p, points); if (n.d < clear && (!worst || n.d < worst.d)) worst = n; }
        if (!worst) break;
        const nc = nearestOnLoop(c, points), push = clear - worst.d + 0.3;
        if (push > O.maxBuildingPush || nc.d < 1) { poly2 = null; break; } // bâtiment sur la route : on l'enlève
        poly2 = poly2.map(([x, z]) => [x + nc.nx * push, z + nc.nz * push]);
      }
      if (!poly2) continue;
      poly.splice(0, poly.length, ...poly2);
      const h = parseFloat(el.tags.height) || (parseFloat(el.tags['building:levels']) || 0) * 3 || 0;
      buildings.push({ p: poly.map(([x, z]) => [+x.toFixed(1), +z.toFixed(1)]), h: h ? Math.min(h, 60) : 0 });
      if (buildings.length >= O.maxBuildings) break;
    }
  }
  for (const el of osm.elements) {
    if (el.type === 'node' && el.tags?.natural === 'tree') {
      const p = proj.toXZ(el.lat, el.lon), d = distToLoop(p, points);
      if (d > clear && d < O.decorRadius) trees.push([+p[0].toFixed(1), +p[1].toFixed(1)]);
      if (trees.length >= O.maxTrees) break;
    }
  }
  return {
    id: 'osm-' + (crypto.randomUUID ? crypto.randomUUID().slice(0, 8) : Date.now().toString(36)),
    name: name || 'Ma ville', emoji: '🏙️', osm: true, laps: 3, width: W, seed: 5,
    center, waypoints, length: Math.round(length),
    points: points.map(([x, z]) => [+x.toFixed(2), +z.toFixed(2)]), buildings, trees,
    theme: { sky: '#bfe9ff', grass: '#9ad08a', road: '#6d6f7a', curbA: '#ffd23f', curbB: '#ffffff', decor: 'ville', decorCount: 60 },
    attribution: '© contributeurs OpenStreetMap',
    createdAt: new Date().toISOString(),
  };
}
