// Génère data/tracks/{prairie,plage,chateau}.json et vérifie : pas de croisement, pentes jouables, lacs loin de la route.
// node tools/make-tracks.mjs
import { writeFileSync } from 'node:fs';
import { buildSpline } from '../src/track/spline.js';
import { CONFIG } from '../src/core/config.js';

const polar = (n, f) => [...Array(n)].map((_, i) => f((i / n) * Math.PI * 2));

const tracks = [
  {
    id: 'prairie', name: 'Col des Alpes', emoji: '🏔️', laps: 3, width: 15, seed: 21,
    // montée en lacets jusqu'au col, descente le long du lac
    pts: [[0,0,0],[0,-60,2],[15,-120,6],[60,-155,10],[115,-150,14],[150,-110,18],[130,-65,22],[150,-25,26],[205,-35,30],[230,-90,33],[275,-120,35],[320,-90,34],[330,-25,30],[295,30,24],[245,45,18],[205,90,14],[150,115,10],[100,90,7],[65,125,5],[15,115,3],[-25,75,1],[-18,32,0]],
    theme: { sky: '#7fb4e6', grass: '#4c7431', road: '#4d4f54', curbA: '#e8e8e8', curbB: '#c0392b', decor: 'alpes', decorCount: 520 },
    terrain: { mountains: 170, hills: 22, rise: 170, lakes: [{ x: 65, z: -65, r: 34, y: -3, depth: 5 }, { x: 272, z: -48, r: 22, y: 25, depth: 4 }] },
  },
  {
    id: 'plage', name: 'Tour du lac', emoji: '🌊', laps: 3, width: 15, seed: 5,
    pts: polar(22, a => { const r = 125 + 28 * Math.sin(3 * a) + 10 * Math.sin(5 * a + 1); return [Math.sin(a) * r * 1.25, -Math.cos(a) * r, 4 + 6 * (1 + Math.sin(2 * a + 0.6))]; }).map((p, i) => i === 0 ? p : p),
    theme: { sky: '#8ec5ee', grass: '#557d36', road: '#4f5156', curbA: '#ffffff', curbB: '#1f5fa8', decor: 'alpes', decorCount: 420 },
    terrain: { mountains: 150, hills: 18, rise: 170, lakes: [{ x: 0, z: 0, r: 55, y: 0, depth: 8 }] },
  },
  {
    id: 'chateau', name: 'Château fort', emoji: '🏰', laps: 3, width: 15, seed: 11,
    pts: [[0,0,0],[0,-50,3],[20,-100,8],[70,-125,12],[120,-105,15],[165,-125,18],[215,-100,22],[235,-50,25],[205,-8,22],[235,40,17],[215,92,12],[160,115,10],[110,92,8],[60,122,5],[10,102,2],[-22,52,0]],
    theme: { sky: '#9db8d6', grass: '#4f7633', road: '#505257', curbA: '#eeeeee', curbB: '#b03a2e', decor: 'chateau', decorCount: 420, castle: [112, 5] },
    terrain: { mountains: 150, hills: 18, rise: 170, flats: [{ x: 112, z: 5, r: 42, y: 30 }], lakes: [{ x: -85, z: -60, r: 38, y: -2, depth: 5 }] },
  },
];

let ok = true;
for (const t of tracks) {
  const def = { id: t.id, name: t.name, emoji: t.emoji, laps: t.laps, width: t.width, seed: t.seed, points: t.pts.map(p => [Math.round(p[0]), Math.round(p[1])]), heights: t.pts.map(p => +p[2].toFixed(1)), theme: t.theme, terrain: t.terrain };
  const sp = buildSpline(def);
  // croisement : deux portions éloignées le long de la piste mais proches dans l'espace
  const need = t.width + 2 * CONFIG.track.wallMargin + 6;
  let minD = Infinity;
  for (let i = 0; i < sp.N; i += 2) for (let j = i + 60; j < sp.N; j += 2) {
    if (sp.N - (j - i) < 60) continue;
    const d = Math.hypot(sp.pts[i][0] - sp.pts[j][0], sp.pts[i][1] - sp.pts[j][1]); if (d < minD) minD = d;
  }
  let maxG = 0; for (let i = 0; i < sp.N; i++) maxG = Math.max(maxG, Math.abs(sp.slope(i)));
  const lakeD = (t.terrain.lakes || []).concat(t.terrain.flats || []).map(L => Math.round(sp.locate(L.x, L.z).dist - t.width / 2 - L.r * 1.5));
  const bad = minD < need || maxG > 0.16 || lakeD.some(d => d < 0);
  if (bad) ok = false;
  console.log(`${t.id}: longueur ${sp.length} m, écart mini ${minD.toFixed(1)} (>= ${need}), pente max ${(maxG * 100).toFixed(1)} %, marge lacs/plateaux ${lakeD} ${bad ? '❌' : '✅'}`);
  writeFileSync(new URL(`../data/tracks/${t.id}.json`, import.meta.url), JSON.stringify(def));
}
if (!ok) process.exit(1);
