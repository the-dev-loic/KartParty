// v0.2 : une course complète de 3 karts « autopilotés » se termine, tours et classement cohérents.
import { createRequire } from 'module'; const puppeteer = createRequire(import.meta.url)('puppeteer-core');
import { readFileSync } from 'fs';
const mock = readFileSync(new URL('./mock-peer.js', import.meta.url), 'utf8');
const browser = await puppeteer.launch({ executablePath: '/usr/bin/google-chrome', args: ['--no-sandbox','--use-gl=swiftshader','--enable-unsafe-swiftshader'] });
const errors = [];
const page = await browser.newPage(); await page.setViewport({ width: 1280, height: 720 });
page.on('pageerror', e => errors.push(e.message)); page.on('console', m => m.type()==='error' && errors.push(m.text()));
await page.evaluateOnNewDocument(mock);
await page.goto('http://localhost:8765/index.html');
await page.waitForFunction(() => window.__kp && window.__kp.game);
// 3 faux joueurs ajoutés directement dans le salon
const res = await page.evaluate(async () => {
  const { room, game } = window.__kp;
  for (let i = 0; i < 3; i++) room.join('fake' + i, { token: 't' + i, name: 'Bot' + i });
  game.syncPlayers(room.players);
  const sp = game.track;
  const skill = [1, 0.9, 0.8];
  game.start();
  let steps = 0, laps = {}, maxOff = 0;
  while (game.phase !== 'results' && steps < 60 * 400) {
    for (const r of game.racers.values()) {
      const k = r.kart, i = (k.trackIndex + 14) % sp.N, p = sp.pts[i];
      const want = Math.atan2(-(p[0] - k.x), -(p[1] - k.z));
      let d = want - k.heading; while (d > Math.PI) d -= 2*Math.PI; while (d < -Math.PI) d += 2*Math.PI;
      const sk = skill[r.player.slot];
      r.player.input = { s: Math.max(-1, Math.min(1, -d * 3)), g: Math.random() < sk ? 1 : 0, b: 0, d: 0, i: 0 };
      maxOff = Math.max(maxOff, Math.abs(k.lateral));
    }
    game.simulateSteps(6); steps += 6;
  }
  const out = [...game.racers.values()].map(r => ({ name: r.player.name, pos: r.position, lap: r.lap.lap, fin: r.lap.finished, t: +r.lap.finishTime.toFixed(2), best: +r.lap.bestLap.toFixed(2) }));
  return { phase: game.phase, seconds: steps / 60, out, maxOff, length: sp.length };
});
console.log(JSON.stringify(res, null, 1));
if (res.phase !== 'results') throw 'course non terminée';
if (!res.out.every(r => r.fin && r.lap === 3)) throw 'tous doivent finir 3 tours';
const sorted = [...res.out].sort((a,b)=>a.pos-b.pos);
for (let i=1;i<sorted.length;i++) if (sorted[i].t < sorted[i-1].t) throw 'classement incohérent';
// rendu pendant une course (focus + HUD)
await page.evaluate(() => { const { game } = window.__kp; game.backToLobby(); game.start(); });
await new Promise(r => setTimeout(r, 4500));
await page.evaluate(() => { for (const r of window.__kp.game.racers.values()) r.player.input = { s: 0, g: 1, b: 0, d: 0, i: 0 }; });
await new Promise(r => setTimeout(r, 1500));
await page.screenshot({ path: 'tests/race.png' });
const info = await page.evaluate(() => window.__kp.game.renderer.info.render);
console.log('rendu', info.calls, 'appels', info.triangles, 'triangles');
console.log('erreurs', errors); await browser.close();
if (errors.length) process.exit(1); console.log('OK v0.2');
