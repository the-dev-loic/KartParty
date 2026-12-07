// v0.6 : 3 circuits, Grand Prix (points, enchaînement), fantôme du record.
import { createRequire } from 'module'; const puppeteer = createRequire(import.meta.url)('puppeteer-core');
import { readFileSync } from 'fs';
const mock = readFileSync(new URL('./mock-peer.js', import.meta.url), 'utf8');
const browser = await puppeteer.launch({ executablePath: '/usr/bin/google-chrome', args: ['--no-sandbox','--use-gl=swiftshader','--enable-unsafe-swiftshader'], protocolTimeout: 180000 });
const errors = [];
const watch = p => { p.on('pageerror', e => errors.push(e.message)); p.on('console', m => m.type()==='error' && !/Failed to load resource/.test(m.text()) && errors.push(m.text())); };
const assert = (c, m) => { if (!c) throw new Error(m); };
const sleep = ms => new Promise(r => setTimeout(r, ms));
const host = await browser.newPage(); watch(host); await host.setViewport({ width: 1280, height: 720 }); await host.evaluateOnNewDocument(mock);
await host.goto('http://localhost:8765/index.html');
await host.waitForFunction(() => window.__kp?.game && document.getElementById('status').classList.contains('ok'));
assert(await host.$$eval('#tracks [data-track]', b => b.length) === 6, '6 circuits proposés');

// rendu de chaque circuit en course (1 humain)
await host.evaluate(() => { const { room, playersChanged } = window.__kp; room.join('h', { token: 'th', name: 'Loïc', character: 'renard' }); playersChanged(); setInterval(() => { for (const p of room.players) p.lastSeen = performance.now(); }, 300); });
for (const id of ['plage', 'chateau']) {
  await host.evaluate(id => window.__kp.selectTrack(id), id);
  await host.evaluate(() => { const { game, room } = window.__kp; game.start(); game.simulateSteps(60 * 3.3); room.players[0].input = { s: 0, g: 1, b: 0, d: 0, i: 0, seq: 1e9 }; game.simulateSteps(60 * 1.5); });
  await sleep(700); await host.screenshot({ path: `tests/track-${id}.png` });
  const info = await host.evaluate(() => window.__kp.game.renderer.info.render);
  console.log(id, info.calls, 'appels', info.triangles, 'triangles');
  await host.evaluate(() => window.__kp.game.backToLobby());
}

// Grand Prix complet : 3 courses, humain autopiloté + 3 bots
const gp = await host.evaluate(async () => {
  const { game, room } = window.__kp; const me = room.players[0];
  document.querySelector('[data-mode=gp]').click(); await new Promise(r => setTimeout(r, 300));
  const order = [];
  await window.__kp.hostAction();
  for (let race = 0; race < 3; race++) {
    order.push(game.def.id);
    let steps = 0;
    while (game.phase !== 'results' && steps < 60 * 300) {
      const sp = game.track, r = game.racers.get(me.id), k = r.kart, p = sp.pts[(k.trackIndex + 14) % sp.N];
      let d = Math.atan2(-(p[0] - k.x), -(p[1] - k.z)) - k.heading; while (d > Math.PI) d -= 2*Math.PI; while (d < -Math.PI) d += 2*Math.PI;
      me.input = { s: Math.max(-1, Math.min(1, -d * 3)), g: 1, b: 0, d: 0, i: 0, seq: 1e9 };
      game.simulateSteps(6); steps += 6;
    }
    await new Promise(r => setTimeout(r, 400));
    if (race < 2) { const btn = document.getElementById('againBtn').textContent; if (!/suivante/.test(btn)) return { err: 'bouton ' + btn }; await window.__kp.hostAction(); }
  }
  const stand = [...document.querySelectorAll('#gpList li')].map(li => li.textContent.trim());
  const total = [...window.__kp.gp.points.values()].reduce((a, e) => a + e.pts, 0);
  return { order, stand, sub: document.getElementById('resSub').textContent, btn: document.getElementById('againBtn').textContent, total };
});
console.log('Grand Prix', gp);
assert(!gp.err, gp.err);
assert(gp.order.join() === 'prairie,plage,chateau', 'ordre des circuits');
assert(gp.total === 3 * (15 + 12 + 10 + 8), 'points cohérents');
assert(/gagne le Grand Prix/.test(gp.sub) && /Terminer/.test(gp.btn), 'fin du Grand Prix');
await host.screenshot({ path: 'tests/gp.png' });
await host.evaluate(() => window.__kp.hostAction());
assert(await host.evaluate(() => window.__kp.game.phase) === 'lobby', 'retour au salon');

// Fantôme : le record de Château a été enregistré et apparaît à la course suivante
const gh = await host.evaluate(async () => { const { game } = window.__kp; await window.__kp.selectTrack('chateau'); game.start(); game.simulateSteps(60 * 4); return game.hasGhost; });
assert(gh, 'fantôme présent');
await sleep(500); await host.screenshot({ path: 'tests/ghost.png' });
console.log('erreurs', errors); await browser.close();
if (errors.length) process.exit(1); console.log('OK v0.6');
