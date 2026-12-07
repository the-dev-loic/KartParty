// Circuit = courbe fermée (Catmull-Rom) échantillonnée tous les ~1 m.
// Donne : points, tangentes, distance cumulée, et « où suis-je sur la piste ? ».
import { CONFIG } from '../core/config.js';

export function buildSpline(def) {
  const P = def.points;
  const n = P.length;
  const H = def.heights && def.heights.length === n ? def.heights : null;
  const raw = [], rawH = [];
  const sub = CONFIG.track.subdiv;
  for (let i = 0; i < n; i++) {
    const p0 = P[(i - 1 + n) % n], p1 = P[i], p2 = P[(i + 1) % n], p3 = P[(i + 2) % n];
    for (let k = 0; k < sub; k++) {
      const t = k / sub, t2 = t * t, t3 = t2 * t;
      const f = (a, b, c, d) => 0.5 * (2 * b + (-a + c) * t + (2 * a - 5 * b + 4 * c - d) * t2 + (-a + 3 * b - 3 * c + d) * t3);
      raw.push([f(p0[0], p1[0], p2[0], p3[0]), f(p0[1], p1[1], p2[1], p3[1])]);
      rawH.push(H ? f(H[(i - 1 + n) % n], H[i], H[(i + 1) % n], H[(i + 2) % n]) : 0);
    }
  }
  // Ré-échantillonnage à pas régulier.
  const step = CONFIG.track.sampleStep;
  const pts = [raw[0]], hs = [rawH[0]];
  let acc = 0;
  for (let i = 1; i <= raw.length; i++) {
    const a = raw[i - 1], b = raw[i % raw.length], ha = rawH[i - 1], hb = rawH[i % raw.length];
    const seg = Math.hypot(b[0] - a[0], b[1] - a[1]);
    let d = step - acc;
    while (d <= seg) { const t = d / seg; pts.push([a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t]); hs.push(ha + (hb - ha) * t); d += step; }
    acc = seg - (d - step);
  }
  if (Math.hypot(pts.at(-1)[0] - pts[0][0], pts.at(-1)[1] - pts[0][1]) < step * 0.5) { pts.pop(); hs.pop(); }

  const N = pts.length;
  const tan = pts.map((p, i) => {
    const a = pts[(i - 1 + N) % N], b = pts[(i + 1) % N];
    const dx = b[0] - a[0], dz = b[1] - a[1], l = Math.hypot(dx, dz) || 1;
    return [dx / l, dz / l];
  });
  const length = N * step;

  // Point de la piste le plus proche (recherche locale autour d'un indice connu).
  function locate(x, z, hint = -1) {
    let best = 0, bd = Infinity;
    const range = hint < 0 ? N : CONFIG.track.searchRange;
    const start = hint < 0 ? 0 : hint - range;
    for (let k = 0; k < (hint < 0 ? N : range * 2); k++) {
      const i = ((start + k) % N + N) % N;
      const d = (pts[i][0] - x) ** 2 + (pts[i][1] - z) ** 2;
      if (d < bd) { bd = d; best = i; }
    }
    if (hint >= 0 && bd > 1600) return locate(x, z, -1); // kart parti loin (raccourci) : on recherche partout
    const p = pts[best], t = tan[best];
    // côté : produit vectoriel (normale à droite = (-tz, tx))
    const lateral = (x - p[0]) * -t[1] + (z - p[1]) * t[0];
    const along = (x - p[0]) * t[0] + (z - p[1]) * t[1];
    return { i: best, s: best * step + along, lateral, dist: Math.sqrt(bd) };
  }

  // Hauteur du sol à un endroit quelconque : celle du point de piste le plus proche,
  // qui redescend doucement vers le niveau moyen loin de la piste (pour le terrain).
  const hasRelief = !!H;
  const hAvg = hasRelief ? hs.reduce((a, b) => a + b, 0) / hs.length : 0;
  const TR = def.terrain || null;
  const noise = TR ? makeNoise(def.seed || 7) : null;
  const heightAt = (x, z, hint = -1) => {
    if (!hasRelief) return 0;
    const l = locate(x, z, hint), base = hs[l.i];
    const far = Math.max(0, l.dist - width / 2 - 4);
    let h = base + (hAvg - base) * Math.min(1, far / 140) - Math.min(far, 30) * 0.04;
    if (!TR) return h;
    // collines douces puis vraies montagnes qui montent avec la distance à la piste
    const f = noise.fbm(x / (TR.scale || 160), z / (TR.scale || 160));
    h += smooth(8, 90, far) * (TR.hills ?? 6) * (f - 0.35); // collines : très douces près de la route (on peut couper), plus marquées au loin
    h += smooth(25, TR.rise || 220, far) * (TR.mountains ?? 80) * Math.pow(Math.max(0, noise.ridge(x / 260, z / 260)), 1.6);
    for (const L of TR.flats || []) { const d = Math.hypot(x - L.x, z - L.z); h = mix(h, L.y, smooth(L.r * 1.5, L.r, d)); }
    for (const L of TR.lakes || []) { const d = Math.hypot(x - L.x, z - L.z); h = mix(h, L.y - (L.ice ? 0.05 : (L.depth || 4) * (1 - Math.min(1, d / L.r))), smooth(L.r * 1.4, L.r * 0.85, d)); } // glace : sol plat au niveau du lac
    return h;
  };
  const width = def.width;
  // pente le long de la piste (montée > 0) à l'indice i
  const slope = i => (hasRelief ? (hs[(i + 4) % N] - hs[(i - 4 + N) % N]) / (8 * step) : 0);
  // Lac sous ce point ? (eau ou lave → on tombe ; glace → on glisse)
  const lakeAt = (x, z) => { for (const L of TR?.lakes || []) if (Math.hypot(x - L.x, z - L.z) < L.r * 1.05) return L; return null; };
  let bx0 = Infinity, bx1 = -Infinity, bz0 = Infinity, bz1 = -Infinity;
  for (const [x, z] of pts) { bx0 = Math.min(bx0, x); bx1 = Math.max(bx1, x); bz0 = Math.min(bz0, z); bz1 = Math.max(bz1, z); }
  const roam = TR ? (TR.roam ?? 170) : 0; // jusqu'où on peut s'éloigner de la piste (bord du monde)
  const bounds = { x0: bx0 - roam, x1: bx1 + roam, z0: bz0 - roam, z1: bz1 + roam };
  return { pts, tan, N, step, length, width, locate, h: hs, hasRelief, heightAt, slope, terrain: TR, lakeAt, bounds };
}

const smooth = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
const mix = (a, b, t) => a + (b - a) * t;
// Bruit de valeur 2D déterministe (fbm = collines, ridge = crêtes de montagnes).
function makeNoise(seed) {
  const perm = new Uint8Array(512); let s = seed * 9973 + 1;
  const p = [...Array(256).keys()];
  for (let i = 255; i > 0; i--) { s = (s * 16807) % 2147483647; const j = s % (i + 1); [p[i], p[j]] = [p[j], p[i]]; }
  for (let i = 0; i < 512; i++) perm[i] = p[i & 255];
  const val = (ix, iz) => perm[(perm[ix & 255] + iz) & 511] / 255;
  const n2 = (x, z) => {
    const ix = Math.floor(x), iz = Math.floor(z), fx = x - ix, fz = z - iz, u = fx * fx * (3 - 2 * fx), v = fz * fz * (3 - 2 * fz);
    return mix(mix(val(ix, iz), val(ix + 1, iz), u), mix(val(ix, iz + 1), val(ix + 1, iz + 1), u), v);
  };
  return {
    fbm(x, z) { let a = 0.5, t = 0; for (let o = 0; o < 4; o++) { t += a * n2(x, z); x *= 2.03; z *= 2.03; a *= 0.5; } return t / 0.9375; },
    ridge(x, z) { let a = 0.5, t = 0; for (let o = 0; o < 5; o++) { t += a * (1 - Math.abs(n2(x, z) * 2 - 1)); x *= 2.1; z *= 2.1; a *= 0.5; } return t / 0.97 - 0.25; },
  };
}
