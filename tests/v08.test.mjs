// v0.8 : « Ma ville » — carte, points, boucle sur les rues (réponse Overpass simulée), circuit + bâtiments, course, sauvegarde.
import { createRequire } from 'module'; const puppeteer = createRequire(import.meta.url)('puppeteer-core');
import { readFileSync } from 'fs';
const mock = readFileSync(new URL('./mock-peer.js', import.meta.url), 'utf8');
const fixture = readFileSync(new URL('./fixtures/overpass-grid.json', import.meta.url), 'utf8');
const browser = await puppeteer.launch({ executablePath: '/usr/bin/google-chrome', args: ['--no-sandbox','--use-gl=swiftshader','--enable-unsafe-swiftshader'], protocolTimeout: 180000 });
const errors = [];
const watch = p => { p.on('pageerror', e => errors.push(e.message)); p.on('console', m => m.type()==='error' && !/Failed to load resource|ERR_|tile/.test(m.text()) && errors.push(m.text())); };
const assert = (c, m) => { if (!c) throw new Error(m); };
const sleep = ms => new Promise(r => setTimeout(r, ms));
const host = await browser.newPage(); watch(host); await host.setViewport({ width: 1280, height: 720 });
await host.evaluateOnNewDocument(mock);
// Pas d'Internet ici : Overpass répond avec un quartier inventé (grille de rues + bâtiments)
await host.evaluateOnNewDocument(fx => { const real = window.fetch; let calls = 0; window.__overpassCalls = () => calls; window.fetch = (u, o) => /overpass/.test(String(u)) ? (calls++, Promise.resolve(new Response(fx, { headers: { 'Content-Type': 'application/json' } }))) : real(u, o); }, fixture);
await host.goto('http://localhost:8765/index.html');
await host.waitForFunction(() => window.__kp?.game && document.getElementById('status').classList.contains('ok'));
await host.evaluate(() => document.querySelector('[data-city]').click());
await host.waitForFunction(() => window.L && document.querySelector('#cityMap .leaflet-container, #cityMap.leaflet-container'));
// 4 points en carré (≈ 330 m de côté) autour du centre du quartier
const d = 0.0015, lat0 = 46.52, lon0 = 6.63;
const pts = [[lat0 + d, lon0 - d * 1.45], [lat0 + d, lon0 + d * 1.45], [lat0 - d, lon0 + d * 1.45], [lat0 - d, lon0 - d * 1.45]];
for (const [la, lo] of pts) { await host.evaluate((la, lo) => window.__kp.city.addPoint(la, lo), la, lo); await sleep(250); }
await host.waitForFunction(() => window.__kp.city.route && !document.getElementById('cityCreate').disabled, { timeout: 15000 });
const st = await host.evaluate(() => ({ status: document.getElementById('cityStatus').textContent, calls: window.__overpassCalls() }));
console.log('boucle', st); assert(/km ✅/.test(st.status), 'boucle valide'); assert(st.calls <= 2, 'peu de requêtes Overpass');
await host.type('#cityName', 'Mon quartier');
await host.screenshot({ path: 'tests/city-picker.png' });
await host.evaluate(() => document.getElementById('cityCreate').click());
await host.waitForFunction(() => window.__kp.game.def.osm, { timeout: 10000 });
const def = await host.evaluate(() => { const d = window.__kp.game.def; return { name: d.name, len: d.length, pts: d.points.length, b: d.buildings.length, t: d.trees.length, sel: document.querySelector('#tracks .osm.sel')?.textContent }; });
console.log('circuit', def);
assert(def.name === 'Mon quartier' && def.len > 900 && def.b > 10, 'circuit avec bâtiments');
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
