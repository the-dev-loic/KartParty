// v0.3 : écran partagé (1 à 4 vues) + inclinaison (sens, côté, inversion, sensibilité).
import { createRequire } from 'module'; const puppeteer = createRequire(import.meta.url)('puppeteer-core');
import { readFileSync } from 'fs';
const mock = readFileSync(new URL('./mock-peer.js', import.meta.url), 'utf8');
const browser = await puppeteer.launch({ executablePath: '/usr/bin/google-chrome', args: ['--no-sandbox','--use-gl=swiftshader','--enable-unsafe-swiftshader'] });
const errors = [];
const watch = p => { p.on('pageerror', e => errors.push(e.message)); p.on('console', m => m.type()==='error' && errors.push(m.text())); };
const assert = (c, m) => { if (!c) throw new Error(m); };

// --- Inclinaison (logique pure, dans la page manette) ---
const pad = await browser.newPage(); watch(pad); await pad.evaluateOnNewDocument(mock);
await pad.goto('http://localhost:8765/pad.html');
const tilt = await pad.evaluate(async () => {
  const t = await import('/src/pad/tilt.js');
  await t.enableTilt();
  const g = 9.81, a = d => d * Math.PI / 180, out = {};
  // Android, bord gauche en haut : gx=+g. Tourner à droite (sens horaire) fait monter le bord droit → gy > 0
  t._simulate(g * Math.cos(a(15)), g * Math.sin(a(15))); out.androidRight = t.tiltSteer();
  t._simulate(g, 0); out.straight = t.tiltSteer();
  // iOS : signes inversés sur tous les axes → même résultat attendu
  t._simulate(-g * Math.cos(a(15)), -g * Math.sin(a(15))); out.iosRight = t.tiltSteer();
  // téléphone retourné (bord droit en haut) : gx=-g sur Android, tourner à droite → gy < 0
  t._simulate(-g * Math.cos(a(15)), -g * Math.sin(a(15))); out.flippedRight = t.tiltSteer();
  t._simulate(g * Math.cos(a(40)), g * Math.sin(a(40))); out.full = t.tiltSteer();
  t.setInvert(true); out.inverted = t.tiltSteer(); t.setInvert(false);
  t._simulate(g * Math.cos(a(10)), g * Math.sin(a(10))); out.soft10 = (t.setSensitivity(50), t.tiltSteer()); out.sharp10 = (t.setSensitivity(12), t.tiltSteer());
  t._simulate(g * Math.cos(a(8)), g * Math.sin(a(8))); t.calibrate(); out.afterCalib = t.tiltSteer();
  return out;
});
console.log('inclinaison', tilt);
assert(tilt.androidRight > 0.3, 'droite Android');
assert(tilt.iosRight > 0.3, 'droite iOS');
assert(Math.abs(tilt.straight) < 0.01, 'tout droit');
assert(tilt.full === 1 && tilt.inverted === -1, 'butée / inversion');
assert(tilt.sharp10 > tilt.soft10, 'sensibilité');
assert(Math.abs(tilt.afterCalib) < 0.01, 'recentrer');

// écran manette : choix inclinaison/boutons visible
const choice = await pad.$$eval('#join .opt', els => els.map(e => e.dataset.ctrl));
assert(choice.join() === 'tilt,buttons', 'choix des commandes');

// --- Écran partagé ---
const host = await browser.newPage(); watch(host); await host.setViewport({ width: 1280, height: 720 }); await host.evaluateOnNewDocument(mock);
await host.goto('http://localhost:8765/index.html');
await host.waitForFunction(() => window.__kp?.game);
// les vrais téléphones parlent sans arrêt ; ici on simule leur présence
await host.evaluate(() => setInterval(() => { for (const p of window.__kp.room.players) p.lastSeen = performance.now(); }, 500));
for (const n of [1, 2, 3, 4]) {
  const r = await host.evaluate(n => {
    const { room, game, playersChanged } = window.__kp;
    while (room.players.length < n) { const i = room.players.length; room.join('c' + i, { token: 'x' + i, name: 'J' + (i + 1) }); }
    playersChanged();
    return { views: game.views.length, overlays: document.querySelectorAll('.view').length };
  }, n);
  assert(r.views === n && r.overlays === n, `vues pour ${n} joueurs : ${JSON.stringify(r)}`);
  if (n === 3) {
    await host.evaluate(() => { window.__kp.game.start(); });
    await new Promise(r => setTimeout(r, 4200));
    await host.evaluate(() => { for (const r of window.__kp.game.racers.values()) r.player.input = { s: 0, g: 1, b: 0, d: 0, i: 0 }; });
    await new Promise(r => setTimeout(r, 1200));
    await host.screenshot({ path: 'tests/split3.png' });
    const info = await host.evaluate(() => window.__kp.game.renderer.info.render);
    console.log('3 vues :', info.calls, 'appels (dernière vue)');
    await host.evaluate(() => window.__kp.game.backToLobby());
  }
}
await host.evaluate(() => { window.__kp.game.start(); }); await new Promise(r => setTimeout(r, 4500));
await host.screenshot({ path: 'tests/split4.png' });
console.log('erreurs', errors); await browser.close();
if (errors.length) process.exit(1); console.log('OK v0.3');
