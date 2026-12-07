// v0.7 : réglages (tours, vitesse, objets, mode enfant), aide au pilotage, sons sans erreur.
import { createRequire } from 'module'; const puppeteer = createRequire(import.meta.url)('puppeteer-core');
import { readFileSync } from 'fs';
const mock = readFileSync(new URL('./mock-peer.js', import.meta.url), 'utf8');
const browser = await puppeteer.launch({ executablePath: '/usr/bin/google-chrome', args: ['--no-sandbox','--use-gl=swiftshader','--enable-unsafe-swiftshader','--autoplay-policy=no-user-gesture-required'], protocolTimeout: 180000 });
const errors = [];
const watch = p => { p.on('pageerror', e => errors.push(e.message)); p.on('console', m => m.type()==='error' && !/Failed to load resource/.test(m.text()) && errors.push(m.text())); };
const assert = (c, m) => { if (!c) throw new Error(m); };
const sleep = ms => new Promise(r => setTimeout(r, ms));
const host = await browser.newPage(); watch(host); await host.setViewport({ width: 1280, height: 720 }); await host.evaluateOnNewDocument(mock);
await host.goto('http://localhost:8765/index.html');
await host.waitForFunction(() => window.__kp?.game && document.getElementById('status').classList.contains('ok'));
await host.mouse.click(700, 400); // débloque le son
await host.evaluate(() => { document.getElementById('settingsBtn').click(); });
await sleep(200); await host.screenshot({ path: 'tests/settings.png' });

const r = await host.evaluate(async () => {
  const { game, room, playersChanged, saveSettings } = window.__kp; const S = window.__kp.settings;
  room.join('h', { token: 'th', name: 'Kid' }); playersChanged();
  const keep = setInterval(() => { for (const p of room.players) p.lastSeen = performance.now(); }, 300);
  const me = room.players[0], out = {};
  // 1 tour, 50cc, sans objets, mode enfant
  S.tours = 1; S.vitesse = '50cc'; S.objets = false; S.modeEnfant = true; saveSettings();
  out.boxesHidden = game.items.boxes.every(b => !b.mesh.visible);
  game.start(); let steps = 0, maxSpeed = 0, maxLat = 0;
  while (game.phase !== 'results' && steps < 60 * 200) {
    me.input = { s: 0, g: 1, b: 0, d: 0, i: 0, a: 0, seq: 1e9 }; // le joueur ne tourne JAMAIS : l'aide doit le garder sur la piste
    game.simulateSteps(3); steps += 3;
    const k = game.racers.get(me.id).kart; maxLat = Math.max(maxLat, Math.abs(k.lateral));
  }
  const rr = game.racers.get(me.id);
  out.kidFinished = rr.lap.finished; out.laps = game.laps; out.maxSpeed = +maxSpeed.toFixed(1); out.maxLat = +maxLat.toFixed(1);
  out.items = [...game.racers.values()].every(x => !x.kart.item);
  // 50cc puis 150cc dans les mêmes conditions (ligne droite au départ, sans aide), hors turbo et 1 s après
  const straight = () => { game.start(); game.simulateSteps(60 * 3.2); let m = 0, sinceBoost = 99; for (let i = 0; i < 60 * 4; i++) { me.input = { s: 0, g: 1, b: 0, d: 0, i: 0, seq: 1e9 }; game.simulateSteps(1); const kk = game.racers.get(me.id).kart; sinceBoost = kk.boost > 0 ? 0 : sinceBoost + 1 / 60; if (sinceBoost > 1) m = Math.max(m, kk.speed); } return m; };
  game.backToLobby(); S.vitesse = '50cc'; S.modeEnfant = false; saveSettings(); out.maxSpeed = +straight().toFixed(1);
  // 150cc plus rapide
  game.backToLobby(); S.vitesse = '150cc'; S.modeEnfant = false; S.objets = true; saveSettings();
  out.fastSpeed = +straight().toFixed(1);
  out.boxesBack = game.items.boxes.some(b => b.mesh.visible);
  game.backToLobby(); S.tours = 3; S.vitesse = '100cc'; saveSettings();
  clearInterval(keep);
  return out;
});
console.log(r);
assert(r.boxesHidden && r.items, 'objets désactivés');
assert(r.kidFinished && r.laps === 1, 'mode enfant : finit 1 tour sans toucher la direction');
assert(r.maxLat < 9.5, 'reste sur la piste (bordure comprise)');
assert(r.maxSpeed < 28 && r.fastSpeed > r.maxSpeed * 1.1, '50cc plus lent que 150cc');
assert(r.boxesBack, 'objets réactivés');
console.log('erreurs', errors); await browser.close();
if (errors.length) process.exit(1); console.log('OK v0.7');
