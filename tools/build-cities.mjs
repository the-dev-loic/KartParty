// Fabrique les circuits « Villes réelles » à partir d'OpenStreetMap + altitude Open-Meteo.
// Lancé par GitHub (workflow « Villes réelles ») : node tools/build-cities.mjs [--force] [id…]
// Pour chaque ville de tools/cities.json : 3 circuits vérifiés (court, moyen, long) → data/cities/<id>-<taille>.json
// + data/cities/index.json (liste lue par le jeu).
import { readFileSync, writeFileSync, existsSync, mkdirSync } from 'fs';
import { CONFIG } from '../src/core/config.js';
import { makeProjection } from '../src/osm/geo.js';
import { fetchRoads, fetchDecor } from '../src/osm/overpass.js';
import { buildGraph } from '../src/osm/graph.js';
import { proposeLoops, checkLoop } from '../src/osm/generate.js';
import { buildCityTrack } from '../src/osm/toTrack.js';
import { fetchElevations, gameHeights } from '../src/osm/elevation.js';

const UA = 'KartParty/1.0 (jeu familial ; https://github.com/the-dev-loic/KartParty)';
const realFetch = globalThis.fetch;
globalThis.fetch = (u, o = {}) => realFetch(u, { ...o, headers: { ...(o.headers || {}), 'User-Agent': UA } });

const args = process.argv.slice(2), force = args.includes('--force'), only = args.filter(a => !a.startsWith('--'));
const OUT = process.env.OUT_DIR || 'data/cities';
const cities = JSON.parse(readFileSync(process.env.CITIES_FILE || 'tools/cities.json', 'utf8')).filter(c => !only.length || only.includes(c.id));
const SIZES = [['court', 'Court'], ['moyen', 'Moyen'], ['long', 'Long']];
const sleep = ms => new Promise(r => setTimeout(r, ms));
mkdirSync(OUT, { recursive: true });

async function geocode(c) {
  if (c.center) return c.center;
  const u = new URL('https://nominatim.openstreetmap.org/search');
  u.search = new URLSearchParams({ q: c.query || c.name, format: 'json', limit: '1' });
  const r = await (await fetch(u)).json();
  if (!r[0]) throw new Error('Ville introuvable : ' + c.name);
  return [+r[0].lat, +r[0].lon];
}

const indexPath = `${OUT}/index.json`;
const index = existsSync(indexPath) ? JSON.parse(readFileSync(indexPath, 'utf8')) : [];
for (const c of cities) {
  if (!force && SIZES.every(([k]) => existsSync(`${OUT}/${c.id}-${k}.json`))) { console.log(`= ${c.name} déjà prête`); continue; }
  console.log(`▶ ${c.name}`);
  const [lat, lon] = await geocode(c); await sleep(1100); // politesse Nominatim : 1 requête / s
  const proj = makeProjection(lat, lon), R = CONFIG.osm.roadRadius;
  const dLat = R / 111320, dLon = R / (111320 * Math.cos(lat * Math.PI / 180));
  const roads = await fetchRoads([lat - dLat, lon - dLon, lat + dLat, lon + dLon]);
  const graph = buildGraph(roads, proj);
  console.log(`  ${graph.nodes.size} nœuds de rues`);
  const used = new Set();
  for (const [k, label] of SIZES) {
    // plusieurs essais (graines) pour trouver un circuit qui ne reprend pas trop celui d'avant
    let pick = null;
    for (let seed = 1; seed < 12 && !pick; seed++) {
      const props = proposeLoops(graph, 0, 0, CONFIG.osm.lengths[k], 3, seed);
      pick = props.find(p => { let c2 = 0; for (const id of p.ids) if (used.has(id)) c2++; return c2 / p.ids.size < 0.5; }) || null;
      if (!pick && seed === 11) pick = props[0] || null;
    }
    if (!pick) { console.log(`  ✗ ${label} : aucun circuit jouable`); continue; }
    for (const id of pick.ids) used.add(id);
    const lats = pick.route.map(n => n.lat), lons = pick.route.map(n => n.lon), m = CONFIG.osm.decorMargin;
    const mLat = m / 111320, mLon = m / (111320 * Math.cos(lat * Math.PI / 180));
    let decor = null;
    try { decor = await fetchDecor([Math.min(...lats) - mLat, Math.min(...lons) - mLon, Math.max(...lats) + mLat, Math.max(...lons) + mLon]); }
    catch (e) { console.log('  (bâtiments indisponibles : ' + e.message + ')'); }
    const def = buildCityTrack({ name: `${c.name} · ${label}`, center: [lat, lon], route: pick.route, osm: decor, proj });
    try { const raw = await fetchElevations(def.points.map(([x, z]) => proj.toLatLon(x, z))); def.heights = gameHeights(raw, CONFIG.osm.controlSpacing, def.points); def.climb = Math.round(Math.max(...raw) - Math.min(...raw)); }
    catch (e) { console.log('  (relief indisponible : ' + e.message + ')'); }
    def.id = `city-${c.id}-${k}`; def.city = c.name; def.size = k; def.emoji = c.emoji || '🏙️';
    if (!checkLoop(pick.route).ok) { console.log(`  ✗ ${label} refusé au contrôle`); continue; }
    const file = `${OUT}/${c.id}-${k}.json`;
    writeFileSync(file, JSON.stringify(def));
    const entry = { id: def.id, city: c.name, size: k, label, emoji: def.emoji, length: def.length, climb: def.climb || 0, buildings: def.buildings.length, file: `data/cities/${c.id}-${k}.json` };
    const at = index.findIndex(e => e.id === def.id); if (at >= 0) index[at] = entry; else index.push(entry);
    console.log(`  ✓ ${label} : ${(def.length / 1000).toFixed(2)} km, ${def.buildings.length} bâtiments, ${def.climb || 0} m de dénivelé`);
    await sleep(1500);
  }
}
writeFileSync(indexPath, JSON.stringify(index, null, 1));
console.log('index :', index.length, 'circuits');
