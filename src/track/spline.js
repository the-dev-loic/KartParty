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
  const heightAt = (x, z, hint = -1) => {
    if (!hasRelief) return 0;
    const l = locate(x, z, hint), base = hs[l.i];
    const far = Math.max(0, l.dist - width / 2 - 4);
    return base + (hAvg - base) * Math.min(1, far / 140) - Math.min(far, 30) * 0.04;
  };
  const width = def.width;
  // pente le long de la piste (montée > 0) à l'indice i
  const slope = i => (hasRelief ? (hs[(i + 4) % N] - hs[(i - 4 + N) % N]) / (8 * step) : 0);
  return { pts, tan, N, step, length, width, locate, h: hs, hasRelief, heightAt, slope };
}
