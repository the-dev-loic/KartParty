// v0.5 : objets — boîtes, effets, projectiles, bots qui s'en servent, objet affiché sur le téléphone.
import { createRequire } from 'module'; const puppeteer = createRequire(import.meta.url)('puppeteer-core');
import { readFileSync } from 'fs';
const mock = readFileSync(new URL('./mock-peer.js', import.meta.url), 'utf8');
const browser = await puppeteer.launch({ executablePath: '/usr/bin/google-chrome', args: ['--no-sandbox','--use-gl=swiftshader','--enable-unsafe-swiftshader'], protocolTimeout: 120000 });
const errors = [];
const watch = p => { p.on('pageerror', e => errors.push(e.message)); p.on('console', m => m.type()==='error' && !/Failed to load resource/.test(m.text()) && errors.push(m.text())); };
const assert = (c, m) => { if (!c) throw new Error(m); };
const sleep = ms => new Promise(r => setTimeout(r, ms));

const host = await browser.newPage(); watch(host); await host.setViewport({ width: 1280, height: 720 }); await host.evaluateOnNewDocument(mock);
await host.goto('http://localhost:8765/index.html');
await host.waitForFunction(() => window.__kp?.game && document.getElementById('status').classList.contains('ok'));

// Effets un par un (simulation pure)
const fx = await host.evaluate(async () => {
  const { game, room, playersChanged } = window.__kp;
  room.join('a', { token: 'ta', name: 'A' }); room.join('b', { token: 'tb', name: 'B' });
  document.getElementById('botMinus').click(); document.getElementById('botMinus').click(); document.getElementById('botMinus').click();
  playersChanged();
  const [A, B] = room.players; const rA = () => game.racers.get(A.id), rB = () => game.racers.get(B.id);
  const keep = setInterval(() => { for (const p of room.players) p.lastSeen = performance.now(); }, 200);
  const out = {};
  game.start(); game.simulateSteps(60 * 3.2); // compte à rebours
  const drive = (n, a = {}, b = {}) => { for (let i = 0; i < n; i++) { A.input = { s: 0, g: 1, b: 0, d: 0, i: 0, seq: 1e9, ...a }; B.input = { s: 0, g: 1, b: 0, d: 0, i: 0, seq: 1e9, ...b }; game.simulateSteps(1); } };
  drive(60);
  // turbo
  (rA().kart.rolling = 0, rA().kart.item = 'turbo'); drive(1, { i: 1 }); out.turbo = rA().kart.boost > 0 && rA().kart.item === null; drive(5);
  // banane posée derrière A, B roule dessus
  rB().kart.x = rA().kart.x; rB().kart.z = rA().kart.z; // B juste derrière (même place)
  const bk = rB().kart, ak = rA().kart, f = [-Math.sin(ak.heading), -Math.cos(ak.heading)];
  bk.x = ak.x - f[0] * 9; bk.z = ak.z - f[1] * 9; bk.heading = ak.heading; bk.vx = ak.vx; bk.vz = ak.vz; bk.trackIndex = ak.trackIndex;
  (rA().kart.rolling = 0, rA().kart.item = 'banane'); drive(1, { i: 1 }); out.bananaDropped = game.items.things.some(t => t.kind === 'banane');
  let spun = false; for (let i = 0; i < 120 && !spun; i++) { drive(1, {}, {}); spun = rB().kart.spin > 0; } out.bananaHit = spun;
  drive(90);
  // bouclier protège d'une carapace verte
  const sp = game.track;
  const place = (r, i) => { const k = r.kart, p = sp.pts[i], t = sp.tan[i]; k.x = p[0]; k.z = p[1]; k.heading = Math.atan2(-t[0], -t[1]); k.vx = k.vz = 0; k.trackIndex = i; k.spin = 0; k.shock = 0; k.star = 0; };
  const put = () => { place(rA(), 5); place(rB(), 25); game.items.reset(new Map()); };
  put(); rB().kart.shield = 10; (rA().kart.rolling = 0, rA().kart.item = 'verte'); drive(1, { i: 1 }, { g: 0 });
  for (let i = 0; i < 60; i++) drive(1, { g: 0 }, { g: 0 });
  out.shieldBlocked = rB().kart.shield === 0 && rB().kart.spin <= 0;
  // carapace verte touche
  put(); (rA().kart.rolling = 0, rA().kart.item = 'verte'); drive(1, { i: 1, g: 0 }, { g: 0 });
  let hitG = false; for (let i = 0; i < 60 && !hitG; i++) { drive(1, { g: 0 }, { g: 0 }); hitG = rB().kart.spin > 0; } out.greenHit = hitG;
  drive(80);
  // étoile : invincible + plus vite
  (rA().kart.rolling = 0, rA().kart.item = 'etoile'); drive(1, { i: 1 }); out.star = rA().kart.star > 0 && rA().kart.topMul > 1;
  // éclair : B rétréci et ralenti
  drive(1); rA().kart.star = 0; (rA().kart.rolling = 0, rA().kart.item = 'eclair'); drive(1, { i: 1 }); out.shock = rB().kart.shock > 0 && rB().kart.topMul < 1;
  // pièces
  drive(1); (rA().kart.rolling = 0, rA().kart.item = 'pieces'); rA().kart.coins = 0; drive(1, { i: 1 }); out.coins = rA().kart.coins === 3;
  // tirage selon la place : le dernier n'a jamais de banane
  let lastBan = 0; for (let i = 0; i < 400; i++) if (game.items.roll(8, 8) === 'banane') lastBan++; out.rubberBand = lastBan === 0;
  clearInterval(keep); game.backToLobby();
  return out;
});
console.log('effets', fx);
for (const [k, v] of Object.entries(fx)) assert(v, 'effet : ' + k);

// Course complète avec 5 bots qui ramassent et utilisent des objets
const race = await host.evaluate(async () => {
  const { game, room } = window.__kp;
  for (let i = 0; i < 5; i++) document.getElementById('botPlus').click();
  for (const p of room.players) p.connected = false; // les 2 humains « partis » : place gardée, ils restent sur la grille sans gaz
  window.__kp.playersChanged();
  let used = 0, hits = 0, boxes = 0;
  const orig = game.items.use; game.items.use = (...a) => { const ok = orig(...a); if (ok) used++; return ok; };
  game.start(); let steps = 0;
  const countHits = () => [...game.racers.values()].filter(r => r.kart.spin > 0).length;
  while (game.phase !== 'results' && steps < 60 * 300) { game.simulateSteps(6); steps += 6; hits += countHits() ? 1 : 0; boxes = Math.max(boxes, game.items.boxes.filter(b => b.respawn > 0).length); }
  return { phase: game.phase, sec: Math.round(steps / 60), used, hits, boxes, botsFinished: [...game.racers.values()].filter(r => r.player.bot && r.lap.finished).length };
});
console.log('course objets', race);
assert(race.used > 5 && race.boxes > 0, 'les bots ramassent et utilisent des objets');
assert(race.botsFinished >= 4, 'les bots finissent malgré les objets');

// Le téléphone affiche l'objet
const pad = await browser.newPage(); watch(pad); await pad.setViewport({ width: 844, height: 390 }); await pad.evaluateOnNewDocument(mock);
const code = await host.evaluate(() => window.__kp.code);
await pad.goto('http://localhost:8765/pad.html?room=' + code);
await pad.waitForSelector('[data-ch]');
await pad.evaluate(() => { document.getElementById('name').value = 'P'; document.getElementById('go').click(); });
await pad.waitForSelector('#pad:not(.hidden)');
await host.evaluate(() => { const { game, room } = window.__kp; game.backToLobby(); game.start(); });
await sleep(4000);
await host.evaluate(() => { const { game, room } = window.__kp; const p = room.players.find(p => p.name === 'P'); game.racers.get(p.id).kart.item = 'rouge'; });
await sleep(800);
const icon = await pad.evaluate(() => document.querySelector('.pad-btn.item').firstChild.textContent);
console.log('icône téléphone', icon); assert(icon === '🔴', 'objet affiché sur le téléphone');
await host.bringToFront(); await sleep(600); await host.screenshot({ path: 'tests/items.png' });
console.log('erreurs', errors); await browser.close();
if (errors.length) process.exit(1); console.log('OK v0.5');
