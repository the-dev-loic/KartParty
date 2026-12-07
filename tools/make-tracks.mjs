// Génère data/tracks/*.json (6 circuits, obstacles et bandes d'accélération compris) et vérifie : pas de croisement, pentes jouables, lacs loin de la route.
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
  {
    id: 'desert', name: 'Canyon rouge', emoji: '🏜️', laps: 3, width: 15, seed: 33,
    pts: [[0,0,0],[0,-70,1],[25,-140,3],[80,-172,6],[140,-152,9],[172,-95,12],[230,-80,15],[290,-112,18],[342,-80,20],[352,-10,18],[312,42,14],[252,30,11],[202,62,8],[212,122,6],[162,162,4],[92,152,2],[40,110,1],[-20,60,0]],
    theme: { sky: '#e9c08a', grass: '#d4ab6e', road: '#55504a', curbA: '#f2e6d0', curbB: '#c0392b', decor: 'desert', decorCount: 380,
      ground: { grass2: '#c99a5c', dirt: '#b98a52', rock: '#a9593a', rock2: '#8e4a30', sand: '#e2c48c', snow: '#e8d2a8' }, obstacles: ['baril', 'caisse', 'rocher', 'botte'] },
    terrain: { mountains: 120, hills: 14, rise: 170, snow: 999, lakes: [{ x: 100, z: -62, r: 28, y: -2, depth: 4, color: '#2f8f8a' }] },
  },
  {
    id: 'volcan', name: 'Volcan', emoji: '🌋', laps: 3, width: 15, seed: 44,
    pts: polar(22, a => { const r = 128 + 26 * Math.sin(2 * a + 0.4) + 12 * Math.sin(5 * a); return [Math.sin(a) * r * 1.2, -Math.cos(a) * r, 6 + 8 * (1 + Math.sin(a - 0.8))]; }),
    theme: { sky: '#b98f7c', grass: '#4a3f39', road: '#3c3a3a', curbA: '#dddddd', curbB: '#e0571f', decor: 'volcan', decorCount: 380,
      ground: { grass2: '#3a312c', dirt: '#5a4a40', rock: '#2a2422', rock2: '#1e1a18', sand: '#6b4a3a', snow: '#5a504a' }, obstacles: ['rocher', 'baril', 'rocher'] },
    terrain: { mountains: 150, hills: 16, rise: 150, snow: 999, lakes: [{ x: 0, z: 0, r: 52, y: 1, depth: 3, lava: true }] },
  },
  {
    id: 'neige', name: 'Lac gelé', emoji: '❄️', laps: 3, width: 15, seed: 55,
    // le lac du milieu est GELÉ : on peut le traverser en glissant (raccourci risqué)
    pts: polar(24, a => { const r = 132 + 22 * Math.sin(3 * a + 1.2) + 8 * Math.sin(7 * a); return [Math.sin(a) * r * 1.3, -Math.cos(a) * r, 4 + 7 * (1 + Math.sin(2 * a))]; }),
    theme: { sky: '#a9c6e0', grass: '#e6ecf1', road: '#4a4d54', curbA: '#ffffff', curbB: '#2e86de', decor: 'neige', decorCount: 460,
      ground: { grass2: '#d7e0e8', dirt: '#c3ccd4', rock: '#7a7f86', rock2: '#62666c', sand: '#dfe7ee', snow: '#f7f9fb' }, obstacles: ['cone', 'botte', 'caisse'] },
    terrain: { mountains: 150, hills: 12, rise: 170, snow: 30, lakes: [{ x: 0, z: 0, r: 72, y: 2, ice: true }] },
  },
];

// Obstacles : sur les lignes droites, loin du départ et des boîtes ❓, en laissant toujours un passage.
function makeObstacles(sp, t) {
  let s = t.seed * 7919 + 13; const rng = () => ((s = (s * 16807) % 2147483647) / 2147483647);
  const N = sp.N, kinds = t.theme.obstacles || ['baril', 'caisse', 'cone'];
  const turn = i => { const a = sp.tan[(i - 15 + N) % N], b = sp.tan[(i + 15) % N]; return Math.abs(Math.atan2(a[0] * b[1] - a[1] * b[0], a[0] * b[0] + a[1] * b[1])); };
  const avoid = [0, ...CONFIG.items.boxRows.map(f => Math.round(f * N))];
  const ok = i => i > 110 && i < N - 70 && turn(i) < 0.32 && avoid.every(a => Math.abs(i - a) > 30);
  const used = [], far = i => used.every(u => Math.min(Math.abs(i - u), N - Math.abs(i - u)) > 55);
  const pick = (extra = () => true) => { for (let tries = 0; tries < 800; tries++) { const i = Math.floor(rng() * N); if (ok(i) && far(i) && extra(i)) { used.push(i); return i; } } return -1; };
  const obstacles = [], pads = [], movers = [], ramps = [];
  for (let n = 0; n < 2; n++) { const i = pick(j => turn((j + 22) % N) < 0.35 && turn((j + 40) % N) < 0.4 && turn((j + 8) % N) < 0.3); if (i >= 0) ramps.push({ i }); } // tremplins d'abord : il faut de la ligne droite pour atterrir
  const W = t.width / 2 - 1.2;
  for (let n = 0; n < 2; n++) { const i = pick(); if (i >= 0) movers.push({ k: 'boule', i, amp: +(W - 1).toFixed(1), period: +(3.6 + rng() * 1.6).toFixed(1) }); }
  for (let n = 0; n < 3; n++) { const i = pick(); if (i >= 0) pads.push({ i, lat: [-4, 0, 4][Math.floor(rng() * 3)] }); }
  for (let n = 0; n < 5; n++) {
    const i = pick(); if (i < 0) break; const k = kinds[Math.floor(rng() * kinds.length)], side = rng() < 0.5 ? -1 : 1, form = rng();
    if (form < 0.4) { obstacles.push({ k, i, lat: +(side * (W - 1)).toFixed(1) }); obstacles.push({ k, i: i + 14, lat: +(-side * (W - 1)).toFixed(1) }); } // chicane
    else if (form < 0.75) { obstacles.push({ k, i, lat: +(side * 1.5).toFixed(1) }); obstacles.push({ k, i: i + 1, lat: +(side * (W - 0.5)).toFixed(1) }); } // bloque un côté
    else { obstacles.push({ k, i, lat: 0 }); } // au milieu
  }
  return { obstacles, pads, movers, ramps };
}

let ok = true;
for (const t of tracks) {
  const def = { id: t.id, name: t.name, emoji: t.emoji, laps: t.laps, width: t.width, seed: t.seed, points: t.pts.map(p => [Math.round(p[0]), Math.round(p[1])]), heights: t.pts.map(p => +p[2].toFixed(1)), theme: t.theme, terrain: t.terrain };
  const sp = buildSpline(def);
  Object.assign(def, makeObstacles(sp, t));
  // croisement : deux portions éloignées le long de la piste mais proches dans l'espace
  const need = t.width + 2 * CONFIG.track.wallMargin + 6;
  let minD = Infinity;
  for (let i = 0; i < sp.N; i += 2) for (let j = i + 60; j < sp.N; j += 2) {
    if (sp.N - (j - i) < 60) continue;
    const d = Math.hypot(sp.pts[i][0] - sp.pts[j][0], sp.pts[i][1] - sp.pts[j][1]); if (d < minD) minD = d;
  }
  let maxG = 0; for (let i = 0; i < sp.N; i++) maxG = Math.max(maxG, Math.abs(sp.slope(i)));
  const lakeD = (t.terrain.lakes || []).concat(t.terrain.flats || []).map(L => Math.round(sp.locate(L.x, L.z).dist - t.width / 2 - L.r * (L.ice ? 1.1 : 1.5)));
  const bad = minD < need || maxG > 0.16 || lakeD.some(d => d < 0);
  if (bad) ok = false;
  console.log(`${t.id}: longueur ${sp.length} m, écart mini ${minD.toFixed(1)} (>= ${need}), pente max ${(maxG * 100).toFixed(1)} %, marge lacs/plateaux ${lakeD}, obstacles ${def.obstacles.length} + ${def.movers.length} rochers + ${def.pads.length} turbos + ${def.ramps.length} tremplins ${bad ? '❌' : '✅'}`);
  writeFileSync(new URL(`../data/tracks/${t.id}.json`, import.meta.url), JSON.stringify(def));
}
if (!ok) process.exit(1);
