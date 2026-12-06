// v0.8 : « Ma ville » — carte, points, boucle sur les rues (réponse Overpass simulée), circuit + bâtiments, course, sauvegarde.
import { createRequire } from 'module'; const puppeteer = createRequire(import.meta.url)('puppeteer-core');
import { readFileSync } from 'fs';
const mock = readFileSync(new URL('./mock-peer.js', import.meta.url), 'utf8');
const fixture = readFileSync(new URL('./fixtures/overpass-grid.json', import.meta.url), 'utf8');
const browser = await puppeteer.launch({ executablePath: '/usr/bin/google-chrome', args: ['--no-sandbox','--use-gl=swiftshader','--enable-unsafe-swiftshader'], protocolTimeout: 180000 });
const errors = [];
const watch = p => { p.on('pageerror', e => errors.push(e.message + ' @ ' + (e.stack||'').split('\n').slice(0,3).join(' | '))); p.on('console', m => m.type()==='error' && !/Failed to load resource|ERR_|tile/.test(m.text()) && errors.push(m.text())); };
const assert = (c, m) => { if (!c) throw new Error(m); };
const sleep = ms => new Promise(r => setTimeout(r, ms));
const host = await browser.newPage(); watch(host); await host.setViewport({ width: 1280, height: 720 });
await host.evaluateOnNewDocument(mock);
// Pas d'Internet ici : Overpass répond avec un quartier inventé (grille de rues + bâtiments)
await host.evaluateOnNewDocument(fx => { const real = window.fetch; let calls = 0; window.__overpassCalls = () => calls; window.fetch = (u, o) => {
  const url = String(u);
  if (/overpass/.test(url)) { calls++; return Promise.resolve(new Response(fx, { headers: { 'Content-Type': 'application/json' } })); }
  if (/open-meteo/.test(url)) { // colline inventée : 40 m de dénivelé sur le quartier
    const q = new URL(url).searchParams, la = q.get('latitude').split(',').map(Number), lo = q.get('longitude').split(',').map(Number);
    return Promise.resolve(new Response(JSON.stringify({ elevation: la.map((a, i) => 400 + 20 * Math.sin((a - 46.52) * 2500) + 20 * Math.cos((lo[i] - 6.63) * 1800)) })));
  }
  return real(u, o);
}; }, fixture);
await host.goto('http://localhost:8765/index.html');
await host.waitForFunction(() => window.__kp?.game && document.getElementById('status').classList.contains('ok'));
await host.evaluate(() => document.querySelector('[data-city]').click());
await host.waitForFunction(() => window.L && document.querySelector('#cityMap .leaflet-container, #cityMap.leaflet-container'));
// Un seul point touché au milieu du quartier → propositions
await host.evaluate(() => window.__kp.city.pickPoint(46.52, 6.63));
await host.waitForFunction(() => window.__kp.city.proposals.length > 0 && !window.__kp.city.busy, { timeout: 20000 });
const props = await host.evaluate(async () => {
  const { checkLoop } = await import('/src/osm/generate.js');
  return window.__kp.city.proposals.map(p => { const q = checkLoop(p.route); return { km: +(p.length / 1000).toFixed(2), ok: q.ok, reason: q.reason }; });
});
console.log('propositions', props);
assert(props.length >= 2 && props.every(p => p.ok), 'au moins 2 circuits jouables proposés');
const st = await host.evaluate(() => ({ status: document.getElementById('cityStatus').textContent, calls: window.__overpassCalls() }));
console.log(st); assert(st.calls === 1, 'une seule requête pour les rues');
// « Long » → nouvelles propositions sans nouvelle requête
await host.evaluate(() => document.querySelector('#citySizes [data-size=long]').click());
await host.waitForFunction(() => !window.__kp.city.busy && window.__kp.city.proposals.length, { timeout: 20000 });
const longKm = await host.evaluate(() => window.__kp.city.proposals[0].length / 1000);
console.log('long', longKm.toFixed(2), 'km'); assert(longKm > 1.7, 'circuit long plus long');
assert(await host.evaluate(() => window.__overpassCalls()) === 1, 'pas de nouvelle requête');
// Quartier irrégulier (rues tordues, impasses, rues parallèles à 18 m) : on trouve quand même des circuits valides
const irr = await host.evaluate(async () => {
  const osm = await (await fetch('/tests/fixtures/quartier-irregulier.json')).json();
  const { makeProjection } = await import('/src/osm/geo.js'); const { buildGraph } = await import('/src/osm/graph.js');
  const { proposeLoops, checkLoop } = await import('/src/osm/generate.js');
  const g = buildGraph(osm, makeProjection(46.53, 6.64)), out = [];
  for (const [x, z] of [[0, 0], [-250, 200], [300, -150]]) for (const L of [1000, 1600, 2400]) {
    const t = performance.now(); const p = proposeLoops(g, x, z, L, 3, 1);
    out.push({ at: x + ',' + z, L, n: p.length, ok: p.every(q => checkLoop(q.route).ok), ms: Math.round(performance.now() - t) });
  }
  return out;
});
console.table(irr);
assert(irr.filter(r => r.n > 0).length >= 7 && irr.every(r => r.ok), 'quartier irrégulier : circuits trouvés et valides');
assert(irr.every(r => r.ms < 4000), 'recherche rapide');
// Course de bots sur 3 circuits du quartier irrégulier : tout le monde finit, tours comptés
const irrRaces = await host.evaluate(async () => {
  const osm = await (await fetch('/tests/fixtures/quartier-irregulier.json')).json();
  const { makeProjection } = await import('/src/osm/geo.js'); const { buildGraph } = await import('/src/osm/graph.js');
  const { proposeLoops } = await import('/src/osm/generate.js'); const { buildCityTrack } = await import('/src/osm/toTrack.js');
  const proj = makeProjection(46.53, 6.64), g = buildGraph(osm, proj), { game } = window.__kp, out = [];
  for (const [x, z, L] of [[0, 0, 1600], [-250, 200, 1000], [300, -150, 2400]]) {
    const p = proposeLoops(g, x, z, L, 1, 3)[0];
    const def = buildCityTrack({ name: 'Irr', center: [46.53, 6.64], route: p.route, osm: null, proj });
    await game.loadTrack(def); game.start(); let steps = 0, stuck = 0;
    while (game.phase !== 'results' && steps < 60 * 500) { game.simulateSteps(6); steps += 6; }
    out.push({ km: (def.length / 1000).toFixed(2), sec: Math.round(steps / 60), fin: [...game.racers.values()].filter(r => r.lap.finished).length + '/' + game.racers.size });
  }
  await game.loadTrack('prairie');
  return out;
});
console.table(irrRaces);
assert(irrRaces.every(r => r.fin.split('/')[0] === r.fin.split('/')[1]), 'tous les bots finissent sur les circuits irréguliers');
// Un bâtiment collé à la rue (façade à 5 m du milieu) est reculé, pas supprimé
const pushed = await host.evaluate(async () => {
  const { buildCityTrack } = await import('/src/osm/toTrack.js'); const { makeProjection } = await import('/src/osm/geo.js');
  const proj = makeProjection(46.52, 6.63), mk = (id, x, z) => ({ id, x, z });
  const route = [mk(1, -200, -200), mk(2, 200, -200), mk(3, 200, 200), mk(4, -200, 200), mk(1, -200, -200)];
  const ll = (x, z) => { const [lat, lon] = proj.toLatLon(x, z); return { lat, lon }; };
  const els = [], corners = [[-20, -195], [20, -195], [20, -180], [-20, -180]]; // façade à 5 m de la rue du haut
  corners.forEach(([x, z], k) => els.push({ type: 'node', id: 100 + k, ...ll(x, z) }));
  els.push({ type: 'way', id: 900, nodes: [100, 101, 102, 103, 100], tags: { building: 'yes' } });
  const def = buildCityTrack({ name: 't', center: [46.52, 6.63], route, osm: { elements: els }, proj });
  const b = def.buildings[0]; return b ? Math.min(...b.p.map(p => Math.abs(p[1] + 200))) : -1;
});
console.log('bâtiment reculé à', pushed, 'm du milieu de la rue'); assert(pushed >= 8, 'bâtiment gardé et reculé');
// Un aller-retour dans la même rue est refusé
const bad = await host.evaluate(async () => {
  const { checkLoop } = await import('/src/osm/generate.js');
  const a = { id: 1, x: 0, z: 0 }, b = { id: 2, x: 0, z: -400 }, c = { id: 3, x: 300, z: -400 };
  return checkLoop([a, b, c, b, a]).reason;
});
console.log('aller-retour :', bad); assert(/même rue/.test(bad), 'aller-retour refusé');
// Dessin : vrai geste (souris = pointeur) sur la carte, en carré le long des rues
await host.evaluate(() => document.getElementById('cityDraw').click());
const corners = await host.evaluate(() => {
  const m = document.querySelector('#cityMap'), r = m.getBoundingClientRect(), d = 0.0015, la = 46.52, lo = 6.63;
  const map = window.__kp.city._map;
  return [[la + d, lo - d * 1.45], [la + d, lo + d * 1.45], [la - d, lo + d * 1.45], [la - d, lo - d * 1.45], [la + d, lo - d * 1.45]].map(([a, b]) => { const p = map.latLngToContainerPoint([a, b]); return [r.left + p.x, r.top + p.y]; });
});
await host.mouse.move(corners[0][0], corners[0][1]); await host.mouse.down();
for (let i = 0; i < 4; i++) for (let t = 0; t <= 1; t += 0.05) await host.mouse.move(corners[i][0] + (corners[i + 1][0] - corners[i][0]) * t, corners[i][1] + (corners[i + 1][1] - corners[i][1]) * t);
await host.mouse.up();
await host.waitForFunction(() => /Tracé|Pas jouable|court|suivre/.test(document.getElementById('cityStatus').textContent), { timeout: 15000 });
const drawn = await host.evaluate(() => { const p = window.__kp.city.proposals[0]; return { km: p ? p.length / 1000 : 0, ok: !!p && (!p.check || p.check.ok), status: document.getElementById('cityStatus').textContent, layerHidden: document.getElementById('drawLayer').classList.contains('hidden') }; });
console.log('dessin', drawn); assert(drawn.ok && /OK/.test(drawn.status) && drawn.layerHidden, 'dessin au doigt aimanté aux rues');
await host.type('#cityName', 'Mon quartier');
await host.screenshot({ path: 'tests/city-picker.png' });
await host.evaluate(() => window.__kp.city.pickPoint(46.52, 6.63));
await host.waitForFunction(() => window.__kp.city.proposals.length > 0 && !window.__kp.city.busy, { timeout: 20000 });
await host.screenshot({ path: 'tests/city-proposals.png' });
console.log('avant créer', await host.evaluate(() => ({ dis: document.getElementById('cityCreate').disabled, n: window.__kp.city.proposals.length, ch: window.__kp.city.chosen }))); await host.evaluate(() => document.getElementById('cityCreate').click()); await sleep(3000); console.log('erreurs?', errors);
await host.waitForFunction(() => window.__kp.game.def.osm, { timeout: 15000 });
const def = await host.evaluate(() => { const d = window.__kp.game.def, sp = window.__kp.game.track; return { name: d.name, len: d.length, pts: d.points.length, b: d.buildings.length, t: d.trees.length, relief: d.heights ? +(Math.max(...d.heights) - Math.min(...d.heights)).toFixed(1) : 0, climb: d.climb, maxSlope: +Math.max(...sp.h.map((_, i) => Math.abs(sp.slope(i)))).toFixed(3), ctrl: +Math.max(...d.heights.map((h, i) => Math.abs(d.heights[(i + 1) % d.heights.length] - h) / Math.hypot(d.points[(i + 1) % d.points.length][0] - d.points[i][0], d.points[(i + 1) % d.points.length][1] - d.points[i][1]))).toFixed(3) }; });
console.log('circuit', def);
assert(def.name === 'Mon quartier' && def.len > 900 && def.b > 10, 'circuit avec bâtiments');
assert(def.relief > 8 && def.maxSlope <= 0.15, 'relief présent et pente jouable');
// Course de bots sur le circuit OSM
const race = await host.evaluate(async () => {
  const { game } = window.__kp; game.start(); let steps = 0;
  while (game.phase !== 'results' && steps < 60 * 400) { game.simulateSteps(6); steps += 6; }
  return { phase: game.phase, sec: Math.round(steps / 60), fin: [...game.racers.values()].filter(r => r.lap.finished).length, n: game.racers.size };
});
console.log('course', race); assert(race.phase === 'results' && race.fin === race.n, 'tous finissent sur Ma ville');
await host.evaluate(() => { const { game } = window.__kp; game.backToLobby(); window.__kp.room.join('h', { token: 'th', name: 'Loïc' }); window.__kp.playersChanged(); game.start(); game.simulateSteps(60 * 3.3); window.__kp.room.players[0].input = { s: 0, g: 1, b: 0, d: 0, i: 0, a: 1, seq: 1e9 }; window.__kp.room.players[0].lastSeen = performance.now(); game.simulateSteps(60 * 6); });
await sleep(600); await host.screenshot({ path: 'tests/city-race.png' });
const info = await host.evaluate(() => window.__kp.game.renderer.info.render); console.log('rendu', info.calls, 'appels', info.triangles, 'triangles');
// Sauvegardé : après rechargement, le circuit est toujours proposé
await host.evaluate(() => window.__kp.game.backToLobby());
await host.reload(); await host.waitForFunction(() => window.__kp?.game && document.querySelector('#tracks .osm'), { timeout: 15000 });
assert(/Mon quartier/.test(await host.$eval('#tracks', e => e.textContent)), 'circuit gardé');
console.log('erreurs', errors); await browser.close();
if (errors.length) process.exit(1); console.log('OK v0.8');
