// Altitude réelle du terrain (service gratuit Open-Meteo, 100 points par requête).
// Les hauteurs sont lissées, exagérées un peu pour le plaisir et limitées en pente pour rester jouables.
import { CONFIG } from '../core/config.js';

export async function fetchElevations(latlons) {
  const out = [];
  for (let i = 0; i < latlons.length; i += 100) {
    const part = latlons.slice(i, i + 100);
    const u = new URL(CONFIG.osm.elevationUrl);
    u.search = new URLSearchParams({ latitude: part.map(p => p[0].toFixed(5)).join(','), longitude: part.map(p => p[1].toFixed(5)).join(',') });
    const res = await fetch(u);
    if (!res.ok) throw new Error('Altitude indisponible');
    const j = await res.json();
    if (!Array.isArray(j.elevation) || j.elevation.length !== part.length) throw new Error('Altitude incomplète');
    out.push(...j.elevation);
  }
  return out;
}

// Hauteurs de jeu (en m, la plus basse = 0) pour une boucle de points espacés de `step` m.
export function gameHeights(raw, step, points = null) {
  const O = CONFIG.osm, N = raw.length;
  let h = raw.map(v => (Number.isFinite(v) ? v : 0));
  // lissage circulaire (moyenne glissante)
  for (let pass = 0; pass < O.elevationSmoothing; pass++) h = h.map((_, i) => (h[(i - 1 + N) % N] + h[i] * 2 + h[(i + 1) % N]) / 4);
  const min = Math.min(...h);
  h = h.map(v => (v - min) * O.elevationScale);
  // pente max : on rabote les marches trop raides (aller-retour pour respecter la boucle)
  // pente max mesurée sur la vraie distance entre deux points (le dernier segment de la boucle est plus court)
  const seg = i => (points ? Math.hypot(points[(i + 1) % N][0] - points[i][0], points[(i + 1) % N][1] - points[i][1]) : step);
  const lim = i => O.maxGrade * 0.85 * seg(i); // marge : le lissage de la spline arrondit
  for (let pass = 0; pass < 12; pass++) {
    for (let i = 0; i < N; i++) { const j = (i + 1) % N, d = lim(i); if (h[j] - h[i] > d) h[j] = h[i] + d; if (h[i] - h[j] > d) h[i] = h[j] + d; }
    for (let i = N - 1; i >= 0; i--) { const j = (i + 1) % N, d = lim(i); if (h[j] - h[i] > d) h[j] = h[i] + d; if (h[i] - h[j] > d) h[i] = h[j] + d; }
  }
  const m2 = Math.min(...h);
  return h.map(v => +(v - m2).toFixed(2));
}
