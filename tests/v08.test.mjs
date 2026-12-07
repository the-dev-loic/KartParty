// v2.2 — Serveur local + mode en ligne : vrai serveur Node, vrais WebSockets (pas de faux PeerJS).
// Écran hôte + 2 PC en ligne (play.html) + 1 téléphone (pad.html) : ils rejoignent, chaque PC voit SA course,
// les commandes clavier du PC font avancer son kart sur l'hôte, une course complète se termine, 0 erreur.
import puppeteer from 'puppeteer-core';
import { spawn } from 'node:child_process';

const PORT = 8097, BASE = `http://localhost:${PORT}/`;
const srv = spawn('node', ['server/server.mjs'], { env: { ...process.env, PORT: String(PORT) }, stdio: 'ignore' });
await new Promise(r => setTimeout(r, 800));
const assert = (c, m) => { if (!c) { srv.kill(); throw new Error(m); } };
const sleep = ms => new Promise(r => setTimeout(r, ms));

const browser = await puppeteer.launch({ executablePath: '/usr/bin/google-chrome', headless: 'new', args: ['--no-sandbox', '--use-gl=swiftshader', '--enable-unsafe-swiftshader', '--disable-background-timer-throttling', '--disable-renderer-backgrounding', '--disable-backgrounding-occluded-windows'], protocolTimeout: 900000 });
const errors = [];
async function open(path, w = 1100, h = 650) {
  const ctx = await browser.createBrowserContext(); // localStorage séparé par appareil
  const p = await ctx.newPage(); await p.setViewport({ width: w, height: h });
  p.on('pageerror', e => errors.push(path + ': ' + e.message));
  await p.goto(BASE + path); return p;
}

const host = await open('', 640, 400);
await host.waitForFunction(() => window.__kp?.code && document.getElementById('status').classList.contains('ok'), { timeout: 30000 });
await host.evaluate(() => { window.__kp.setNetMode('online'); window.__kp.game.setQuality('basse'); }); // logiciel 3D sans carte graphique : qualité basse pour aller vite
const code = await host.evaluate(() => window.__kp.code);
const url = await host.evaluate(() => document.getElementById('url').textContent);
assert(url.includes('play.html?room=' + code), 'lien en ligne affiché : ' + url);

const pcs = [];
for (const name of ['Alice', 'Bob']) {
  const p = await open(`play.html?room=${code}`, 480, 300);
  await p.waitForFunction(() => window.__kpPlay?.game); await p.evaluate(() => window.__kpPlay.game.setQuality('basse'));
  await p.type('#name', name); await p.evaluate(() => setTimeout(() => document.getElementById('go').click()));
  await p.waitForFunction(() => window.__kpPlay.me && window.__kpPlay.game.racers.size >= 1, { timeout: 20000, polling: 200 });
  pcs.push(p);
}
const phone = await open(`pad.html?room=${code}`, 640, 320);
await phone.type('#name', 'Tel'); await phone.evaluate(() => setTimeout(() => { document.querySelector('[data-ctrl="buttons"]').click(); document.getElementById('go').click(); }));
await host.waitForFunction(() => window.__kp.room.players.filter(p => p.connected).length === 3, { timeout: 20000, polling: 200 });

await host.bringToFront();
const hs = await host.evaluate(() => ({ kinds: window.__kp.room.players.map(p => p.kind).sort().join(), views: window.__kp.game.views.length, pcIcons: document.querySelectorAll('#players .pc').length }));
assert(hs.kinds === 'pad,pc,pc', 'types de joueurs : ' + hs.kinds);
assert(hs.views === 1, 'l’écran hôte n’a une vue que pour le téléphone (pas pour les PC) : ' + hs.views);
assert(hs.pcIcons === 2, 'icône 💻 pour les PC');

// chaque PC voit tous les karts et suit le sien
await sleep(1500);
const total = await host.evaluate(() => window.__kp.game.racers.size);
for (const p of pcs) {
  const s = await p.evaluate(() => ({ n: window.__kpPlay.game.racers.size, view: window.__kpPlay.game.views[0]?.racer?.player?.id === window.__kpPlay.me.playerId }));
  assert(s.n === total && s.view, 'PC : tous les karts (' + total + ') et vue sur son kart ' + JSON.stringify(s));
}

// course 1 tour
await host.evaluate(() => { window.__kp.settings.tours = 1; window.__kp.saveSettings(); window.__kp.hostAction(); });
await sleep(1500);
console.log('debug', await host.evaluate(() => ({ ph: window.__kp.game.phase, tr: window.__kp.game.def.id })), await pcs[0].evaluate(() => ({ ph: window.__kpPlay.game.phase, tr: window.__kpPlay.game.def.id, n: window.__kpPlay.game.racers.size })));
await pcs[0].waitForFunction(() => window.__kpPlay.game.phase !== 'lobby', { timeout: 10000, polling: 100 });

await host.waitForFunction(() => window.__kp.game.phase === 'race', { timeout: 90000, polling: 200 });

// Alice conduit au clavier (gaz) ; on vérifie que son kart avance sur l'hôte ET chez elle
await pcs[0].evaluate(() => window.__kpPlay.keys.add('ArrowUp'));
await host.waitForFunction(id => window.__kp.game.racers.get(id).kart.speed > 8, { timeout: 60000, polling: 200 }, await pcs[0].evaluate(() => window.__kpPlay.me.playerId));
await sleep(800);
const aliceId = await pcs[0].evaluate(() => window.__kpPlay.me.playerId);
const spH = await host.evaluate(id => window.__kp.game.racers.get(id).kart.speed, aliceId);
const spC = await pcs[0].evaluate(id => window.__kpPlay.game.racers.get(id).kart.speed, aliceId);
assert(spH > 8 && spC > 6, `gaz clavier du PC → kart rapide (hôte ${spH.toFixed(1)}, PC ${spC.toFixed(1)})`);
await pcs[0].bringToFront(); await sleep(700); await pcs[0].screenshot({ path: 'tests/online-race.png' }); await host.bringToFront();

// pour finir vite : l'hôte pilote tout le monde automatiquement
await host.evaluate(() => {
  const { game, room } = window.__kp;
  window.__auto = setInterval(() => { for (const p of room.players) { const r = game.racers.get(p.id); if (!r) continue; const sp = game.track, k = r.kart, q = sp.pts[(k.trackIndex + 14) % sp.N];
    let d = Math.atan2(-(q[0] - k.x), -(q[1] - k.z)) - k.heading; while (d > Math.PI) d -= 2 * Math.PI; while (d < -Math.PI) d += 2 * Math.PI;
    p.input = { s: Math.max(-1, Math.min(1, -d * 3)), g: 1, b: 0, d: 0, i: 0, seq: 1e9 }; p.lastSeen = performance.now(); }
    if (game.phase === 'race') game.simulateSteps(4); }, 30); // la simulation avance aussi sans attendre les images (rendu logiciel lent ici)
});
await host.waitForFunction(() => window.__kp.game.phase === 'results', { timeout: 300000, polling: 500 });
await pcs[1].waitForFunction(() => window.__kpPlay.game.phase === 'results', { timeout: 10000, polling: 200 });
const res = await pcs[1].evaluate(() => ({ items: document.querySelectorAll('#ranking li:not(.t)').length, txt: document.getElementById('ranking').textContent }));
assert(res.items === total, 'résultats affichés sur le PC : ' + res.txt);
await pcs[1].bringToFront(); await sleep(700); await pcs[1].screenshot({ path: 'tests/online-results.png' }); await host.bringToFront();

// rechargement d'un PC : il reprend sa place
const bobId = await pcs[1].evaluate(() => window.__kpPlay.me.playerId);
await pcs[1].reload();
await pcs[1].waitForFunction(() => window.__kpPlay?.me, { timeout: 20000, polling: 200 });
const bobId2 = await pcs[1].evaluate(() => window.__kpPlay.me.playerId);
assert(bobId === bobId2, 'PC rechargé = même place');

console.log({ code, hs, spH: +spH.toFixed(1), spC: +spC.toFixed(1), res: res.txt });
console.log('erreurs', errors);
await browser.close(); srv.kill();
if (errors.length) process.exit(1);
console.log('OK v2.2 en ligne');
