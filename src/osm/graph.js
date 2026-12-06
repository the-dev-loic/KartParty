// Graphe des rues + plus court chemin (A*). Les rues déjà empruntées coûtent plus cher,
// pour que la boucle évite de repasser au même endroit.
import { CONFIG } from '../core/config.js';

export function buildGraph(osm, proj) {
  const nodes = new Map(); // id -> { id, x, z, lat, lon, edges: [{ to, len, way }] }
  const raw = new Map();
  for (const el of osm.elements) if (el.type === 'node') raw.set(el.id, el);
  const roadRe = new RegExp(`^(${CONFIG.osm.roadTypes.join('|')})$`);
  const get = id => {
    let n = nodes.get(id);
    if (!n) { const r = raw.get(id); if (!r) return null; const [x, z] = proj.toXZ(r.lat, r.lon); n = { id, x, z, lat: r.lat, lon: r.lon, edges: [] }; nodes.set(id, n); }
    return n;
  };
  for (const el of osm.elements) {
    if (el.type !== 'way' || !el.tags?.highway || !roadRe.test(el.tags.highway) || el.tags.area === 'yes') continue;
    for (let i = 1; i < el.nodes.length; i++) {
      const a = get(el.nodes[i - 1]), b = get(el.nodes[i]); if (!a || !b) continue;
      const len = Math.hypot(a.x - b.x, a.z - b.z);
      a.edges.push({ to: b, len, way: el.id }); b.edges.push({ to: a, len, way: el.id });
    }
  }
  // index spatial pour trouver vite le nœud le plus proche
  const cell = 60, idx = new Map();
  for (const n of nodes.values()) { if (!n.edges.length) continue; const k = Math.floor(n.x / cell) + ',' + Math.floor(n.z / cell); if (!idx.has(k)) idx.set(k, []); idx.get(k).push(n); }
  const near = (x, z) => {
    const cx = Math.floor(x / cell), cz = Math.floor(z / cell);
    for (let r = 0; r < 12; r++) {
      let best = null, bd = Infinity;
      for (let dx = -r; dx <= r; dx++) for (let dz = -r; dz <= r; dz++) {
        if (Math.max(Math.abs(dx), Math.abs(dz)) !== r) continue;
        for (const n of idx.get((cx + dx) + ',' + (cz + dz)) || []) { const d = (n.x - x) ** 2 + (n.z - z) ** 2; if (d < bd) { bd = d; best = n; } }
      }
      if (best) return best;
    }
    return nearest(nodes, x, z);
  };
  return { nodes, nearest: near };
}

function nearest(nodes, x, z) {
  let best = null, bd = Infinity;
  for (const n of nodes.values()) { if (!n.edges.length) continue; const d = (n.x - x) ** 2 + (n.z - z) ** 2; if (d < bd) { bd = d; best = n; } }
  return best;
}

const ekey = (a, b) => (a.id < b.id ? a.id + '-' + b.id : b.id + '-' + a.id);

export function astar(start, goal, used = new Set(), penalty = CONFIG.osm.reusePenalty) {
  if (start === goal) return [start];
  const open = new Map([[start.id, start]]), g = new Map([[start.id, 0]]), f = new Map([[start.id, 0]]), from = new Map();
  const h = n => Math.hypot(n.x - goal.x, n.z - goal.z);
  f.set(start.id, h(start));
  let guard = 0;
  while (open.size && guard++ < 200000) {
    let cur = null, cf = Infinity;
    for (const n of open.values()) { const v = f.get(n.id); if (v < cf) { cf = v; cur = n; } }
    if (cur === goal) { const path = [cur]; while (from.has(cur.id)) { cur = from.get(cur.id); path.unshift(cur); } return path; }
    open.delete(cur.id);
    for (const e of cur.edges) {
      const pen = used.has(ekey(cur, e.to)) ? penalty : 1;
      const tg = g.get(cur.id) + e.len * pen;
      if (tg < (g.get(e.to.id) ?? Infinity)) { from.set(e.to.id, cur); g.set(e.to.id, tg); f.set(e.to.id, tg + h(e.to)); open.set(e.to.id, e.to); }
    }
  }
  return null;
}

// Boucle fermée passant par les points (dans l'ordre), puis retour au premier.
export function routeLoop(graph, waypoints) {
  const stops = waypoints.map(([x, z]) => graph.nearest(x, z)).filter(Boolean);
  if (stops.length < 2) return null;
  const used = new Set(), path = [];
  for (let i = 0; i < stops.length; i++) {
    const a = stops[i], b = stops[(i + 1) % stops.length];
    const seg = astar(a, b, used);
    if (!seg) return null;
    for (let k = 1; k < seg.length; k++) used.add(ekey(seg[k - 1], seg[k]));
    path.push(...(path.length ? seg.slice(1) : seg));
  }
  return path; // liste de nœuds, le dernier = le premier
}
